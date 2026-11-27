import ScapeKit
import SwiftUI

/// A track in a list: cover, title, version and notes, duration, and a playing indicator.
struct TrackRow: View {
    @Environment(AppModel.self) private var app
    var track: Track
    var number: Int? = nil
    var showProject = true

    var body: some View {
        let version = app.library.currentVersion(of: track)
        let playing = app.player.isCurrent(track: track.id)
        HStack(spacing: ScapeSpace.s3) {
            if let number {
                Group {
                    if playing {
                        Image(systemName: "waveform")
                            .symbolEffect(.variableColor.iterative, isActive: app.player.isPlaying)
                            .foregroundStyle(.tint)
                    } else {
                        Text("\(number)").monospacedDigit().foregroundStyle(ScapeColor.onSurface3)
                    }
                }
                .font(.subheadline)
                .frame(width: 24)
            } else {
                ArtworkView(blobID: app.library.artworkBlob(for: track), cover: app.library.coverName(for: track), seed: track.projectId, cornerRadius: 6)
                    .frame(width: 44, height: 44)
            }
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: ScapeSpace.s1) {
                    Text(track.title)
                        .font(.body.weight(.medium))
                        .foregroundStyle(playing && number == nil ? AnyShapeStyle(.tint) : AnyShapeStyle(ScapeColor.onSurface))
                        .lineLimit(1)
                    if track.starred {
                        Image(systemName: "star.fill").font(.caption2).foregroundStyle(ScapeColor.onSurface3).accessibilityLabel("Starred")
                    }
                }
                HStack(spacing: ScapeSpace.s2) {
                    if showProject, let p = app.library.projects[track.projectId] {
                        Text(p.title).lineLimit(1)
                    }
                    if let version { Text(version.label) }
                    let notes = app.library.openNoteCount(track.id)
                    if notes > 0 { Label("\(notes)", systemImage: "text.bubble").labelStyle(.titleAndIcon) }
                    if let v = version, app.uploads.pendingFile(for: v.id) != nil {
                        Image(systemName: "icloud.and.arrow.up").accessibilityLabel("Uploading")
                    } else if let v = version, app.audio.isOffline(v) {
                        Image(systemName: "arrow.down.circle.fill").accessibilityLabel("Available offline")
                    }
                }
                .font(.caption)
                .foregroundStyle(ScapeColor.onSurface2)
            }
            Spacer(minLength: ScapeSpace.s2)
            if let version {
                Text(TimeFormat.string(version.duration))
                    .font(.scapeTimecode)
                    .foregroundStyle(ScapeColor.onSurface3)
            }
        }
        .contentShape(.rect)
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(playing ? .isSelected : [])
    }
}

/// Context menu actions every track offers.
struct TrackActions: View {
    @Environment(AppModel.self) private var app
    @Environment(Router.self) private var router
    var track: Track
    var queue: [String] = []

    var body: some View {
        let canEdit = app.library.can(.edit, project: track.projectId)
        Button("Play", systemImage: "play") { app.player.play(tracks: queue.isEmpty ? [track.id] : queue, startAt: track.id) }
        Button("Play Next", systemImage: "text.line.first.and.arrowtriangle.forward") { app.player.enqueueNext(track.id) }
        Divider()
        Button(track.starred ? "Unstar" : "Star", systemImage: track.starred ? "star.slash" : "star") { app.toggleStar(track) }
        Button("Add to Playlist…", systemImage: "text.badge.plus") { router.sheet = .addToCollection([track.id]) }
        if let v = app.library.currentVersion(of: track) {
            if app.audio.isOffline(v) {
                Button("Remove Download", systemImage: "trash.circle") { app.audio.removeOffline([v]) }
            } else if v.blobId != nil {
                Button("Download", systemImage: "arrow.down.circle") { app.audio.makeOffline([v]) }
            }
        }
        if app.library.can(.share, project: track.projectId) {
            Button("Share Link…", systemImage: "link") { router.sheet = .share(.track, track.id) }
        }
        if canEdit {
            Divider()
            Button("Delete", systemImage: "trash", role: .destructive) { app.trash(.tracks, track.id) }
        }
    }
}

