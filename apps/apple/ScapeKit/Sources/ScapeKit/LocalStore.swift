import Foundation

/// Typed records produced by a store change, ready for the UI to merge.
public struct RecordBatch: Sendable {
    public var folders: [Folder] = []
    public var projects: [Project] = []
    public var tracks: [Track] = []
    public var versions: [Version] = []
    public var collections: [CollectionRecord] = []
    public var collectionItems: [CollectionItem] = []
    public var comments: [Comment] = []
    public var members: [Member] = []
    public var shareLinks: [SharedLink] = []
    public var stemJobs: [StemJob] = []
    public var stems: [Stem] = []
    /// Records that no longer exist here at all (purged, or access lost).
    public var removed: [SyncTable: [String]] = [:]

    public init() {}

    public var isEmpty: Bool {
        folders.isEmpty && projects.isEmpty && tracks.isEmpty && versions.isEmpty && collections.isEmpty
            && collectionItems.isEmpty && comments.isEmpty && members.isEmpty && shareLinks.isEmpty
            && stemJobs.isEmpty && stems.isEmpty && removed.isEmpty
    }

    mutating func add(_ object: JSONObject, table: SyncTable) {
        let value = JSONValue.object(RecordDefaults.complete(object, table: table))
        do {
            switch table {
            case .folders: folders.append(try JSONCoding.decode(Folder.self, from: value))
            case .projects: projects.append(try JSONCoding.decode(Project.self, from: value))
            case .tracks: tracks.append(try JSONCoding.decode(Track.self, from: value))
            case .versions: versions.append(try JSONCoding.decode(Version.self, from: value))
            case .collections: collections.append(try JSONCoding.decode(CollectionRecord.self, from: value))
            case .collectionItems: collectionItems.append(try JSONCoding.decode(CollectionItem.self, from: value))
            case .comments: comments.append(try JSONCoding.decode(Comment.self, from: value))
            case .members: members.append(try JSONCoding.decode(Member.self, from: value))
            case .shareLinks: shareLinks.append(try JSONCoding.decode(SharedLink.self, from: value))
            case .stemJobs: stemJobs.append(try JSONCoding.decode(StemJob.self, from: value))
            case .stems: stems.append(try JSONCoding.decode(Stem.self, from: value))
            }
        } catch {
            // A record this client can't read is skipped, not fatal; it stays stored verbatim.
        }
    }
}

/// Small facts kept alongside the records.
public struct StoreMeta: Codable, Sendable {
    public var rev: Double = 0
    public var user: User?
    public var settings: JSONObject?
    public var users: [PublicUser] = []
    public var lastSyncedAt: Millis?

    public init() {}
}

