import PhotosUI
import ScapeKit
import SwiftUI

/// All collections or all playlists.
struct CollectionsView: View {
    @Environment(AppModel.self) private var app
    @Environment(Router.self) private var router
    var kind: CollectionKind
    @State private var naming = false
    @State private var name = ""

    var body: some View {
        let items = app.library.liveCollections(kind)
        ScrollView {
            if items.isEmpty {
                ContentUnavailableView(
                    kind == .playlist ? "No Playlists" : "No Collections",
                    systemImage: kind == .playlist ? "music.note.list" : "square.grid.2x2",
                    description: Text(kind == .playlist ? "Playlists sequence tracks from any project, like a set or a running order." : "Collections gather tracks across projects, like a pitch pack or a release.")
                )
                .padding(.top, ScapeSpace.s10)
            } else {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 150, maximum: 240), spacing: ScapeSpace.s4)], alignment: .leading, spacing: ScapeSpace.s5) {
                    ForEach(items) { c in
                        NavigationLink(value: Route.collection(c.id)) {
                            VStack(alignment: .leading, spacing: ScapeSpace.s2) {
                                ArtworkView(blobID: c.artworkBlobId, cover: c.color, seed: c.id)
                                Text(c.title).font(.subheadline.weight(.semibold)).lineLimit(1)
                                Text("\(app.library.items(in: c.id).count) tracks").font(.caption).foregroundStyle(ScapeColor.onSurface2)
                            }
                            .accessibilityElement(children: .combine)
                        }
                        .buttonStyle(.plain)
                        .contextMenu {
                            Button("Play", systemImage: "play") { app.player.play(tracks: app.library.items(in: c.id).map(\.trackId)) }
                            Button("Share Link…", systemImage: "link") { router.sheet = .share(.collection, c.id) }
                            Button("Delete", systemImage: "trash", role: .destructive) { app.trash(.collections, c.id) }
                        }
                    }
                }
                .padding()
            }
        }
        .navigationTitle(kind == .playlist ? "Playlists" : "Collections")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("New", systemImage: "plus") { name = ""; naming = true }
            }
        }
        .alert(kind == .playlist ? "New Playlist" : "New Collection", isPresented: $naming) {
            TextField("Name", text: $name)
            Button("Cancel", role: .cancel) {}
            Button("Create") {
                Task {
                    let id = await app.createCollection(title: name.isEmpty ? "Untitled" : name, kind: kind)
                    router.push(.collection(id))
                }
            }
        }
    }
}

/// A collection or playlist: its tracks in order, reorderable.
struct CollectionView: View {
    @Environment(AppModel.self) private var app
    @Environment(Router.self) private var router
    let collectionID: String
    @State private var editing = false

    var body: some View {
        if let c = app.library.collections[collectionID], !c.isDeleted {
            let items = app.library.items(in: c.id)
            let ids = items.map(\.trackId)
            List {
                Section {
                    VStack(spacing: ScapeSpace.s3) {
                        ArtworkView(blobID: c.artworkBlobId, cover: c.color, seed: c.id, cornerRadius: ScapeRadius.md)
                            .frame(maxWidth: 240)
                        Text(c.title).font(.title.weight(.bold)).multilineTextAlignment(.center)
                        if !c.description.isEmpty {
                            Text(c.description).font(.subheadline).foregroundStyle(ScapeColor.onSurface2).multilineTextAlignment(.center)
                        }
                        HStack(spacing: ScapeSpace.s3) {
                            Button { app.player.shuffle = false; app.player.play(tracks: ids, versions: pins(items)) } label: { Label("Play", systemImage: "play.fill").frame(maxWidth: .infinity) }
                                .buttonStyle(.glassProminent)
                            Button { app.player.shuffle = true; app.player.play(tracks: ids, versions: pins(items)) } label: { Label("Shuffle", systemImage: "shuffle").frame(maxWidth: .infinity) }
                                .buttonStyle(.glass)
                        }
                        .controlSize(.large)
                        .disabled(ids.isEmpty)
                        .frame(maxWidth: 420)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, ScapeSpace.s4)
                    .listRowBackground(Color.clear)
                    .listRowSeparator(.hidden)
                }
                Section {
                    ForEach(Array(items.enumerated()), id: \.element.id) { i, item in
                        if let t = app.library.tracks[item.trackId] {
                            NavigationLink(value: Route.track(t.id)) {
                                TrackRow(track: t, number: c.kind == .playlist ? i + 1 : nil)
                            }
                            .contextMenu { TrackActions(track: t, queue: ids) }
                            .swipeActions {
                                Button(role: .destructive) { app.removeItem(item) } label: { Label("Remove", systemImage: "minus.circle") }
                            }
                        }
                    }
                    .onMove { from, to in
                        var ordered = items.map(\.id)
                        ordered.move(fromOffsets: from, toOffset: to)
                        app.reorder(.collectionItems, ids: ordered)
                    }
                } footer: {
                    if items.isEmpty { Text("Add tracks from their menu: Add to Playlist.") }
                }
            }
            .listStyle(.plain)
            .navigationTitle(c.title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Share", systemImage: "square.and.arrow.up") { router.sheet = .share(.collection, c.id) }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Menu("More", systemImage: "ellipsis") {
                        Button("Edit Details", systemImage: "pencil") { editing = true }
                        Button(c.kind == .playlist ? "Make a Collection" : "Make a Playlist", systemImage: "arrow.left.arrow.right") {
                            app.updateCollection(c.id, ["kind": .string(c.kind == .playlist ? "collection" : "playlist")])
                        }
                        Button("Download", systemImage: "arrow.down.circle") {
                            app.audio.makeOffline(items.compactMap { item in app.library.tracks[item.trackId].flatMap { app.library.currentVersion(of: $0) } })
                        }
                        Divider()
                        Button("Delete", systemImage: "trash", role: .destructive) { app.trash(.collections, c.id) }
                    }
                }
            }
            .sheet(isPresented: $editing) { CollectionEditor(collection: c) }
        } else {
            ContentUnavailableView("Not Available", systemImage: "square.grid.2x2")
        }
    }

    private func pins(_ items: [CollectionItem]) -> [String: String] {
        Dictionary(items.compactMap { i in i.versionId.map { (i.trackId, $0) } }, uniquingKeysWith: { a, _ in a })
    }
}

