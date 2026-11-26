import ScapeKit
import SwiftUI

/// Projects (in folders), with links to collections, playlists, shared work,
/// downloads, share links and the trash.
struct LibraryView: View {
    @Environment(AppModel.self) private var app
    @Environment(Router.self) private var router

    var body: some View {
        ProjectBrowser(folderID: nil)
            .navigationTitle("Library")
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { AccountButton() }
                ToolbarItem(placement: .topBarTrailing) { UploadsButton() }
                ToolbarItem(placement: .topBarTrailing) { SortMenu() }
                ToolbarItem(placement: .topBarTrailing) { AddMenu() }
            }
    }
}

/// One level of the project tree: shortcuts (root only), folders, then projects.
struct ProjectBrowser: View {
    @Environment(AppModel.self) private var app
    @Environment(Router.self) private var router
    var folderID: String?
    @State private var newFolder = false
    @State private var folderName = ""
    @State private var renaming: Folder?

    var body: some View {
        let folders = app.library.folderChildren(folderID)
        let projects = sortedProjects
        ScrollView {
            VStack(alignment: .leading, spacing: ScapeSpace.s6) {
                if folderID == nil { shortcuts }
                if !folders.isEmpty || folderID == nil {
                    VStack(alignment: .leading, spacing: ScapeSpace.s3) {
                        SectionHeader(title: "Folders") {
                            Button("New Folder", systemImage: "folder.badge.plus") { folderName = ""; newFolder = true }
                                .labelStyle(.iconOnly)
                        }
                        if folders.isEmpty {
                            Text("Group projects into folders. Long-press a project to move it.")
                                .font(.footnote)
                                .foregroundStyle(ScapeColor.onSurface2)
                        } else {
                            LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: ScapeSpace.s3)], spacing: ScapeSpace.s3) {
                                ForEach(folders) { f in
                                    NavigationLink(value: Route.folder(f.id)) {
                                        Label(f.name, systemImage: "folder")
                                            .lineLimit(1)
                                            .frame(maxWidth: .infinity, alignment: .leading)
                                            .padding(ScapeSpace.s3)
                                            .background(ScapeColor.surface, in: .rect(cornerRadius: ScapeRadius.sm))
                                    }
                                    .buttonStyle(.plain)
                                    .contextMenu { FolderActions(folder: f) { renaming = f } }
                                }
                            }
                        }
                    }
                    .padding(.horizontal)
                }
                VStack(alignment: .leading, spacing: ScapeSpace.s3) {
                    SectionHeader(title: "Projects") {
                        Text("\(projects.count)").foregroundStyle(ScapeColor.onSurface3)
                    }
                    .padding(.horizontal)
                    if projects.isEmpty {
                        ContentUnavailableView("No Projects Here", systemImage: "rectangle.stack", description: Text(folderID == nil ? "Import audio or create a project with the + button." : "Move projects here from their menu."))
                    } else if app.settings.libraryGrid {
                        LazyVGrid(columns: [GridItem(.adaptive(minimum: 150, maximum: 240), spacing: ScapeSpace.s4)], alignment: .leading, spacing: ScapeSpace.s5) {
                            ForEach(projects) { p in
                                NavigationLink(value: Route.project(p.id)) { ProjectTile(project: p) }
                                    .buttonStyle(.plain)
                                    .contextMenu { ProjectActions(project: p) }
                            }
                        }
                        .padding(.horizontal)
                    } else {
                        LazyVStack(spacing: 0) {
                            ForEach(projects) { p in
                                NavigationLink(value: Route.project(p.id)) { ProjectRow(project: p) }
                                    .buttonStyle(.plain)
                                    .padding(.vertical, ScapeSpace.s2)
                                    .contextMenu { ProjectActions(project: p) }
                                Divider().padding(.leading, 64)
                            }
                        }
                        .padding(.horizontal)
                    }
                }
            }
            .padding(.vertical, ScapeSpace.s3)
        }
        .refreshable { await app.sync?.pull() }
        .dropDestination(for: AudioFileTransfer.self) { items, _ in
            router.importQueue.append(contentsOf: items.map(\.url))
            return !items.isEmpty
        }
        .modifier(FolderRenameAlert(folder: $renaming))
        .alert("New Folder", isPresented: $newFolder) {
            TextField("Name", text: $folderName)
            Button("Cancel", role: .cancel) {}
            Button("Create") {
                let name = folderName.trimmingCharacters(in: .whitespaces)
                Task { await app.createFolder(name: name.isEmpty ? "New Folder" : name, parentID: folderID) }
            }
        }
    }

    private var sortedProjects: [Project] {
        let mine = app.library.myProjects.filter { $0.folderId == folderID }
        let sorted = Sorting.sorted(mine, by: app.settings.defaultSort, ascending: app.settings.sortAscending) { p in
            var f = SortFields(title: p.title)
            f.artist = p.artist
            f.position = p.position
            f.createdAt = p.createdAt
            f.updatedAt = p.updatedAt
            f.releaseDate = p.releaseDate ?? 0
            f.duration = app.library.projectDuration(p.id)
            return f
        }
        return sorted.filter(\.pinned) + sorted.filter { !$0.pinned }
    }

    private var shortcuts: some View {
        VStack(spacing: 0) {
            shortcut("Collections", "square.grid.2x2", .collections(.collection), count: app.library.liveCollections(.collection).count)
            shortcut("Playlists", "music.note.list", .collections(.playlist), count: app.library.liveCollections(.playlist).count)
            shortcut("Shared with Me", "person.2", .shared, count: app.library.sharedProjects.count)
            shortcut("Starred", "star", .starred, count: app.library.starredTracks.count)
            shortcut("Downloaded", "arrow.down.circle", .offline, count: app.audio.offline.count)
            shortcut("Share Links", "link", .shareLinks, count: app.library.allShareLinks.count)
            shortcut("Trash", "trash", .trash, count: app.library.trash.count, last: true)
        }
        .background(ScapeColor.surface, in: .rect(cornerRadius: ScapeRadius.md))
        .padding(.horizontal)
    }

    private func shortcut(_ title: String, _ icon: String, _ route: Route, count: Int, last: Bool = false) -> some View {
        VStack(spacing: 0) {
            NavigationLink(value: route) {
                HStack(spacing: ScapeSpace.s3) {
                    Image(systemName: icon)
                        .foregroundStyle(.tint)
                        .frame(width: 28)
                    Text(title)
                    Spacer()
                    if count > 0 { Text("\(count)").foregroundStyle(ScapeColor.onSurface3) }
                    Image(systemName: "chevron.forward")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(ScapeColor.onSurface3)
                }
                .padding(.horizontal, ScapeSpace.s4)
                .frame(minHeight: 48)
                .contentShape(.rect)
            }
            .buttonStyle(.plain)
            if !last { Divider().padding(.leading, 56) }
        }
    }
}

