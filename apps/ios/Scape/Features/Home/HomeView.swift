import ScapeKit
import SwiftUI

/// What changed lately: projects, the newest bounces, starred tracks and who's listening.
struct HomeView: View {
    @Environment(AppModel.self) private var app
    @Environment(Router.self) private var router

    var body: some View {
        let recent = app.library.liveProjects.sorted { $0.updatedAt > $1.updatedAt }.prefix(12)
        let latest = app.library.latestTracks(limit: 8)
        ScrollView {
            if recent.isEmpty && app.library.liveProjects.isEmpty {
                emptyState
            } else {
                LazyVStack(alignment: .leading, spacing: ScapeSpace.s8) {
                    if !app.inbox.invites.isEmpty { invites }
                    VStack(alignment: .leading, spacing: ScapeSpace.s3) {
                        SectionHeader(title: "Recently Changed") {
                            Button("All Projects") { router.tab = .library }
                        }
                        .padding(.horizontal)
                        ScrollView(.horizontal) {
                            LazyHStack(spacing: ScapeSpace.s4) {
                                ForEach(Array(recent)) { p in
                                    NavigationLink(value: Route.project(p.id)) {
                                        ProjectTile(project: p)
                                    }
                                    .buttonStyle(.plain)
                                    .containerRelativeFrame(.horizontal, count: columns, spacing: ScapeSpace.s4)
                                    .contextMenu { ProjectActions(project: p) }
                                }
                            }
                            .scrollTargetLayout()
                        }
                        .scrollTargetBehavior(.viewAligned)
                        .scrollIndicators(.hidden)
                        .contentMargins(.horizontal, ScapeSpace.s4, for: .scrollContent)
                    }
                    if !latest.isEmpty {
                        VStack(alignment: .leading, spacing: ScapeSpace.s2) {
                            SectionHeader(title: "Latest Tracks")
                            ForEach(latest) { t in
                                NavigationLink(value: Route.track(t.id)) { TrackRow(track: t) }
                                    .buttonStyle(.plain)
                                    .padding(.vertical, ScapeSpace.s1)
                                    .contextMenu { TrackActions(track: t, queue: latest.map(\.id)) }
                                if t.id != latest.last?.id { Divider().padding(.leading, 56) }
                            }
                        }
                        .padding(.horizontal)
                    }
                    if !app.library.starredTracks.isEmpty {
                        VStack(alignment: .leading, spacing: ScapeSpace.s2) {
                            SectionHeader(title: "Starred") {
                                NavigationLink("See All", value: Route.starred)
                            }
                            ForEach(app.library.starredTracks.prefix(4)) { t in
                                NavigationLink(value: Route.track(t.id)) { TrackRow(track: t) }
                                    .buttonStyle(.plain)
                                    .padding(.vertical, ScapeSpace.s1)
                                    .contextMenu { TrackActions(track: t) }
                            }
                        }
                        .padding(.horizontal)
                    }
                    let listening = app.inbox.items.filter { $0.kind == "play" || $0.kind == "share_opened" }.prefix(4)
                    if !listening.isEmpty {
                        VStack(alignment: .leading, spacing: ScapeSpace.s2) {
                            SectionHeader(title: "Listening") {
                                Button("Activity") { router.tab = .activity }
                            }
                            ForEach(Array(listening)) { n in
                                NotificationRow(notification: n)
                            }
                        }
                        .padding(.horizontal)
                    }
                }
                .padding(.vertical, ScapeSpace.s4)
            }
        }
        .navigationTitle("Home")
        .refreshable { await refresh() }
        .toolbar {
            ToolbarItem(placement: .topBarLeading) { AccountButton() }
            ToolbarItem(placement: .topBarTrailing) { UploadsButton() }
            ToolbarItem(placement: .topBarTrailing) { AddMenu() }
        }
        .dropDestination(for: AudioFileTransfer.self) { items, _ in
            router.importQueue.append(contentsOf: items.map(\.url))
            return !items.isEmpty
        }
    }

    @Environment(\.horizontalSizeClass) private var sizeClass
    private var columns: Int { sizeClass == .regular ? 5 : 2 }

    private func refresh() async {
        await app.sync?.pull()
        await app.inbox.refresh()
        await app.refreshPlayCounts()
    }

    private var invites: some View {
        VStack(alignment: .leading, spacing: ScapeSpace.s3) {
            SectionHeader(title: "Invitations")
            ForEach(app.inbox.invites) { invite in
                HStack(spacing: ScapeSpace.s3) {
                    ArtworkView(blobID: nil, cover: invite.project.color, seed: invite.project.id, cornerRadius: 6)
                        .frame(width: 48, height: 48)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(invite.project.title).font(.body.weight(.semibold))
                        Text("\(invite.inviterName) invited you as \(invite.member.role.label.lowercased())")
                            .font(.caption).foregroundStyle(ScapeColor.onSurface2)
                    }
                    Spacer()
                    Button("Decline") { app.attempt { try await app.inbox.respond(invite, accept: false) } }
                        .buttonStyle(.bordered)
                    Button("Join") { app.attempt { try await app.inbox.respond(invite, accept: true) } }
                        .buttonStyle(.borderedProminent)
                }
                .padding(ScapeSpace.s3)
                .background(ScapeColor.surface, in: .rect(cornerRadius: ScapeRadius.sm))
            }
        }
        .padding(.horizontal)
    }

    private var emptyState: some View {
        ContentUnavailableView {
            Label("Bring in your first bounce", systemImage: "waveform")
        } description: {
            Text("Import WAV, AIFF, FLAC or MP3 from Files, or record an idea. Versions of the same song are grouped automatically.")
        } actions: {
            Button("Import Audio") { router.importAudio() }
                .buttonStyle(.glassProminent)
            Button("Record an Idea") { router.sheet = .record(trackID: nil, projectID: nil) }
                .buttonStyle(.glass)
        }
        .padding(.top, ScapeSpace.s10)
    }
}