/// The offline copy of everything this account can see, plus the outbox of
/// changes not yet accepted by the server. Records are kept as the JSON the
/// server sent, so fields added by newer servers survive edits made here.
/// Files live in Application Support and are written atomically, debounced.
public actor LocalStore {
    private let directory: URL
    private var tables: [SyncTable: [String: JSONObject]] = [:]
    private var outbox: [SyncOp] = []
    private var meta = StoreMeta()
    private var dirty = Set<String>()
    private var saveTask: Task<Void, Never>?

    public init(directory: URL) {
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        var loaded: [SyncTable: [String: JSONObject]] = [:]
        for t in SyncTable.allCases {
            loaded[t] = Self.read([String: JSONObject].self, directory.appending(path: "\(t.rawValue).json")) ?? [:]
        }
        self.directory = directory
        self.tables = loaded
        self.outbox = Self.read([SyncOp].self, directory.appending(path: "outbox.json")) ?? []
        self.meta = Self.read(StoreMeta.self, directory.appending(path: "meta.json")) ?? StoreMeta()
    }

    public static func defaultDirectory(account: String) -> URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        let safe = account.replacingOccurrences(of: "[^A-Za-z0-9._-]", with: "_", options: .regularExpression)
        return base.appending(path: "Library/\(safe)", directoryHint: .isDirectory)
    }

    // MARK: Reading

    public func everything() -> RecordBatch {
        var batch = RecordBatch()
        for (table, rows) in tables {
            for obj in rows.values { batch.add(obj, table: table) }
        }
        return batch
    }

    public func record(_ table: SyncTable, id: String) -> JSONObject? { tables[table]?[id] }

    public func currentMeta() -> StoreMeta { meta }
    public var pendingOpCount: Int { outbox.count }
    public func pendingOps(limit: Int) -> [SyncOp] { Array(outbox.prefix(limit)) }

    public func allIDs() -> [SyncTable: Set<String>] {
        tables.mapValues { Set($0.keys) }
    }

    // MARK: Writing

    /// Applies a local change: merges the patch, appends an op, returns the typed record.
    public func write(_ table: SyncTable, patch: JSONObject, at: Millis = .now) -> RecordBatch {
        guard let id = patch["id"]?.stringValue else { return RecordBatch() }
        var obj = tables[table]?[id] ?? RecordDefaults.defaults(for: table)
        for (k, v) in patch { obj[k] = v }
        obj["updatedAt"] = .number(at)
        if obj["createdAt"]?.doubleValue == 0 { obj["createdAt"] = .number(at) }
        tables[table, default: [:]][id] = obj
        outbox.append(SyncOp(table: table, record: patch, at: at))
        markDirty(table.rawValue)
        markDirty("outbox")
        var batch = RecordBatch()
        batch.add(obj, table: table)
        return batch
    }

    /// Merges records from the server. Records with unsent local changes keep
    /// their local fields on top, so a pull never undoes an edit still queued.
    public func applyServer(_ changes: [String: [JSONObject]], rev: Double, users: [PublicUser]) -> RecordBatch {
        var batch = RecordBatch()
        let pending = Dictionary(grouping: outbox, by: { "\($0.table.rawValue)/\($0.record["id"]?.stringValue ?? "")" })
        for (name, rows) in changes {
            guard let table = SyncTable(rawValue: name) else { continue }
            for row in rows {
                guard let id = row["id"]?.stringValue else { continue }
                var obj = row
                for op in pending["\(name)/\(id)"] ?? [] {
                    for (k, v) in op.record { obj[k] = v }
                }
                tables[table, default: [:]][id] = obj
                batch.add(obj, table: table)
            }
            markDirty(name)
        }
        meta.rev = max(meta.rev, rev)
        if !users.isEmpty {
            var byID = Dictionary(meta.users.map { ($0.id, $0) }, uniquingKeysWith: { _, b in b })
            for u in users { byID[u.id] = u }
            meta.users = Array(byID.values)
        }
        meta.lastSyncedAt = .now
        markDirty("meta")
        return batch
    }

    /// Drops records the account can no longer see (from /api/sync/ids).
    public func prune(keeping visible: [String: [String]], askedAt: Millis) -> RecordBatch {
        var batch = RecordBatch()
        let pendingIDs = Set(outbox.compactMap { $0.record["id"]?.stringValue })
        for table in SyncTable.allCases {
            let keep = Set(visible[table.rawValue] ?? [])
            var removed: [String] = []
            for (id, obj) in tables[table] ?? [:] where !keep.contains(id) && !pendingIDs.contains(id) {
                // Unsynced (rev 0) or very recent records may simply not have arrived yet.
                let rev = obj["rev"]?.doubleValue ?? 0
                let updated = obj["updatedAt"]?.doubleValue ?? 0
                if rev == 0 || updated >= askedAt - 5000 { continue }
                removed.append(id)
            }
            if !removed.isEmpty {
                for id in removed { tables[table]?[id] = nil }
                batch.removed[table] = removed
                markDirty(table.rawValue)
            }
        }
        return batch
    }

    /// Removes records permanently (after a purge).
    public func remove(_ table: SyncTable, ids: [String]) -> RecordBatch {
        for id in ids { tables[table]?[id] = nil }
        markDirty(table.rawValue)
        var batch = RecordBatch()
        batch.removed[table] = ids
        return batch
    }

    public func acknowledge(opIDs: Set<String>) {
        outbox.removeAll { opIDs.contains($0.opId) }
        markDirty("outbox")
    }

    public func setUser(_ user: User?, settings: JSONObject?) {
        meta.user = user
        if let settings { meta.settings = settings }
        markDirty("meta")
    }

    public func resetCursor() {
        meta.rev = 0
        markDirty("meta")
    }

    /// Forgets everything (sign out).
    public func wipe() {
        saveTask?.cancel()
        tables = [:]
        outbox = []
        meta = StoreMeta()
        dirty = []
        try? FileManager.default.removeItem(at: directory)
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    }

    // MARK: Persistence

    private func markDirty(_ name: String) {
        dirty.insert(name)
        guard saveTask == nil else { return }
        saveTask = Task { [weak self] in
            try? await Task.sleep(for: .milliseconds(400))
            await self?.flush()
        }
    }

    /// Writes changed files now (also called when the app goes to the background).
    public func flush() {
        saveTask = nil
        let names = dirty
        dirty = []
        for name in names {
            let url = directory.appending(path: "\(name).json")
            let data: Data?
            if name == "outbox" { data = try? JSONCoding.encoder.encode(outbox) }
            else if name == "meta" { data = try? JSONCoding.encoder.encode(meta) }
            else if let t = SyncTable(rawValue: name) { data = try? JSONCoding.encoder.encode(tables[t] ?? [:]) }
            else { data = nil }
            if let data { try? data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication]) }
        }
    }

    private static func read<T: Decodable>(_ type: T.Type, _ url: URL) -> T? {
        guard let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONCoding.decoder.decode(T.self, from: data)
    }
}
