import PhotosUI
import ScapeKit
import SwiftUI

/// Account, appearance, playback, recording, library, offline, sharing,
/// notifications, server and administration. Synced to the account.
struct SettingsView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var confirmSignOut = false

    var body: some View {
        @Bindable var s = app.settings
        NavigationStack {
            Form {
                Section {
                    NavigationLink { AccountSettings() } label: {
                        HStack(spacing: ScapeSpace.s3) {
                            AvatarView(name: app.library.me?.name ?? "", blobID: app.library.me?.avatarBlobId, size: 52)
                            VStack(alignment: .leading) {
                                Text(app.library.me?.name ?? "").font(.title3.weight(.semibold))
                                Text(app.library.me?.email ?? "").font(.subheadline).foregroundStyle(ScapeColor.onSurface2)
                            }
                        }
                    }
                }

                Section("Appearance") {
                    Picker("Theme", selection: $s.theme) {
                        Text("System").tag(SettingsModel.Theme.system)
                        Text("Dark").tag(SettingsModel.Theme.dark)
                        Text("Light").tag(SettingsModel.Theme.light)
                    }
                    LabeledContent("Accent") {
                        HStack(spacing: ScapeSpace.s3) {
                            ForEach(SettingsModel.accents, id: \.self) { key in
                                Button { s.accent = key } label: {
                                    Circle().fill(ScapeColor.accent(key))
                                        .frame(width: 28, height: 28)
                                        .overlay { if s.accent == key { Image(systemName: "checkmark").font(.caption.weight(.bold)).foregroundStyle(ScapeColor.onAccent(key)) } }
                                        .overlay(Circle().strokeBorder(ScapeColor.outline, lineWidth: 1))
                                }
                                .buttonStyle(.plain)
                                .accessibilityLabel(key.capitalized)
                                .accessibilityAddTraits(s.accent == key ? .isSelected : [])
                            }
                        }
                    }
                    Picker("Waveform", selection: $s.waveformStyle) {
                        Text("Hairline").tag(SettingsModel.WaveformStyle.hairline)
                        Text("Bars").tag(SettingsModel.WaveformStyle.bars)
                        Text("Mirror").tag(SettingsModel.WaveformStyle.mirror)
                    }
                }

                Section {
                    Picker("Streaming", selection: $s.streamingQuality) {
                        Text("Lossless").tag("lossless")
                        Text("High (AAC)").tag("high")
                    }
                    Toggle("Resume Where I Left Off", isOn: $s.resumePosition)
                    Toggle("Play Next Track Automatically", isOn: $s.autoplayNext)
                    Picker("Skip Buttons", selection: $s.skipSeconds) {
                        Text("5 seconds").tag(5.0)
                        Text("10 seconds").tag(10.0)
                    }
                    Toggle("Keep Pitch When Changing Tempo", isOn: $s.preservePitchOnTempo)
                    Toggle("Fine Pitch (Cents)", isOn: $s.pitchStepCents)
                } header: {
                    Text("Playback")
                } footer: {
                    Text("On cellular and Low Data Mode, Scape streams AAC whatever this says. Downloads are always the original quality.")
                }

                Section {
                    Picker("Format", selection: $s.recordingFormat) {
                        Text("WAV 24-bit").tag("wav24")
                        Text("WAV 16-bit").tag("wav16")
                        Text("WAV 32-bit float").tag("wav32f")
                    }
                    Stepper("Count-in: \(Int(s.countInBars)) bar\(s.countInBars == 1 ? "" : "s")", value: $s.countInBars, in: 0...4)
                    Toggle("Metronome On by Default", isOn: $s.metronomeDefault)
                    Stepper("Latency: \(Int(s.latencyCompensationMs)) ms", value: $s.latencyCompensationMs, in: -200...200, step: 1)
                } header: {
                    Text("Recording")
                } footer: {
                    Text("Latency moves new takes earlier so they line up with what you heard. Scape measures the device's own latency; add more here for Bluetooth or external interfaces.")
                }

                Section("Library") {
                    Toggle("Show File Names", isOn: $s.showFileExtensions)
                    Toggle("Confirm Before Deleting", isOn: $s.confirmDeletes)
                    Picker("Keep Trash For", selection: $s.trashRetentionDays) {
                        Text("7 days").tag(7.0)
                        Text("30 days").tag(30.0)
                        Text("90 days").tag(90.0)
                        Text("1 year").tag(365.0)
                    }
                }

                Section {
                    Toggle("Download Starred Tracks", isOn: $s.autoDownloadStarred)
                    Toggle("Download on Cellular", isOn: $s.downloadOnCellular)
                    Picker("Storage Limit", selection: $s.storageLimitMB) {
                        Text("2 GB").tag(2048.0)
                        Text("8 GB").tag(8192.0)
                        Text("32 GB").tag(32768.0)
                        Text("No limit").tag(1_000_000.0)
                    }
                    NavigationLink { StorageSettings() } label: {
                        LabeledContent("Storage on This Device", value: ByteFormat.string(app.audio.offlineBytes + app.audio.streamCacheBytes))
                    }
                } header: {
                    Text("Offline")
                }

                Section("New Share Links") {
                    Toggle("Allow Downloads", isOn: $s.defaultAllowDownload)
                    Toggle("Allow Notes", isOn: $s.defaultAllowComments)
                    Toggle("Show Every Version", isOn: $s.defaultShowVersions)
                    Toggle("Ask for Listener's Name", isOn: $s.defaultRequireName)
                    Picker("Expire After", selection: Binding(get: { s.defaultExpiryDays ?? 0 }, set: { s.defaultExpiryDays = $0 == 0 ? nil : $0 })) {
                        Text("Never").tag(0.0)
                        Text("1 day").tag(1.0)
                        Text("7 days").tag(7.0)
                        Text("30 days").tag(30.0)
                    }
                }

                Section("Notify Me About") {
                    ForEach([("comments", "Notes"), ("plays", "Plays of My Links"), ("downloads", "Downloads"), ("collaboration", "Invitations and Members"), ("stems", "Finished Stems")], id: \.0) { item in
                        Toggle(item.1, isOn: Binding(get: { s.notify(item.0) }, set: { s.setNotify(item.0, $0) }))
                    }
                }

                Section("Server") {
                    LabeledContent("Address", value: app.serverURL?.host() ?? "")
                    if let info = app.serverInfo {
                        LabeledContent("Version", value: info.version)
                        LabeledContent("Stem Separation", value: info.features.stems ? "Installed" : "Not installed")
                        LabeledContent("Largest Upload", value: ByteFormat.string(info.features.maxUploadBytes))
                    }
                    LabeledContent("Sync") {
                        Text(app.status.online ? (app.status.pendingOps > 0 ? "\(app.status.pendingOps) changes waiting" : "Up to date") : "Offline")
                    }
                    if app.library.me?.isAdmin == true {
                        NavigationLink("Administration") { AdminSettings() }
                    }
                }

                Section {
                    Link(destination: URL(string: "https://github.com/aidenlive/Scape")!) { Label("Source Code (AGPL-3.0)", systemImage: "chevron.left.forwardslash.chevron.right") }
                    LabeledContent(PlatformServices.productName, value: Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "")
                }

                Section {
                    Button("Sign Out", role: .destructive) { confirmSignOut = true }
                }
            }
            .formStyle(.grouped)
            .navigationTitle("Settings")
            .inlineNavigationTitle()
            #if os(iOS)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done", systemImage: "checkmark") { dismiss() } } }
            #endif
            .confirmationDialog("Sign out of Scape?", isPresented: $confirmSignOut, titleVisibility: .visible) {
                Button("Sign Out", role: .destructive) {
                    dismiss()
                    Task { await app.signOut() }
                }
            } message: {
                Text(app.status.pendingOps > 0 ? "\(app.status.pendingOps) changes haven't synced yet and will be lost." : "Downloads and the offline library are removed from this device.")
            }
        }
    }
}

