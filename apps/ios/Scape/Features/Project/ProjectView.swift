import PhotosUI
import ScapeKit
import SwiftUI

/// A project: its cover and details, Play and Shuffle, and its tracks
/// (drag to reorder, swipe to star or delete).
struct ProjectView: View {
    @Environment(AppModel.self) private var app
    @Environment(Router.self) private var router
    @Environment(\.horizontalSizeClass) private var sizeClass
    let projectID: String
    @State private var editing = false
    @State private var confirmDelete = false

    var body: some View {
        if let project = app.library.projects[projectID], !project.isDeleted {
            content(project)
        } else {
            ContentUnavailableView("Project Not Available", systemImage: "rectangle.stack", description: Text("It was deleted, or you no longer have access."))
        }
    }

    private func content(_ project: Project) -> some View {
        let tracks = app.library.tracks(in: projectID)
        let canEdit = app.library.can(.edit, project: projectID)
        let move: ((IndexSet, Int) -> Void)? = canEdit ? { from, to in
            var ids = tracks.map(\.id)
            ids.move(fromOffsets: from, toOffset: to)
            app.reorder(.tracks, ids: ids)
        } : nil
        return List {
            Section {
                header(project, tracks: tracks)
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
                    .listRowSeparator(.hidden)
            }
            Section {
                ForEach(Array(tracks.enumerated()), id: \.element.id) { i, t in
                    NavigationLink(value: Route.track(t.id)) {
                        TrackRow(track: t, number: i + 1, showProject: false)
                    }
                    .contextMenu { TrackActions(track: t, queue: tracks.map(\.id)) }
                    .swipeActions(edge: .leading) {
                        Button { app.toggleStar(t) } label: { Label(t.starred ? "Unstar" : "Star", systemImage: t.starred ? "star.slash" : "star") }
                            .tint(.yellow)
                        Button { app.player.enqueueNext(t.id) } label: { Label("Play Next", systemImage: "text.line.first.and.arrowtriangle.forward") }
                            .tint(.indigo)
                    }
                    .swipeActions(edge: .trailing) {
                        if canEdit {
                            Button(role: .destructive) { app.trash(.tracks, t.id) } label: { Label("Delete", systemImage: "trash") }
                        }
                    }
                }
                .onMove(perform: move)
            } footer: {
                if !tracks.isEmpty {
                    Text("\(tracks.count) track\(tracks.count == 1 ? "" : "s") · \(TimeFormat.string(app.library.projectDuration(projectID)))")
                }
            }
            if tracks.isEmpty {
                ContentUnavailableView {
                    Label("No Tracks Yet", systemImage: "waveform")
                } description: {
                    Text("Import bounces into this project. Files with the same song name become versions of one track.")
                } actions: {
                    if canEdit {
                        Button("Import Audio") { router.importAudio(project: projectID) }.buttonStyle(.glassProminent)
                    }
                }
                .listRowBackground(Color.clear)
            }
        }
        .listStyle(.plain)
        .navigationTitle(project.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if canEdit {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Import Audio", systemImage: "plus") { router.importAudio(project: projectID) }
                }
            }
            if app.library.can(.share, project: projectID) {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Share", systemImage: "square.and.arrow.up") { router.sheet = .share(.project, projectID) }
                }
            }
            ToolbarItem(placement: .topBarTrailing) { moreMenu(project, canEdit: canEdit) }
        }
        .sheet(isPresented: $editing) { ProjectEditor(project: project) }
        .confirmationDialog("Delete “\(project.title)”?", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Move to Trash", role: .destructive) { app.trash(.projects, projectID); router.home.removeAll { $0 == .project(projectID) }; router.library.removeAll { $0 == .project(projectID) } }
        } message: {
            Text("It stays in the Trash for \(Int(app.settings.trashRetentionDays)) days.")
        }
        .dropDestination(for: AudioFileTransfer.self) { items, _ in
            guard canEdit else { return false }
            Task { await app.uploads.importFiles(items.map(\.url), target: .init(projectID: projectID)) }
            return !items.isEmpty
        }
    }

    private func header(_ project: Project, tracks: [Track]) -> some View {
        let ids = tracks.map(\.id)
        let layout = sizeClass == .regular ? AnyLayout(HStackLayout(alignment: .bottom, spacing: ScapeSpace.s7)) : AnyLayout(VStackLayout(spacing: ScapeSpace.s4))
        return layout {
            ArtworkView(blobID: project.artworkBlobId, cover: project.color, seed: project.id, cornerRadius: ScapeRadius.md)
                .frame(maxWidth: sizeClass == .regular ? 260 : 280)
                .shadow(color: .black.opacity(0.18), radius: 18, y: 8)
            VStack(alignment: sizeClass == .regular ? .leading : .center, spacing: ScapeSpace.s2) {
                Text(project.title)
                    .font(.title.weight(.bold))
                    .multilineTextAlignment(sizeClass == .regular ? .leading : .center)
                if !project.artist.isEmpty {
                    Text(project.artist).font(.title3).foregroundStyle(.tint)
                }
                Text(meta(project, count: tracks.count))
                    .font(.footnote)
                    .foregroundStyle(ScapeColor.onSurface2)
                if !project.description.isEmpty {
                    Text(project.description)
                        .font(.subheadline)
                        .foregroundStyle(ScapeColor.onSurface2)
                        .lineLimit(3)
                        .multilineTextAlignment(sizeClass == .regular ? .leading : .center)
                }
                HStack(spacing: ScapeSpace.s3) {
                    Button {
                        app.player.shuffle = false
                        app.player.play(tracks: ids)
                    } label: {
                        Label("Play", systemImage: "play.fill").frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.glassProminent)
                    Button {
                        app.player.shuffle = true
                        app.player.play(tracks: ids)
                    } label: {
                        Label("Shuffle", systemImage: "shuffle").frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.glass)
                }
                .controlSize(.large)
                .disabled(ids.isEmpty)
                .frame(maxWidth: 420)
                .padding(.top, ScapeSpace.s2)
            }
            .frame(maxWidth: .infinity, alignment: sizeClass == .regular ? .leading : .center)
        }
        .padding(ScapeSpace.s5)
    }

    private func meta(_ p: Project, count: Int) -> String {
        var parts: [String] = []
        if p.ownerId != app.library.me?.id { parts.append("Shared by \(app.library.name(ofUser: p.ownerId))") }
        if let d = p.releaseDate { parts.append("Release \(d.date.formatted(date: .abbreviated, time: .omitted))") }
        parts.append("Updated \(p.updatedAt.date.formatted(.relative(presentation: .named)))")
        return parts.joined(separator: " · ")
    }

    private func moreMenu(_ project: Project, canEdit: Bool) -> some View {
        Menu {
            if canEdit {
                Button("Edit Details", systemImage: "pencil") { editing = true }
            }
            Button("People", systemImage: "person.2") { router.sheet = .members(projectID) }
            Button("Listening", systemImage: "chart.bar") { router.push(.analytics(projectID: projectID)) }
            Divider()
            Button("Download All", systemImage: "arrow.down.circle") {
                app.audio.makeOffline(app.library.tracks(in: projectID).compactMap { app.library.currentVersion(of: $0) })
            }
            Button("Export ZIP", systemImage: "archivebox") { router.sheet = .exportProject(projectID) }
            if app.library.can(.delete, project: projectID) {
                Divider()
                Button("Delete Project", systemImage: "trash", role: .destructive) { confirmDelete = true }
            } else if project.ownerId != app.library.me?.id, let m = app.library.members(of: projectID).first(where: { $0.userId == app.library.me?.id }) {
                Divider()
                Button("Leave Project", systemImage: "rectangle.portrait.and.arrow.right", role: .destructive) {
                    app.attempt {
                        try await app.api.perform("DELETE", "/api/members/\(m.id)")
                        await app.sync?.reconcile()
                    }
                }
            }
        } label: {
            Label("More", systemImage: "ellipsis")
        }
    }
}

