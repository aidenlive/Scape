import Foundation

// The Scape domain model, mirroring packages/core/src/models.ts.
// Ids are UUID strings, timestamps are epoch milliseconds, `deletedAt` is a
// tombstone and `rev` is the server revision used for sync.

public typealias Millis = Double

public extension Millis {
    static var now: Millis { (Date().timeIntervalSince1970 * 1000).rounded() }
    var date: Date { Date(timeIntervalSince1970: self / 1000) }
}

/// Fields every synced record has.
public protocol SyncRecord: Codable, Sendable, Identifiable, Hashable where ID == String {
    static var table: SyncTable { get }
    var id: String { get }
    var createdAt: Millis { get }
    var updatedAt: Millis { get }
    var deletedAt: Millis? { get }
    var rev: Double { get }
}

public extension SyncRecord {
    var isDeleted: Bool { deletedAt != nil }
}

public enum SyncTable: String, Codable, Sendable, CaseIterable {
    case folders, projects, tracks, versions, collections, collectionItems, comments, members, shareLinks, stemJobs, stems

    /// Tables a client may write through /api/sync/push.
    public var clientWritable: Bool {
        switch self {
        case .folders, .projects, .tracks, .versions, .collections, .collectionItems, .comments: true
        default: false
        }
    }
}

public struct User: Codable, Sendable, Hashable, Identifiable {
    public var id: String
    public var email: String
    public var name: String
    public var avatarBlobId: String?
    public var isAdmin: Bool
    public var createdAt: Millis
}

public struct PublicUser: Codable, Sendable, Hashable, Identifiable {
    public var id: String
    public var name: String
    public var avatarBlobId: String?
}

public struct Folder: SyncRecord {
    public static let table = SyncTable.folders
    public var id: String
    public var createdAt: Millis
    public var updatedAt: Millis
    public var deletedAt: Millis?
    public var rev: Double
    public var ownerId: String
    public var parentId: String?
    public var name: String
    public var position: Double
}

public struct Project: SyncRecord {
    public static let table = SyncTable.projects
    public var id: String
    public var createdAt: Millis
    public var updatedAt: Millis
    public var deletedAt: Millis?
    public var rev: Double
    public var ownerId: String
    public var folderId: String?
    public var title: String
    public var artist: String
    public var description: String
    public var artworkBlobId: String?
    /// Cover colour token name (`cover-1` … `cover-11`), used when there is no artwork.
    public var color: String
    public var releaseDate: Millis?
    public var pinned: Bool
    public var position: Double
}

public struct Track: SyncRecord {
    public static let table = SyncTable.tracks
    public var id: String
    public var createdAt: Millis
    public var updatedAt: Millis
    public var deletedAt: Millis?
    public var rev: Double
    public var projectId: String
    public var ownerId: String
    public var title: String
    public var position: Double
    public var bpm: Double?
    public var musicalKey: String?
    public var tags: [String]
    /// Long-form notes or lyrics.
    public var notes: String
    public var currentVersionId: String?
    public var starred: Bool
    public var artworkBlobId: String?
}

public enum VersionSource: String, Codable, Sendable {
    case upload, recording, mixdown, edit, stem
}

public struct AudioInfo: Codable, Sendable, Hashable {
    public var codec: String?
    public var container: String?
    public var sampleRate: Double?
    public var channels: Double?
    public var bitDepth: Double?
    public var bitrate: Double?
    /// Seconds.
    public var duration: Double
    public var lossless: Bool

    public init(codec: String?, container: String?, sampleRate: Double?, channels: Double?, bitDepth: Double?, bitrate: Double?, duration: Double, lossless: Bool) {
        self.codec = codec
        self.container = container
        self.sampleRate = sampleRate
        self.channels = channels
        self.bitDepth = bitDepth
        self.bitrate = bitrate
        self.duration = duration
        self.lossless = lossless
    }
}

public struct Version: SyncRecord {
    public static let table = SyncTable.versions
    public var id: String
    public var createdAt: Millis
    public var updatedAt: Millis
    public var deletedAt: Millis?
    public var rev: Double
    public var trackId: String
    public var ownerId: String
    public var label: String
    public var blobId: String?
    public var filename: String
    public var mime: String
    public var size: Double
    public var audio: AudioInfo
    /// [min, max] pairs in -1…1; see Peaks.
    public var peaks: [Double]
    public var trimStart: Double
    public var trimEnd: Double?
    public var notes: String
    public var source: VersionSource
    public var parentVersionId: String?