struct FolderView: View {
    @Environment(AppModel.self) private var app
    var folderID: String
    @State private var renaming: Folder?

    var body: some View {
        let folder = app.library.folders[folderID]
        ProjectBrowser(folderID: folderID)
            .navigationTitle(folder?.name ?? "Folder")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) { SortMenu() }
                if let folder {
                    ToolbarItem(placement: .topBarTrailing) {
                        Menu("Folder", systemImage: "ellipsis") { FolderActions(folder: folder) { renaming = folder } }
                    }
                }
            }
            .modifier(FolderRenameAlert(folder: $renaming))
    }
}

struct FolderActions: View {
    @Environment(AppModel.self) private var app
    var folder: Folder
    var rename: () -> Void

    var body: some View {
        Button("Rename", systemImage: "pencil", action: rename)
        Button("Delete Folder", systemImage: "trash", role: .destructive) {
            for p in app.library.myProjects where p.folderId == folder.id { app.move(project: p.id, toFolder: folder.parentId) }
            app.trash(.folders, folder.id)
        }
    }
}

/// Renames a folder; attach where the folder actions are shown.
struct FolderRenameAlert: ViewModifier {
    @Environment(AppModel.self) private var app
    @Binding var folder: Folder?
    @State private var name = ""

    func body(content: Content) -> some View {
        content
            .alert("Rename Folder", isPresented: Binding(get: { folder != nil }, set: { if !$0 { folder = nil } })) {
                TextField("Name", text: $name)
                Button("Cancel", role: .cancel) {}
                Button("Save") { if let f = folder { app.renameFolder(f.id, name) } }
            }
            .onChange(of: folder?.id) { _, _ in name = folder?.name ?? "" }
    }
}

/// Sort key, direction and grid or list, saved to the account's settings.
struct SortMenu: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        @Bindable var settings = app.settings
        Menu {
            Picker("Sort By", selection: $settings.defaultSort) {
                ForEach([SortKey.updated, .created, .title, .artist, .releaseDate, .duration, .manual], id: \.self) { k in
                    Text(k.label).tag(k)
                }
            }
            Picker("Order", selection: $settings.sortAscending) {
                Label("Ascending", systemImage: "arrow.up").tag(true)
                Label("Descending", systemImage: "arrow.down").tag(false)
            }
            Divider()
            Picker("View", selection: $settings.libraryGrid) {
                Label("Grid", systemImage: "square.grid.2x2").tag(true)
                Label("List", systemImage: "list.bullet").tag(false)
            }
        } label: {
            Label("Sort and View", systemImage: "arrow.up.arrow.down")
        }
    }
}
