import ScapeKit
import SwiftUI

/// Private links for a project, track or collection: create one with
/// permissions, copy or send it, change or turn off existing ones.
struct ShareSheet: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let targetType: ShareTargetType
    let targetID: String
    @State private var creating = false
    @State private var editing: SharedLink?

    var body: some View {
        let links = app.library.shareLinks(for: targetType, id: targetID)
        NavigationStack {
            List {
                Section {
                    Button {
                        creating = true
                    } label: {
                        Label("New Link", systemImage: "link.badge.plus")
                    }
                } footer: {
                    Text("Links play from your server. You choose whether listeners can download, comment, see versions, and for how long the link works.")
                }
                if !links.isEmpty {
                    Section("Links") {
                        ForEach(links) { link in
                            ShareLinkRow(link: link)
                                .contentShape(.rect)
                                .onTapGesture { editing = link }
                        }
                    }
                }
            }
            .navigationTitle("Share “\(title)”")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done", systemImage: "checkmark") { dismiss() } } }
            .navigationDestination(isPresented: $creating) { ShareLinkEditor(targetType: targetType, targetID: targetID, link: nil) }
            .navigationDestination(item: $editing) { link in ShareLinkEditor(targetType: targetType, targetID: targetID, link: link) }
        }
    }

    private var title: String {
        switch targetType {
        case .project: app.library.projects[targetID]?.title ?? "Project"
        case .track: app.library.tracks[targetID]?.title ?? "Track"
        case .collection: app.library.collections[targetID]?.title ?? "Collection"
        }
    }
}

struct ShareLinkRow: View {
    @Environment(AppModel.self) private var app
    var link: SharedLink

    var body: some View {
        HStack(spacing: ScapeSpace.s3) {
            Image(systemName: link.isLive ? "link" : "link.badge.minus")
                .foregroundStyle(link.isLive ? AnyShapeStyle(.tint) : AnyShapeStyle(ScapeColor.onSurface3))
                .frame(width: 28)
            VStack(alignment: .leading, spacing: 2) {
                Text(app.library.title(of: link)).lineLimit(1)
                Text(summary).font(.caption).foregroundStyle(ScapeColor.onSurface2).lineLimit(2)
            }
            Spacer()
            if link.isLive, let url = shareURL(link) {
                ShareLink(item: url) { Image(systemName: "square.and.arrow.up") }
                    .buttonStyle(.borderless)
                    .accessibilityLabel("Send link")
            }
        }
    }

    private var summary: String {
        var parts: [String] = []
        if link.revoked { parts.append("Off") }
        else if let e = link.expiresAt { parts.append(e < .now ? "Expired" : "Until \(e.date.formatted(date: .abbreviated, time: .omitted))") }
        if link.hasPassword { parts.append("Password") }
        if link.allowDownload { parts.append("Downloads") }
        parts.append("\(Int(link.playCount)) play\(link.playCount == 1 ? "" : "s")")
        return parts.joined(separator: " · ")
    }

    private func shareURL(_ link: SharedLink) -> URL? {
        app.serverURL.map { $0.appending(path: "s/\(link.token)") }
    }
}