struct CollectionEditor: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let collection: CollectionRecord
    @State private var title = ""
    @State private var description = ""
    @State private var photo: PhotosPickerItem?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Title", text: $title)
                    TextField("Description", text: $description, axis: .vertical).lineLimit(2...6)
                }
                Section {
                    PhotosPicker(selection: $photo, matching: .images) { Label("Artwork", systemImage: "photo") }
                }
            }
            .navigationTitle("Edit")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel", systemImage: "xmark") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save", systemImage: "checkmark") {
                        app.updateCollection(collection.id, ["title": .string(title), "description": .string(description)])
                        dismiss()
                    }
                }
            }
            .onAppear { title = collection.title; description = collection.description }
            .onChange(of: photo) { _, item in
                guard let item else { return }
                app.attempt {
                    guard let data = try await item.loadTransferable(type: Data.self), let jpeg = ImageEncoding.jpeg(data) else { return }
                    try await app.setArtwork(jpeg, on: .collections, id: collection.id)
                }
            }
        }
    }
}

/// Pick collections or playlists to add tracks to.
struct AddToCollectionView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let trackIDs: [String]
    @State private var newName = ""
    @State private var naming: CollectionKind?

    var body: some View {
        NavigationStack {
            List {
                Section("Playlists") {
                    ForEach(app.library.liveCollections(.playlist)) { c in row(c) }
                    Button("New Playlist…", systemImage: "plus") { newName = ""; naming = .playlist }
                }
                Section("Collections") {
                    ForEach(app.library.liveCollections(.collection)) { c in row(c) }
                    Button("New Collection…", systemImage: "plus") { newName = ""; naming = .collection }
                }
            }
            .navigationTitle("Add to…")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel", systemImage: "xmark") { dismiss() } } }
            .alert(naming == .playlist ? "New Playlist" : "New Collection", isPresented: Binding(get: { naming != nil }, set: { if !$0 { naming = nil } })) {
                TextField("Name", text: $newName)
                Button("Cancel", role: .cancel) {}
                Button("Create and Add") {
                    let kind = naming ?? .playlist
                    Task {
                        let id = await app.createCollection(title: newName.isEmpty ? "Untitled" : newName, kind: kind)
                        app.add(trackIDs: trackIDs, to: id)
                        dismiss()
                    }
                }
            }
        }
    }

    private func row(_ c: CollectionRecord) -> some View {
        Button {
            app.add(trackIDs: trackIDs, to: c.id)
            dismiss()
        } label: {
            HStack(spacing: ScapeSpace.s3) {
                ArtworkView(blobID: c.artworkBlobId, cover: c.color, seed: c.id, cornerRadius: 6).frame(width: 40)
                Text(c.title).foregroundStyle(ScapeColor.onSurface)
                Spacer()
                Text("\(app.library.items(in: c.id).count)").foregroundStyle(ScapeColor.onSurface3)
            }
        }
    }
}

