import Foundation
import Observation
import ScapeKit

/// Imports are local-first: the file is copied into the app, analysed and
/// playable at once, and its version record exists before any byte is sent.
/// Uploads run in resumable 8 MiB parts, survive relaunches, and keep going
/// briefly in the background.
@Observable
@MainActor
final class UploadCenter {
    struct Job: Codable, Identifiable, Hashable {
        var id: String { versionID }
        var versionID: String
        var trackID: String
        var file: String
        var filename: String
        var mime: String
        var size: Double
        var uploadID: String?
        var audio: AudioInfo?
        var peaks: [Double]?
    }

    enum State: Equatable { case queued, uploading(Double), failed(String), done }

    struct Target {
        var projectID: String?
        var trackID: String?
        var newProjectTitle: String?
        var source: VersionSource = .upload
        var parentVersionID: String?
        var label: String?
    }

    private unowned let app: AppModel
    private(set) var jobs: [Job] = []
    private(set) var states: [String: State] = [:]
    @ObservationIgnored private var running: [String: Task<Void, Never>] = [:]
    @ObservationIgnored private let directory: URL
    @ObservationIgnored private let indexURL: URL
    private static let parallel = 2

    init(app: AppModel) {
        self.app = app
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        directory = support.appending(path: "Pending", directoryHint: .isDirectory)
        indexURL = directory.appending(path: "jobs.json")
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        if let data = try? Data(contentsOf: indexURL), let saved = try? JSONDecoder().decode([Job].self, from: data) {
            jobs = saved.filter { FileManager.default.fileExists(atPath: directory.appending(path: $0.file).path) }
            for j in jobs { states[j.versionID] = .queued }
        }
    }

    var activeCount: Int { jobs.count }

    var overallProgress: Double {
        guard !jobs.isEmpty else { return 1 }
        let total = jobs.reduce(0.0) { $0 + max(1, $1.size) }
        let done = jobs.reduce(0.0) { acc, j in
            if case .uploading(let f) = states[j.versionID] { return acc + f * max(1, j.size) }
            return acc
        }
        return done / total
    }

    func pendingFile(for versionID: String) -> URL? {
        jobs.first { $0.versionID == versionID }.map { directory.appending(path: $0.file) }
    }

    // MARK: Import

    /// Imports audio files: groups versions of the same song into one track by name.
    @discardableResult
    func importFiles(_ urls: [URL], target: Target = Target()) async -> (projectID: String?, trackIDs: [String]) {
        let audio = urls.filter { AudioFormats.isAudio($0.lastPathComponent) }
        guard !audio.isEmpty else {
            app.show("Those files aren't audio Scape can import.", tone: .error)
            return (target.projectID, [])
        }
        var projectID = target.projectID ?? target.trackID.flatMap { app.library.tracks[$0]?.projectId }
        if projectID == nil {
            let title = target.newProjectTitle ?? (audio.count == 1
                ? LibraryRules.title(fromFilename: audio[0].lastPathComponent)
                : "Uploads · \(Date().formatted(.dateTime.month(.abbreviated).day()))")
            projectID = await app.createProject(title: title)
        }
        guard let projectID else { return (nil, []) }
        var byKey: [String: String] = [:]
        for t in app.library.tracks(in: projectID) { byKey[LibraryRules.songKey(t.title)] = t.id }
        var trackIDs: [String] = []
        for url in audio {
            let name = url.lastPathComponent
            var trackID = target.trackID
            if trackID == nil {
                let key = LibraryRules.songKey(name)
                if let existing = byKey[key] { trackID = existing } else {
                    let id = await app.createTrack(projectID: projectID, title: LibraryRules.title(fromFilename: name))
                    byKey[key] = id
                    trackID = id
                }
            }
            guard let trackID else { continue }
            do {
                try await addVersion(from: url, filename: name, trackID: trackID, target: target)
                if !trackIDs.contains(trackID) { trackIDs.append(trackID) }
            } catch {
                app.show("Couldn't import \(name): \(error.localizedDescription)", tone: .error)
            }
        }
        if !trackIDs.isEmpty {
            PlatformServices.announce(trackIDs.count == 1 ? "Imported one track" : "Imported \(trackIDs.count) tracks")
        }
        return (projectID, trackIDs)
    }

