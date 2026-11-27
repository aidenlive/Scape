import Foundation

/// Library rules shared with the web client (packages/core/src/library.ts).
public enum LibraryRules {
    public static let coverColors = (1...11).map { "cover-\($0)" }
    public static let defaultCover = "cover-1"
    private static let seededCovers = Array(coverColors[1...8])

    /// Same hash as the web client, so a project gets the same cover everywhere.
    public static func pickColor(seed: String) -> String {
        var h: Int32 = 0
        for unit in seed.utf16 { h = h &* 31 &+ Int32(unit) }
        let idx = Int(h.magnitude) % seededCovers.count
        return seededCovers[idx]
    }

    /// "v1", "v2" … from existing labels.
    public static func nextVersionLabel(_ existing: [String]) -> String {
        var maxN = 0
        for label in existing {
            let digits = label.lowercased().drop { $0 != "v" }.dropFirst().prefix { $0.isNumber }
            if label.lowercased().hasPrefix("v"), let n = Int(digits) { maxN = max(maxN, n) }
        }
        return "v\(max(maxN, existing.count) + 1)"
    }

    /// Track title from a filename: drops the extension, separators and version suffixes.
    public static func title(fromFilename filename: String) -> String {
        var t = filename.replacingOccurrences(of: #"\.[A-Za-z0-9]+$"#, with: "", options: .regularExpression)
        t = t.replacingOccurrences(of: "_+", with: " ", options: .regularExpression)
        t = t.replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression).trimmingCharacters(in: .whitespaces)
        t = t.replacingOccurrences(of: #"\s*[-(\[]?\s*(v|ver|version)\s*\d+[)\]]?\s*$"#, with: "", options: [.regularExpression, .caseInsensitive])
            .trimmingCharacters(in: .whitespaces)
        return t.isEmpty ? "Untitled" : t
    }

    /// Key used to recognise two filenames as versions of the same song.
    public static func songKey(_ filename: String) -> String {
        var t = title(fromFilename: filename).lowercased()
        t = t.replacingOccurrences(of: #"\b(final|master|mix|demo|rough|bounce|edit|alt|instrumental|inst)\b.*$"#, with: "", options: .regularExpression)
        t = t.replacingOccurrences(of: "[^a-z0-9]+", with: "", options: .regularExpression)
        return t
    }

    /// Every query token must appear as a substring or subsequence. Higher is better; nil is no match.
    public static func fuzzyScore(_ query: String, _ haystack: String) -> Double? {
        let q = normalize(query)
        let h = Array(normalize(haystack))
        guard !q.isEmpty else { return 0 }
        let hs = String(h)
        var score = 0.0
        for token in q.split(separator: " ") {
            if let r = hs.range(of: token) {
                let idx = hs.distance(from: hs.startIndex, to: r.lowerBound)
                let wordStart = idx == 0 || h[idx - 1] == " "
                score += 10 + (wordStart ? 8 : 0) - Double(min(idx, 20)) * 0.1
                continue
            }
            let tok = Array(token)
            var j = 0, gaps = 0
            for ch in h where j < tok.count {
                if ch == tok[j] { j += 1 } else if j > 0 { gaps += 1 }
            }
            if j < tok.count { return nil }
            score += max(1, 6 - Double(gaps) * 0.25)
        }
        return score
    }

    static func normalize(_ s: String) -> String {
        s.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil)
            .lowercased()
            .replacingOccurrences(of: "[^a-z0-9#♯♭ ]+", with: " ", options: .regularExpression)
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespaces)
    }

    public static let musicalKeys: [String] = {
        let notes = ["C", "C♯/D♭", "D", "D♯/E♭", "E", "F", "F♯/G♭", "G", "G♯/A♭", "A", "A♯/B♭", "B"]
        return notes.flatMap { ["\($0) major", "\($0) minor"] }
    }()

    /// Folders from the root down to `id`.
    public static func folderPath(_ folders: [Folder], id: String?) -> [Folder] {
        let byId = Dictionary(folders.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        var path: [Folder] = []
        var cur = id
        var seen = Set<String>()
        while let c = cur, let f = byId[c], !seen.contains(c) {
            seen.insert(c)
            path.insert(f, at: 0)
            cur = f.parentId
        }
        return path
    }

    /// True when moving folder `id` under `newParent` would create a cycle.
    public static func wouldCycle(_ folders: [Folder], id: String, newParent: String?) -> Bool {
        guard let p = newParent else { return false }
        return p == id || folderPath(folders, id: p).contains { $0.id == id }
    }
}

public enum SortKey: String, Codable, Sendable, CaseIterable {
    case manual, title, created, updated, duration, bpm, key, artist, releaseDate

    public var label: String {
        switch self {
        case .manual: "Manual"
        case .title: "Title"
        case .created: "Date added"
        case .updated: "Recently changed"
        case .duration: "Duration"
        case .bpm: "Tempo"
        case .key: "Key"
        case .artist: "Artist"
        case .releaseDate: "Release date"
        }
    }
}

/// The fields a sort can look at, for projects, tracks and collections alike.
public struct SortFields: Sendable {
    public var title: String
    public var artist = ""
    public var position: Double = 0
    public var createdAt: Double = 0
    public var updatedAt: Double = 0
    public var duration: Double = 0
    public var bpm: Double = 0
    public var key = ""
    public var releaseDate: Double = 0

    public init(title: String) { self.title = title }
}

public enum Sorting {
    public static func sorted<T>(_ items: [T], by key: SortKey, ascending: Bool, fields: (T) -> SortFields) -> [T] {
        let keyed = items.map { ($0, fields($0)) }
        return keyed.sorted { a, b in
            let r = compare(a.1, b.1, key)
            if r == .orderedSame { return a.1.title.localizedStandardCompare(b.1.title) == .orderedAscending }
            if key == .manual { return r == .orderedAscending }
            return ascending ? r == .orderedAscending : r == .orderedDescending
        }.map(\.0)
    }

    static func compare(_ a: SortFields, _ b: SortFields, _ key: SortKey) -> ComparisonResult {
        func num(_ x: Double, _ y: Double) -> ComparisonResult { x < y ? .orderedAscending : x > y ? .orderedDescending : .orderedSame }
        switch key {
        case .manual: return num(a.position, b.position)
        case .title: return a.title.localizedStandardCompare(b.title)
        case .artist: return a.artist.localizedStandardCompare(b.artist)
        case .created: return num(a.createdAt, b.createdAt)
        case .updated: return num(a.updatedAt, b.updatedAt)
        case .duration: return num(a.duration, b.duration)
        case .bpm: return num(a.bpm, b.bpm)
        case .key: return a.key.localizedStandardCompare(b.key)
        case .releaseDate: return num(a.releaseDate, b.releaseDate)
        }
    }
}

/// Project capabilities by role (packages/core/src/permissions.ts).
public enum Capability: Sendable {
    case view, download, comment, edit, upload, share, manageMembers, delete
}

public extension Role {
    func can(_ cap: Capability) -> Bool {
        switch self {
        case .owner: true
        case .editor: cap != .manageMembers && cap != .delete
        case .commenter: cap == .view || cap == .download || cap == .comment
        case .viewer: cap == .view
        }
    }

    var label: String {
        switch self {
        case .owner: "Owner"
        case .editor: "Editor"
        case .commenter: "Commenter"
        case .viewer: "Listener"
        }
    }

    var summary: String {
        switch self {
        case .owner: "Full control, including deleting the project."
        case .editor: "Upload versions, edit details and create share links."
        case .commenter: "Listen, download and leave timestamped notes."
        case .viewer: "Listen only."
        }
    }
}