/// Projects other people shared with this account.
struct SharedView: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        let projects = app.library.sharedProjects.sorted { $0.updatedAt > $1.updatedAt }
        List(projects) { p in
            NavigationLink(value: Route.project(p.id)) {
                HStack {
                    ProjectRow(project: p)
                    Text(app.library.role(in: p.id)?.label ?? "").font(.caption).foregroundStyle(ScapeColor.onSurface3)
                }
            }
            .contextMenu { ProjectActions(project: p) }
        }
        .listStyle(.plain)
        .overlay {
            if projects.isEmpty {
                ContentUnavailableView("Nothing Shared Yet", systemImage: "person.2", description: Text("When someone invites you to a project, it appears here."))
            }
        }
        .navigationTitle("Shared with Me")
    }
}

struct StarredView: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        let tracks = app.library.starredTracks
        List(tracks) { t in
            NavigationLink(value: Route.track(t.id)) { TrackRow(track: t) }
                .contextMenu { TrackActions(track: t, queue: tracks.map(\.id)) }
                .swipeActions { Button { app.toggleStar(t) } label: { Label("Unstar", systemImage: "star.slash") } }
        }
        .listStyle(.plain)
        .overlay { if tracks.isEmpty { ContentUnavailableView("No Starred Tracks", systemImage: "star", description: Text("Star the takes you keep coming back to.")) } }
        .navigationTitle("Starred")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("Play", systemImage: "play.fill") { app.player.play(tracks: tracks.map(\.id)) }.disabled(tracks.isEmpty)
            }
        }
    }
}

/// What's kept on this device, and how much space it takes.
struct OfflineView: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        let versions = app.library.versions.values.filter { app.audio.isOffline($0) && !$0.isDeleted }
        let tracks = Set(versions.map(\.trackId)).compactMap { app.library.tracks[$0] }.sorted { $0.title < $1.title }
        List {
            Section {
                ForEach(tracks) { t in
                    NavigationLink(value: Route.track(t.id)) { TrackRow(track: t) }
                        .swipeActions {
                            Button(role: .destructive) { app.audio.removeOffline(versions.filter { $0.trackId == t.id }) } label: { Label("Remove", systemImage: "trash") }
                        }
                }
            } footer: {
                Text("\(ByteFormat.string(app.audio.offlineBytes)) on this device. Starred tracks download automatically when that's on in Settings.")
            }
        }
        .overlay { if tracks.isEmpty { ContentUnavailableView("Nothing Downloaded", systemImage: "arrow.down.circle", description: Text("Download a track, project or playlist from its menu to play it without a connection.")) } }
        .navigationTitle("Downloaded")
    }
}

/// Trashed projects, tracks, versions, collections and folders.
struct TrashView: View {
    @Environment(AppModel.self) private var app
    @State private var confirmEmpty = false

    var body: some View {
        let items = app.library.trash
        List(items) { item in
            VStack(alignment: .leading, spacing: 2) {
                Text(item.title)
                Text("\(item.detail) · deleted \(item.deletedAt.date.formatted(.relative(presentation: .named)))")
                    .font(.caption).foregroundStyle(ScapeColor.onSurface2)
            }
            .swipeActions(edge: .leading) {
                Button { app.restore(item.table, item.id) } label: { Label("Restore", systemImage: "arrow.uturn.backward") }.tint(.green)
            }
            .swipeActions(edge: .trailing) {
                if item.table != .comments {
                    Button(role: .destructive) { app.attempt { try await app.purge(item.table, item.id) } } label: { Label("Delete Now", systemImage: "trash") }
                }
            }
            .contextMenu {
                Button("Restore", systemImage: "arrow.uturn.backward") { app.restore(item.table, item.id) }
                Button("Delete Permanently", systemImage: "trash", role: .destructive) { app.attempt { try await app.purge(item.table, item.id) } }
            }
        }
        .overlay { if items.isEmpty { ContentUnavailableView("Trash Is Empty", systemImage: "trash") } }
        .navigationTitle("Trash")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("Empty", role: .destructive) { confirmEmpty = true }.disabled(items.isEmpty)
            }
        }
        .confirmationDialog("Delete everything in the Trash?", isPresented: $confirmEmpty, titleVisibility: .visible) {
            Button("Empty Trash", role: .destructive) { app.attempt { try await app.emptyTrash() } }
        } message: {
            Text("Audio and its versions are removed from the server. This can't be undone.")
        }
    }
}
