import PhotosUI
import ScapeKit
import SwiftUI

/// A track: its waveform with timestamped notes, versions, details and stems.
struct TrackView: View {
    @Environment(AppModel.self) private var app
    @Environment(Router.self) private var router
    @Environment(\.horizontalSizeClass) private var sizeClass
    let trackID: String

    enum Pane: String, CaseIterable, Identifiable {
        case notes = "Notes", versions = "Versions", details = "Details", stems = "Stems"
        var id: Self { self }
    }

    @State private var pane: Pane = .notes
    @State private var noteDraft: NoteDraft?
    @State private var regionChoice: ClosedRange<Double>?
    @State private var showingSound = false

    var body: some View {
        if let track = app.library.tracks[trackID], !track.isDeleted {
            content(track)
        } else {
            ContentUnavailableView("Track Not Available", systemImage: "music.note", description: Text("It was deleted, or you no longer have access."))
        }
    }

    private var player: Player { app.player }

    /// The version on screen: the playing one if this track is playing, else the current one.
    private func shownVersion(_ track: Track) -> Version? {
        if player.isCurrent(track: track.id), let v = player.version { return v }
        return app.library.currentVersion(of: track)
    }

    private func content(_ track: Track) -> some View {
        let version = shownVersion(track)
        let isCurrent = player.isCurrent(track: track.id)
        return ScrollView {
            VStack(alignment: .leading, spacing: ScapeSpace.s6) {
                header(track, version: version)
                waveform(track, version: version, isCurrent: isCurrent)
                transport(track, version: version, isCurrent: isCurrent)
                Picker("Section", selection: $pane) {
                    ForEach(availablePanes, id: \.self) { Text($0.rawValue).tag($0) }
                }
                .pickerStyle(.segmented)
                switch pane {
                case .notes: NotesPane(track: track, version: version, onCompose: { noteDraft = $0 })
                case .versions: VersionsPane(track: track)
                case .details: DetailsPane(track: track)
                case .stems: StemsPane(track: track, version: version)
                }
            }
            .padding(.horizontal, sizeClass == .regular ? ScapeSpace.s8 : ScapeSpace.s4)
            .padding(.vertical, ScapeSpace.s4)
            .frame(maxWidth: 900)
            .frame(maxWidth: .infinity)
        }
        .navigationTitle(track.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if app.library.can(.share, project: track.projectId) {
                ToolbarItem(placement: .topBarTrailing) {
                    Button("Share", systemImage: "square.and.arrow.up") { router.sheet = .share(.track, track.id) }
                }
            }
            ToolbarItem(placement: .topBarTrailing) { moreMenu(track, version: version) }
        }
        .sheet(item: $noteDraft) { draft in
            NoteComposer(draft: draft).presentationDetents([.height(280), .medium])
        }
        .sheet(isPresented: $showingSound) {
            PlaybackControlsView().presentationDetents([.medium, .large])
        }
        .confirmationDialog("Selected \(regionLabel)", isPresented: Binding(get: { regionChoice != nil }, set: { if !$0 { regionChoice = nil } }), titleVisibility: .visible) {
            if let r = regionChoice {
                Button("Loop This Part") { ensurePlaying(track, version: version); player.setLoop(r) }
                if app.library.can(.comment, project: track.projectId) {
                    Button("Add a Note to This Part") { noteDraft = NoteDraft(trackID: track.id, versionID: version?.id, at: r.lowerBound, atEnd: r.upperBound) }
                }
            }
        }
        .onChange(of: trackID, initial: true) { _, _ in
            pane = .notes
        }
    }

    private var availablePanes: [Pane] {
        app.serverInfo?.features.stems == false ? [.notes, .versions, .details] : Pane.allCases
    }

    private var regionLabel: String {
        guard let r = regionChoice else { return "" }
        return "\(TimeFormat.string(r.lowerBound))–\(TimeFormat.string(r.upperBound))"
    }

