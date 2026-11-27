import Foundation
import Observation
import ScapeKit

/// Everything the account can see, as typed records, observed by the UI.
/// Fed by the sync engine; never written to directly by views (see `Mutations`).
@Observable
@MainActor
final class Library {
    private(set) var folders: [String: Folder] = [:]
    private(set) var projects: [String: Project] = [:]
    private(set) var tracks: [String: Track] = [:]
    private(set) var versions: [String: Version] = [:]
    private(set) var collections: [String: CollectionRecord] = [:]
    private(set) var collectionItems: [String: CollectionItem] = [:]
    private(set) var comments: [String: Comment] = [:]
    private(set) var members: [String: Member] = [:]
    private(set) var shareLinks: [String: SharedLink] = [:]
    private(set) var stemJobs: [String: StemJob] = [:]
    private(set) var stems: [String: Stem] = [:]
    private(set) var users: [String: PublicUser] = [:]
    /// Live progress for running stem jobs (from the event stream).
    var stemProgress: [String: Double] = [:]
    /// Server play counts per track.
    var playCounts: [String: Int] = [:]

    var me: User?

    func apply(_ batch: RecordBatch) {
        for r in batch.folders { folders[r.id] = r }
        for r in batch.projects { projects[r.id] = r }
        for r in batch.tracks { tracks[r.id] = r }
        for r in batch.versions { versions[r.id] = r }
        for r in batch.collections { collections[r.id] = r }
        for r in batch.collectionItems { collectionItems[r.id] = r }
        for r in batch.comments { comments[r.id] = r }
        for r in batch.members { members[r.id] = r }
        for r in batch.shareLinks { shareLinks[r.id] = r }
        for r in batch.stemJobs { stemJobs[r.id] = r }
        for r in batch.stems { stems[r.id] = r }
        for (table, ids) in batch.removed {
            for id in ids {
                switch table {
                case .folders: folders[id] = nil
                case .projects: projects[id] = nil
                case .tracks: tracks[id] = nil
                case .versions: versions[id] = nil
                case .collections: collections[id] = nil
                case .collectionItems: collectionItems[id] = nil
                case .comments: comments[id] = nil
                case .members: members[id] = nil
                case .shareLinks: shareLinks[id] = nil
                case .stemJobs: stemJobs[id] = nil
                case .stems: stems[id] = nil
                }
            }
        }
    }

    func setUsers(_ list: [PublicUser]) {
        for u in list { users[u.id] = u }
    }

    func reset() {
        folders = [:]; projects = [:]; tracks = [:]; versions = [:]; collections = [:]; collectionItems = [:]
        comments = [:]; members = [:]; shareLinks = [:]; stemJobs = [:]; stems = [:]; users = [:]
        stemProgress = [:]; playCounts = [:]; me = nil
    }

    // MARK: Projects

    var liveProjects: [Project] { projects.values.filter { !$0.isDeleted } }

    /// Projects this account owns or is an active member of.
    var myProjects: [Project] { liveProjects.filter { $0.ownerId == me?.id } }

    /// Projects others shared with this account.
    var sharedProjects: [Project] { liveProjects.filter { $0.ownerId != me?.id } }

    func role(in projectID: String) -> Role? {
        guard let p = projects[projectID], let me else { return nil }
        if p.ownerId == me.id { return .owner }
        return members.values.first { $0.projectId == projectID && $0.userId == me.id && $0.isActive && !$0.isDeleted }?.role
    }

    func can(_ cap: Capability, project projectID: String) -> Bool {
        role(in: projectID)?.can(cap) ?? false
    }

    func tracks(in projectID: String) -> [Track] {
        tracks.values.filter { $0.projectId == projectID && !$0.isDeleted }.sorted { $0.position < $1.position }
    }

    func projectDuration(_ projectID: String) -> Double {
        tracks(in: projectID).reduce(0) { $0 + (currentVersion(of: $1)?.duration ?? 0) }
    }

    func members(of projectID: String) -> [Member] {
        members.values.filter { $0.projectId == projectID && !$0.isDeleted }.sorted { $0.createdAt < $1.createdAt }
    }

    func folderChildren(_ parentID: String?) -> [Folder] {
        folders.values.filter { $0.parentId == parentID && !$0.isDeleted && $0.ownerId == me?.id }
            .sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
    }

    // MARK: Tracks and versions

    func versions(of trackID: String) -> [Version] {
        versions.values.filter { $0.trackId == trackID && !$0.isDeleted }.sorted { $0.createdAt < $1.createdAt }
    }

    func currentVersion(of track: Track) -> Version? {
        if let id = track.currentVersionId, let v = versions[id], !v.isDeleted { return v }
        return versions(of: track.id).last
    }

    func artworkBlob(for track: Track) -> String? {
        track.artworkBlobId ?? projects[track.projectId]?.artworkBlobId
    }

    func coverName(for track: Track) -> String {
        projects[track.projectId]?.color ?? LibraryRules.defaultCover
    }

    func comments(on trackID: String) -> [Comment] {
        comments.values.filter { $0.trackId == trackID && !$0.isDeleted }
            .sorted { ($0.at ?? .infinity, $0.createdAt) < ($1.at ?? .infinity, $1.createdAt) }
    }

    func openNoteCount(_ trackID: String) -> Int {
        comments.values.reduce(0) { $0 + ($1.trackId == trackID && !$1.isDeleted && !$1.resolved ? 1 : 0) }
    }

