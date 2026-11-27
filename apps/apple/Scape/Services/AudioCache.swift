import Foundation
import Observation
import ScapeKit

/// Where a version's audio lives on this device.
///
///  - Offline: files the person chose to keep (Application Support, backed up off).
///  - Stream cache: files fetched for playback (Caches, trimmed to a budget; iOS may purge it).
///  - Pending uploads: the imported original, playable before the upload finishes.
///
/// AVAudioEngine plays local files, so playback fetches the file first. On a
/// metered network the AAC rendition is fetched instead of lossless.
@Observable
@MainActor
final class AudioCache {
    struct OfflineEntry: Codable, Hashable {
        var blobID: String
        var file: String
        var bytes: Double
        var addedAt: Millis
    }

    private unowned let app: AppModel
    /// Fraction downloaded, by blob id, while a fetch is running.
    private(set) var progress: [String: Double] = [:]
    private(set) var offline: [String: OfflineEntry] = [:]
    @ObservationIgnored private var fetches: [String: Task<URL, Error>] = [:]
    @ObservationIgnored private let offlineDir: URL
    @ObservationIgnored private let streamDir: URL
    @ObservationIgnored private let indexURL: URL
    private static let streamBudget: Int64 = 1_500_000_000

    init(app: AppModel) {
        self.app = app
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        offlineDir = support.appending(path: "Offline", directoryHint: .isDirectory)
        streamDir = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appending(path: "Stream", directoryHint: .isDirectory)
        indexURL = offlineDir.appending(path: "index.json")
        for dir in [offlineDir, streamDir] { try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true) }
        var dir = offlineDir
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? dir.setResourceValues(values)
        if let data = try? Data(contentsOf: indexURL), let index = try? JSONDecoder().decode([String: OfflineEntry].self, from: data) {
            offline = index.filter { FileManager.default.fileExists(atPath: offlineDir.appending(path: $0.value.file).path) }
        }
    }

    // MARK: Lookup

    func isOffline(_ version: Version) -> Bool { version.blobId.map { offline[$0] != nil } ?? false }

    var offlineBytes: Double { offline.values.reduce(0) { $0 + $1.bytes } }

    /// A playable local file for a version, if one is already on the device.
    func localFile(for version: Version) -> URL? {
        if let pending = app.uploads.pendingFile(for: version.id) { return pending }
        guard let blob = version.blobId else { return nil }
        return localFile(blob: blob)
    }

    func localFile(blob: String) -> URL? {
        if let e = offline[blob] { return offlineDir.appending(path: e.file) }
        let fm = FileManager.default
        guard let name = (try? fm.contentsOfDirectory(atPath: streamDir.path))?.first(where: { $0.hasPrefix(blob + ".") }) else { return nil }
        let url = streamDir.appending(path: name)
        try? fm.setAttributes([.modificationDate: Date()], ofItemAtPath: url.path)
        return url
    }

    // MARK: Fetching

    /// Returns a local file for the version, downloading it if needed.
    func file(for version: Version) async throws -> URL {
        if let local = localFile(for: version) { return local }
        guard let blob = version.blobId else { throw APIError.http(status: 404, code: "uploading", message: "This version is still uploading from another device.") }
        return try await fetch(blob: blob, filename: version.filename, path: nil)
    }

    /// Fetches a blob (version or stem) into the stream cache.
    /// `path` is a share-link stream endpoint for guests.
    func fetch(blob: String, filename: String, path: String?, headers: [String: String] = [:], body: JSONObject? = nil) async throws -> URL {
        if let local = localFile(blob: blob) { return local }
        if let running = fetches[blob] { return try await running.value }
        let api = app.api
        let wantAAC = app.networkIsConstrained || app.settings.streamingQuality == "high"
        let originalExt = AudioFormats.ext(of: filename)
        let streamDir = self.streamDir
        let task = Task<URL, Error> { [weak self] in
            let (url, rendition) = try await Self.signedURL(api: api, blob: blob, path: path, headers: headers, body: body, quality: wantAAC ? .aac : .lossless)
            var source = url
            var ext = rendition == "aac" ? "m4a" : rendition == "playback" ? "flac" : (originalExt.isEmpty ? "audio" : originalExt)
            if rendition == "original", !AudioFormats.nativelyPlayable.contains(originalExt) {
                // Apple's decoders can't read this container; ask for AAC.
                let (aac, r2) = try await Self.signedURL(api: api, blob: blob, path: path, headers: headers, body: body, quality: .aac)
                source = aac
                ext = r2 == "aac" ? "m4a" : "flac"
            }
            let dest = streamDir.appending(path: "\(blob).\(ext)")
            try await Self.download(source, to: dest) { fraction in
                Task { @MainActor in self?.progress[blob] = fraction }
            }
            return dest
        }
        fetches[blob] = task
        progress[blob] = 0
        defer {
            fetches[blob] = nil
            progress[blob] = nil
        }
        let url = try await task.value
        trimStreamCache()
        return url
    }

    nonisolated private static func signedURL(api: APIClient, blob: String, path: String?, headers: [String: String], body: JSONObject?, quality: StreamQuality) async throws -> (URL, String) {
        var payload = body ?? ["blobId": .string(blob)]
        payload["quality"] = .string(quality.rawValue)
        let r: StreamURLResponse = try await api.post(path ?? "/api/stream-url", JSONValue.object(payload), extraHeaders: headers)
        return (try await api.absolute(r.url), r.rendition)
    }

    /// Keeps a progress observation alive for the life of a download task.
    private final class ObservationBox: @unchecked Sendable {
        var observation: NSKeyValueObservation?
        var task: URLSessionDownloadTask?
    }

    nonisolated private static func download(_ url: URL, to dest: URL, progress: @escaping @Sendable (Double) -> Void) async throws {
        let box = ObservationBox()
        let downloaded: URL = try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { (cont: CheckedContinuation<URL, Error>) in
                let task = URLSession.shared.downloadTask(with: url) { location, response, error in
                    box.observation = nil
                    if let error { cont.resume(throwing: APIError.offline(error.localizedDescription)); return }
                    guard let location, let http = response as? HTTPURLResponse, (200..<300).contains(http.statusCode) else {
                        cont.resume(throwing: APIError.http(status: (response as? HTTPURLResponse)?.statusCode ?? 0, code: "download", message: "Couldn't fetch the audio."))
                        return
                    }
                    // The file at `location` is deleted when this handler returns.
                    let keep = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
                    do {
                        try FileManager.default.moveItem(at: location, to: keep)
                        cont.resume(returning: keep)
                    } catch {
                        cont.resume(throwing: error)
                    }
                }
                box.task = task
                box.observation = task.progress.observe(\.fractionCompleted) { p, _ in progress(p.fractionCompleted) }
                task.resume()
            }
        } onCancel: {
            box.task?.cancel()
        }
        try? FileManager.default.removeItem(at: dest)
        try FileManager.default.moveItem(at: downloaded, to: dest)
        progress(1)
    }

    private func trimStreamCache() {
        let fm = FileManager.default
        let keys: [URLResourceKey] = [.contentModificationDateKey, .fileSizeKey]
        guard let files = try? fm.contentsOfDirectory(at: streamDir, includingPropertiesForKeys: keys) else { return }
        var entries = files.compactMap { url -> (URL, Date, Int64)? in
            guard let v = try? url.resourceValues(forKeys: Set(keys)) else { return nil }
            return (url, v.contentModificationDate ?? .distantPast, Int64(v.fileSize ?? 0))
        }
        var total = entries.reduce(Int64(0)) { $0 + $1.2 }
        entries.sort { $0.1 < $1.1 }
        for e in entries where total > Self.streamBudget {
            try? fm.removeItem(at: e.0)
            total -= e.2
        }
    }

    // MARK: Offline

    func makeOffline(_ versions: [Version]) {
        Task {
            for v in versions where !isOffline(v) {
                guard let blob = v.blobId else { continue }
                do {
                    let url = try await file(for: v)
                    let name = "\(blob).\(url.pathExtension)"
                    let dest = offlineDir.appending(path: name)
                    try? FileManager.default.removeItem(at: dest)
                    try FileManager.default.copyItem(at: url, to: dest)
                    let size = (try? dest.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0
                    let bytes = Double(size)
                    offline[blob] = OfflineEntry(blobID: blob, file: name, bytes: bytes, addedAt: .now)
                    saveIndex()
                } catch {
                    app.show(error)
                    return
                }
            }
        }
    }

    func removeOffline(_ versions: [Version]) {
        for v in versions {
            guard let blob = v.blobId, let e = offline[blob] else { continue }
            try? FileManager.default.removeItem(at: offlineDir.appending(path: e.file))
            offline[blob] = nil
        }
        saveIndex()
    }

    func removeAllOffline() {
        for e in offline.values { try? FileManager.default.removeItem(at: offlineDir.appending(path: e.file)) }
        offline = [:]
        saveIndex()
    }

    func clearStreamCache() {
        try? FileManager.default.removeItem(at: streamDir)
        try? FileManager.default.createDirectory(at: streamDir, withIntermediateDirectories: true)
    }

    var streamCacheBytes: Double {
        let files = (try? FileManager.default.contentsOfDirectory(at: streamDir, includingPropertiesForKeys: [.fileSizeKey])) ?? []
        return files.reduce(0) { $0 + Double((try? $1.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0) }
    }

    private func saveIndex() {
        if let data = try? JSONEncoder().encode(offline) { try? data.write(to: indexURL, options: .atomic) }
    }

    /// Keeps starred tracks available offline when the setting is on and the network isn't metered.
    func autoDownloadIfNeeded() {
        guard app.settings.autoDownloadStarred, !app.networkIsConstrained || app.settings.downloadOnCellular else { return }
        let limit = app.settings.storageLimitMB * 1_048_576
        guard offlineBytes < limit else { return }
        let wanted = app.library.starredTracks.compactMap { app.library.currentVersion(of: $0) }.filter { !isOffline($0) && $0.blobId != nil }
        if !wanted.isEmpty { makeOffline(wanted) }
    }
}
