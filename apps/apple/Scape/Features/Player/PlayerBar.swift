#if os(macOS)
import ScapeKit
import SwiftUI

/// The Mac player: a Liquid Glass bar along the bottom of the window with the
/// transport, a seekable waveform and the queue. Double-click, or the artwork,
/// opens Now Playing in its own window.
struct PlayerBar: View {
    @Environment(AppModel.self) private var app
    @Environment(Router.self) private var router

    var body: some View {
        let player = app.player!
        GlassEffectContainer(spacing: ScapeSpace.s3) {
            HStack(spacing: ScapeSpace.s4) {
                Button {
                    player.nowPlayingPresented = true
                } label: {
                    ArtworkView(blobID: player.artworkBlobID, cover: player.coverName, seed: player.track?.projectId ?? player.title, cornerRadius: 6)
                        .frame(width: 40, height: 40)
                }
                .buttonStyle(.plain)
                .help("Open Now Playing")
                .accessibilityLabel("Open Now Playing")

                VStack(alignment: .leading, spacing: 1) {
                    Text(player.title)
                        .font(.callout.weight(.semibold))
                        .lineLimit(1)
                    Text(player.subtitle)
                        .font(.caption)
                        .foregroundStyle(ScapeColor.onSurface2)
                        .lineLimit(1)
                }
                .frame(width: 180, alignment: .leading)

                transport(player)

                HStack(spacing: ScapeSpace.s2) {
                    Text(TimeFormat.string(player.position))
                        .frame(width: 44, alignment: .trailing)
                    WaveformView(
                        peaks: player.peaks, duration: player.duration, position: player.position,
                        range: player.playableRange, loop: player.loop,
                        style: app.settings.waveformStyle, skip: app.settings.skipSeconds,
                        onSeek: { player.seek(to: $0) },
                        onSelect: { player.setLoop($0) }
                    )
                    .frame(height: 28)
                    .frame(minWidth: 160)
                    Text(TimeFormat.string(player.playableRange.upperBound))
                        .frame(width: 44, alignment: .leading)
                }
                .font(.scapeTimecode)
                .monospacedDigit()
                .foregroundStyle(ScapeColor.onSurface2)

                HStack(spacing: ScapeSpace.s1) {
                    Button {
                        player.markLoopPoint()
                    } label: {
                        Image(systemName: player.loop != nil ? "repeat.circle.fill" : player.loopIn != nil ? "repeat.1.circle" : "repeat.circle")
                    }
                    .help(player.loop != nil ? "Clear loop" : player.loopIn != nil ? "Set loop end" : "Set loop start")
                    .accessibilityLabel(player.loop != nil ? "Clear loop" : player.loopIn != nil ? "Set loop end" : "Set loop start")
                    RoutePicker()
                        .frame(width: 24, height: 24)
                        .help("Play on")
                        .accessibilityLabel("Play on")
                    Button { router.sheet = .queue } label: { Image(systemName: "list.bullet") }
                        .help("Queue")
                        .accessibilityLabel("Queue")
                }
                .buttonStyle(.borderless)
                .font(.title3)
                .foregroundStyle(ScapeColor.onSurface2)
            }
            .padding(.horizontal, ScapeSpace.s4)
            .padding(.vertical, ScapeSpace.s2)
            .glassEffect(.regular, in: .capsule)
        }
        .frame(maxWidth: 1040)
        .padding(.horizontal, ScapeSpace.s5)
        .padding(.bottom, ScapeSpace.s4)
        .onTapGesture(count: 2) { player.nowPlayingPresented = true }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Player")
    }

    private func transport(_ player: Player) -> some View {
        HStack(spacing: ScapeSpace.s2) {
            Button("Previous", systemImage: "backward.fill") { player.previous() }
                .help("Previous")
            Group {
                if player.isLoading {
                    ProgressView().controlSize(.small)
                } else {
                    Button(player.isPlaying ? "Pause" : "Play", systemImage: player.isPlaying ? "pause.fill" : "play.fill") { player.toggle() }
                        .contentTransition(.symbolEffect(.replace))
                        .help(player.isPlaying ? "Pause" : "Play")
                }
            }
            .frame(width: 34, height: 34)
            .font(.title2)
            Button("Next", systemImage: "forward.fill") { player.next() }
                .disabled((player.index ?? 0) + 1 >= player.queue.count && player.repeatMode != .all)
                .help("Next")
        }
        .labelStyle(.iconOnly)
        .buttonStyle(.borderless)
        .font(.title3)
        .foregroundStyle(ScapeColor.onSurface)
    }
}
#endif