struct AccountSettings: View {
    @Environment(AppModel.self) private var app
    @State private var name = ""
    @State private var email = ""
    @State private var current = ""
    @State private var next = ""
    @State private var sessions: [SessionInfo] = []
    @State private var usage: Usage?
    @State private var photo: PhotosPickerItem?
    @State private var choosingPhoto = false
    @State private var deleting = false
    @State private var deletePassword = ""

    var body: some View {
        Form {
            Section {
                HStack {
                    Spacer()
                    // A button plus the picker modifier: PhotosPicker's label
                    // closure is Sendable, so it can't build a main-actor view.
                    Button { choosingPhoto = true } label: {
                        AvatarView(name: app.library.me?.name ?? "", blobID: app.library.me?.avatarBlobId, size: 88)
                            .overlay(alignment: .bottomTrailing) {
                                Image(systemName: "pencil.circle.fill").font(.title2).symbolRenderingMode(.multicolor)
                            }
                    }
                    .buttonStyle(.plain)
                    .photosPicker(isPresented: $choosingPhoto, selection: $photo, matching: .images)
                    .accessibilityLabel("Change photo")
                    Spacer()
                }
                .listRowBackground(Color.clear)
                TextField("Name", text: $name).entry(.name)
                TextField("Email", text: $email).entry(.email)
                Button("Save") { saveProfile() }
                    .disabled(name.isEmpty || (name == app.library.me?.name && email == app.library.me?.email))
            }
            Section {
                SecureField("Current password", text: $current).entry(.password)
                SecureField("New password (10 or more characters)", text: $next).entry(.newPassword)
                Button("Change Password") { changePassword() }.disabled(current.isEmpty || next.count < 10)
            } header: {
                Text("Password")
            } footer: {
                Text("Other devices are signed out when it changes.")
            }
            Section("Signed-In Devices") {
                ForEach(sessions) { s in
                    HStack {
                        VStack(alignment: .leading) {
                            Text(s.device.isEmpty ? "Unknown device" : s.device)
                            Text(s.current ? "This device" : "Active \(s.lastSeenAt.date.formatted(.relative(presentation: .named)))")
                                .font(.caption).foregroundStyle(ScapeColor.onSurface2)
                        }
                        Spacer()
                        if !s.current {
                            Button("Sign Out") {
                                app.attempt {
                                    try await app.api.perform("DELETE", "/api/me/sessions/\(s.id)")
                                    sessions.removeAll { $0.id == s.id }
                                }
                            }
                            .buttonStyle(.borderless)
                        }
                    }
                }
            }
            if let usage {
                Section("Storage on the Server") {
                    LabeledContent("Audio and Images", value: ByteFormat.string(usage.bytes))
                    ForEach(usage.counts.sorted { $0.key < $1.key }, id: \.key) { entry in
                        LabeledContent(entry.key.capitalized, value: "\(Int(entry.value))")
                    }
                }
            }
            Section {
                Button("Delete Account…", role: .destructive) { deleting = true }
            } footer: {
                Text("Deletes your projects, audio, share links and listening history from the server.")
            }
        }
        .navigationTitle("Account")
        .task {
            name = app.library.me?.name ?? ""
            email = app.library.me?.email ?? ""
            sessions = (try? await app.api.get("/api/me/sessions")) ?? []
            usage = try? await app.api.get("/api/me/usage")
        }
        .onChange(of: photo) { _, item in
            guard let item else { return }
            app.attempt {
                guard let data = try await item.loadTransferable(type: Data.self), let jpeg = ImageEncoding.jpeg(data, maxSide: 600) else { return }
                let r = try await app.api.uploadImage(jpeg, filename: "avatar.jpg", mime: "image/jpeg")
                struct Body: Encodable, Sendable { var avatarBlobId: String }
                let res: UserEnvelopeResponse = try await app.api.patch("/api/me", Body(avatarBlobId: r.blobId))
                app.library.me = res.user
            }
        }
        .alert("Delete your account?", isPresented: $deleting) {
            SecureField("Password", text: $deletePassword)
            Button("Cancel", role: .cancel) {}
            Button("Delete", role: .destructive) {
                struct Body: Encodable, Sendable { var password: String }
                let body = Body(password: deletePassword)
                app.attempt {
                    try await app.api.perform("DELETE", "/api/me", body)
                    await app.signOut(message: "Your account was deleted.")
                }
            }
        } message: {
            Text("Enter your password to confirm. This can't be undone.")
        }
    }

