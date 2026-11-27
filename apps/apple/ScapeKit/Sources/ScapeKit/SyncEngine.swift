import Foundation

/// What the sync engine reports to the app.
public enum SyncEvent: Sendable {
    case records(RecordBatch)
    case status(SyncStatus)
    case notification(AppNotification?)
    case stemProgress(jobID: String, progress: Double)
    /// The server refused a change; the message is for the person.
    case rejected(String)
    case settingsChanged
    /// The token is no longer valid.
    case signedOut
}

public struct SyncStatus: Sendable, Equatable {
    public var online: Bool
    public var syncing: Bool
    public var pendingOps: Int
    public var lastSyncedAt: Millis?

    public init(online: Bool = true, syncing: Bool = false, pendingOps: Int = 0, lastSyncedAt: Millis? = nil) {
        self.online = online
        self.syncing = syncing
        self.pendingOps = pendingOps
        self.lastSyncedAt = lastSyncedAt
    }
}

/// Offline-first sync (docs/architecture.md, "Sync"):
///  - local writes are applied at once and queued in the outbox;
///  - `push` sends the outbox in order (ops are idempotent by id);
///  - `pull` fetches records changed after the last revision, in pages;
///  - the event stream asks for a pull when collaborators change something.
public actor SyncEngine {
    private let api: APIClient
    private let store: LocalStore
    private let continuation: AsyncStream<SyncEvent>.Continuation
    public nonisolated let events: AsyncStream<SyncEvent>

    private var status = SyncStatus()
    private var pushing = false
    private var pullTask: Task<Void, Never>?
    private var pushTask: Task<Void, Never>?
    private var eventTask: Task<Void, Never>?
    private var running = false

    public init(api: APIClient, store: LocalStore) {
        self.api = api
        self.store = store
        let (stream, cont) = AsyncStream<SyncEvent>.makeStream(bufferingPolicy: .unbounded)
        events = stream
        continuation = cont
    }

    // MARK: Lifecycle

    public func start() async {
        guard !running else { return }
        running = true
        status.pendingOps = await store.pendingOpCount
        status.lastSyncedAt = await store.currentMeta().lastSyncedAt
        publish()
        await push()
        await pull()
        await reconcile()
        listen()
    }

    public func stop() {
        running = false
        eventTask?.cancel()
        eventTask = nil
        pushTask?.cancel()
        pullTask?.cancel()
    }

    /// Call when connectivity returns or the app comes to the foreground.
    public func resume() async {
        guard running else { return }
        await push()
        await pull()
        if eventTask == nil { listen() }
    }

    // MARK: Local writes

    /// Applies a change locally and schedules a push. Returns the typed records for the UI.
    @discardableResult
    public func write(_ table: SyncTable, _ patch: JSONObject) async -> RecordBatch {
        let batch = await store.write(table, patch: patch)
        status.pendingOps = await store.pendingOpCount
        publish()
        schedulePush()
        return batch
    }

    public func schedulePush(after delay: Duration = .milliseconds(250)) {
        pushTask?.cancel()
        pushTask = Task { [weak self] in
            try? await Task.sleep(for: delay)
            guard !Task.isCancelled else { return }
            await self?.push()
        }
    }

    // MARK: Push and pull

    public func push() async {
        guard running, !pushing else { return }
        pushing = true
        status.syncing = true
        publish()
        defer {
            pushing = false
            status.syncing = false
            publish()
        }
        var needsFullPull = false
        do {
            while true {
                let ops = await store.pendingOps(limit: 200)
                guard !ops.isEmpty else { break }
                struct Body: Encodable, Sendable { var ops: [SyncOp] }
                let result: SyncPushResult = try await api.post("/api/sync/push", Body(ops: ops))
                let done = Set(result.applied + result.rejected.map(\.opId))
                await store.acknowledge(opIDs: done)
                for r in result.rejected {
                    needsFullPull = true
                    if !r.reason.hasPrefix("stale") {
                        let message = r.reason.replacingOccurrences(of: "^[a-z_]+: ", with: "", options: .regularExpression)
                        continuation.yield(.rejected(message))
                    }
                }
                status.pendingOps = await store.pendingOpCount
                status.online = true
                if done.count < ops.count { break }
            }
        } catch {
            handle(error)
        }
        if needsFullPull {
            await store.resetCursor()
            await pull()
        }
    }

    public func pull() async {
        if let pullTask { await pullTask.value; return }
        let task = Task { await self.runPull() }
        pullTask = task
        await task.value
        pullTask = nil
    }

    private func runPull() async {
        guard running else { return }
        do {
            var more = true
            while more {
                let since = await store.currentMeta().rev
                let r: SyncPullResult = try await api.get("/api/sync/pull", query: ["since": String(Int(since))])
                let batch = await store.applyServer(r.changes, rev: r.rev, users: r.users)
                if !batch.isEmpty { continuation.yield(.records(batch)) }
                more = r.more
            }
            status.online = true
            status.lastSyncedAt = .now
            publish()
        } catch {
            handle(error)
        }
    }

    /// Drops records the account lost access to.
    public func reconcile() async {
        guard running else { return }
        let asked = Millis.now
        do {
            let r: SyncIDs = try await api.get("/api/sync/ids")
            let batch = await store.prune(keeping: r.ids, askedAt: asked)
            if !batch.isEmpty { continuation.yield(.records(batch)) }
        } catch {
            handle(error)
        }
    }

    private func handle(_ error: Error) {
        if let e = error as? APIError {
            if e.isOffline { status.online = false }
            if e.status == 401 { continuation.yield(.signedOut); stop() }
        }
        publish()
    }

    private func publish() {
        continuation.yield(.status(status))
    }

    // MARK: Live events

    private func listen() {
        eventTask?.cancel()
        eventTask = Task { [weak self] in
            var backoff: Duration = .seconds(1)
            while !Task.isCancelled {
                guard let self else { return }
                do {
                    try await self.consumeEvents()
                    backoff = .seconds(1)
                } catch {
                    if (error as? APIError)?.status == 401 { await self.handle(error); return }
                    await self.markOffline()
                }
                try? await Task.sleep(for: backoff)
                backoff = min(backoff * 2, .seconds(30))
                await self.resumeAfterReconnect()
            }
        }
    }

    private func markOffline() {
        status.online = false
        publish()
    }

    private func resumeAfterReconnect() async {
        await push()
        await pull()
    }

    private func consumeEvents() async throws {
        let request = try await api.eventsRequest()
        let (bytes, response) = try await URLSession.shared.bytes(for: request)
        guard let http = response as? HTTPURLResponse, http.statusCode == 200 else {
            throw APIError.http(status: (response as? HTTPURLResponse)?.statusCode ?? 0, code: "events", message: "Live updates are unavailable.")
        }
        status.online = true
        publish()
        var event: String?
        var data = ""
        for try await line in bytes.lines {
            if line.hasPrefix("event:") {
                event = line.dropFirst(6).trimmingCharacters(in: .whitespaces)
            } else if line.hasPrefix("data:") {
                data += line.dropFirst(5).trimmingCharacters(in: .whitespaces)
            } else if line.isEmpty {
                if let ev = event { await dispatch(ev, data) }
                event = nil
                data = ""
            }
            // `AsyncLineSequence` drops empty lines, so dispatch eagerly on data too.
            if let ev = event, !data.isEmpty {
                await dispatch(ev, data)
                event = nil
                data = ""
            }
        }
    }

    private func dispatch(_ event: String, _ data: String) async {
        let payload = data.data(using: .utf8).flatMap { try? JSONCoding.decoder.decode(JSONValue.self, from: $0) }
        switch event {
        case "sync":
            if payload?["settings"]?.boolValue == true { continuation.yield(.settingsChanged) }
            if payload?["prune"]?.boolValue == true { await reconcile() }
            await pull()
        case "notification":
            let n = payload.flatMap { try? JSONCoding.decode(AppNotification.self, from: $0) }
            continuation.yield(.notification(n))
        case "stem_progress":
            if let id = payload?["jobId"]?.stringValue, let p = payload?["progress"]?.doubleValue {
                continuation.yield(.stemProgress(jobID: id, progress: p))
            }
        default:
            break
        }
    }
}