/// Edit title, artist, description, release date, cover colour and artwork.
struct ProjectEditor: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let project: Project
    @State private var title = ""
    @State private var artist = ""
    @State private var description = ""
    @State private var hasRelease = false
    @State private var release = Date()
    @State private var color = "cover-1"
    @State private var photo: PhotosPickerItem?
    @State private var uploading = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    HStack {
                        Spacer()
                        ArtworkView(blobID: project.artworkBlobId, cover: color, seed: project.id, cornerRadius: ScapeRadius.md)
                            .frame(width: 160)
                            .overlay { if uploading { ProgressView().padding().glassEffect(.regular, in: .circle) } }
                        Spacer()
                    }
                    .listRowBackground(Color.clear)
                    PhotosPicker(selection: $photo, matching: .images) {
                        Label(project.artworkBlobId == nil ? "Choose Artwork" : "Replace Artwork", systemImage: "photo")
                    }
                    if project.artworkBlobId != nil {
                        Button("Remove Artwork", systemImage: "xmark.circle", role: .destructive) {
                            app.updateProject(project.id, ["artworkBlobId": nil])
                        }
                    }
                }
                Section("Details") {
                    TextField("Title", text: $title)
                    TextField("Artist", text: $artist)
                    TextField("Description", text: $description, axis: .vertical).lineLimit(3...8)
                }
                Section {
                    Toggle("Release Date", isOn: $hasRelease.animation())
                    if hasRelease { DatePicker("Date", selection: $release, displayedComponents: .date) }
                }
                Section("Cover Colour") {
                    ScrollView(.horizontal) {
                        HStack(spacing: ScapeSpace.s3) {
                            ForEach(LibraryRules.coverColors, id: \.self) { c in
                                Button { color = c } label: {
                                    Circle().fill(ScapeColor.cover(c))
                                        .frame(width: 36, height: 36)
                                        .overlay { if c == color { Image(systemName: "checkmark").foregroundStyle(.white).font(.caption.weight(.bold)) } }
                                        .overlay(Circle().strokeBorder(ScapeColor.outline, lineWidth: 1))
                                }
                                .buttonStyle(.plain)
                                .accessibilityLabel("Colour \(c.replacingOccurrences(of: "cover-", with: ""))")
                                .accessibilityAddTraits(c == color ? .isSelected : [])
                            }
                        }
                        .padding(.vertical, ScapeSpace.s1)
                    }
                    .scrollIndicators(.hidden)
                }
            }
            .navigationTitle("Edit Project")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel", systemImage: "xmark") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { Button("Save", systemImage: "checkmark") { save() }.disabled(title.trimmingCharacters(in: .whitespaces).isEmpty) }
            }
            .onAppear {
                title = project.title
                artist = project.artist
                description = project.description
                hasRelease = project.releaseDate != nil
                release = project.releaseDate?.date ?? Date()
                color = project.color
            }
            .onChange(of: photo) { _, item in
                guard let item else { return }
                uploading = true
                Task {
                    defer { uploading = false }
                    do {
                        guard let data = try await item.loadTransferable(type: Data.self), let jpeg = ImageEncoding.jpeg(data) else { return }
                        try await app.setArtwork(jpeg, on: .projects, id: project.id)
                    } catch {
                        app.show(error)
                    }
                }
            }
        }
    }

    private func save() {
        app.updateProject(project.id, [
            "title": .string(title.trimmingCharacters(in: .whitespaces)),
            "artist": .string(artist),
            "description": .string(description),
            "releaseDate": hasRelease ? .number((release.timeIntervalSince1970 * 1000).rounded()) : .null,
            "color": .string(color),
        ])
        dismiss()
    }
}

enum ImageEncoding {
    /// Square-ish JPEG, at most 2000 px, for artwork and avatars.
    static func jpeg(_ data: Data, maxSide: CGFloat = 2000) -> Data? {
        guard let image = UIImage(data: data) else { return nil }
        let s = image.size
        let scale = min(1, maxSide / max(s.width, s.height))
        let size = CGSize(width: (s.width * scale).rounded(), height: (s.height * scale).rounded())
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        let resized = UIGraphicsImageRenderer(size: size, format: format).image { _ in image.draw(in: CGRect(origin: .zero, size: size)) }
        return resized.jpegData(compressionQuality: 0.88)
    }
}