    private func header(_ track: Track, version: Version?) -> some View {
        HStack(alignment: .top, spacing: ScapeSpace.s4) {
            ArtworkView(blobID: app.library.artworkBlob(for: track), cover: app.library.coverName(for: track), seed: track.projectId, cornerRadius: ScapeRadius.sm)
                .frame(width: sizeClass == .regular ? 132 : 96)
            VStack(alignment: .leading, spacing: ScapeSpace.s1) {
                if let project = app.library.projects[track.projectId] {
                    NavigationLink(value: Route.project(project.id)) {
                        Text(project.title).font(.subheadline.weight(.medium)).foregroundStyle(.tint)
                    }
                    .buttonStyle(.plain)
                }
                Text(track.title)
                    .font(.title2.weight(.bold))
                    .fixedSize(horizontal: false, vertical: true)
                if let version {
                    HStack(spacing: ScapeSpace.s2) {
                        Text(version.label)
                            .font(.caption.weight(.semibold))
                            .padding(.horizontal, ScapeSpace.s2)
                            .padding(.vertical, 2)
                            .background(ScapeColor.surface3, in: .capsule)
                        if version.audio.lossless {
                            Text("Lossless")
                                .font(.caption2.weight(.bold))
                                .textCase(.uppercase)
                                .foregroundStyle(.tint)
                        }
                    }
                    Text(AudioFormats.describe(version.audio))
                        .font(.caption)
                        .foregroundStyle(ScapeColor.onSurface2)
                    if let bpm = track.bpm, bpm > 0 {
                        Text([String(format: "%g BPM", bpm), track.musicalKey].compactMap { $0 }.joined(separator: " · "))
                            .font(.caption).foregroundStyle(ScapeColor.onSurface2)
                    } else if let key = track.musicalKey {
                        Text(key).font(.caption).foregroundStyle(ScapeColor.onSurface2)
                    }
                }
            }
            Spacer(minLength: 0)
        }
    }

    private func waveform(_ track: Track, version: Version?, isCurrent: Bool) -> some View {
        let markers = app.library.comments(on: track.id).compactMap { c in c.at.map { WaveformMarker(id: c.id, at: $0, end: c.atEnd, resolved: c.resolved) } }
        let loading = version.flatMap { $0.blobId }.map { app.audio.progress[$0] } ?? nil
        return VStack(spacing: ScapeSpace.s2) {
            WaveformView(
                peaks: version?.peaks ?? [],
                duration: version?.duration ?? 0,
                position: isCurrent ? player.position : (version?.trimStart ?? 0),
                range: version?.playableRange,
                loop: isCurrent ? player.loop : nil,
                markers: markers,
                style: app.settings.waveformStyle,
                skip: app.settings.skipSeconds,
                onSeek: { t in
                    if isCurrent { player.seek(to: t) } else { ensurePlaying(track, version: version, at: t) }
                },
                onSelect: { regionChoice = $0 },
                onMarker: { m in
                    if isCurrent { player.seek(to: m.at) } else { ensurePlaying(track, version: version, at: m.at) }
                }
            )
            .frame(height: sizeClass == .regular ? 120 : 88)
            .padding(.bottom, markers.isEmpty ? 0 : ScapeSpace.s5)
            HStack {
                Text(TimeFormat.string(isCurrent ? player.position : 0)).monospacedDigit()
                Spacer()
                if let loading {
                    ProgressView(value: loading).frame(width: 80)
                    Text("Loading").foregroundStyle(ScapeColor.onSurface3)
                }
                Spacer()
                Text(TimeFormat.string(version?.duration ?? 0)).monospacedDigit()
            }
            .font(.scapeTimecode)
            .foregroundStyle(ScapeColor.onSurface2)
        }
    }

    private func transport(_ track: Track, version: Version?, isCurrent: Bool) -> some View {
        GlassEffectContainer(spacing: ScapeSpace.s3) {
            HStack(spacing: ScapeSpace.s3) {
                Button {
                    if isCurrent { player.toggle() } else { ensurePlaying(track, version: version) }
                } label: {
                    Label(isCurrent && player.isPlaying ? "Pause" : "Play", systemImage: isCurrent && player.isPlaying ? "pause.fill" : "play.fill")
                        .labelStyle(.iconOnly)
                        .contentTransition(.symbolEffect(.replace))
                        .font(.title2)
                        .frame(width: 44, height: 44)
                }
                .buttonStyle(.glassProminent)
                .buttonBorderShape(.circle)
                .disabled(version == nil)
                Button("Back", systemImage: "gobackward.5") { player.skip(by: -app.settings.skipSeconds) }
                    .labelStyle(.iconOnly)
                    .buttonStyle(.glass)
                    .buttonBorderShape(.circle)
                    .disabled(!isCurrent)
                Button("Forward", systemImage: "goforward.5") { player.skip(by: app.settings.skipSeconds) }
                    .labelStyle(.iconOnly)
                    .buttonStyle(.glass)
                    .buttonBorderShape(.circle)
                    .disabled(!isCurrent)
                Spacer()
                Button {
                    player.markLoopPoint()
                } label: {
                    Label("Loop", systemImage: isCurrent && player.loop != nil ? "repeat.circle.fill" : isCurrent && player.loopIn != nil ? "repeat.1.circle" : "repeat")
                        .labelStyle(.iconOnly)
                }
                .buttonStyle(.glass)
                .buttonBorderShape(.circle)
                .disabled(!isCurrent)
                .accessibilityLabel(player.loop != nil ? "Clear loop" : player.loopIn != nil ? "Set loop end" : "Set loop start")
                Button("Pitch and Tempo", systemImage: "dial.low") { showingSound = true }
                    .labelStyle(.iconOnly)
                    .buttonStyle(.glass)
                    .buttonBorderShape(.circle)
                if app.library.can(.comment, project: track.projectId) {
                    Button("Note Here", systemImage: "text.bubble") {
                        noteDraft = NoteDraft(trackID: track.id, versionID: version?.id, at: isCurrent ? player.position : nil)
                    }
                    .labelStyle(.iconOnly)
                    .buttonStyle(.glass)
                    .buttonBorderShape(.circle)
                }
            }
            .controlSize(.large)
        }
    }

