import Foundation
import Network
import Observation
import ScapeKit
import UIKit

/// A short, non-blocking message shown over the content.
struct Banner: Identifiable, Equatable {
    enum Tone { case info, success, error }
    let id = UUID()
    var text: String
    var tone: Tone = .info
    var systemImage: String?
}

/// The app's root state: who is signed in, the offline library, sync status,
/// and the long-lived services (player, uploads, offline audio).
@Observable
@MainActor
final class AppModel {
    enum Phase: Equatable { case launching, signedOut, signedIn }

    private(set) var phase: Phase = .launching
    let api = APIClient()
    let library = Library()
    let settings = SettingsModel()
    // Services that need the app model; created once in `init`.
    @ObservationIgnored private(set) var player: Player!
    @ObservationIgnored private(set) var uploads: UploadCenter!
    @ObservationIgnored private(set) var audio: AudioCache!
    @ObservationIgnored private(set) var images: ImageLoader!
    @ObservationIgnored private(set) var inbox: Inbox!
    @ObservationIgnored private(set) var studio: StudioStore!

    private(set) var serverURL: URL?
    var serverInfo: ServerInfo?
    var status = SyncStatus()
    var banner: Banner?
    /// Network is metered (cellular or Low Data Mode): stream AAC instead of lossless.
    private(set) var networkIsConstrained = false

    @ObservationIgnored private(set) var store: LocalStore?
    @ObservationIgnored private(set) var sync: SyncEngine?
    @ObservationIgnored private var eventsTask: Task<Void, Never>?
    @ObservationIgnored private let pathMonitor = NWPathMonitor()

    init() {
        player = Player(app: self)
        uploads = UploadCenter(app: self)
        audio = AudioCache(app: self)
        images = ImageLoader(app: self)
        inbox = Inbox(app: self)
        studio = StudioStore()
        settings.onSave = { [weak self] json in await self?.saveSettings(json) }
        pathMonitor.pathUpdateHandler = { [weak self] path in
            let constrained = path.isExpensive || path.isConstrained
            let satisfied = path.status == .satisfied
            Task { @MainActor in
                guard let self else { return }
                if self.networkIsConstrained != constrained { self.networkIsConstrained = constrained }
                if satisfied { await self.sync?.resume() }
            }
        }
        pathMonitor.start(queue: DispatchQueue(label: "scape.network"))
    }

    // MARK: Launch

    func bootstrap() async {
        // UI tests start from a clean, signed-out state.
        if ProcessInfo.processInfo.arguments.contains("-uitest-reset") {
            await api.setToken(nil)
            await api.setServer(nil)
            UserDefaults.standard.removeObject(forKey: "scape.userID")
        }
        serverURL = await api.baseURL
        guard await api.isSignedIn, let server = serverURL else {
            phase = .signedOut
            return
        }
        let cachedUser = UserDefaults.standard.string(forKey: "scape.userID")
        await openStore(server: server, userID: cachedUser ?? "default")
        if let meta = await store?.currentMeta() {
            library.me = meta.user
            settings.load(meta.settings)
            library.setUsers(meta.users)
        }
        phase = .signedIn
        await startSync()
        await refreshMe()
        Task { serverInfo = try? await api.get("/api/info") }
    }

    private func openStore(server: URL, userID: String) async {
        let account = "\(server.host() ?? "server")-\(server.port.map(String.init) ?? "")-\(userID)"
        let store = LocalStore(directory: LocalStore.defaultDirectory(account: account))
        self.store = store
        library.reset()
        library.apply(await store.everything())
    }

    private func startSync() async {
        guard let store else { return }
        let engine = SyncEngine(api: api, store: store)
        sync = engine
        eventsTask?.cancel()
        eventsTask = Task { [weak self] in
            for await event in engine.events {
                self?.handle(event)
            }
        }
        await engine.start()
        await inbox.refresh()
        await refreshPlayCounts()
        uploads.resumePending()
    }

    private func handle(_ event: SyncEvent) {
        switch event {
        case .records(let batch):
            library.apply(batch)
            Task { if let users = await store?.currentMeta().users { library.setUsers(users) } }
            audio.autoDownloadIfNeeded()
        case .status(let s):
            status = s
        case .notification(let n):
            inbox.received(n)
        case .stemProgress(let id, let p):
            library.stemProgress[id] = p
        case .rejected(let message):
            show(message, tone: .error)
        case .settingsChanged:
            Task { await refreshMe() }
        case .signedOut:
            Task { await signOut(message: "Your session ended. Sign in again to keep syncing.") }
        }
    }