    /// Adds a file as a new version of a track and queues its upload.
    @discardableResult
    func addVersion(from url: URL, filename: String, trackID: String, target: Target = Target()) async throws -> String {
        let versionID = UUID().uuidString.lowercased()
        let ext = AudioFormats.ext(of: filename)
        let stored = "\(versionID).\(ext.isEmpty ? "audio" : ext)"
        let dest = directory.appending(path: stored)
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        try FileManager.default.copyItem(at: url, to: dest)
        let result = try await AudioAnalyzer.analyze(dest, filename: filename)
        let size = Double((try? dest.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0)
        let existing = app.library.versions(of: trackID).map(\.label)
        let now = Millis.now
        let version = Version(
            id: versionID, createdAt: now, updatedAt: now, deletedAt: nil, rev: 0, trackId: trackID,
            ownerId: app.library.me?.id ?? "", label: target.label ?? LibraryRules.nextVersionLabel(existing),
            blobId: nil, filename: filename, mime: AudioFormats.mime(for: filename), size: size, audio: result.audio,
            peaks: result.peaks, trimStart: 0, trimEnd: nil, notes: "", source: target.source, parentVersionId: target.parentVersionID
        )
        await app.createVersion(version)
        app.setCurrentVersion(version)
        let job = Job(versionID: versionID, trackID: trackID, file: stored, filename: filename, mime: version.mime, size: size, uploadID: nil, audio: result.audio, peaks: result.peaks)
        jobs.append(job)
        states[versionID] = .queued
        save()
        pump()
        return versionID
    }

    // MARK: Uploading

    func resumePending() { pump() }

    func retry(_ job: Job) {
        states[job.versionID] = .queued
        pump()
    }

    func cancel(_ job: Job) {
        running[job.versionID]?.cancel()
        running[job.versionID] = nil
        if let id = job.uploadID { Task { try? await app.api.perform("DELETE", "/api/uploads/\(id)") } }
        finish(job, keepFileFor: nil)
        app.trash(.versions, job.versionID)
    }

    func cancelAll() {
        for t in running.values { t.cancel() }
        running = [:]
    }

    private func pump() {
        guard app.phase == .signedIn else { return }
        for job in jobs where running.count < Self.parallel && running[job.versionID] == nil {
            if case .failed = states[job.versionID] { continue }
            if case .done = states[job.versionID] { continue }
            start(job)
        }
    }

    private func start(_ job: Job) {
        states[job.versionID] = .uploading(0)
        let api = app.api
        let file = directory.appending(path: job.file)
        let endBackground = PlatformServices.beginBackgroundWork("Upload \(job.filename)")
        // Built here rather than inside the task, so each callback holds its
        // own weak reference instead of reading the task's captured one.
        let versionID = job.versionID
        let onSession: @Sendable (String) async -> Void = { [weak self] id in await self?.remember(uploadID: id, for: versionID) }
        let onProgress: @Sendable (Int64, Int64) async -> Void = { [weak self] sent, total in await self?.report(versionID, Double(sent) / Double(max(1, total))) }
        running[job.versionID] = Task { [weak self] in
            defer { endBackground() }
            do {
                let r = try await api.upload(
                    file: file, filename: job.filename, mime: job.mime, kind: "audio",
                    hints: (job.audio, job.peaks), resumeID: job.uploadID,
                    onSession: onSession,
                    onProgress: onProgress
                )
                self?.completed(job, response: r)
            } catch is CancellationError {
                self?.running[job.versionID] = nil
            } catch {
                self?.failed(job, error)
            }
        }
    }

    private func remember(uploadID: String, for versionID: String) {
        guard let i = jobs.firstIndex(where: { $0.versionID == versionID }) else { return }
        jobs[i].uploadID = uploadID
        save()
    }

    private func report(_ versionID: String, _ fraction: Double) {
        states[versionID] = .uploading(fraction)
    }

    private func completed(_ job: Job, response r: UploadResponse) {
        var fields: JSONObject = ["blobId": .string(r.blobId), "size": .number(r.size)]
        if let audio = r.audio, let v = try? JSONCoding.value(audio) { fields["audio"] = v }
        if let peaks = r.peaks, !peaks.isEmpty { fields["peaks"] = .array(peaks.map(JSONValue.number)) }
        app.updateVersion(job.versionID, fields)
        finish(job, keepFileFor: r.blobId)
        pump()
    }

    private func failed(_ job: Job, _ error: Error) {
        running[job.versionID] = nil
        let message = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        if (error as? APIError)?.isOffline == true {
            // Try again when the connection comes back.
            states[job.versionID] = .queued
            Task { [weak self] in
                try? await Task.sleep(for: .seconds(15))
                self?.pump()
            }
        } else {
            states[job.versionID] = .failed(message)
            app.show("Upload of \(job.filename) failed: \(message)", tone: .error)
        }
    }

    /// Hands the uploaded original to the stream cache so it plays without a download.
    private func finish(_ job: Job, keepFileFor blob: String?) {
        running[job.versionID] = nil
        let file = directory.appending(path: job.file)
        if let blob {
            let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appending(path: "Stream", directoryHint: .isDirectory)
            let ext = (job.file as NSString).pathExtension
            try? FileManager.default.createDirectory(at: caches, withIntermediateDirectories: true)
            try? FileManager.default.moveItem(at: file, to: caches.appending(path: "\(blob).\(ext)"))
        }
        try? FileManager.default.removeItem(at: file)
        jobs.removeAll { $0.versionID == job.versionID }
        states[job.versionID] = blob == nil ? nil : .done
        save()
    }

    private func save() {
        if let data = try? JSONEncoder().encode(jobs) { try? data.write(to: indexURL, options: .atomic) }
    }
}
