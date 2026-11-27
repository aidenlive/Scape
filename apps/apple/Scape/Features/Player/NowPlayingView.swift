import AVKit
import ScapeKit
import SwiftUI

/// Full-screen player. Content (artwork, waveform) stays solid; the controls
/// float on Liquid Glass. Side by side in regular width.
struct NowPlayingView: View {
    @Environment(AppModel.self) private var app
    @Environment(Router.self) private var router
    @Environment(\.dismiss) private var dismiss
    @Environment(\.widthClass) private var sizeClass
    @Environment(\.heightClass) private var heightClass
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var showingSound = false
    @State private var noteDraft: NoteDraft?

    private var player: Player { app.player }

    var body: some View {
        NavigationStack {
            Group {
                if sizeClass == .regular || heightClass == .compact {
                    HStack(alignment: .center, spacing: ScapeSpace.s9) {
                        artwork.frame(maxWidth: 520)
                        VStack(spacing: ScapeSpace.s6) { details; controls }
                            .frame(maxWidth: 560)
                    }
                    .padding(ScapeSpace.s7)
                } else {
                    VStack(spacing: ScapeSpace.s5) {
                        artwork.padding(.horizontal, ScapeSpace.s2)
                        Spacer(minLength: 0)
                        details
                        controls
                    }
                    .padding(.horizontal, ScapeSpace.s6)
                    .padding(.bottom, ScapeSpace.s4)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(ScapeColor.background.ignoresSafeArea())
            .toolbar {
                #if os(iOS)
                ToolbarItem(placement: .barLeading) {
                    Button("Close", systemImage: "chevron.down") { dismiss() }
                }
                #endif
                ToolbarItem(placement: .principal) {
                    if let p = player.track.flatMap({ app.library.projects[$0.projectId] }) {
                        Text(p.title).font(.subheadline.weight(.semibold)).lineLimit(1)
                    }
                }
                ToolbarItem(placement: .barTrailing) { moreMenu }
            }
            .sheet(isPresented: $showingSound) {
                PlaybackControlsView()
                    .sheetSizing()
                    .presentationDetents([.medium, .large])
                    .presentationBackgroundInteraction(.enabled(upThrough: .medium))
            }
            .sheet(item: $noteDraft) { draft in
                NoteComposer(draft: draft)
                    .sheetSizing(.compact)
                    .presentationDetents([.height(260), .medium])
            }
        }
    }

    // MARK: Parts

    private var artwork: some View {
        ArtworkView(blobID: player.artworkBlobID, cover: player.coverName, seed: player.track?.projectId ?? player.title, cornerRadius: ScapeRadius.md)
            .shadow(color: .black.opacity(0.25), radius: 24, y: 12)
            .scaleEffect(player.isPlaying || reduceMotion ? 1 : 0.88)
            .animation(.scape(reduceMotion), value: player.isPlaying)
            .overlay {
                if player.isLoading {
                    ProgressView().controlSize(.large).padding().glassEffect(.regular, in: .circle)
                }
            }
    }

    private var details: some View {
        VStack(alignment: .leading, spacing: ScapeSpace.s4) {
            HStack(alignment: .firstTextBaseline) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(player.title)
                        .font(.title2.weight(.bold))
                        .lineLimit(2)
                    Text(player.subtitle)
                        .font(.body)
                        .foregroundStyle(ScapeColor.onSurface2)
                        .lineLimit(1)
                }
                Spacer()
                if let track = player.track {
                    Button {
                        app.toggleStar(track)
                    } label: {
                        Image(systemName: track.starred ? "star.fill" : "star")
                            .contentTransition(.symbolEffect(.replace))
                            .font(.title3)
                    }
                    .buttonStyle(.glass)
                    .buttonBorderShape(.circle)
                    .accessibilityLabel(track.starred ? "Unstar" : "Star")
                    .sensoryFeedback(.impact(weight: .light), trigger: track.starred)
                }
            }
            WaveformView(
                peaks: player.peaks, duration: player.duration, position: player.position,
                range: player.playableRange, loop: player.loop,
                markers: markers, style: app.settings.waveformStyle, skip: app.settings.skipSeconds,
                onSeek: { player.seek(to: $0) },
                onSelect: { player.setLoop($0) },
                onMarker: { m in player.seek(to: m.at) }
            )
            .frame(height: 64)
            .padding(.bottom, markers.isEmpty ? 0 : ScapeSpace.s4)
            HStack {
                Text(TimeFormat.string(player.position)).monospacedDigit()
                Spacer()
                if player.loop != nil || player.loopIn != nil {
                    Label(loopLabel, systemImage: "repeat")
                        .labelStyle(.titleAndIcon)
                        .foregroundStyle(.tint)
                }
                Spacer()
                Text("−" + TimeFormat.string(max(0, player.playableRange.upperBound - player.position))).monospacedDigit()
            }
            .font(.scapeTimecode)
            .foregroundStyle(ScapeColor.onSurface2)
        }
    }

