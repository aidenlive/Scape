import Foundation
import Observation
import ScapeKit

/// A multitrack sketch. Sessions live on this device (as on the web); their
/// mixdowns become versions in the library.
struct StudioLane: Codable, Identifiable, Hashable {
    var id = UUID().uuidString.lowercased()
    var name: String
    var gain: Float = 1
    var pan: Float = 0
    var mute = false
    var solo = false
    var armed = false
    var color: Int
}

struct StudioClip: Codable, Identifiable, Hashable {
    var id = UUID().uuidString.lowercased()
    var laneID: String
    /// File name inside the session folder.
    var file: String
    var name: String
    /// Timeline position (seconds).
    var start: Double
    /// Seconds into the file where the clip begins.
    var offset: Double = 0
    /// Seconds played from `offset`.
    var duration: Double
    var gain: Float = 1
    var peaks: [Double] = []

    var end: Double { start + duration }
}

struct StudioSession: Codable, Identifiable, Hashable {
    var id = UUID().uuidString.lowercased()
    var title: String
    var bpm: Double = 100
    var beatsPerBar = 4
    var lanes: [StudioLane]
    var clips: [StudioClip] = []
    var createdAt = Date()
    var updatedAt = Date()
    /// Track the mixdown goes to, if any.
    var trackID: String?
    var metronome = false
    var snap = true

    var length: Double { clips.map(\.end).max() ?? 0 }
    var beat: Double { 60 / max(30, bpm) }
    var bar: Double { beat * Double(beatsPerBar) }

    static func new(title: String, metronome: Bool) -> StudioSession {
        StudioSession(title: title, lanes: [StudioLane(name: "Track 1", color: 0)], metronome: metronome)
    }
}

/// Sessions on disk: Application Support/Studio/<id>/session.json plus audio.
@Observable
@MainActor
final class StudioStore {
    private(set) var sessions: [StudioSession] = []
    private let root: URL

    init() {
        root = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appending(path: "Studio", directoryHint: .isDirectory)
        try? FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        reload()
    }

    func reload() {
        let dirs = (try? FileManager.default.contentsOfDirectory(at: root, includingPropertiesForKeys: nil)) ?? []
        sessions = dirs.compactMap { dir in
            guard let data = try? Data(contentsOf: dir.appending(path: "session.json")) else { return nil }
            return try? JSONDecoder().decode(StudioSession.self, from: data)
        }
        .sorted { $0.updatedAt > $1.updatedAt }
    }

    func folder(_ id: String) -> URL {
        let dir = root.appending(path: id, directoryHint: .isDirectory)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    func session(_ id: String) -> StudioSession? { sessions.first { $0.id == id } }

    func save(_ s: StudioSession) {
        var s = s
        s.updatedAt = Date()
        if let data = try? JSONEncoder().encode(s) {
            try? data.write(to: folder(s.id).appending(path: "session.json"), options: .atomic)
        }
        if let i = sessions.firstIndex(where: { $0.id == s.id }) { sessions[i] = s } else { sessions.insert(s, at: 0) }
    }

    func delete(_ s: StudioSession) {
        try? FileManager.default.removeItem(at: root.appending(path: s.id))
        sessions.removeAll { $0.id == s.id }
    }
}
