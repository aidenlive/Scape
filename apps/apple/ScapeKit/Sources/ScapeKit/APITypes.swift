import Foundation

// Request and response shapes of the HTTP API (packages/core/src/api.ts and
// schemas.ts). The contract is api/openapi.yaml.

public struct ServerInfo: Codable, Sendable, Hashable {
    public struct Features: Codable, Sendable, Hashable {
        public var ffmpeg: Bool
        public var stems: Bool
        public var stemModels: [String]
        public var maxUploadBytes: Double
    }
    public var name: String
    public var version: String
    public var apiVersion: Int
    public var registration: String // open | invite | closed
    public var features: Features
    public var needsSetup: Bool
}

public struct AuthResponse: Codable, Sendable {
    public var token: String
    public var user: User
}

public struct MeResponse: Codable, Sendable {
    public var user: User
    public var settings: JSONObject
}

public struct SessionInfo: Codable, Sendable, Hashable, Identifiable {
    public var id: String
    public var device: String
    public var createdAt: Millis
    public var lastSeenAt: Millis
    public var current: Bool
}

public struct Usage: Codable, Sendable {
    public var bytes: Double
    public var counts: [String: Double]
}

public struct AdminUser: Codable, Sendable, Hashable, Identifiable {
    public var id: String
    public var email: String
    public var name: String
    public var isAdmin: Bool
    public var createdAt: Millis
    public var bytes: Double?
}

public struct InviteCode: Codable, Sendable, Hashable, Identifiable {
    public var code: String
    public var createdAt: Millis?
    public var expiresAt: Millis?
    public var usedBy: String?
    public var id: String { code }
}

public struct UploadResponse: Codable, Sendable {
    public var blobId: String
    public var size: Double
    public var sha256: String
    public var mime: String
    public var audio: AudioInfo?
    public var peaks: [Double]?
    /// Cover art found inside the audio file.
    public var artworkBlobId: String?
}

public struct UploadSession: Codable, Sendable {
    public var uploadId: String
    public var blobId: String
    public var chunkSize: Int?
    public var received: Int
}

public struct StreamURLResponse: Codable, Sendable {
    public var url: String
    public var expiresAt: Millis
    public var rendition: String
}

public struct DownloadURLResponse: Codable, Sendable {
    public var url: String
    public var filename: String
}

public struct URLEnvelope: Codable, Sendable {
    public var url: String
}

public enum StreamQuality: String, Codable, Sendable {
    /// Original when Apple can decode it, otherwise the lossless FLAC rendition.
    case lossless
    /// AAC 256 kbps (`.m4a`): for cellular and constrained networks.
    case aac
    case original
}

public struct ShareCreateRequest: Codable, Sendable {
    public var targetType: ShareTargetType
    public var targetId: String
    public var title: String?
    public var allowDownload: Bool?
    public var allowComments: Bool?
    public var showVersions: Bool?
    public var showNotes: Bool?
    public var password: String?
    public var expiresAt: Millis?
    public var maxPlays: Double?
    public var requireName: Bool?

    public init(targetType: ShareTargetType, targetId: String, title: String? = nil, allowDownload: Bool? = nil, allowComments: Bool? = nil, showVersions: Bool? = nil, showNotes: Bool? = nil, password: String? = nil, expiresAt: Millis? = nil, maxPlays: Double? = nil, requireName: Bool? = nil) {
        self.targetType = targetType
        self.targetId = targetId
        self.title = title
        self.allowDownload = allowDownload
        self.allowComments = allowComments
        self.showVersions = showVersions
        self.showNotes = showNotes
        self.password = password
        self.expiresAt = expiresAt
        self.maxPlays = maxPlays
        self.requireName = requireName
    }
}

public struct ShareLinkEnvelope: Codable, Sendable { public var link: SharedLink }

