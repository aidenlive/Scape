import ScapeKit
import SwiftUI

/// Studio sessions on this device.
struct StudioListView: View {
    @Environment(AppModel.self) private var app
    @Environment(Router.self) private var router

    var body: some View {
        let store = app.studio!
        List {
            ForEach(store.sessions) { s in
                NavigationLink(value: Route.studio(s.id)) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(s.title).font(.body.weight(.medium))
                        Text("\(s.lanes.count) lane\(s.lanes.count == 1 ? "" : "s") · \(TimeFormat.string(s.length)) · \(Int(s.bpm)) BPM · \(s.updatedAt.formatted(.relative(presentation: .named)))")
                            .font(.caption).foregroundStyle(ScapeColor.onSurface2)
                    }
                }
            }
            .onDelete { idx in for i in idx { store.delete(store.sessions[i]) } }
        }
        .overlay {
            if store.sessions.isEmpty {
                ContentUnavailableView {
                    Label("Sketch in Layers", systemImage: "waveform.badge.mic")
                } description: {
                    Text("Record over a mix with a click and count-in, line up takes, and bounce a mixdown straight into the library.")
                } actions: {
                    Button("New Session") { newSession() }.buttonStyle(.glassProminent)
                }
            }
        }
        .navigationTitle("Studio")
        .toolbar {
            ToolbarItem(placement: .topBarLeading) { AccountButton() }
            ToolbarItem(placement: .topBarTrailing) { Button("New Session", systemImage: "plus") { newSession() } }
        }
    }

    private func newSession() {
        let s = StudioSession.new(title: "Session \(Date().formatted(date: .abbreviated, time: .omitted))", metronome: app.settings.metronomeDefault)
        app.studio.save(s)
        router.push(.studio(s.id))
    }
}

