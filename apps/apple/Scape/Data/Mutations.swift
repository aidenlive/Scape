import Foundation
import ScapeKit

/// Every change the app makes to the library, as sync ops (offline-first).
/// Shapes match packages/core/src/library.ts so records look the same as the web's.
extension AppModel {
    private var userID: String { library.me?.id ?? "" }
    private func newID() -> String { UUID().uuidString.lowercased() }

    // MARK: Projects

    @discardableResult
    func createProject(title: String, folderID: String? = nil) async -> String {
        let id = newID()
        let now = Millis.now
        await writeNow(.projects, [
            "id": .string(id), "ownerId": .string(userID), "folderId": folderID.map(JSONValue.string) ?? .null,
            "title": .string(title), "artist": "", "description": "", "artworkBlobId": nil,
            "color": .string(LibraryRules.pickColor(seed: id)), "releaseDate": nil, "pinned": false,
            "position": .number(now), "createdAt": .number(now), "deletedAt": nil, "rev": 0,
        ])
        return id
    }

    func updateProject(_ id: String, _ fields: JSONObject) {
        var patch = fields
        patch["id"] = .string(id)
        write(.projects, patch)
    }

    func trash(_ table: SyncTable, _ id: String) {
        write(table, ["id": .string(id), "deletedAt": .number(.now)])
    }

    func restore(_ table: SyncTable, _ id: String) {
        write(table, ["id": .string(id), "deletedAt": nil])
    }

    /// Permanently deletes a trashed record and its audio.
    func purge(_ table: SyncTable, _ id: String) async throws {
        struct Body: Encodable, Sendable { var table: String; var id: String }
        try await api.perform("POST", "/api/trash/purge", Body(table: table.rawValue, id: id))
        await removeLocally(table, ids: [id])
    }

    func emptyTrash() async throws {
        struct Purged: Decodable, Sendable { var purged: Int }
        let _: Purged = try await api.post("/api/trash/empty", JSONValue.object([:]))
        for item in library.trash { await removeLocally(item.table, ids: [item.id]) }
    }

    // MARK: Tracks

    @discardableResult
    func createTrack(projectID: String, title: String) async -> String {
        let id = newID()
        let now = Millis.now
        await writeNow(.tracks, [
            "id": .string(id), "projectId": .string(projectID), "ownerId": .string(userID), "title": .string(title),
            "position": .number(now), "bpm": nil, "musicalKey": nil, "tags": [], "notes": "", "currentVersionId": nil,
            "starred": false, "artworkBlobId": nil, "createdAt": .number(now), "deletedAt": nil, "rev": 0,
        ])
        return id
    }

    func updateTrack(_ id: String, _ fields: JSONObject) {
        var patch = fields
        patch["id"] = .string(id)
        write(.tracks, patch)
    }

    func toggleStar(_ track: Track) {
        updateTrack(track.id, ["starred": .bool(!track.starred)])
    }

    /// Writes new positions after a drag in a list.
    func reorder(_ table: SyncTable, ids: [String]) {
        let base = Millis.now
        for (i, id) in ids.enumerated() {
            write(table, ["id": .string(id), "position": .number(base + Double(i))])
        }
    }

    // MARK: Versions

    func setCurrentVersion(_ version: Version) {
        updateTrack(version.trackId, ["currentVersionId": .string(version.id)])
    }

    func updateVersion(_ id: String, _ fields: JSONObject) {
        var patch = fields
        patch["id"] = .string(id)
        write(.versions, patch)
    }

    /// Adds a version record for audio that is uploaded (or still uploading).
    func createVersion(_ v: Version) async {
        guard var obj = try? JSONCoding.value(v).objectValue else { return }
        obj["rev"] = 0
        await writeNow(.versions, obj)
    }

    // MARK: Notes

    func addComment(trackID: String, versionID: String?, body: String, at: Double?, atEnd: Double? = nil) {
        let now = Millis.now
        write(.comments, [
            "id": .string(newID()), "trackId": .string(trackID), "versionId": versionID.map(JSONValue.string) ?? .null,
            "authorId": .string(userID), "authorName": .string(library.me?.name ?? ""), "body": .string(body),
            "at": at.map(JSONValue.number) ?? .null, "atEnd": atEnd.map(JSONValue.number) ?? .null,
            "resolved": false, "shareLinkId": nil, "createdAt": .number(now), "deletedAt": nil, "rev": 0,
        ])
    }

    func setResolved(_ comment: Comment, _ resolved: Bool) {
        write(.comments, ["id": .string(comment.id), "resolved": .bool(resolved)])
    }

    func editComment(_ comment: Comment, body: String) {
        write(.comments, ["id": .string(comment.id), "body": .string(body)])
    }

    // MARK: Collections and playlists

    @discardableResult
    func createCollection(title: String, kind: CollectionKind) async -> String {
        let id = newID()
        let now = Millis.now
        await writeNow(.collections, [
            "id": .string(id), "ownerId": .string(userID), "kind": .string(kind.rawValue), "title": .string(title),
            "description": "", "artworkBlobId": nil, "color": .string(LibraryRules.pickColor(seed: id)),
            "position": .number(now), "createdAt": .number(now), "deletedAt": nil, "rev": 0,
        ])
        return id
    }

    func updateCollection(_ id: String, _ fields: JSONObject) {
        var patch = fields
        patch["id"] = .string(id)
        write(.collections, patch)
    }

    func add(trackIDs: [String], to collectionID: String) {
        let existing = Set(library.items(in: collectionID).map(\.trackId))
        let base = Millis.now
        for (i, trackID) in trackIDs.enumerated() where !existing.contains(trackID) {
            write(.collectionItems, [
                "id": .string(newID()), "collectionId": .string(collectionID), "trackId": .string(trackID),
                "versionId": nil, "position": .number(base + Double(i)), "createdAt": .number(base), "deletedAt": nil, "rev": 0,
            ])
        }
        show(trackIDs.count == 1 ? "Added to \(library.collections[collectionID]?.title ?? "collection")" : "Added \(trackIDs.count) tracks", tone: .success, systemImage: "checkmark")
    }

    func removeItem(_ item: CollectionItem) {
        trash(.collectionItems, item.id)
    }

    // MARK: Folders

    @discardableResult
    func createFolder(name: String, parentID: String?) async -> String {
        let id = newID()
        let now = Millis.now
        await writeNow(.folders, [
            "id": .string(id), "ownerId": .string(userID), "parentId": parentID.map(JSONValue.string) ?? .null,
            "name": .string(name), "position": .number(now), "createdAt": .number(now), "deletedAt": nil, "rev": 0,
        ])
        return id
    }

    func renameFolder(_ id: String, _ name: String) {
        write(.folders, ["id": .string(id), "name": .string(name)])
    }

    func move(project id: String, toFolder folderID: String?) {
        updateProject(id, ["folderId": folderID.map(JSONValue.string) ?? .null])
    }

    // MARK: Artwork

    /// Uploads image data and sets it as artwork on a project, track or collection.
    func setArtwork(_ data: Data, on table: SyncTable, id: String) async throws {
        let r = try await api.uploadImage(data, filename: "artwork.jpg", mime: "image/jpeg")
        write(table, ["id": .string(id), "artworkBlobId": .string(r.blobId)])
    }
}
