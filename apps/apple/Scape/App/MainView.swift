import ScapeKit
import SwiftUI
import UniformTypeIdentifiers

/// The signed-in app. iPhone has a tab bar with the mini player as its
/// accessory; iPad and Mac show the same tabs as a sidebar. On a Mac the player
/// is a glass bar along the bottom and Now Playing opens in its own window.
struct MainView: View {
    @Environment(AppModel.self) private var app
    @Environment(Router.self) private var router
    #if os(iOS)
    @Namespace private var playerTransition
    #else
    @Environment(\.openWindow) private var openWindow
    #endif

    var body: some View {
        @Bindable var router = router
        @Bindable var player: Player = app.player
        TabView(selection: $router.tab) {
            Tab("Home", systemImage: "house", value: AppTab.home) {
                NavigationStack(path: $router.home) { HomeView().routeDestinations() }
            }
            Tab("Library", systemImage: "square.stack", value: AppTab.library) {
                NavigationStack(path: $router.library) { LibraryView().routeDestinations() }
            }
            Tab("Studio", systemImage: "waveform.badge.mic", value: AppTab.studio) {
                NavigationStack(path: $router.studio) { StudioListView().routeDestinations() }
            }
            Tab("Activity", systemImage: "bell", value: AppTab.activity) {
                NavigationStack(path: $router.activity) { ActivityView().routeDestinations() }
            }
            .badge(app.inbox.unread)
            Tab(value: AppTab.search, role: .search) {
                NavigationStack(path: $router.search) { SearchView().routeDestinations() }
            }
        }
        .tabViewStyle(.sidebarAdaptable)
        #if os(iOS)
        .tabBarMinimizeBehavior(.onScrollDown)
        .tabViewBottomAccessory {
            MiniPlayer()
                .matchedTransitionSource(id: "now-playing", in: playerTransition)
        }
        .fullScreenCover(isPresented: $player.nowPlayingPresented) {
            NowPlayingView()
                .navigationTransition(.zoom(sourceID: "now-playing", in: playerTransition))
        }
        #else
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if player.current != nil { PlayerBar() }
        }
        .onAppear { SpacebarTransport.install(app) }
        .onChange(of: player.nowPlayingPresented) { _, open in
            // A request, not a state: reset it so the next one fires again.
            guard open else { return }
            openWindow(id: SceneID.nowPlaying)
            player.nowPlayingPresented = false
        }
        #endif
        .sheet(item: $router.sheet) { sheet in
            SheetContent(sheet: sheet).sheetSizing(sheet.size)
        }
        .fileImporter(isPresented: $router.showingImporter, allowedContentTypes: [.audio], allowsMultipleSelection: true) { result in
            switch result {
            case .success(let urls): importFiles(urls)
            case .failure(let error): app.show(error)
            }
        }
        .onChange(of: router.importQueue) { _, urls in
            guard !urls.isEmpty else { return }
            router.importQueue = []
            importFiles(urls)
        }
    }

    private func importFiles(_ urls: [URL]) {
        let target = UploadCenter.Target(projectID: router.importTarget.projectID, trackID: router.importTarget.trackID)
        router.importTarget = (nil, nil)
        Task {
            let r = await app.uploads.importFiles(urls, target: target)
            if target.projectID != nil || target.trackID != nil { return }
            if let pid = r.projectID, !r.trackIDs.isEmpty {
                if r.trackIDs.count == 1 { router.push(.track(r.trackIDs[0])) } else { router.push(.project(pid)) }
            }
        }
    }
}

extension View {
    /// Destinations every tab's stack can push.
    func routeDestinations() -> some View {
        navigationDestination(for: Route.self) { route in
            switch route {
            case .project(let id): ProjectView(projectID: id)
            case .track(let id): TrackView(trackID: id)
            case .collection(let id): CollectionView(collectionID: id)
            case .collections(let kind): CollectionsView(kind: kind)
            case .folder(let id): FolderView(folderID: id)
            case .shared: SharedView()
            case .starred: StarredView()
            case .offline: OfflineView()
            case .trash: TrashView()
            case .shareLinks: ShareLinksView()
            case .analytics(let id): AnalyticsView(projectID: id)
            case .studio(let id): StudioView(sessionID: id)
            }
        }
    }
}