    func stems(of versionID: String) -> [Stem] {
        let order = ["vocals", "drums", "bass", "guitar", "piano", "other", "no_vocals"]
        return stems.values.filter { $0.versionId == versionID && !$0.isDeleted }
            .sorted { (order.firstIndex(of: $0.name) ?? 99) < (order.firstIndex(of: $1.name) ?? 99) }
    }

    func stemJobs(of versionID: String) -> [StemJob] {
        stemJobs.values.filter { $0.versionId == versionID && !$0.isDeleted }.sorted { $0.createdAt < $1.createdAt }
    }

    /// Recently changed tracks across the library.
    func latestTracks(limit: Int = 12) -> [Track] {
        Array(tracks.values.filter { !$0.isDeleted && projects[$0.projectId].map { !$0.isDeleted } == true }
            .sorted { $0.updatedAt > $1.updatedAt }.prefix(limit))
    }

    var starredTracks: [Track] {
        tracks.values.filter { $0.starred && !$0.isDeleted }.sorted { $0.updatedAt > $1.updatedAt }
    }

    // MARK: Collections

    func liveCollections(_ kind: CollectionKind) -> [CollectionRecord] {
        collections.values.filter { $0.kind == kind && !$0.isDeleted }.sorted { $0.position < $1.position }
    }

    func items(in collectionID: String) -> [CollectionItem] {
        collectionItems.values.filter { $0.collectionId == collectionID && !$0.isDeleted && tracks[$0.trackId].map { !$0.isDeleted } == true }
            .sorted { $0.position < $1.position }
    }

    // MARK: Sharing

    func shareLinks(for type: ShareTargetType, id: String) -> [SharedLink] {
        shareLinks.values.filter { $0.targetType == type && $0.targetId == id && !$0.isDeleted }.sorted { $0.createdAt > $1.createdAt }
    }

    var allShareLinks: [SharedLink] {
        shareLinks.values.filter { !$0.isDeleted && $0.ownerId == me?.id }.sorted { $0.createdAt > $1.createdAt }
    }

    func title(of link: SharedLink) -> String {
        if !link.title.isEmpty { return link.title }
        switch link.targetType {
        case .project: return projects[link.targetId]?.title ?? "Project"
        case .track: return tracks[link.targetId]?.title ?? "Track"
        case .collection: return collections[link.targetId]?.title ?? "Collection"
        }
    }

    // MARK: Trash

    struct TrashItem: Identifiable, Hashable {
        let table: SyncTable
        let id: String
        let title: String
        let detail: String
        let deletedAt: Millis
    }

    var trash: [TrashItem] {
        var out: [TrashItem] = []
        for p in projects.values where p.isDeleted && p.ownerId == me?.id {
            out.append(.init(table: .projects, id: p.id, title: p.title, detail: "Project", deletedAt: p.deletedAt ?? 0))
        }
        for t in tracks.values where t.isDeleted && projects[t.projectId].map({ !$0.isDeleted }) == true {
            out.append(.init(table: .tracks, id: t.id, title: t.title, detail: "Track in \(projects[t.projectId]?.title ?? "a project")", deletedAt: t.deletedAt ?? 0))
        }
        for v in versions.values where v.isDeleted && tracks[v.trackId].map({ !$0.isDeleted }) == true {
            out.append(.init(table: .versions, id: v.id, title: "\(v.label) · \(tracks[v.trackId]?.title ?? "")", detail: "Version", deletedAt: v.deletedAt ?? 0))
        }
        for c in collections.values where c.isDeleted && c.ownerId == me?.id {
            out.append(.init(table: .collections, id: c.id, title: c.title, detail: c.kind == .playlist ? "Playlist" : "Collection", deletedAt: c.deletedAt ?? 0))
        }
        for f in folders.values where f.isDeleted && f.ownerId == me?.id {
            out.append(.init(table: .folders, id: f.id, title: f.name, detail: "Folder", deletedAt: f.deletedAt ?? 0))
        }
        return out.sorted { $0.deletedAt > $1.deletedAt }
    }

    // MARK: People

    func name(ofUser id: String?) -> String {
        guard let id else { return "Someone" }
        if id == me?.id { return "You" }
        return users[id]?.name ?? "Someone"
    }

    // MARK: Search

    struct SearchResults {
        var projects: [Project] = []
        var tracks: [Track] = []
        var collections: [CollectionRecord] = []
        var isEmpty: Bool { projects.isEmpty && tracks.isEmpty && collections.isEmpty }
    }

    func search(_ query: String) -> SearchResults {
        guard !query.trimmingCharacters(in: .whitespaces).isEmpty else { return SearchResults() }
        func ranked<T>(_ items: [T], _ text: (T) -> String) -> [T] {
            items.compactMap { item in LibraryRules.fuzzyScore(query, text(item)).map { (item, $0) } }
                .sorted { $0.1 > $1.1 }.prefix(25).map(\.0)
        }
        var r = SearchResults()
        r.projects = ranked(liveProjects) { "\($0.title) \($0.artist)" }
        r.tracks = ranked(tracks.values.filter { !$0.isDeleted }) { t in
            "\(t.title) \(self.projects[t.projectId]?.title ?? "") \(t.musicalKey ?? "") \(t.tags.joined(separator: " "))"
        }
        r.collections = ranked(collections.values.filter { !$0.isDeleted }) { $0.title }
        return r
    }
}