/// The multitrack timeline: lanes, clips, transport, record, mixdown.
struct StudioView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    let sessionID: String

    @State private var session: StudioSession?
    @State private var engine = StudioEngine()
    @State private var zoom: CGFloat = 60
    @State private var pickingVersion = false
    @State private var bouncing = false
    @State private var denied = false
    @GestureState private var pinch: CGFloat = 1

    private var folder: URL { app.studio.folder(sessionID) }
    private var pps: CGFloat { max(10, min(400, zoom * pinch)) }

    var body: some View {
        Group {
            if let s = session {
                VStack(spacing: 0) {
                    timeline(s)
                    transport(s)
                }
            } else {
                ContentUnavailableView("Session Not Found", systemImage: "waveform.badge.mic")
            }
        }
        .navigationTitle(session?.title ?? "Studio")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Menu("Session", systemImage: "ellipsis") {
                    Button("Add Lane", systemImage: "plus.rectangle") { mutate { $0.lanes.append(StudioLane(name: "Track \($0.lanes.count + 1)", color: $0.lanes.count)) } }
                    Button("Import a Version", systemImage: "square.and.arrow.down") { pickingVersion = true }
                    Toggle("Snap to Beat", isOn: Binding(get: { session?.snap ?? true }, set: { v in mutate { $0.snap = v } }))
                    Divider()
                    Button("Bounce to Library", systemImage: "square.and.arrow.up.on.square") { bounce() }
                        .disabled(session?.clips.isEmpty ?? true)
                }
            }
        }
        .sheet(isPresented: $pickingVersion) { VersionPicker { v in importVersion(v) } }
        .alert("Microphone access is off", isPresented: $denied) {
            Button("OK", role: .cancel) {}
        } message: { Text("Allow Scape to use the microphone in Settings to record.") }
        .overlay { if bouncing { ProgressView("Bouncing…").padding().glassEffect(.regular, in: .rect(cornerRadius: ScapeRadius.md)) } }
        .onAppear {
            session = app.studio.session(sessionID)
            if let s = session { engine.prepare(s, folder: folder) }
        }
        .onDisappear { engine.stop() }
    }

    // MARK: Timeline

    private func timeline(_ s: StudioSession) -> some View {
        let length = max(s.length + 8, 30)
        return ScrollView(.vertical) {
            HStack(alignment: .top, spacing: 0) {
                VStack(spacing: 0) {
                    Color.clear.frame(height: 28)
                    ForEach(s.lanes) { lane in laneHeader(lane) }
                }
                .frame(width: 132)
                .background(ScapeColor.surface)
                ScrollView(.horizontal) {
                    ZStack(alignment: .topLeading) {
                        ruler(s, length: length)
                        VStack(spacing: 0) {
                            Color.clear.frame(height: 28)
                            ForEach(Array(s.lanes.enumerated()), id: \.element.id) { i, lane in
                                ZStack(alignment: .topLeading) {
                                    Rectangle().fill(i % 2 == 0 ? ScapeColor.background : ScapeColor.surface2).frame(height: 72)
                                    ForEach(s.clips.filter { $0.laneID == lane.id }) { clip in
                                        ClipView(clip: clip, color: ScapeColor.lane(lane.color), pps: pps, snap: s.snap ? s.beat : nil) { newStart in
                                            mutate { ss in if let k = ss.clips.firstIndex(where: { $0.id == clip.id }) { ss.clips[k].start = max(0, newStart) } }
                                        } onDelete: {
                                            mutate { $0.clips.removeAll { $0.id == clip.id } }
                                        } onDuplicate: {
                                            mutate { ss in var c = clip; c.id = UUID().uuidString.lowercased(); c.start = clip.end; ss.clips.append(c) }
                                        }
                                    }
                                }
                                .frame(width: CGFloat(length) * pps, alignment: .leading)
                            }
                        }
                        Rectangle().fill(ScapeColor.error).frame(width: 2).offset(x: CGFloat(engine.position) * pps).allowsHitTesting(false)
                    }
                    .frame(width: CGFloat(length) * pps, alignment: .leading)
                }
                .scrollIndicators(.visible)
            }
        }
        .gesture(MagnifyGesture().updating($pinch) { v, st, _ in st = v.magnification }.onEnded { v in zoom = max(10, min(400, zoom * v.magnification)) })
    }

    private func ruler(_ s: StudioSession, length: Double) -> some View {
        Canvas { ctx, size in
            let bars = Int(length / s.bar) + 1
            for b in 0...bars {
                let x = CGFloat(Double(b) * s.bar) * pps
                ctx.fill(Path(CGRect(x: x, y: 14, width: 1, height: 14)), with: .color(ScapeColor.outlineStrong))
                if pps * CGFloat(s.bar) > 28 {
                    ctx.draw(Text("\(b + 1)").font(.caption2).foregroundStyle(ScapeColor.onSurface3), at: CGPoint(x: x + 4, y: 7), anchor: .leading)
                }
            }
        }
        .frame(height: 28)
        .contentShape(.rect)
        .onTapGesture { location in engine.seek(Double(location.x / pps)) }
        .accessibilityHidden(true)
    }

    private func laneHeader(_ lane: StudioLane) -> some View {
        VStack(alignment: .leading, spacing: ScapeSpace.s1) {
            HStack(spacing: ScapeSpace.s1) {
                Circle().fill(ScapeColor.lane(lane.color)).frame(width: 8, height: 8)
                Text(lane.name).font(.caption.weight(.semibold)).lineLimit(1)
            }
            HStack(spacing: ScapeSpace.s1) {
                laneToggle("M", on: lane.mute, label: "Mute \(lane.name)") { mutateLane(lane.id) { $0.mute.toggle() } }
                laneToggle("S", on: lane.solo, label: "Solo \(lane.name)") { mutateLane(lane.id) { $0.solo.toggle() } }
                Button {
                    mutate { s in for i in s.lanes.indices { s.lanes[i].armed = s.lanes[i].id == lane.id ? !lane.armed : false } }
                } label: {
                    Image(systemName: lane.armed ? "record.circle.fill" : "record.circle")
                        .foregroundStyle(lane.armed ? ScapeColor.error : ScapeColor.onSurface2)
                        .frame(width: 30, height: 30)
                }
                .accessibilityLabel(lane.armed ? "Disarm \(lane.name)" : "Arm \(lane.name) for recording")
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, ScapeSpace.s2)
        .frame(height: 72, alignment: .leading)
        .frame(maxWidth: .infinity, alignment: .leading)
        .contextMenu {
            Section("Volume") {
                Picker("Volume", selection: Binding(get: { lane.gain }, set: { v in mutateLane(lane.id) { $0.gain = v } })) {
                    ForEach([Float(0.25), 0.5, 0.75, 1, 1.25, 1.5], id: \.self) { g in Text("\(Int(g * 100))%").tag(g) }
                }
            }
            Section("Pan") {
                Picker("Pan", selection: Binding(get: { lane.pan }, set: { v in mutateLane(lane.id) { $0.pan = v } })) {
                    Text("Left").tag(Float(-0.7))
                    Text("Centre").tag(Float(0))
                    Text("Right").tag(Float(0.7))
                }
            }
            Button("Delete Lane", systemImage: "trash", role: .destructive) {
                mutate { s in s.lanes.removeAll { $0.id == lane.id }; s.clips.removeAll { $0.laneID == lane.id } }
            }
        }
    }

    private func laneToggle(_ title: String, on: Bool, label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.caption2.weight(.bold))
                .frame(width: 30, height: 30)
                .background(on ? AnyShapeStyle(.tint) : AnyShapeStyle(ScapeColor.surface3), in: .rect(cornerRadius: 6))
                .foregroundStyle(on ? ScapeColor.onPrimary : ScapeColor.onSurface2)
        }
        .accessibilityLabel(label)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    // MARK: Transport

    private func transport(_ s: StudioSession) -> some View {
        GlassEffectContainer(spacing: ScapeSpace.s3) {
            HStack(spacing: ScapeSpace.s3) {
                Button("Return to Start", systemImage: "backward.end.fill") { engine.stop(); engine.seek(0) }
                    .labelStyle(.iconOnly).buttonStyle(.glass).buttonBorderShape(.circle)
                Button(engine.isPlaying && !engine.isRecording ? "Stop" : "Play", systemImage: engine.isPlaying && !engine.isRecording ? "stop.fill" : "play.fill") { togglePlay(s) }
                    .labelStyle(.iconOnly).buttonStyle(.glassProminent).buttonBorderShape(.circle).controlSize(.large)
                    .disabled(engine.isRecording)
                Button(engine.isRecording ? "Stop Recording" : "Record", systemImage: engine.isRecording ? "stop.circle.fill" : "record.circle") { toggleRecord(s) }
                    .labelStyle(.iconOnly).buttonStyle(.glass).buttonBorderShape(.circle).controlSize(.large)
                    .tint(ScapeColor.error)
                    .disabled(!engine.isRecording && !s.lanes.contains { $0.armed })
                Spacer()
                VStack(alignment: .trailing, spacing: 0) {
                    Text(engine.countIn > 0 ? "Count-in \(Int(engine.countIn.rounded(.up)))" : TimeFormat.string(engine.position, tenths: true))
                        .font(.scapeTimecodeLarge).monospacedDigit()
                    if engine.isRecording {
                        Gauge(value: Double(min(1, engine.inputLevel))) { EmptyView() }.gaugeStyle(.linearCapacity).frame(width: 80).tint(ScapeColor.success)
                    }
                }
                Toggle(isOn: Binding(get: { s.metronome }, set: { v in mutate { $0.metronome = v } })) {
                    Image(systemName: "metronome")
                }
                .toggleStyle(.button)
                .accessibilityLabel("Metronome")
                Menu {
                    Stepper("\(Int(s.bpm)) BPM", value: Binding(get: { s.bpm }, set: { v in mutate { $0.bpm = v } }), in: 40...240)
                    Picker("Beats per Bar", selection: Binding(get: { s.beatsPerBar }, set: { v in mutate { $0.beatsPerBar = v } })) {
                        ForEach([2, 3, 4, 5, 6, 7], id: \.self) { Text("\($0)/4").tag($0) }
                    }
                } label: {
                    Text("\(Int(s.bpm))").font(.scapeTimecodeLarge).monospacedDigit()
                }
                .accessibilityLabel("Tempo \(Int(s.bpm)) BPM")
            }
            .padding(.horizontal, ScapeSpace.s4)
            .padding(.vertical, ScapeSpace.s3)
        }
        .background(ScapeColor.surface)
    }

    private func togglePlay(_ s: StudioSession) {
        if engine.isPlaying { engine.stop(); return }
        do {
            try engine.play(s, from: engine.position, folder: folder, format: app.settings.recordingFormat, countInBars: 0, latencyMs: 0)
        } catch {
            app.show(error)
        }
    }

    private func toggleRecord(_ s: StudioSession) {
        if engine.isRecording {
            if let take = engine.stop(), let lane = s.lanes.first(where: { $0.armed }) {
                Task {
                    let result = try? await AudioAnalyzer.analyze(take.url, filename: take.url.lastPathComponent)
                    mutate { ss in
                        ss.clips.append(StudioClip(laneID: lane.id, file: take.url.lastPathComponent, name: "Take \(ss.clips.count + 1)",
                                                   start: max(0, take.start), offset: take.start < 0 ? -take.start : 0, duration: take.duration - (take.start < 0 ? -take.start : 0),
                                                   peaks: result?.peaks ?? []))
                    }
                }
            }
            return
        }
        Task {
            guard await Recorder.requestPermission() else { denied = true; return }
            app.player.pause()
            do {
                try engine.play(s, from: engine.position, record: s.lanes.first { $0.armed }, folder: folder, format: app.settings.recordingFormat,
                                countInBars: Int(app.settings.countInBars), latencyMs: app.settings.latencyCompensationMs)
            } catch {
                app.show("Couldn't start recording: \(error.localizedDescription)", tone: .error)
            }
        }
    }

    // MARK: Changes

    private func mutate(_ change: (inout StudioSession) -> Void) {
        guard var s = session else { return }
        change(&s)
        session = s
        app.studio.save(s)
        if !engine.isPlaying { engine.prepare(s, folder: folder) } else { engine.apply(s) }
    }

    private func mutateLane(_ id: String, _ change: (inout StudioLane) -> Void) {
        mutate { s in if let i = s.lanes.firstIndex(where: { $0.id == id }) { change(&s.lanes[i]) } }
    }

    private func importVersion(_ v: Version) {
        Task {
            do {
                let src = try await app.audio.file(for: v)
                let name = "clip-\(UUID().uuidString.prefix(8)).\(src.pathExtension)"
                try FileManager.default.copyItem(at: src, to: folder.appending(path: name))
                let title = app.library.tracks[v.trackId]?.title ?? v.label
                mutate { s in
                    var laneID = s.lanes.first { lane in !s.clips.contains { $0.laneID == lane.id } }?.id
                    if laneID == nil {
                        let lane = StudioLane(name: title, color: s.lanes.count)
                        s.lanes.append(lane)
                        laneID = lane.id
                    }
                    s.clips.append(StudioClip(laneID: laneID!, file: name, name: "\(title) \(v.label)", start: 0, duration: v.duration, peaks: v.peaks))
                    if s.trackID == nil { s.trackID = v.trackId }
                }
            } catch {
                app.show(error)
            }
        }
    }

    private func bounce() {
        guard let s = session else { return }
        engine.stop()
        bouncing = true
        let folder = self.folder
        Task {
            defer { bouncing = false }
            let url = FileManager.default.temporaryDirectory.appending(path: "\(s.title.replacingOccurrences(of: "/", with: "-")) mixdown.wav")
            do {
                try await Task.detached(priority: .userInitiated) { try StudioEngine.mixdown(s, folder: folder, to: url) }.value
                var trackID = s.trackID.flatMap { app.library.tracks[$0] }?.id
                if trackID == nil {
                    var pid = app.library.myProjects.first { $0.title == "Ideas" }?.id
                    if pid == nil { pid = await app.createProject(title: "Ideas") }
                    guard let pid else { return }
                    trackID = await app.createTrack(projectID: pid, title: s.title)
                    mutate { $0.trackID = trackID }
                }
                guard let trackID else { return }
                try await app.uploads.addVersion(from: url, filename: url.lastPathComponent, trackID: trackID, target: .init(source: .mixdown, label: nil))
                app.show("Bounced to “\(app.library.tracks[trackID]?.title ?? "the library")”", tone: .success, systemImage: "square.and.arrow.up.on.square")
            } catch {
                app.show(error)
            }
        }
    }
}

