import AVFoundation
import ScapeKit
import SwiftUI

/// Trim, fades and gain. Trim alone can be saved without touching the audio;
/// fades and gain render a new version, keeping the original.
struct EditSuiteView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let versionID: String

    @State private var start: Double = 0
    @State private var end: Double = 0
    @State private var fadeIn: Double = 0
    @State private var fadeOut: Double = 0
    @State private var gainDB: Double = 0
    @State private var normalize = false
    @State private var rendering = false

    var body: some View {
        NavigationStack {
            if let v = app.library.versions[versionID] {
                Form {
                    Section {
                        WaveformView(peaks: v.peaks, duration: v.duration, position: app.player.current?.versionID == v.id ? app.player.position : start,
                                     range: start...max(start, end), style: app.settings.waveformStyle) { t in
                            app.player.seek(to: t)
                        }
                        .frame(height: 88)
                        .listRowInsets(EdgeInsets(top: ScapeSpace.s4, leading: ScapeSpace.s4, bottom: ScapeSpace.s4, trailing: ScapeSpace.s4))
                        Button("Preview from Trim Start", systemImage: "play.fill") {
                            app.player.play(tracks: [v.trackId], versions: [v.trackId: v.id], at: start)
                        }
                    }
                    Section("Trim") {
                        timeSlider("Start", value: $start, range: 0...max(0.1, v.duration))
                        timeSlider("End", value: $end, range: 0...max(0.1, v.duration))
                    }
                    Section("Fades") {
                        timeSlider("Fade In", value: $fadeIn, range: 0...10)
                        timeSlider("Fade Out", value: $fadeOut, range: 0...10)
                    }
                    Section {
                        VStack(alignment: .leading) {
                            LabeledContent("Gain", value: String(format: "%+.1f dB", gainDB))
                            Slider(value: $gainDB, in: -12...12, step: 0.5) { Text("Gain") }
                        }
                        Toggle("Normalize to −1 dB", isOn: $normalize)
                    } header: {
                        Text("Level")
                    } footer: {
                        Text("Rendering writes a new 24-bit WAV version from the original and makes it current. The original version stays.")
                    }
                    Section {
                        Button("Save Trim Only") {
                            app.updateVersion(v.id, ["trimStart": .number(start), "trimEnd": end >= v.duration - 0.01 ? .null : .number(end)])
                            dismiss()
                        }
                        .disabled(fadeIn > 0 || fadeOut > 0 || gainDB != 0 || normalize)
                        Button {
                            render(v)
                        } label: {
                            if rendering { ProgressView() } else { Text("Render New Version") }
                        }
                        .disabled(rendering)
                    }
                }
                .navigationTitle("Edit \(v.label)")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel", systemImage: "xmark") { dismiss() } } }
                .onAppear {
                    start = v.trimStart
                    end = v.trimEnd ?? v.duration
                }
                .onChange(of: start) { _, s in if s > end - 0.1 { start = max(0, end - 0.1) } }
                .onChange(of: end) { _, e in if e < start + 0.1 { end = start + 0.1 } }
            } else {
                ContentUnavailableView("Version Not Available", systemImage: "waveform")
            }
        }
    }

    private func timeSlider(_ label: String, value: Binding<Double>, range: ClosedRange<Double>) -> some View {
        VStack(alignment: .leading) {
            LabeledContent(label, value: TimeFormat.string(value.wrappedValue, tenths: true))
            Slider(value: value, in: range) { Text(label) }
        }
    }

    private func render(_ v: Version) {
        rendering = true
        let spec = EditRenderer.Spec(start: start, end: end, fadeIn: fadeIn, fadeOut: fadeOut, gain: pow(10, gainDB / 20), normalize: normalize)
        Task {
            defer { rendering = false }
            do {
                let src = try await app.audio.file(for: v)
                let base = (v.filename as NSString).deletingPathExtension
                let out = FileManager.default.temporaryDirectory.appending(path: "\(base) edit.wav")
                try await Task.detached(priority: .userInitiated) { try EditRenderer.render(src, to: out, spec: spec) }.value
                try await app.uploads.addVersion(from: out, filename: out.lastPathComponent, trackID: v.trackId, target: .init(source: .edit, parentVersionID: v.id))
                try? FileManager.default.removeItem(at: out)
                app.show("New version rendered", tone: .success, systemImage: "scissors")
                dismiss()
            } catch {
                app.show(error)
            }
        }
    }
}

/// Offline edit rendering: read, apply trim, gain, fades and normalisation, write WAV.
enum EditRenderer {
    struct Spec: Sendable {
        var start: Double
        var end: Double
        var fadeIn: Double
        var fadeOut: Double
        var gain: Double
        var normalize: Bool
    }

    static func render(_ src: URL, to dest: URL, spec: Spec) throws {
        let input = try AVAudioFile(forReading: src)
        let format = input.processingFormat
        let rate = format.sampleRate
        let startFrame = AVAudioFramePosition(spec.start * rate)
        let frameCount = AVAudioFrameCount(max(0, min(Double(input.length - startFrame), (spec.end - spec.start) * rate)))
        guard frameCount > 0, let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frameCount) else { throw CocoaError(.fileReadCorruptFile) }
        input.framePosition = startFrame
        try input.read(into: buffer, frameCount: frameCount)
        guard let data = buffer.floatChannelData else { throw CocoaError(.fileReadCorruptFile) }
        let n = Int(buffer.frameLength)
        let channels = Int(format.channelCount)
        var gain = Float(spec.gain)
        if spec.normalize {
            var peak: Float = 0
            for c in 0..<channels { for i in 0..<n { peak = max(peak, abs(data[c][i])) } }
            if peak > 0 { gain = 0.891 / peak }
        }
        let fin = Int(spec.fadeIn * rate), fout = Int(spec.fadeOut * rate)
        for i in 0..<n {
            var g = gain
            if fin > 0, i < fin { g *= Float(i) / Float(fin) }
            if fout > 0, i > n - fout { g *= Float(n - i) / Float(fout) }
            for c in 0..<channels { data[c][i] = max(-1, min(1, data[c][i] * g)) }
        }
        let out = try AVAudioFile(forWriting: dest, settings: Recorder.fileSettings(format: "wav24", sampleRate: rate, channels: format.channelCount), commonFormat: .pcmFormatFloat32, interleaved: false)
        try out.write(from: buffer)
    }
}
