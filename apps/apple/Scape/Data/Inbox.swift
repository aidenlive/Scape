import Foundation
import Observation
import ScapeKit

/// Notifications and pending project invitations for the signed-in account.
@Observable
@MainActor
final class Inbox {
    private unowned let app: AppModel
    private(set) var items: [AppNotification] = []
    private(set) var unread = 0
    private(set) var invites: [PendingInvite] = []
    private(set) var loaded = false

    init(app: AppModel) { self.app = app }

    func reset() {
        items = []
        unread = 0
        invites = []
        loaded = false
    }

    func refresh() async {
        do {
            let list: NotificationList = try await app.api.get("/api/notifications")
            items = list.items
            unread = list.unread
            invites = try await app.api.get("/api/invites")
            loaded = true
        } catch {
            loaded = true
        }
    }

    /// A notification pushed over the event stream.
    func received(_ n: AppNotification?) {
        guard let n else { Task { await refresh() }; return }
        items.removeAll { $0.id == n.id }
        items.insert(n, at: 0)
        unread += 1
        if n.kind == "member_invited" { Task { await refresh() } }
        if n.kind == "comment" || n.kind == "stems_ready" || n.kind == "stems_failed" {
            app.show(n.title, tone: n.kind == "stems_failed" ? .error : .info, systemImage: icon(for: n.kind))
        }
    }

    func markAllRead() async {
        struct Body: Encodable, Sendable { var all: Bool }
        let now = Millis.now
        items = items.map { var n = $0; if n.readAt == nil { n.readAt = now }; return n }
        unread = 0
        try? await app.api.perform("POST", "/api/notifications/read", Body(all: true))
    }

    func markRead(_ n: AppNotification) async {
        guard n.readAt == nil else { return }
        struct Body: Encodable, Sendable { var ids: [String] }
        if let i = items.firstIndex(where: { $0.id == n.id }) { items[i].readAt = .now }
        unread = max(0, unread - 1)
        try? await app.api.perform("POST", "/api/notifications/read", Body(ids: [n.id]))
    }

    func clearRead() async {
        items.removeAll { $0.readAt != nil }
        try? await app.api.perform("DELETE", "/api/notifications")
    }

    func respond(_ invite: PendingInvite, accept: Bool) async throws {
        struct Body: Encodable, Sendable { var accept: Bool }
        try await app.api.perform("POST", "/api/members/\(invite.member.id)/respond", Body(accept: accept))
        invites.removeAll { $0.id == invite.id }
        if accept {
            app.show("You joined “\(invite.project.title)”", tone: .success, systemImage: "person.2.fill")
            await app.sync?.pull()
        }
    }

    func icon(for kind: String) -> String {
        switch kind {
        case "comment": "text.bubble"
        case "play": "play.circle"
        case "share_opened": "link"
        case "download": "arrow.down.circle"
        case "member_invited", "member_joined": "person.badge.plus"
        case "stems_ready": "slider.vertical.3"
        case "stems_failed": "exclamationmark.triangle"
        case "version_added": "square.stack.3d.up"
        default: "bell"
        }
    }
}
