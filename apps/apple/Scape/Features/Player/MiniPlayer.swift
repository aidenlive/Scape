#if os(iOS)
import ScapeKit
import SwiftUI

/// The tab bar accessory: what's playing, play/pause and next. Tapping opens Now Playing.
struct MiniPlayer: View {
    @Environment(AppModel.self) private var app
    @Environment(\.tabViewBottomAccessoryPlacement) private var placement

    var body: some View {
        let player = app.player!
        HStack(spacing: ScapeSpace.s3) {
            if player.current != nil {
                ArtworkView(blobID: player.artworkBlobID, cover: player.coverName, seed: player.track?.projectId ?? player.title, cornerRadius: 6)
                    .frame(width: 30, height: 30)
                VStack(alignment: .leading, spacing: 0) {
                    Text(player.title)
                        .font(.subheadline.weight(.semibold))
                        .lineLimit(1)
                    if placement != .inline {
                        Text(player.subtitle)
                            .font(.caption)
                            .foregroundStyle(ScapeColor.onSurface2)
                            .lineLimit(1)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if player.isLoading {
                    ProgressView().controlSize(.small)
                        .frame(width: 32, height: 32)
                } else {
                    Button {
                        player.toggle()
                    } label: {
                        Image(systemName: player.isPlaying ? "pause.fill" : "play.fill")
                            .contentTransition(.symbolEffect(.replace))
                            .font(.title3)
                            .frame(width: 36, height: 36)
                    }
                    .accessibilityLabel(player.isPlaying ? "Pause" : "Play")
                }
                if placement != .inline {
                    Button {
                        player.next()
                    } label: {
                        Image(systemName: "forward.fill")
                            .font(.title3)
                            .frame(width: 36, height: 36)
                    }
                    .disabled((player.index ?? 0) + 1 >= player.queue.count && player.repeatMode != .all)
                    .accessibilityLabel("Next")
                }
            } else {
                Image(systemName: "waveform")
                    .foregroundStyle(ScapeColor.onSurface3)
                    .frame(width: 30, height: 30)
                Text("Not Playing")
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(ScapeColor.onSurface2)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .buttonStyle(.plain)
        .padding(.horizontal, ScapeSpace.s3)
        .contentShape(.rect)
        .onTapGesture {
            if player.current != nil { player.nowPlayingPresented = true }
        }
        .accessibilityElement(children: .contain)
        .accessibilityAction(named: "Open Now Playing") {
            if player.current != nil { player.nowPlayingPresented = true }
        }
    }
}
#endif
