import Foundation
import Observation
import ScapeKit

enum AppTab: Hashable {
    case home, library, studio, activity, search
}

/// Pushed screens. Each tab has its own stack.
enum Route: Hashable {
    case project(String)
    case track(String)
    case collection(String)
    case collections(CollectionKind)
    case folder(String)
    case shared
    case starred
    case offline
    case trash
    case shareLinks
    case analytics(projectID: String?)
    case studio(String)
}

/// Modal presentations.
enum Sheet: Identifiable, Hashable {
    case settings
    case uploads
    case share(ShareTargetType, String)
    case record(trackID: String?, projectID: String?)
    case members(String)
    case addToCollection([String])
    case edit(versionID: String)
    case visualExport(trackID: String)
    case guest(token: String)
    case queue
    case exportProject(String)

    /// How big the sheet's window is on a Mac.
    var size: SheetSize {
        switch self {
        case .edit, .visualExport, .guest: .wide
        default: .standard
        }
    }

    var id: String {
        switch self {
        case .settings: "settings"
        case .uploads: "uploads"
        case .share(let t, let id): "share-\(t.rawValue)-\(id)"
        case .record(let t, let p): "record-\(t ?? "")-\(p ?? "")"
        case .members(let id): "members-\(id)"
        case .addToCollection(let ids): "add-\(ids.joined(separator: ","))"
        case .edit(let id): "edit-\(id)"
        case .visualExport(let id): "visual-\(id)"
        case .guest(let token): "guest-\(token)"
        case .queue: "queue"
        case .exportProject(let id): "export-\(id)"
        }
    }
}

/// Navigation state: the selected tab, each tab's stack, and the sheet.
/// Kept outside the views so deep links and notifications can drive it.
@Observable
@MainActor
final class Router {
    var tab: AppTab = .home
    var home: [Route] = []
    var library: [Route] = []
    var studio: [Route] = []
    var activity: [Route] = []
    var search: [Route] = []
    var sheet: Sheet?
    /// Files waiting to be imported (from "Open in Scape" or a drop).
    var importQueue: [URL] = []
    var showingImporter = false
    /// Where the next import goes (a project, or a track for a new version); nil makes a new project.
    var importTarget: (projectID: String?, trackID: String?) = (nil, nil)

    func importAudio(project: String? = nil, track: String? = nil) {
        importTarget = (project, track)
        showingImporter = true
    }

    /// Pushes onto the current tab's stack.
    func push(_ route: Route) {
        switch tab {
        case .home: home.append(route)
        case .library: library.append(route)
        case .studio: studio.append(route)
        case .activity: activity.append(route)
        case .search: search.append(route)
        }
    }

    /// Opens an in-app path such as "/track/<id>" (notification links use these).
    func open(path: String) {
        let parts = path.split(separator: "/").map(String.init)
        guard parts.count >= 2 else { return }
        switch parts[0] {
        case "track": push(.track(parts[1]))
        case "project": push(.project(parts[1]))
        case "collection", "playlist": push(.collection(parts[1]))
        case "s": sheet = .guest(token: parts[1])
        default: break
        }
    }

    /// Handles scape:// links, share links on any Scape server, and audio files opened in Scape.
    func handle(_ url: URL) {
        if url.isFileURL {
            importTarget = (nil, nil)
            importQueue.append(url)
            return
        }
        if url.scheme == "scape" {
            let path = ([url.host() ?? ""] + url.pathComponents.filter { $0 != "/" }).joined(separator: "/")
            open(path: path)
            return
        }
        let comps = url.pathComponents.filter { $0 != "/" }
        if comps.count >= 2, comps[0] == "s" {
            sheet = .guest(token: comps[1])
        }
    }

    func reset() {
        home = []; library = []; studio = []; activity = []; search = []
        sheet = nil
        tab = .home
    }
}