    public init(id: String, createdAt: Millis, updatedAt: Millis, deletedAt: Millis?, rev: Double, trackId: String, ownerId: String,
                label: String, blobId: String?, filename: String, mime: String, size: Double, audio: AudioInfo, peaks: [Double],
                trimStart: Double, trimEnd: Double?, notes: String, source: VersionSource, parentVersionId: String?) {
        self.id = id
        self.createdAt = createdAt
        self.updatedAt = updatedAt
        self.deletedAt = deletedAt
        self.rev = rev
        self.trackId = trackId
        self.ownerId = ownerId
        self.label = label
        self.blobId = blobId
        self.filename = filename
        self.mime = mime
        self.size = size
        self.audio = audio
        self.peaks = peaks
        self.trimStart = trimStart
        self.trimEnd = trimEnd
        self.notes = notes
        self.source = source
        self.parentVersionId = parentVersionId
    }

    public var duration: Double { audio.duration }
    /// Playable span after the non-destructive trim.
    public var playableRange: ClosedRange<Double> {
        let end = min(trimEnd ?? duration, duration)
        let start = min(max(0, trimStart), max(0, end))
        return start...max(start, end)
    }
}

public enum CollectionKind: String, Codable, Sendable { case collection, playlist }

public struct CollectionRecord: SyncRecord {
    public static let table = SyncTable.collections
    public var id: String
    public var createdAt: Millis
    public var updatedAt: Millis
    public var deletedAt: Millis?
    public var rev: Double
    public var ownerId: String
    public var kind: CollectionKind
    public var title: String
    public var description: String
    public var artworkBlobId: String?
    public var color: String
    public var position: Double
}

public struct CollectionItem: SyncRecord {
    public static let table = SyncTable.collectionItems
    public var id: String
    public var createdAt: Millis
    public var updatedAt: Millis
    public var deletedAt: Millis?
    public var rev: Double
    public var collectionId: String
    public var trackId: String
    /// Pinned version, or nil to follow the track's current version.
    public var versionId: String?
    public var position: Double
}

public struct Comment: SyncRecord {
    public static let table = SyncTable.comments
    public var id: String
    public var createdAt: Millis
    public var updatedAt: Millis
    public var deletedAt: Millis?
    public var rev: Double
    public var trackId: String
    public var versionId: String?
    public var authorId: String?
    public var authorName: String
    public var body: String
    /// Seconds the note is anchored to; nil for a general note.
    public var at: Double?
    public var atEnd: Double?
    public var resolved: Bool
    public var shareLinkId: String?
}

public enum Role: String, Codable, Sendable, CaseIterable, Comparable {
    case viewer, commenter, editor, owner

    var rank: Int { switch self { case .viewer: 0; case .commenter: 1; case .editor: 2; case .owner: 3 } }
    public static func < (a: Role, b: Role) -> Bool { a.rank < b.rank }
}

public struct Member: SyncRecord {
    public static let table = SyncTable.members
    public var id: String
    public var createdAt: Millis
    public var updatedAt: Millis
    public var deletedAt: Millis?
    public var rev: Double
    public var projectId: String
    public var userId: String?
    public var email: String
    public var role: Role
    public var status: String // "pending" | "active"
    public var invitedBy: String

    public var isActive: Bool { status == "active" }
}

public enum ShareTargetType: String, Codable, Sendable { case project, track, collection }

public struct SharedLink: SyncRecord {
    public static let table = SyncTable.shareLinks
    public var id: String
    public var createdAt: Millis
    public var updatedAt: Millis
    public var deletedAt: Millis?
    public var rev: Double
    public var ownerId: String
    public var token: String
    public var targetType: ShareTargetType
    public var targetId: String
    public var title: String
    public var allowDownload: Bool
    public var allowComments: Bool
    public var showVersions: Bool
    public var showNotes: Bool
    public var hasPassword: Bool
    public var expiresAt: Millis?
    public var maxPlays: Double?
    public var playCount: Double
    public var revoked: Bool
    public var requireName: Bool

    public var isLive: Bool {
        !revoked && deletedAt == nil && (expiresAt.map { $0 > .now } ?? true) && (maxPlays.map { playCount < $0 } ?? true)
    }
}

public enum StemModel: String, Codable, Sendable, CaseIterable {
    case htdemucs, htdemucs_ft, htdemucs_6s, mdx_extra

    public var label: String {
        switch self {
        case .htdemucs: "Standard · 4 stems"
        case .htdemucs_ft: "Fine-tuned · 4 stems, slower"
        case .htdemucs_6s: "6 stems · adds guitar and piano"
        case .mdx_extra: "MDX extra · 4 stems"
        }
    }
}

