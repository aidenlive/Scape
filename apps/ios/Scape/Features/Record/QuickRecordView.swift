import AVFoundation
import ScapeKit
import SwiftUI

/// Records an idea straight into the library: a new track (in "Ideas" or the
/// given project), or a new take of an existing track.
struct QuickRecordView: View {
    @Environment(AppModel.self) private var app
    @Environment(Router.self) private var router
    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let trackID: String?
    let projectID: String?

    @State private var recorder = Recorder()
    @State private var file: URL?
    @State private var title = ""
    @State private var denied = false
    @State private var saving = false

    var body: some View {
        NavigationStack {
            VStack(spacing: ScapeSpace.s6) {
                Spacer()
                Text(TimeFormat.string(recorder.elapsed, tenths: true))
                    .font(.system(size: 56, weight: .semibold, design: .monospaced))
                    .monospacedDigit()
                    .contentTransition(.numericText())
                    .accessibilityLabel("Recorded \(TimeFormat.string(recorder.elapsed))")
                LevelHistory(levels: recorder.peaks)
                    .frame(height: 96)
                    .padding(.horizontal)
                if file != nil, !recorder.isRecording {
                    TextField("Title", text: $title)
                        .font(.title3)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, ScapeSpace.s8)
                    Text(destination)
                        .font(.footnote)
                        .foregroundStyle(ScapeColor.onSurface2)
                }
                Spacer()
                Button {
                    toggle()
                } label: {
                    ZStack {
                        Circle().strokeBorder(ScapeColor.onSurface, lineWidth: 4).frame(width: 84, height: 84)
                        RoundedRectangle(cornerRadius: recorder.isRecording ? 8 : 34, style: .continuous)
                            .fill(ScapeColor.error)
                            .frame(width: recorder.isRecording ? 34 : 68, height: recorder.isRecording ? 34 : 68)
                            .animation(.scape(reduceMotion), value: recorder.isRecording)
                    }
                }
                .buttonStyle(.plain)
                .accessibilityLabel(recorder.isRecording ? "Stop recording" : "Record")
                .sensoryFeedback(.impact(weight: .heavy), trigger: recorder.isRecording)
                .disabled(saving)
                .padding(.bottom, ScapeSpace.s8)
            }
            .frame(maxWidth: .infinity)
            .navigationTitle(trackID != nil ? "New Take" : "Record an Idea")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel", systemImage: "xmark") {
                        recorder.stop()
                        if let file { try? FileManager.default.removeItem(at: file) }
                        dismiss()
                    }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save", systemImage: "checkmark") { save() }
                        .disabled(file == nil || recorder.isRecording || saving)
                }
            }
            .alert("Microphone access is off", isPresented: $denied) {
                Button("Open Settings") { if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) } }
                Button("Cancel", role: .cancel) { dismiss() }
            } message: {
                Text("Allow Scape to use the microphone in Settings to record.")
            }
            .interactiveDismissDisabled(recorder.isRecording || file != nil)
        }
    }

    private var destination: String {
        if let trackID, let t = app.library.tracks[trackID] { return "New take of “\(t.title)”" }
        if let projectID, let p = app.library.projects[projectID] { return "New track in “\(p.title)”" }
        return "New track in Ideas"
    }

    private func toggle() {
        if recorder.isRecording {
            recorder.stop()
            return
        }
        Task {
            guard await Recorder.requestPermission() else { denied = true; return }
            app.player.pause()
            let url = FileManager.default.temporaryDirectory.appending(path: "take-\(UUID().uuidString).wav")
            do {
                try recorder.start(to: url, format: app.settings.recordingFormat)
                file = url
                if title.isEmpty { title = trackID.flatMap { app.library.tracks[$0]?.title } ?? "Idea \(Date().formatted(date: .abbreviated, time: .shortened))" }
            } catch {
                app.show("Couldn't start recording: \(error.localizedDescription)", tone: .error)
            }
        }
    }

    private func save() {
        guard let file else { return }
        saving = true
        Task {
            defer { saving = false }
            var target = UploadCenter.Target(source: .recording)
            var track = trackID
            if track == nil {
                var pid = projectID
                if pid == nil {
                    pid = app.library.myProjects.first { $0.title == "Ideas" }?.id
                    if pid == nil { pid = await app.createProject(title: "Ideas") }
                }
                if let pid { track = await app.createTrack(projectID: pid, title: title.isEmpty ? "Idea" : title) }
            }
            guard let track else { return }
            target.trackID = track
            let name = (title.isEmpty ? "Take" : title).replacingOccurrences(of: "/", with: "-") + ".wav"
            do {
                try await app.uploads.addVersion(from: file, filename: name, trackID: track, target: target)
                try? FileManager.default.removeItem(at: file)
                dismiss()
                router.push(.track(track))
            } catch {
                app.show(error)
            }
        }
    }
}

/// Scrolling input level history while recording.
struct LevelHistory: View {
    var levels: [Float]

    var body: some View {
        Canvas { ctx, size in
            let n = Int(size.width / 3)
            let recent = levels.suffix(n)
            for (i, l) in recent.enumerated() {
                let h = max(2, CGFloat(min(1, l)) * size.height)
                let x = size.width - CGFloat(recent.count - i) * 3
                ctx.fill(Path(roundedRect: CGRect(x: x, y: (size.height - h) / 2, width: 2, height: h), cornerRadius: 1), with: .color(ScapeColor.wavePlayed))
            }
        }
        .accessibilityHidden(true)
    }
}