    private func ensurePlaying(_ track: Track, version: Version?, at time: Double? = nil) {
        let queue = app.library.tracks(in: track.projectId).map(\.id)
        var pins: [String: String] = [:]
        if let version { pins[track.id] = version.id }
        player.play(tracks: queue, startAt: track.id, versions: pins, at: time)
    }

    private func moreMenu(_ track: Track, version: Version?) -> some View {
        let canEdit = app.library.can(.edit, project: track.projectId)
        return Menu {
            Button(track.starred ? "Unstar" : "Star", systemImage: track.starred ? "star.slash" : "star") { app.toggleStar(track) }
            Button("Add to Playlist…", systemImage: "text.badge.plus") { router.sheet = .addToCollection([track.id]) }
            Button("Play Next", systemImage: "text.line.first.and.arrowtriangle.forward") { app.player.enqueueNext(track.id) }
            if let version {
                if app.audio.isOffline(version) {
                    Button("Remove Download", systemImage: "trash.circle") { app.audio.removeOffline([version]) }
                } else if version.blobId != nil {
                    Button("Download", systemImage: "arrow.down.circle") { app.audio.makeOffline([version]) }
                }
            }
            Button("Make a Video", systemImage: "film") { router.sheet = .visualExport(trackID: track.id) }
            if canEdit {
                Divider()
                Button("New Version from Files", systemImage: "square.and.arrow.down") { router.importAudio(track: track.id) }
                Button("Record a New Take", systemImage: "mic") { router.sheet = .record(trackID: track.id, projectID: track.projectId) }
                if let version, version.blobId != nil {
                    Button("Trim, Fade and Gain", systemImage: "scissors") { router.sheet = .edit(versionID: version.id) }
                }
                Divider()
                Button("Delete Track", systemImage: "trash", role: .destructive) { app.trash(.tracks, track.id) }
            }
        } label: {
            Label("More", systemImage: "ellipsis")
        }
    }
}

/// A note being written: at a time (or region), or general.
struct NoteDraft: Identifiable {
    let id = UUID()
    var trackID: String
    var versionID: String?
    var at: Double?
    var atEnd: Double? = nil
}

/// Writes a note anchored to the playhead or a region.
struct NoteComposer: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State var draft: NoteDraft
    @State private var text = ""
    @State private var anchored = true
    @FocusState private var focused: Bool

    var body: some View {
        NavigationStack {
            Form {
                if let at = draft.at {
                    Toggle(isOn: $anchored) {
                        Label(draft.atEnd.map { "\(TimeFormat.string(at))–\(TimeFormat.string($0))" } ?? "At \(TimeFormat.string(at))", systemImage: "clock")
                            .monospacedDigit()
                    }
                }
                TextField("What do you hear?", text: $text, axis: .vertical)
                    .lineLimit(3...10)
                    .focused($focused)
            }
            .navigationTitle("Note")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel", systemImage: "xmark") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Post", systemImage: "arrow.up") {
                        app.addComment(trackID: draft.trackID, versionID: draft.versionID, body: text.trimmingCharacters(in: .whitespacesAndNewlines),
                                       at: anchored ? draft.at : nil, atEnd: anchored ? draft.atEnd : nil)
                        dismiss()
                    }
                    .disabled(text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
            .onAppear { focused = true }
        }
    }
}