    func refreshMe() async {
        do {
            let me: MeResponse = try await api.get("/api/me")
            library.me = me.user
            settings.load(me.settings)
            await store?.setUser(me.user, settings: me.settings)
            UserDefaults.standard.set(me.user.id, forKey: "scape.userID")
        } catch {}
    }

    func refreshPlayCounts() async {
        if let counts: [String: Double] = try? await api.get("/api/analytics/counts") {
            library.playCounts = counts.mapValues { Int($0) }
        }
    }

    private func saveSettings(_ json: JSONObject) async {
        do {
            struct Envelope: Decodable, Sendable { var settings: JSONObject }
            let r: Envelope = try await api.put("/api/me/settings", JSONValue.object(json))
            await store?.setUser(library.me, settings: r.settings)
        } catch {
            show("Settings will sync when you're back online.", tone: .info)
        }
    }

    // MARK: Account

    func connect(to text: String) async throws -> ServerInfo {
        guard let url = APIClient.normalizeServer(text) else { throw APIError.invalidServer }
        await api.setServer(url)
        do {
            let info: ServerInfo = try await api.get("/api/info")
            guard info.name == "scape" else { throw APIError.invalidServer }
            serverURL = url
            serverInfo = info
            return info
        } catch let e as APIError where !e.isOffline {
            throw APIError.invalidServer
        }
    }

    func signIn(email: String, password: String) async throws {
        struct Body: Encodable, Sendable { var email: String; var password: String; var device: String }
        let device = "\(UIDevice.current.model) · Scape for iOS"
        let r: AuthResponse = try await api.post("/api/auth/login", Body(email: email, password: password, device: device))
        await completeSignIn(r)
    }

    func register(name: String, email: String, password: String, inviteCode: String?) async throws {
        struct Body: Encodable, Sendable { var name: String; var email: String; var password: String; var inviteCode: String? }
        let r: AuthResponse = try await api.post("/api/auth/register", Body(name: name, email: email, password: password, inviteCode: inviteCode))
        await completeSignIn(r)
    }

    private func completeSignIn(_ r: AuthResponse) async {
        await api.setToken(r.token)
        UserDefaults.standard.set(r.user.id, forKey: "scape.userID")
        var server = serverURL
        if server == nil { server = await api.baseURL }
        guard let server else { return }
        await openStore(server: server, userID: r.user.id)
        library.me = r.user
        await store?.setUser(r.user, settings: nil)
        phase = .signedIn
        await startSync()
        await refreshMe()
    }

    func signOut(message: String? = nil) async {
        player.stop()
        uploads.cancelAll()
        await sync?.stop()
        if message == nil { try? await api.perform("POST", "/api/auth/logout") }
        await store?.wipe()
        await api.setToken(nil)
        eventsTask?.cancel()
        store = nil
        sync = nil
        library.reset()
        inbox.reset()
        UserDefaults.standard.removeObject(forKey: "scape.userID")
        phase = .signedOut
        if let message { show(message, tone: .info) }
    }

    /// Persist the store and push before the app is suspended.
    func enteredBackground() async {
        await store?.flush()
        await sync?.push()
    }

    func enteredForeground() async {
        await sync?.resume()
        await inbox.refresh()
    }

    // MARK: Writes

    /// Applies a change on this device and queues it for the server.
    func write(_ table: SyncTable, _ patch: JSONObject) {
        guard let sync else { return }
        Task {
            let batch = await sync.write(table, patch)
            library.apply(batch)
        }
    }

    /// Like `write`, but waits for the local apply (for creates the UI navigates to).
    func writeNow(_ table: SyncTable, _ patch: JSONObject) async {
        guard let sync else { return }
        library.apply(await sync.write(table, patch))
    }

    func removeLocally(_ table: SyncTable, ids: [String]) async {
        guard let store else { return }
        library.apply(await store.remove(table, ids: ids))
    }

    // MARK: Messages

    func show(_ text: String, tone: Banner.Tone = .info, systemImage: String? = nil) {
        banner = Banner(text: text, tone: tone, systemImage: systemImage)
    }

    func show(_ error: Error) {
        show((error as? LocalizedError)?.errorDescription ?? error.localizedDescription, tone: .error)
    }

    /// Runs an async action and reports a failure as a banner.
    func attempt(_ action: @escaping @MainActor () async throws -> Void) {
        Task {
            do { try await action() } catch is CancellationError {} catch { show(error) }
        }
    }
}
