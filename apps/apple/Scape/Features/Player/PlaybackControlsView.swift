import ScapeKit
import SwiftUI

/// Pitch, tempo and loop for practising and checking a mix.
struct PlaybackControlsView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss

    private var player: Player { app.player }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    LabeledContent("Pitch") {
                        Stepper(value: Binding(get: { player.pitch }, set: { player.setPitch($0) }), in: -12...12, step: app.settings.pitchStepCents ? 0.1 : 1) {
                            Text(pitchLabel).monospacedDigit()
                        }
                    }
                    if app.settings.pitchStepCents {
                        Slider(value: Binding(get: { player.pitch }, set: { player.setPitch($0) }), in: -12...12) {
                            Text("Pitch")
                        }
                    }
                } footer: {
                    Text("Transpose without changing the speed.")
                }

                Section {
                    VStack(alignment: .leading) {
                        HStack {
                            Text("Tempo")
                            Spacer()
                            Text(player.tempo.formatted(.percent.precision(.fractionLength(0)))).monospacedDigit().foregroundStyle(ScapeColor.onSurface2)
                        }
                        Slider(value: Binding(get: { player.tempo }, set: { player.setTempo($0) }), in: 0.5...2, step: 0.01) {
                            Text("Tempo")
                        } minimumValueLabel: {
                            Image(systemName: "tortoise")
                        } maximumValueLabel: {
                            Image(systemName: "hare")
                        }
                    }
                    Picker("Presets", selection: Binding(get: { player.tempo }, set: { player.setTempo($0) })) {
                        ForEach([0.5, 0.75, 0.9, 1.0, 1.1, 1.25], id: \.self) { r in
                            Text(r.formatted(.percent.precision(.fractionLength(0)))).tag(r)
                        }
                    }
                    .pickerStyle(.segmented)
                    Toggle("Varispeed", isOn: Binding(get: { player.varispeed }, set: { player.setVarispeed($0) }))
                } footer: {
                    Text("Varispeed changes pitch with speed, like a tape machine. Off keeps the pitch.")
                }

                Section("Loop") {
                    if let loop = player.loop {
                        LabeledContent("Looping", value: "\(TimeFormat.string(loop.lowerBound)) – \(TimeFormat.string(loop.upperBound))")
                        Button("Clear Loop", role: .destructive) { player.setLoop(nil) }
                    } else {
                        Button(player.loopIn == nil ? "Set Loop Start Here" : "Set Loop End Here") { player.markLoopPoint() }
                        Text("Or press and hold on the waveform, then drag across the part to loop.")
                            .font(.footnote)
                            .foregroundStyle(ScapeColor.onSurface2)
                    }
                }

                if !player.stems.isEmpty {
                    Section("Stems") {
                        ForEach(player.stems) { stem in
                            HStack {
                                Text(stem.name.replacingOccurrences(of: "_", with: " ").capitalized)
                                Spacer()
                                Button(player.soloStems.contains(stem.id) ? "Unsolo" : "Solo") { player.toggleSolo(stem) }
                                    .buttonStyle(.bordered)
                                    .tint(player.soloStems.contains(stem.id) ? .accentColor : .secondary)
                                Button(player.mutedStems.contains(stem.id) ? "Unmute" : "Mute") { player.toggleMute(stem) }
                                    .buttonStyle(.bordered)
                                    .tint(player.mutedStems.contains(stem.id) ? .red : .secondary)
                            }
                        }
                        Button("Back to Full Mix") { player.playMix() }
                    }
                }
            }
            .navigationTitle("Sound")
            .inlineNavigationTitle()
            .toolbar {
                ToolbarItem(placement: .barLeading) {
                    Button("Reset") { player.resetSound() }
                        .disabled(player.pitch == 0 && player.tempo == 1)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done", systemImage: "checkmark") { dismiss() }
                }
            }
        }
    }

    private var pitchLabel: String {
        let p = player.pitch
        if p == 0 { return "Original" }
        let sign = p > 0 ? "+" : "−"
        if app.settings.pitchStepCents { return "\(sign)\(Int((abs(p) * 100).rounded())) cents" }
        let n = Int(abs(p).rounded())
        return "\(sign)\(n) semitone\(n == 1 ? "" : "s")"
    }
}

/// Up next: reorder and remove.
struct QueueView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        let player = app.player!
        NavigationStack {
            List {
                ForEach(player.queue) { item in
                    let track = app.library.tracks[item.trackID]
                    Button {
                        player.jump(to: item)
                    } label: {
                        HStack(spacing: ScapeSpace.s3) {
                            ArtworkView(blobID: track.flatMap { app.library.artworkBlob(for: $0) }, cover: track.map { app.library.coverName(for: $0) } ?? "cover-1", seed: track?.projectId ?? item.trackID, cornerRadius: 6)
                                .frame(width: 40, height: 40)
                            VStack(alignment: .leading) {
                                Text(item.share?.title ?? track?.title ?? "").lineLimit(1)
                                Text(app.library.versions[item.versionID]?.label ?? item.share?.version.label ?? "")
                                    .font(.caption).foregroundStyle(ScapeColor.onSurface2)
                            }
                            Spacer()
                            if player.current?.id == item.id {
                                Image(systemName: player.isPlaying ? "speaker.wave.2.fill" : "speaker.fill")
                                    .foregroundStyle(.tint)
                                    .symbolEffect(.variableColor.iterative, isActive: player.isPlaying)
                                    .accessibilityLabel("Now playing")
                            }
                        }
                    }
                    .foregroundStyle(ScapeColor.onSurface)
                }
                .onMove { player.moveInQueue(from: $0, to: $1) }
                .onDelete { player.removeFromQueue(at: $0) }
            }
            .overlay {
                if player.queue.isEmpty { ContentUnavailableView("Nothing Queued", systemImage: "list.bullet", description: Text("Play a project or playlist to fill the queue.")) }
            }
            .navigationTitle("Queue")
            .inlineNavigationTitle()
            .toolbar {
                ToolbarItem(placement: .barLeading) {
                    Toggle(isOn: Binding(get: { player.shuffle }, set: { player.shuffle = $0 })) {
                        Label("Shuffle", systemImage: "shuffle")
                    }
                    .toggleStyle(.button)
                }
                #if os(iOS)
                ToolbarItem(placement: .barTrailing) { EditButton() }
                #endif
                ToolbarItem(placement: .confirmationAction) { Button("Done", systemImage: "checkmark") { dismiss() } }
            }
        }
    }
}