    private func saveProfile() {
        struct Body: Encodable, Sendable { var name: String; var email: String }
        let body = Body(name: name, email: email)
        app.attempt {
            let r: UserEnvelopeResponse = try await app.api.patch("/api/me", body)
            app.library.me = r.user
            app.show("Saved", tone: .success, systemImage: "checkmark")
        }
    }

    private func changePassword() {
        struct Body: Encodable, Sendable { var current: String; var next: String }
        let body = Body(current: current, next: next)
        app.attempt {
            try await app.api.perform("POST", "/api/me/password", body)
            current = ""
            next = ""
            app.show("Password changed", tone: .success, systemImage: "lock")
        }
    }
}

struct UserEnvelopeResponse: Decodable, Sendable { var user: User }

struct StorageSettings: View {
    @Environment(AppModel.self) private var app
    @State private var confirm = false

    var body: some View {
        Form {
            Section {
                LabeledContent("Downloads", value: ByteFormat.string(app.audio.offlineBytes))
                LabeledContent("Streaming Cache", value: ByteFormat.string(app.audio.streamCacheBytes))
                LabeledContent("Waiting to Upload", value: "\(app.uploads.activeCount)")
            }
            Section {
                Button("Clear Streaming Cache") { app.audio.clearStreamCache(); app.images.clearDiskCache() }
                Button("Remove All Downloads", role: .destructive) { confirm = true }
            } footer: {
                Text("The streaming cache refills as you listen. Files waiting to upload are never removed.")
            }
        }
        .navigationTitle("Storage")
        .confirmationDialog("Remove every download?", isPresented: $confirm, titleVisibility: .visible) {
            Button("Remove Downloads", role: .destructive) { app.audio.removeAllOffline() }
        }
    }
}