/// Every sheet the app presents.
struct SheetContent: View {
    let sheet: Sheet

    var body: some View {
        switch sheet {
        case .settings: SettingsView()
        case .uploads: UploadsView()
        case .share(let type, let id): ShareSheet(targetType: type, targetID: id)
        case .record(let trackID, let projectID): QuickRecordView(trackID: trackID, projectID: projectID)
        case .members(let id): MembersView(projectID: id)
        case .addToCollection(let ids): AddToCollectionView(trackIDs: ids)
        case .edit(let id): EditSuiteView(versionID: id)
        case .visualExport(let id): VisualExportView(trackID: id)
        case .guest(let token): GuestShareView(token: token)
        case .queue: QueueView()
        case .exportProject(let id): ExportProjectView(projectID: id)
        }
    }
}

/// The toolbar "add" menu shared by Home and Library.
struct AddMenu: View {
    enum NewThing: Identifiable { case project, collection, playlist; var id: Self { self } }

    @Environment(AppModel.self) private var app
    @Environment(Router.self) private var router
    @State private var naming: NewThing?
    @State private var name = ""

    var body: some View {
        Menu {
            Button("Import Audio", systemImage: "square.and.arrow.down") { router.importAudio() }
            Button("Record an Idea", systemImage: "mic") { router.sheet = .record(trackID: nil, projectID: nil) }
            Divider()
            Button("New Project", systemImage: "rectangle.stack.badge.plus") { name = ""; naming = .project }
            Button("New Collection", systemImage: "square.grid.2x2") { name = ""; naming = .collection }
            Button("New Playlist", systemImage: "music.note.list") { name = ""; naming = .playlist }
        } label: {
            Label("Add", systemImage: "plus")
        }
        .alert(title, isPresented: Binding(get: { naming != nil }, set: { if !$0 { naming = nil } })) {
            TextField("Name", text: $name)
            Button("Cancel", role: .cancel) {}
            Button("Create") { create() }
        }
    }

    private var title: String {
        switch naming {
        case .collection: "New Collection"
        case .playlist: "New Playlist"
        default: "New Project"
        }
    }

    private func create() {
        let text = name.trimmingCharacters(in: .whitespaces)
        let kind = naming ?? .project
        naming = nil
        Task {
            switch kind {
            case .project:
                let id = await app.createProject(title: text.isEmpty ? "Untitled Project" : text)
                router.push(.project(id))
            case .collection, .playlist:
                let k: CollectionKind = kind == .playlist ? .playlist : .collection
                let id = await app.createCollection(title: text.isEmpty ? (k == .playlist ? "Untitled Playlist" : "Untitled Collection") : text, kind: k)
                router.push(.collection(id))
            }
        }
    }
}

/// Account button: opens Settings (a sheet on iPhone and iPad, the Settings
/// window on a Mac).
struct AccountButton: View {
    @Environment(AppModel.self) private var app
    @Environment(Router.self) private var router
    #if os(macOS)
    @Environment(\.openSettings) private var openSettings
    #endif

    var body: some View {
        Button {
            #if os(iOS)
            router.sheet = .settings
            #else
            openSettings()
            #endif
        } label: {
            if let me = app.library.me {
                AvatarView(name: me.name, blobID: me.avatarBlobId, size: 28)
            } else {
                Image(systemName: "person.crop.circle")
            }
        }
        .accessibilityLabel("Account and settings")
    }
}

/// Appears while uploads are running; opens their list.
struct UploadsButton: View {
    @Environment(AppModel.self) private var app
    @Environment(Router.self) private var router

    var body: some View {
        if app.uploads.activeCount > 0 {
            Button {
                router.sheet = .uploads
            } label: {
                Gauge(value: app.uploads.overallProgress) { Image(systemName: "arrow.up") }
                    .gaugeStyle(.accessoryCircularCapacity)
                    .scaleEffect(0.5)
                    .frame(width: 28, height: 28)
            }
            .accessibilityLabel("Uploads")
            .accessibilityValue("\(app.uploads.activeCount) uploading, \(Int(app.uploads.overallProgress * 100)) percent")
        }
    }
}