public struct PublicVersion: Codable, Sendable, Hashable, Identifiable {
    public var id: String
    public var label: String
    public var duration: Double
    public var peaks: [Double]
    public var audio: AudioInfo
    public var createdAt: Millis
    public var trimStart: Double
    public var trimEnd: Double?
    public var filename: String
    public var size: Double
}

public struct PublicTrack: Codable, Sendable, Hashable, Identifiable {
    public var id: String
    public var title: String
    public var bpm: Double?
    public var musicalKey: String?
    public var artworkBlobId: String?
    public var currentVersionId: String?
    public var versions: [PublicVersion]

    public var currentVersion: PublicVersion? {
        versions.first { $0.id == currentVersionId } ?? versions.last
    }
}

public struct ShareView: Codable, Sendable {
    public struct Link: Codable, Sendable {
        public var title: String
        public var targetType: ShareTargetType
        public var allowDownload: Bool
        public var allowComments: Bool
        public var showVersions: Bool
        public var showNotes: Bool
        public var requireName: Bool
        public var expiresAt: Millis?
    }
    public var link: Link
    public var owner: PublicUser
    public var title: String
    public var artist: String
    public var description: String
    public var artworkBlobId: String?
    public var color: String
    public var tracks: [PublicTrack]
    public var comments: [Comment]
}

public struct ShareLocked: Codable, Sendable {
    public var locked: Bool
    public var title: String
    public var owner: PublicUser
}

public struct AnalyticsSummary: Codable, Sendable {
    public struct Day: Codable, Sendable, Hashable { public var day: String; public var plays: Double }
    public struct ByTrack: Codable, Sendable, Hashable { public var trackId: String; public var title: String; public var plays: Double; public var listeners: Double; public var avgPercent: Double }
    public struct ByLink: Codable, Sendable, Hashable { public var linkId: String; public var title: String; public var plays: Double; public var listeners: Double; public var opens: Double }
    public struct Recent: Codable, Sendable, Hashable { public var trackId: String; public var title: String; public var listenerName: String?; public var via: String?; public var seconds: Double; public var completed: Bool; public var at: Millis }
    public var totalPlays: Double
    public var uniqueListeners: Double
    public var totalSeconds: Double
    public var completionRate: Double
    public var downloads: Double
    public var byDay: [Day]
    public var byTrack: [ByTrack]
    public var byLink: [ByLink]
    public var recent: [Recent]
}

public struct MemberEnvelope: Codable, Sendable {
    public var member: Member
    public var registered: Bool?
}

public struct PendingInvite: Codable, Sendable, Hashable, Identifiable {
    public struct ProjectSummary: Codable, Sendable, Hashable { public var id: String; public var title: String; public var artist: String; public var color: String }
    public var member: Member
    public var project: ProjectSummary
    public var inviterName: String
    public var trackCount: Double
    public var id: String { member.id }
}

public struct NotificationList: Codable, Sendable {
    public var items: [AppNotification]
    public var unread: Int
}

public struct StemJobEnvelope: Codable, Sendable { public var job: StemJob }

public struct SyncOp: Codable, Sendable, Hashable {
    public var opId: String
    public var table: SyncTable
    public var record: JSONObject
    public var at: Millis

    public init(opId: String = UUID().uuidString.lowercased(), table: SyncTable, record: JSONObject, at: Millis = .now) {
        self.opId = opId
        self.table = table
        self.record = record
        self.at = at
    }
}

public struct SyncPushResult: Codable, Sendable {
    public struct Rejected: Codable, Sendable { public var opId: String; public var reason: String }
    public var applied: [String]
    public var rejected: [Rejected]
    public var rev: Double
}

public struct SyncPullResult: Codable, Sendable {
    public var rev: Double
    public var more: Bool
    public var changes: [String: [JSONObject]]
    public var users: [PublicUser]
}

public struct SyncIDs: Codable, Sendable {
    public var rev: Double
    public var ids: [String: [String]]
}

public struct APIErrorBody: Codable, Sendable {
    public var error: String
    public var message: String
}