/// A clip on a lane: drag to move (snapping to the beat), menu to duplicate or delete.
struct ClipView: View {
    var clip: StudioClip
    var color: Color
    var pps: CGFloat
    var snap: Double?
    var onMove: (Double) -> Void
    var onDelete: () -> Void
    var onDuplicate: () -> Void
    @GestureState private var drag: CGFloat = 0

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(clip.name).font(.caption2.weight(.semibold)).lineLimit(1).padding(.horizontal, 4)
            MiniWaveform(peaks: clip.peaks).padding(.horizontal, 2)
        }
        .padding(.vertical, 4)
        .frame(width: max(8, CGFloat(clip.duration) * pps), height: 64, alignment: .topLeading)
        .background(color.opacity(0.28), in: .rect(cornerRadius: 6))
        .overlay(RoundedRectangle(cornerRadius: 6).strokeBorder(color, lineWidth: 1))
        .offset(x: CGFloat(clip.start) * pps + drag, y: 4)
        .gesture(
            DragGesture(minimumDistance: 6)
                .updating($drag) { v, st, _ in st = v.translation.width }
                .onEnded { v in
                    var t = clip.start + Double(v.translation.width / pps)
                    if let snap { t = (t / snap).rounded() * snap }
                    onMove(t)
                }
        )
        .contextMenu {
            Button("Duplicate", systemImage: "plus.square.on.square", action: onDuplicate)
            Button("Delete", systemImage: "trash", role: .destructive, action: onDelete)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(clip.name), starts at \(TimeFormat.string(clip.start)), \(TimeFormat.string(clip.duration)) long")
        .accessibilityActions {
            Button("Move earlier") { onMove(max(0, clip.start - (snap ?? 1))) }
            Button("Move later") { onMove(clip.start + (snap ?? 1)) }
            Button("Delete", action: onDelete)
        }
    }
}

/// Picks a library version to bring into a session.
struct VersionPicker: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    var onPick: (Version) -> Void
    @State private var query = ""

    var body: some View {
        NavigationStack {
            List {
                ForEach(tracks) { t in
                    if let v = app.library.currentVersion(of: t), v.blobId != nil || app.uploads.pendingFile(for: v.id) != nil {
                        Button {
                            onPick(v)
                            dismiss()
                        } label: { TrackRow(track: t) }
                        .foregroundStyle(ScapeColor.onSurface)
                    }
                }
            }
            .searchable(text: $query)
            .navigationTitle("Import a Version")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel", systemImage: "xmark") { dismiss() } } }
        }
    }

    private var tracks: [Track] {
        query.isEmpty ? app.library.latestTracks(limit: 60) : app.library.search(query).tracks
    }
}