/// Accounts and invite codes (administrators only).
struct AdminSettings: View {
    @Environment(AppModel.self) private var app
    @State private var users: [AdminUser] = []
    @State private var invites: [InviteCode] = []

    var body: some View {
        Form {
            Section("Accounts") {
                ForEach(users) { u in
                    HStack {
                        VStack(alignment: .leading) {
                            Text(u.name)
                            Text("\(u.email) · \(ByteFormat.string(u.bytes ?? 0))").font(.caption).foregroundStyle(ScapeColor.onSurface2)
                        }
                        Spacer()
                        if u.isAdmin { Text("Admin").font(.caption.weight(.semibold)).foregroundStyle(.tint) }
                    }
                    .contextMenu {
                        if u.id != app.library.me?.id {
                            Button(u.isAdmin ? "Remove Admin" : "Make Admin", systemImage: "person.badge.key") {
                                struct Body: Encodable, Sendable { var isAdmin: Bool }
                                app.attempt {
                                    try await app.api.perform("PATCH", "/api/admin/users/\(u.id)", Body(isAdmin: !u.isAdmin))
                                    await load()
                                }
                            }
                            Button("Delete Account", systemImage: "trash", role: .destructive) {
                                app.attempt {
                                    try await app.api.perform("DELETE", "/api/admin/users/\(u.id)")
                                    await load()
                                }
                            }
                        }
                    }
                }
            }
            Section {
                ForEach(invites) { i in
                    HStack {
                        Text(i.code).font(.body.monospaced()).textSelection(.enabled)
                        Spacer()
                        Text(i.usedBy == nil ? (i.expiresAt.map { "Until \($0.date.formatted(date: .abbreviated, time: .omitted))" } ?? "Unused") : "Used")
                            .font(.caption).foregroundStyle(ScapeColor.onSurface2)
                    }
                    .swipeActions {
                        Button(role: .destructive) {
                            app.attempt {
                                try await app.api.perform("DELETE", "/api/admin/invites/\(i.code)")
                                await load()
                            }
                        } label: { Label("Delete", systemImage: "trash") }
                    }
                }
                Button("New Invite Code", systemImage: "plus") {
                    struct Body: Encodable, Sendable { var days: Int }
                    app.attempt {
                        let r: InviteCode = try await app.api.post("/api/admin/invites", Body(days: 14))
                        PlatformServices.copy(r.code)
                        app.show("Invite code copied", tone: .success, systemImage: "doc.on.doc")
                        await load()
                    }
                }
            } header: {
                Text("Invite Codes")
            } footer: {
                Text("When registration is by invitation, new people need a code.")
            }
        }
        .navigationTitle("Administration")
        .task { await load() }
    }

    private func load() async {
        users = (try? await app.api.get("/api/admin/users")) ?? users
        invites = (try? await app.api.get("/api/admin/invites")) ?? invites
    }
}
