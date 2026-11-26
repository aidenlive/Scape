import Foundation
import Observation
import ScapeKit

/// The account's settings (packages/core/src/settings.ts), synced through
/// /api/me/settings. Kept as the server's JSON so settings this app doesn't
/// show (web shortcuts, density) survive a change made here.
@Observable
@MainActor
final class SettingsModel {
    private(set) var raw: JSONObject = [:]
    @ObservationIgnored private var saveTask: Task<Void, Never>?
    @ObservationIgnored var onSave: ((JSONObject) async -> Void)?

    func load(_ json: JSONObject?) {
        raw = json ?? [:]
    }

    // MARK: Generic access

    func value(_ section: String, _ key: String) -> JSONValue? {
        raw[section]?[key]
    }

    func set(_ section: String, _ key: String, _ value: JSONValue) {
        var sec = raw[section]?.objectValue ?? [:]
        guard sec[key] != value else { return }
        sec[key] = value
        raw[section] = .object(sec)
        scheduleSave()
    }

    private func scheduleSave() {
        saveTask?.cancel()
        let snapshot = raw
        saveTask = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(600))
            guard !Task.isCancelled else { return }
            await self?.onSave?(snapshot)
        }
    }

    func bool(_ s: String, _ k: String, _ d: Bool) -> Bool { value(s, k)?.boolValue ?? d }
    func double(_ s: String, _ k: String, _ d: Double) -> Double { value(s, k)?.doubleValue ?? d }
    func string(_ s: String, _ k: String, _ d: String) -> String { value(s, k)?.stringValue ?? d }

    // MARK: Typed settings used by the app

    enum Theme: String, CaseIterable { case system, dark, light }
    var theme: Theme {
        get { Theme(rawValue: string("appearance", "theme", "system")) ?? .system }
        set { set("appearance", "theme", .string(newValue.rawValue)) }
    }

    static let accents = ["lime", "sky", "violet", "pink", "mono"]
    var accent: String {
        get { let a = string("appearance", "accent", "lime"); return Self.accents.contains(a) ? a : "lime" }
        set { set("appearance", "accent", .string(newValue)) }
    }

    enum WaveformStyle: String, CaseIterable { case hairline, bars, mirror }
    var waveformStyle: WaveformStyle {
        get { WaveformStyle(rawValue: string("appearance", "waveformStyle", "hairline")) ?? .hairline }
        set { set("appearance", "waveformStyle", .string(newValue.rawValue)) }
    }

    /// "lossless" or "high" (AAC on this device).
    var streamingQuality: String {
        get { string("playback", "streamingQuality", "lossless") }
        set { set("playback", "streamingQuality", .string(newValue)) }
    }

    var resumePosition: Bool {
        get { bool("playback", "resumePosition", true) }
        set { set("playback", "resumePosition", .bool(newValue)) }
    }

    var autoplayNext: Bool {
        get { bool("playback", "autoplayNext", true) }
        set { set("playback", "autoplayNext", .bool(newValue)) }
    }

    var skipSeconds: Double {
        get { double("playback", "skipSeconds", 5) }
        set { set("playback", "skipSeconds", .number(newValue)) }
    }

    var preservePitchOnTempo: Bool {
        get { bool("playback", "preservePitchOnTempo", true) }
        set { set("playback", "preservePitchOnTempo", .bool(newValue)) }
    }

    var pitchStepCents: Bool {
        get { string("playback", "pitchStep", "semitone") == "cent" }
        set { set("playback", "pitchStep", .string(newValue ? "cent" : "semitone")) }
    }

    var recordingFormat: String {
        get { string("recording", "format", "wav24") }
        set { set("recording", "format", .string(newValue)) }
    }

    var latencyCompensationMs: Double {
        get { double("recording", "latencyCompensationMs", 0) }
        set { set("recording", "latencyCompensationMs", .number(newValue)) }
    }

    var countInBars: Double {
        get { double("recording", "countInBars", 1) }
        set { set("recording", "countInBars", .number(newValue)) }
    }

    var metronomeDefault: Bool {
        get { bool("recording", "metronomeDefault", false) }
        set { set("recording", "metronomeDefault", .bool(newValue)) }
    }

    var defaultSort: SortKey {
        get { SortKey(rawValue: string("library", "defaultSort", "updated")) ?? .updated }
        set { set("library", "defaultSort", .string(newValue.rawValue)) }
    }

    var sortAscending: Bool {
        get { string("library", "sortDirection", "desc") == "asc" }
        set { set("library", "sortDirection", .string(newValue ? "asc" : "desc")) }
    }

    var libraryGrid: Bool {
        get { string("library", "defaultView", "grid") == "grid" }
        set { set("library", "defaultView", .string(newValue ? "grid" : "list")) }
    }

    var showFileExtensions: Bool {
        get { bool("library", "showFileExtensions", false) }
        set { set("library", "showFileExtensions", .bool(newValue)) }
    }

    var confirmDeletes: Bool {
        get { bool("library", "confirmDeletes", true) }
        set { set("library", "confirmDeletes", .bool(newValue)) }
    }

    var trashRetentionDays: Double {
        get { double("library", "trashRetentionDays", 30) }
        set { set("library", "trashRetentionDays", .number(newValue)) }
    }

    var autoDownloadStarred: Bool {
        get { bool("offline", "autoDownloadStarred", true) }
        set { set("offline", "autoDownloadStarred", .bool(newValue)) }
    }

    var downloadOnCellular: Bool {
        get { bool("offline", "downloadOnCellular", false) }
        set { set("offline", "downloadOnCellular", .bool(newValue)) }
    }

    var storageLimitMB: Double {
        get { double("offline", "storageLimitMb", 8192) }
        set { set("offline", "storageLimitMb", .number(newValue)) }
    }

    var defaultExpiryDays: Double? {
        get { value("sharing", "defaultExpiryDays")?.doubleValue }
        set { set("sharing", "defaultExpiryDays", newValue.map(JSONValue.number) ?? .null) }
    }

    var defaultAllowDownload: Bool {
        get { bool("sharing", "defaultAllowDownload", false) }
        set { set("sharing", "defaultAllowDownload", .bool(newValue)) }
    }

    var defaultAllowComments: Bool {
        get { bool("sharing", "defaultAllowComments", true) }
        set { set("sharing", "defaultAllowComments", .bool(newValue)) }
    }

    var defaultShowVersions: Bool {
        get { bool("sharing", "defaultShowVersions", false) }
        set { set("sharing", "defaultShowVersions", .bool(newValue)) }
    }

    var defaultRequireName: Bool {
        get { bool("sharing", "defaultRequireName", false) }
        set { set("sharing", "defaultRequireName", .bool(newValue)) }
    }

    func notify(_ kind: String) -> Bool { bool("notifications", kind, kind != "system") }
    func setNotify(_ kind: String, _ on: Bool) { set("notifications", kind, .bool(on)) }
}