/// Creates or edits a link's permissions.
struct ShareLinkEditor: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let targetType: ShareTargetType
    let targetID: String
    let link: SharedLink?

    @State private var title = ""
    @State private var allowDownload = false
    @State private var allowComments = true
    @State private var showVersions = false
    @State private var showNotes = false
    @State private var requireName = false
    @State private var usePassword = false
    @State private var password = ""
    @State private var expires = false
    @State private var expiresAt = Date().addingTimeInterval(7 * 86_400)
    @State private var limitPlays = false
    @State private var maxPlays = 10
    @State private var busy = false
    @State private var confirmDelete = false

    var body: some View {
        Form {
            Section {
                TextField("Title (optional)", text: $title)
            } footer: {
                Text("Shown to listeners instead of the \(targetType.rawValue) name.")
            }
            Section("Listeners Can") {
                Toggle("Download Originals", isOn: $allowDownload)
                Toggle("Leave Notes", isOn: $allowComments)
                Toggle("Hear Every Version", isOn: $showVersions)
                Toggle("See Other Listeners' Notes", isOn: $showNotes)
                Toggle("Must Give Their Name", isOn: $requireName)
            }
            Section("Access") {
                Toggle("Password", isOn: $usePassword.animation())
                if usePassword {
                    SecureField(link?.hasPassword == true ? "New password (leave empty to keep)" : "Password", text: $password)
                        .textContentType(.newPassword)
                }
                Toggle("Expires", isOn: $expires.animation())
                if expires {
                    DatePicker("On", selection: $expiresAt, in: Date()..., displayedComponents: [.date, .hourAndMinute])
                }
                Toggle("Limit Plays", isOn: $limitPlays.animation())
                if limitPlays {
                    Stepper("\(maxPlays) plays", value: $maxPlays, in: 1...1000)
                }
            }
            if let link {
                Section {
                    if let url = app.serverURL?.appending(path: "s/\(link.token)") {
                        ShareLink(item: url) { Label("Send Link", systemImage: "square.and.arrow.up") }
                        Button("Copy Link", systemImage: "doc.on.doc") {
                            UIPasteboard.general.url = url
                            app.show("Link copied", tone: .success, systemImage: "doc.on.doc")
                        }
                    }
                    Toggle("Link Is On", isOn: Binding(get: { !link.revoked }, set: { on in update(link, ["revoked": .bool(!on)]) }))
                } footer: {
                    Text("Played \(Int(link.playCount)) times. Created \(link.createdAt.date.formatted(date: .abbreviated, time: .omitted)).")
                }
                Section {
                    Button("Delete Link", role: .destructive) { confirmDelete = true }
                }
            }
        }
        .navigationTitle(link == nil ? "New Link" : "Link")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .confirmationAction) {
                Button(link == nil ? "Create" : "Save", systemImage: "checkmark") { save() }
                    .disabled(busy || (usePassword && link?.hasPassword != true && password.count < 4))
            }
        }
        .confirmationDialog("Delete this link?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Delete", role: .destructive) {
                guard let link else { return }
                app.attempt {
                    try await app.api.perform("DELETE", "/api/shares/\(link.id)")
                    await app.removeLocally(.shareLinks, ids: [link.id])
                    dismiss()
                }
            }
        } message: {
            Text("Anyone with it loses access straight away.")
        }
        .onAppear(perform: load)
    }

    private func load() {
        if let link {
            title = link.title
            allowDownload = link.allowDownload
            allowComments = link.allowComments
            showVersions = link.showVersions
            showNotes = link.showNotes
            requireName = link.requireName
            usePassword = link.hasPassword
            expires = link.expiresAt != nil
            expiresAt = link.expiresAt?.date ?? expiresAt
            limitPlays = link.maxPlays != nil
            maxPlays = Int(link.maxPlays ?? 10)
        } else {
            let s = app.settings
            allowDownload = s.defaultAllowDownload
            allowComments = s.defaultAllowComments
            showVersions = s.defaultShowVersions
            requireName = s.defaultRequireName
            if let days = s.defaultExpiryDays {
                expires = true
                expiresAt = Date().addingTimeInterval(days * 86_400)
            }
        }
    }

    private func save() {
        var req = ShareCreateRequest(
            targetType: targetType, targetId: targetID, title: title, allowDownload: allowDownload, allowComments: allowComments,
            showVersions: showVersions, showNotes: showNotes, password: nil,
            expiresAt: expires ? (expiresAt.timeIntervalSince1970 * 1000).rounded() : nil,
            maxPlays: limitPlays ? Double(maxPlays) : nil, requireName: requireName
        )
        busy = true
        app.attempt {
            defer { busy = false }
            if let link {
                var body: JSONObject = [
                    "title": .string(title), "allowDownload": .bool(allowDownload), "allowComments": .bool(allowComments),
                    "showVersions": .bool(showVersions), "showNotes": .bool(showNotes), "requireName": .bool(requireName),
                    "expiresAt": req.expiresAt.map(JSONValue.number) ?? .null, "maxPlays": req.maxPlays.map(JSONValue.number) ?? .null,
                ]
                if !usePassword { body["password"] = .null } else if !password.isEmpty { body["password"] = .string(password) }
                let r: ShareLinkEnvelope = try await app.api.patch("/api/shares/\(link.id)", JSONValue.object(body))
                apply(r.link)
            } else {
                req.password = usePassword ? password : nil
                let r: ShareLinkEnvelope = try await app.api.post("/api/shares", req)
                apply(r.link)
                if let url = app.serverURL?.appending(path: "s/\(r.link.token)") {
                    UIPasteboard.general.url = url
                    app.show("Link created and copied", tone: .success, systemImage: "link")
                }
            }
            dismiss()
        }
    }

    private func update(_ link: SharedLink, _ body: JSONObject) {
        app.attempt {
            let r: ShareLinkEnvelope = try await app.api.patch("/api/shares/\(link.id)", JSONValue.object(body))
            apply(r.link)
        }
    }

    private func apply(_ link: SharedLink) {
        var batch = RecordBatch()
        batch.shareLinks = [link]
        app.library.apply(batch)
    }
}

/// Every link this account made.
struct ShareLinksView: View {
    @Environment(AppModel.self) private var app
    @State private var editing: SharedLink?

    var body: some View {
        let links = app.library.allShareLinks
        List(links) { link in
            Button { editing = link } label: { ShareLinkRow(link: link) }
                .foregroundStyle(ScapeColor.onSurface)
        }
        .overlay { if links.isEmpty { ContentUnavailableView("No Share Links", systemImage: "link", description: Text("Share a project, track or playlist to make one.")) } }
        .navigationTitle("Share Links")
        .navigationDestination(item: $editing) { link in ShareLinkEditor(targetType: link.targetType, targetID: link.targetId, link: link) }
    }
}
