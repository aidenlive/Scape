import ScapeKit
import SwiftUI

/// Opens a share link inside the app, as a listener would: password if
/// needed, the tracks, notes if allowed, download if allowed.
struct GuestShareView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let token: String

    @State private var view: ShareView?
    /// Set when the link needs a password: what to call it.
    @State private var locked: String?
    @State private var password = ""
    @State private var session: String?
    @State private var error: String?
    @State private var listenerName = UserDefaults.standard.string(forKey: "scape.listenerName") ?? ""
    @State private var note = ""
    @State private var noteTrack: PublicTrack?
    private let listenerKey: String = {
        if let k = UserDefaults.standard.string(forKey: "scape.listenerKey") { return k }
        let k = UUID().uuidString.lowercased()
        UserDefaults.standard.set(k, forKey: "scape.listenerKey")
        return k
    }()

    private var headers: [String: String] { session.map { ["x-share-session": $0] } ?? [:] }

    var body: some View {
        NavigationStack {
            Group {
                if let view {
                    content(view)
                } else if let locked {
                    Form {
                        Section {
                            Text("\(locked) is protected by a password.").font(.headline)
                            SecureField("Password", text: $password).textContentType(.password).onSubmit(unlock)
                            Button("Open", action: unlock).disabled(password.isEmpty)
                        }
                        if let error { Section { Text(error).foregroundStyle(ScapeColor.error) } }
                    }
                } else if let error {
                    ContentUnavailableView("Link Unavailable", systemImage: "link.badge.minus", description: Text(error))
                } else {
                    ProgressView()
                }
            }
            .navigationTitle(view?.title ?? "Shared")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark") { dismiss() } } }
        }
        .task { await load() }
    }

    private func content(_ v: ShareView) -> some View {
        List {
            Section {
                VStack(spacing: ScapeSpace.s3) {
                    ArtworkView(blobID: v.artworkBlobId, cover: v.color, seed: token, cornerRadius: ScapeRadius.md,
                                path: v.artworkBlobId.map { "/api/s/\(token)/image/\($0)" }, headers: headers)
                        .frame(maxWidth: 240)
                    Text(v.title).font(.title2.weight(.bold)).multilineTextAlignment(.center)
                    Text([v.artist, "Shared by \(v.owner.name)"].filter { !$0.isEmpty }.joined(separator: " · "))
                        .font(.subheadline).foregroundStyle(ScapeColor.onSurface2)
                    if !v.description.isEmpty { Text(v.description).font(.subheadline).multilineTextAlignment(.center) }
                    Button { play(v, at: 0) } label: { Label("Play", systemImage: "play.fill").frame(maxWidth: 260) }
                        .buttonStyle(.glassProminent)
                        .controlSize(.large)
                        .disabled(v.tracks.isEmpty || (v.link.requireName && listenerName.isEmpty))
                    if v.link.requireName {
                        TextField("Your name", text: $listenerName).textContentType(.name).multilineTextAlignment(.center)
                    }
                }
                .frame(maxWidth: .infinity)
                .listRowBackground(Color.clear)
            }
            Section {
                ForEach(Array(v.tracks.enumerated()), id: \.element.id) { i, t in
                    Button { play(v, at: i) } label: {
                        HStack {
                            Text("\(i + 1)").monospacedDigit().foregroundStyle(ScapeColor.onSurface3).frame(width: 24)
                            VStack(alignment: .leading) {
                                Text(t.title)
                                if let cv = t.currentVersion { Text(cv.label).font(.caption).foregroundStyle(ScapeColor.onSurface2) }
                            }
                            Spacer()
                            Text(TimeFormat.string(t.currentVersion?.duration ?? 0)).font(.scapeTimecode).foregroundStyle(ScapeColor.onSurface3)
                        }
                    }
                    .foregroundStyle(ScapeColor.onSurface)
                    .contextMenu {
                        if v.link.allowComments { Button("Leave a Note", systemImage: "text.bubble") { noteTrack = t } }
                        if v.link.allowDownload { Button("Download", systemImage: "arrow.down.circle") { download(t) } }
                    }
                }
            }
            if v.link.showNotes && !v.comments.isEmpty {
                Section("Notes") {
                    ForEach(v.comments) { c in
                        VStack(alignment: .leading, spacing: 2) {
                            Text("\(c.authorName.isEmpty ? "Listener" : c.authorName)\(c.at.map { " · \(TimeFormat.string($0))" } ?? "")").font(.caption.weight(.semibold))
                            Text(c.body)
                        }
                    }
                }
            }
        }
        .alert("Note on “\(noteTrack?.title ?? "")”", isPresented: Binding(get: { noteTrack != nil }, set: { if !$0 { noteTrack = nil } })) {
            if listenerName.isEmpty { TextField("Your name", text: $listenerName) }
            TextField("What do you hear?", text: $note)
            Button("Cancel", role: .cancel) {}
            Button("Send") { if let t = noteTrack { sendNote(t) } }
        } message: {
            if app.player.current?.share?.version.id == noteTrack?.currentVersion?.id {
                Text("At \(TimeFormat.string(app.player.position))")
            }
        }
    }

    private func load() async {
        do {
            view = try await app.api.get("/api/s/\(token)", extraHeaders: headers)
            locked = nil
            struct Open: Encodable, Sendable { var listenerKey: String; var name: String? }
            try? await app.api.perform("POST", "/api/s/\(token)/open", Open(listenerKey: listenerKey, name: listenerName.isEmpty ? nil : listenerName), extraHeaders: headers)
        } catch let e as APIError where e.status == 401 {
            // The 401 body describes the lock: title and owner.
            var info: ShareLocked?
            if let req = try? await app.api.authorizedRequest("/api/s/\(token)"), let result = try? await URLSession.shared.data(for: req) {
                info = try? JSONDecoder().decode(ShareLocked.self, from: result.0)
            }
            locked = info.map { "“\($0.title)” from \($0.owner.name)" } ?? "This link"
        } catch {
            self.error = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
        }
    }

    private func unlock() {
        struct Body: Encodable, Sendable { var password: String }
        struct Session: Decodable, Sendable { var session: String }
        let body = Body(password: password)
        Task {
            do {
                let s: Session = try await app.api.post("/api/s/\(token)/unlock", body)
                session = s.session
                error = nil
                await load()
            } catch {
                self.error = "That password didn't work."
            }
        }
    }

    private func play(_ v: ShareView, at index: Int) {
        if !listenerName.isEmpty { UserDefaults.standard.set(listenerName, forKey: "scape.listenerName") }
        let items = v.tracks.compactMap { t -> ShareSource? in
            guard let ver = t.currentVersion else { return nil }
            return ShareSource(token: token, session: session, listenerKey: listenerKey, listenerName: listenerName.isEmpty ? nil : listenerName,
                               title: t.title, artist: v.artist.isEmpty ? v.owner.name : v.artist, artworkBlobID: nil, version: ver)
        }
        app.player.playShare(items, startAt: index)
    }

    private func sendNote(_ t: PublicTrack) {
        struct Body: Encodable, Sendable { var name: String; var body: String; var at: Double?; var trackId: String; var versionId: String? }
        let at = app.player.current?.share?.version.id == t.currentVersion?.id ? app.player.position : nil
        let body = Body(name: listenerName.isEmpty ? "Listener" : listenerName, body: note, at: at, trackId: t.id, versionId: t.currentVersion?.id)
        app.attempt {
            struct Envelope: Decodable, Sendable { var comment: Comment }
            let r: Envelope = try await app.api.post("/api/s/\(token)/comments", body, extraHeaders: headers)
            if var v = view { v.comments.append(r.comment); view = v }
            note = ""
            app.show("Note sent", tone: .success, systemImage: "text.bubble")
        }
    }

    private func download(_ t: PublicTrack) {
        struct Body: Encodable, Sendable { var versionId: String; var listenerKey: String }
        guard let ver = t.currentVersion else { return }
        app.attempt {
            let r: DownloadURLResponse = try await app.api.post("/api/s/\(token)/download", Body(versionId: ver.id, listenerKey: listenerKey), extraHeaders: headers)
            let remote = try await app.api.absolute(r.url)
            await UIApplication.shared.open(remote)
        }
    }
}