    private var loopLabel: String {
        if let l = player.loop { return "\(TimeFormat.string(l.lowerBound))–\(TimeFormat.string(l.upperBound))" }
        if let a = player.loopIn { return "From \(TimeFormat.string(a))" }
        return ""
    }

    private var markers: [WaveformMarker] {
        guard let track = player.track else { return [] }
        return app.library.comments(on: track.id).compactMap { c in
            c.at.map { WaveformMarker(id: c.id, at: $0, end: c.atEnd, resolved: c.resolved) }
        }
    }

    private var controls: some View {
        VStack(spacing: ScapeSpace.s5) {
            GlassEffectContainer(spacing: ScapeSpace.s4) {
                HStack(spacing: ScapeSpace.s4) {
                    Button("Previous", systemImage: "backward.fill") { player.previous() }
                        .labelStyle(.iconOnly)
                        .font(.title2)
                        .buttonStyle(.glass)
                        .buttonBorderShape(.circle)
                        .controlSize(.large)
                    Button("Back \(Int(app.settings.skipSeconds)) seconds", systemImage: "gobackward.\(Int(app.settings.skipSeconds) == 10 ? 10 : 5)") {
                        player.skip(by: -app.settings.skipSeconds)
                    }
                    .labelStyle(.iconOnly)
                    .font(.title3)
                    .buttonStyle(.glass)
                    .buttonBorderShape(.circle)
                    Button(player.isPlaying ? "Pause" : "Play", systemImage: player.isPlaying ? "pause.fill" : "play.fill") { player.toggle() }
                        .labelStyle(.iconOnly)
                        .font(.largeTitle)
                        .contentTransition(.symbolEffect(.replace))
                        .buttonStyle(.glassProminent)
                        .buttonBorderShape(.circle)
                        .controlSize(.extraLarge)
                        #if os(iOS)
                        .keyboardShortcut(.space, modifiers: [])
                        #endif
                    Button("Forward \(Int(app.settings.skipSeconds)) seconds", systemImage: "goforward.\(Int(app.settings.skipSeconds) == 10 ? 10 : 5)") {
                        player.skip(by: app.settings.skipSeconds)
                    }
                    .labelStyle(.iconOnly)
                    .font(.title3)
                    .buttonStyle(.glass)
                    .buttonBorderShape(.circle)
                    Button("Next", systemImage: "forward.fill") { player.next() }
                        .labelStyle(.iconOnly)
                        .font(.title2)
                        .buttonStyle(.glass)
                        .buttonBorderShape(.circle)
                        .controlSize(.large)
                }
            }
            .sensoryFeedback(.impact(weight: .medium), trigger: player.isPlaying)

            HStack {
                Button {
                    player.markLoopPoint()
                } label: {
                    Image(systemName: player.loop != nil ? "repeat.circle.fill" : player.loopIn != nil ? "repeat.1.circle" : "repeat.circle")
                }
                .accessibilityLabel(player.loop != nil ? "Clear loop" : player.loopIn != nil ? "Set loop end" : "Set loop start")
                Spacer()
                Button { showingSound = true } label: {
                    Image(systemName: player.pitch != 0 || player.tempo != 1 ? "dial.high.fill" : "dial.low")
                }
                .accessibilityLabel("Pitch and tempo")
                Spacer()
                Button {
                    noteDraft = NoteDraft(trackID: player.track?.id ?? "", versionID: player.version?.id, at: player.position)
                } label: {
                    Image(systemName: "text.bubble")
                }
                .disabled(player.track == nil || !(player.track.map { app.library.can(.comment, project: $0.projectId) } ?? false))
                .accessibilityLabel("Add a note here")
                Spacer()
                RoutePicker().frame(width: 30, height: 30).accessibilityLabel("Play on")
                Spacer()
                Button { router.sheet = .queue } label: { Image(systemName: "list.bullet") }
                    .accessibilityLabel("Queue")
            }
            .font(.title3)
            .foregroundStyle(ScapeColor.onSurface2)
            .padding(.horizontal, ScapeSpace.s4)
        }
    }

