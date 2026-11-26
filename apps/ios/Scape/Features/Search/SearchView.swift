import ScapeKit
import SwiftUI

/// Search tracks, projects, collections and playlists (fuzzy, as on the web).
struct SearchView: View {
    @Environment(AppModel.self) private var app
    @State private var query = ""

    var body: some View {
        let results = app.library.search(query)
        List {
            if query.isEmpty {
                Section("Browse") {
                    NavigationLink(value: Route.starred) { Label("Starred", systemImage: "star") }
                    NavigationLink(value: Route.collections(.playlist)) { Label("Playlists", systemImage: "music.note.list") }
                    NavigationLink(value: Route.collections(.collection)) { Label("Collections", systemImage: "square.grid.2x2") }
                    NavigationLink(value: Route.shared) { Label("Shared with Me", systemImage: "person.2") }
                    NavigationLink(value: Route.offline) { Label("Downloaded", systemImage: "arrow.down.circle") }
                }
                let keys = Set(app.library.tracks.values.compactMap(\.musicalKey)).sorted()
                if !keys.isEmpty {
                    Section("Keys in Your Library") {
                        ScrollView(.horizontal) {
                            HStack {
                                ForEach(keys, id: \.self) { k in
                                    Button(k) { query = k }.buttonStyle(.bordered)
                                }
                            }
                        }
                        .scrollIndicators(.hidden)
                    }
                }
            } else {
                if !results.tracks.isEmpty {
                    Section("Tracks") {
                        ForEach(results.tracks) { t in
                            NavigationLink(value: Route.track(t.id)) { TrackRow(track: t) }
                                .contextMenu { TrackActions(track: t, queue: results.tracks.map(\.id)) }
                        }
                    }
                }
                if !results.projects.isEmpty {
                    Section("Projects") {
                        ForEach(results.projects) { p in
                            NavigationLink(value: Route.project(p.id)) { ProjectRow(project: p) }
                        }
                    }
                }
                if !results.collections.isEmpty {
                    Section("Collections and Playlists") {
                        ForEach(results.collections) { c in
                            NavigationLink(value: Route.collection(c.id)) {
                                Label(c.title, systemImage: c.kind == .playlist ? "music.note.list" : "square.grid.2x2")
                            }
                        }
                    }
                }
            }
        }
        .overlay {
            if !query.isEmpty && results.isEmpty { ContentUnavailableView.search(text: query) }
        }
        .navigationTitle("Search")
        .searchable(text: $query, prompt: "Tracks, projects, keys, tags")
    }
}

/// Uploads in progress or waiting.
struct UploadsView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        let uploads = app.uploads!
        NavigationStack {
            List(uploads.jobs) { job in
                VStack(alignment: .leading, spacing: ScapeSpace.s2) {
                    Text(job.filename).lineLimit(1)
                    switch uploads.states[job.versionID] {
                    case .uploading(let f)?:
                        ProgressView(value: f) { EmptyView() } currentValueLabel: {
                            Text("\(ByteFormat.string(job.size * f)) of \(ByteFormat.string(job.size))").font(.caption)
                        }
                    case .failed(let message)?:
                        Label(message, systemImage: "exclamationmark.triangle").font(.caption).foregroundStyle(ScapeColor.error)
                        Button("Try Again") { uploads.retry(job) }.buttonStyle(.bordered)
                    default:
                        Text(app.status.online ? "Waiting" : "Waiting for a connection").font(.caption).foregroundStyle(ScapeColor.onSurface2)
                    }
                }
                .swipeActions {
                    Button(role: .destructive) { uploads.cancel(job) } label: { Label("Cancel", systemImage: "xmark") }
                }
            }
            .overlay { if uploads.jobs.isEmpty { ContentUnavailableView("All Uploaded", systemImage: "checkmark.icloud") } }
            .navigationTitle("Uploads")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done", systemImage: "checkmark") { dismiss() } } }
        }
    }
}

/// Exports a project's originals, notes and metadata as a ZIP from the server.
struct ExportProjectView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let projectID: String
    @State private var allVersions = false
    @State private var includeStems = false
    @State private var url: URL?
    @State private var busy = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Toggle("Every Version", isOn: $allVersions)
                    Toggle("Stems", isOn: $includeStems)
                } footer: {
                    Text("A ZIP of the original files, each track's notes and lyrics, and scape.json with all metadata.")
                }
                Section {
                    if let url {
                        ShareLink(item: url) { Label("Save or Send ZIP", systemImage: "square.and.arrow.up") }
                    } else {
                        Button {
                            prepare()
                        } label: {
                            if busy { ProgressView() } else { Label("Prepare Export", systemImage: "archivebox") }
                        }
                        .disabled(busy)
                    }
                }
            }
            .navigationTitle("Export")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark") { dismiss() } } }
        }
    }

    private func prepare() {
        struct Body: Encodable, Sendable { var projectId: String; var allVersions: Bool; var includeStems: Bool }
        busy = true
        let title = app.library.projects[projectID]?.title ?? "Scape export"
        let body = Body(projectId: projectID, allVersions: allVersions, includeStems: includeStems)
        app.attempt {
            defer { busy = false }
            let r: URLEnvelope = try await app.api.post("/api/export-url", body)
            let remote = try await app.api.absolute(r.url)
            let (tmp, _) = try await URLSession.shared.download(from: remote)
            let dest = FileManager.default.temporaryDirectory.appending(path: "\(title.replacingOccurrences(of: "/", with: "-")).zip")
            try? FileManager.default.removeItem(at: dest)
            try FileManager.default.moveItem(at: tmp, to: dest)
            url = dest
        }
    }
}