/// A project as a grid tile.
struct ProjectTile: View {
    @Environment(AppModel.self) private var app
    var project: Project

    var body: some View {
        VStack(alignment: .leading, spacing: ScapeSpace.s2) {
            ArtworkView(blobID: project.artworkBlobId, cover: project.color, seed: project.id, cornerRadius: ScapeRadius.sm)
            VStack(alignment: .leading, spacing: 1) {
                Text(project.title)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(ScapeColor.onSurface)
                    .lineLimit(1)
                Text(subtitle)
                    .font(.caption)
                    .foregroundStyle(ScapeColor.onSurface2)
                    .lineLimit(1)
            }
        }
        .accessibilityElement(children: .combine)
    }

    private var subtitle: String {
        if !project.artist.isEmpty { return project.artist }
        let n = app.library.tracks(in: project.id).count
        return n == 1 ? "1 track" : "\(n) tracks"
    }
}

/// A project as a list row.
struct ProjectRow: View {
    @Environment(AppModel.self) private var app
    var project: Project

    var body: some View {
        HStack(spacing: ScapeSpace.s3) {
            ArtworkView(blobID: project.artworkBlobId, cover: project.color, seed: project.id, cornerRadius: 6)
                .frame(width: 52, height: 52)
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: ScapeSpace.s1) {
                    Text(project.title).font(.body.weight(.medium)).lineLimit(1)
                    if project.pinned { Image(systemName: "pin.fill").font(.caption2).foregroundStyle(ScapeColor.onSurface3).accessibilityLabel("Pinned") }
                }
                let n = app.library.tracks(in: project.id).count
                Text([project.artist, n == 1 ? "1 track" : "\(n) tracks"].filter { !$0.isEmpty }.joined(separator: " · "))
                    .font(.caption)
                    .foregroundStyle(ScapeColor.onSurface2)
            }
            Spacer()
        }
        .accessibilityElement(children: .combine)
    }
}

/// Context menu actions for a project.
struct ProjectActions: View {
    @Environment(AppModel.self) private var app
    @Environment(Router.self) private var router
    var project: Project

    var body: some View {
        let ids = app.library.tracks(in: project.id).map(\.id)
        Button("Play", systemImage: "play") { app.player.play(tracks: ids) }
            .disabled(ids.isEmpty)
        Button("Shuffle", systemImage: "shuffle") { app.player.shuffle = true; app.player.play(tracks: ids) }
            .disabled(ids.isEmpty)
        Divider()
        if project.ownerId == app.library.me?.id {
            Button(project.pinned ? "Unpin" : "Pin", systemImage: project.pinned ? "pin.slash" : "pin") {
                app.updateProject(project.id, ["pinned": .bool(!project.pinned)])
            }
            Menu("Move to Folder", systemImage: "folder") {
                Button("No Folder") { app.move(project: project.id, toFolder: nil) }
                ForEach(app.library.folders.values.filter { !$0.isDeleted && $0.ownerId == app.library.me?.id }.sorted { $0.name < $1.name }) { f in
                    Button(f.name) { app.move(project: project.id, toFolder: f.id) }
                }
            }
        }
        Button("Download", systemImage: "arrow.down.circle") {
            app.audio.makeOffline(app.library.tracks(in: project.id).compactMap { app.library.currentVersion(of: $0) })
        }
        if app.library.can(.share, project: project.id) {
            Button("Share Link…", systemImage: "link") { router.sheet = .share(.project, project.id) }
        }
        if app.library.can(.delete, project: project.id) {
            Divider()
            Button("Delete", systemImage: "trash", role: .destructive) { app.trash(.projects, project.id) }
        }
    }
}

/// A section heading with an optional trailing link.
struct SectionHeader<Trailing: View>: View {
    var title: String
    @ViewBuilder var trailing: Trailing

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(title)
                .font(.title3.weight(.bold))
                .accessibilityAddTraits(.isHeader)
            Spacer()
            trailing
                .font(.subheadline)
        }
    }
}

extension SectionHeader where Trailing == EmptyView {
    init(title: String) {
        self.title = title
        self.trailing = EmptyView()
    }
}