    private var moreMenu: some View {
        Menu {
            if let track = player.track {
                let versions = app.library.versions(of: track.id)
                if versions.count > 1 {
                    Picker("Version", selection: Binding(get: { player.current?.versionID ?? "" }, set: { player.switchVersion($0) })) {
                        ForEach(versions.reversed()) { v in Text(v.label).tag(v.id) }
                    }
                    .pickerStyle(.menu)
                }
                if let v = player.version, !app.library.stems(of: v.id).isEmpty {
                    if player.stems.isEmpty {
                        Button("Play Stems", systemImage: "slider.vertical.3") { player.playStems(app.library.stems(of: v.id)) }
                    } else {
                        Button("Play Full Mix", systemImage: "waveform") { player.playMix() }
                    }
                }
                Divider()
                Button("Go to Track", systemImage: "music.note") { dismiss(); router.push(.track(track.id)) }
                Button("Go to Project", systemImage: "rectangle.stack") { dismiss(); router.push(.project(track.projectId)) }
                Button("Add to Playlist", systemImage: "text.badge.plus") { dismiss(); router.sheet = .addToCollection([track.id]) }
                if app.library.can(.share, project: track.projectId) {
                    Button("Share Link", systemImage: "link") { dismiss(); router.sheet = .share(.track, track.id) }
                }
                Button("Make a Video", systemImage: "film") { dismiss(); router.sheet = .visualExport(trackID: track.id) }
            }
            Divider()
            Picker("Repeat", selection: Binding(get: { player.repeatMode }, set: { player.repeatMode = $0 })) {
                Label("Repeat Off", systemImage: "repeat").tag(Player.Repeat.off)
                Label("Repeat All", systemImage: "repeat").tag(Player.Repeat.all)
                Label("Repeat One", systemImage: "repeat.1").tag(Player.Repeat.one)
            }
        } label: {
            Label("More", systemImage: "ellipsis")
        }
    }
}

/// AirPlay and Bluetooth output picker.
#if os(iOS)
struct RoutePicker: UIViewRepresentable {
    func makeUIView(context: Context) -> AVRoutePickerView {
        let v = AVRoutePickerView()
        v.prioritizesVideoDevices = false
        return v
    }

    func updateUIView(_ uiView: AVRoutePickerView, context: Context) {}
}
#else
struct RoutePicker: NSViewRepresentable {
    func makeNSView(context: Context) -> AVRoutePickerView {
        let v = AVRoutePickerView()
        v.isRoutePickerButtonBordered = false
        return v
    }

    func updateNSView(_ nsView: AVRoutePickerView, context: Context) {}
}
#endif
