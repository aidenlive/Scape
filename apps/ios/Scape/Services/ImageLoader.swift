import Foundation
import ScapeKit
import UIKit

/// Loads artwork and avatars from the server with a memory and disk cache.
/// Blobs are immutable, so a cached image never needs revalidating.
@MainActor
final class ImageLoader {
    private unowned let app: AppModel
    private let memory = NSCache<NSString, UIImage>()
    private var inFlight: [String: Task<UIImage?, Never>] = [:]
    private let directory: URL

    init(app: AppModel) {
        self.app = app
        memory.countLimit = 300
        directory = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appending(path: "Artwork", directoryHint: .isDirectory)
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    }

    func cached(_ blobID: String) -> UIImage? { memory.object(forKey: blobID as NSString) }

    /// Image for a blob; `path` overrides the default authenticated blob path (share links).
    func image(for blobID: String, path: String? = nil, headers: [String: String] = [:]) async -> UIImage? {
        if let img = memory.object(forKey: blobID as NSString) { return img }
        if let task = inFlight[blobID] { return await task.value }
        let file = directory.appending(path: blobID)
        let api = app.api
        let task: Task<UIImage?, Never> = Task.detached(priority: .utility) {
            if let data = try? Data(contentsOf: file), let img = await Self.decode(data) { return img }
            do {
                var req = try await api.authorizedRequest(path ?? "/api/blobs/\(blobID)")
                for (k, v) in headers { req.setValue(v, forHTTPHeaderField: k) }
                let (data, response) = try await URLSession.shared.data(for: req)
                guard (response as? HTTPURLResponse)?.statusCode == 200 else { return nil }
                try? data.write(to: file, options: .atomic)
                return await Self.decode(data)
            } catch {
                return nil
            }
        }
        inFlight[blobID] = task
        let img = await task.value
        inFlight[blobID] = nil
        if let img { memory.setObject(img, forKey: blobID as NSString) }
        return img
    }

    /// Decodes and pre-renders off the main thread, capped at 1200 px.
    nonisolated private static func decode(_ data: Data) async -> UIImage? {
        guard let img = UIImage(data: data) else { return nil }
        let maxSide: CGFloat = 1200
        let size = img.size
        guard max(size.width, size.height) > maxSide else { return await img.byPreparingForDisplay() ?? img }
        let scale = maxSide / max(size.width, size.height)
        return await img.byPreparingThumbnail(ofSize: CGSize(width: size.width * scale, height: size.height * scale)) ?? img
    }

    func clearDiskCache() {
        try? FileManager.default.removeItem(at: directory)
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        memory.removeAllObjects()
    }
}