public enum StemJobStatus: String, Codable, Sendable { case queued, running, done, failed, canceled }

public struct StemJob: SyncRecord {
    public static let table = SyncTable.stemJobs
    public var id: String
    public var createdAt: Millis
    public var updatedAt: Millis
    public var deletedAt: Millis?
    public var rev: Double
    public var versionId: String
    public var ownerId: String
    public var model: StemModel
    public var twoStems: String?
    public var status: StemJobStatus
    public var progress: Double
    public var error: String?
}

public struct Stem: SyncRecord {
    public static let table = SyncTable.stems
    public var id: String
    public var createdAt: Millis
    public var updatedAt: Millis
    public var deletedAt: Millis?
    public var rev: Double
    public var jobId: String
    public var versionId: String
    public var ownerId: String
    public var name: String
    public var blobId: String
    public var size: Double
    public var duration: Double
    public var peaks: [Double]
}

public struct AppNotification: Codable, Sendable, Hashable, Identifiable {
    public var id: String
    public var userId: String
    public var kind: String
    public var title: String
    public var body: String
    /// In-app route, e.g. /track/<id>.
    public var href: String?
    public var data: JSONObject?
    public var readAt: Millis?
    public var createdAt: Millis
}

/// Values a record must have, merged under whatever the server or an older
/// local copy provides, so a missing optional field never drops a record.
enum RecordDefaults {
    static func base() -> JSONObject {
        ["createdAt": 0, "updatedAt": 0, "deletedAt": nil, "rev": 0]
    }

    static func defaults(for table: SyncTable) -> JSONObject {
        var d = base()
        let extra: JSONObject
        switch table {
        case .folders: extra = ["ownerId": "", "parentId": nil, "name": "Folder", "position": 0]
        case .projects: extra = ["ownerId": "", "folderId": nil, "title": "Untitled", "artist": "", "description": "", "artworkBlobId": nil, "color": "cover-1", "releaseDate": nil, "pinned": false, "position": 0]
        case .tracks: extra = ["projectId": "", "ownerId": "", "title": "Untitled", "position": 0, "bpm": nil, "musicalKey": nil, "tags": [], "notes": "", "currentVersionId": nil, "starred": false, "artworkBlobId": nil]
        case .versions: extra = ["trackId": "", "ownerId": "", "label": "v1", "blobId": nil, "filename": "", "mime": "", "size": 0, "audio": ["duration": 0, "lossless": false], "peaks": [], "trimStart": 0, "trimEnd": nil, "notes": "", "source": "upload", "parentVersionId": nil]
        case .collections: extra = ["ownerId": "", "kind": "collection", "title": "Untitled", "description": "", "artworkBlobId": nil, "color": "cover-1", "position": 0]
        case .collectionItems: extra = ["collectionId": "", "trackId": "", "versionId": nil, "position": 0]
        case .comments: extra = ["trackId": "", "versionId": nil, "authorId": nil, "authorName": "", "body": "", "at": nil, "atEnd": nil, "resolved": false, "shareLinkId": nil]
        case .members: extra = ["projectId": "", "userId": nil, "email": "", "role": "viewer", "status": "pending", "invitedBy": ""]
        case .shareLinks: extra = ["ownerId": "", "token": "", "targetType": "project", "targetId": "", "title": "", "allowDownload": false, "allowComments": true, "showVersions": false, "showNotes": false, "hasPassword": false, "expiresAt": nil, "maxPlays": nil, "playCount": 0, "revoked": false, "requireName": false]
        case .stemJobs: extra = ["versionId": "", "ownerId": "", "model": "htdemucs", "twoStems": nil, "status": "queued", "progress": 0, "error": nil]
        case .stems: extra = ["jobId": "", "versionId": "", "ownerId": "", "name": "", "blobId": "", "size": 0, "duration": 0, "peaks": []]
        }
        d.merge(extra) { _, b in b }
        return d
    }

    /// Fills missing keys (one level deep, plus `audio`) from the table's defaults.
    static func complete(_ record: JSONObject, table: SyncTable) -> JSONObject {
        var out = defaults(for: table)
        for (k, v) in record {
            if k == "audio", case .object(var a) = v {
                if a["duration"] == nil || a["duration"]?.isNull == true { a["duration"] = 0 }
                if a["lossless"] == nil || a["lossless"]?.isNull == true { a["lossless"] = false }
                out[k] = .object(a)
            } else if !(v.isNull && !(out[k]?.isNull ?? true) && k != "deletedAt") {
                out[k] = v
            }
        }
        return out
    }
}
