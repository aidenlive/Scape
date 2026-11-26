import AVFoundation
import Foundation
import Observation

/// Plays a session's clips in time, records the armed lane over them with a
/// metronome and count-in, and renders the mixdown offline.
@Observable
@MainActor
final class StudioEngine {
    private(set) var isPlaying = false
    private(set) var isRecording = false
    private(set) var position: Double = 0
    private(set) var inputLevel: Float = 0
    /// Seconds of count-in left before recording starts.
    private(set) var countIn: Double = 0

    @ObservationIgnored private var engine = AVAudioEngine()
    @ObservationIgnored private var laneMixers: [String: AVAudioMixerNode] = [:]
    @ObservationIgnored private var players: [String: (AVAudioPlayerNode, AVAudioFile)] = [:]
    @ObservationIgnored private let click = ClickState()
    @ObservationIgnored private var clickNode: AVAudioSourceNode?
    @ObservationIgnored private var sink: RecordingSink?
    @ObservationIgnored private var startedAt: Date?
    @ObservationIgnored private var startOffset: Double = 0
    @ObservationIgnored private var recordStart: Double = 0
    @ObservationIgnored private var recordURL: URL?
    @ObservationIgnored private var ticker: Task<Void, Never>?

    // MARK: Graph

    /// Rebuilds the graph for the session's lanes and clips.
    func prepare(_ s: StudioSession, folder: URL) {
        stop()
        engine = AVAudioEngine()
        laneMixers = [:]
        players = [:]
        build(engine, s, folder: folder, players: &players, mixers: &laneMixers)
        let format = engine.mainMixerNode.outputFormat(forBus: 0)
        let state = click
        let node = AVAudioSourceNode(format: AVAudioFormat(standardFormatWithSampleRate: format.sampleRate, channels: 1)!) { _, _, frameCount, buffers in
            state.render(frameCount: frameCount, buffers: buffers)
        }
        engine.attach(node)
        engine.connect(node, to: engine.mainMixerNode, format: AVAudioFormat(standardFormatWithSampleRate: format.sampleRate, channels: 1))
        clickNode = node
        click.configure(sampleRate: format.sampleRate)
        apply(s)
    }

    /// Lane gain, pan, mute and solo.
    func apply(_ s: StudioSession) {
        let solo = s.lanes.contains { $0.solo }
        for lane in s.lanes {
            guard let m = laneMixers[lane.id] else { continue }
            let audible = solo ? lane.solo : !lane.mute
            m.outputVolume = audible ? lane.gain : 0
            m.pan = lane.pan
        }
        click.setTempo(bpm: s.bpm, beatsPerBar: s.beatsPerBar, enabled: s.metronome)
    }

    // MARK: Transport

    func play(_ s: StudioSession, from time: Double, record lane: StudioLane? = nil, folder: URL, format: String, countInBars: Int, latencyMs: Double) throws {
        stop()
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(lane != nil ? .playAndRecord : .playback, mode: .default, options: lane != nil ? [.defaultToSpeaker, .allowBluetoothA2DP] : [])
        try session.setActive(true)
        if !engine.isRunning { engine.prepare(); try engine.start() }
        let rate = engine.mainMixerNode.outputFormat(forBus: 0).sampleRate
        let lead = lane != nil ? Double(countInBars) * s.bar : 0
        let startHost = mach_absolute_time() + AVAudioTime.hostTime(forSeconds: 0.08 + lead)
        let when = AVAudioTime(hostTime: startHost)
        for clip in s.clips {
            guard clip.end > time, let entry = players[clip.id] else { continue }
            let (player, file) = entry
            let fileRate = file.processingFormat.sampleRate
            let skip = max(0, time - clip.start)
            let startFrame = AVAudioFramePosition((clip.offset + skip) * fileRate)
            let frames = AVAudioFrameCount(max(0, min(Double(file.length - startFrame), (clip.duration - skip) * fileRate)))
            guard frames > 0 else { continue }
            let delay = max(0, clip.start - time)
            player.scheduleSegment(file, startingFrame: startFrame, frameCount: frames, at: AVAudioTime(sampleTime: AVAudioFramePosition(delay * fileRate), atRate: fileRate))
            player.volume = clip.gain
            player.play(at: when)
        }
        // The click starts rendering now; playback starts 80 ms (plus the count-in) later.
        click.start(atTimelineSeconds: time - lead - 0.08, leadSeconds: lead + 0.08, hostStart: startHost, sampleRate: rate)
        if let lane {
            let url = folder.appending(path: "take-\(UUID().uuidString.prefix(8)).wav")
            let input = engine.inputNode
            let inFormat = input.outputFormat(forBus: 0)
            let file = try AVAudioFile(forWriting: url, settings: Recorder.fileSettings(format: format, sampleRate: inFormat.sampleRate, channels: min(2, inFormat.channelCount)), commonFormat: .pcmFormatFloat32, interleaved: false)
            let sink = RecordingSink(file: file, sampleRate: inFormat.sampleRate)
            let gate = HostGate(start: startHost)
            input.installTap(onBus: 0, bufferSize: 1024, format: inFormat) { buffer, when in
                // Drop input until the count-in ends, so the take starts on the downbeat.
                guard gate.isOpen(when) else { return }
                sink.write(buffer)
            }
            self.sink = sink
            recordURL = url
            // Device input latency plus the person's adjustment.
            recordStart = time - (session.inputLatency + session.outputLatency) - latencyMs / 1000
            isRecording = true
        }
        startOffset = time
        startedAt = Date().addingTimeInterval(0.08 + lead)
        countIn = lead
        isPlaying = true
        startTicker(rate: rate)
    }

    /// Stops; returns the recorded clip's file, start and length when recording.
    @discardableResult
    func stop() -> (url: URL, start: Double, duration: Double)? {
        ticker?.cancel()
        for (p, _) in players.values { p.stop() }
        click.stop()
        var take: (URL, Double, Double)?
        if isRecording, let sink, let url = recordURL {
            engine.inputNode.removeTap(onBus: 0)
            let (_, frames) = sink.snapshot()
            sink.close()
            if frames > 0 { take = (url, recordStart, Double(frames) / sink.sampleRate) }
        }
        sink = nil
        recordURL = nil
        isRecording = false
        isPlaying = false
        countIn = 0
        inputLevel = 0
        return take.map { (url: $0.0, start: $0.1, duration: $0.2) }
    }

    func seek(_ t: Double) { position = max(0, t) }

    private func startTicker(rate: Double) {
        ticker = Task { [weak self] in
            while !Task.isCancelled {
                guard let self, let started = self.startedAt else { return }
                let elapsed = Date().timeIntervalSince(started)
                self.countIn = max(0, -elapsed)
                self.position = self.startOffset + max(0, elapsed)
                if let sink = self.sink { self.inputLevel = sink.snapshot().0 }
                try? await Task.sleep(for: .milliseconds(33))
            }
        }
    }

    // MARK: Mixdown

    /// Renders every audible clip to a 24-bit WAV, offline (faster than real time).
    nonisolated static func mixdown(_ s: StudioSession, folder: URL, to url: URL) throws {
        let engine = AVAudioEngine()
        var players: [String: (AVAudioPlayerNode, AVAudioFile)] = [:]
        var mixers: [String: AVAudioMixerNode] = [:]
        let format = AVAudioFormat(standardFormatWithSampleRate: 48_000, channels: 2)!
        try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 4096)
        StudioEngine.buildGraph(engine, s, folder: folder, players: &players, mixers: &mixers)
        let solo = s.lanes.contains { $0.solo }
        for lane in s.lanes {
            mixers[lane.id]?.outputVolume = (solo ? lane.solo : !lane.mute) ? lane.gain : 0
            mixers[lane.id]?.pan = lane.pan
        }
        try engine.start()
        for clip in s.clips {
            guard let entry = players[clip.id] else { continue }
            let (player, file) = entry
            let fileRate = file.processingFormat.sampleRate
            let startFrame = AVAudioFramePosition(clip.offset * fileRate)
            let frames = AVAudioFrameCount(max(0, min(Double(file.length - startFrame), clip.duration * fileRate)))
            guard frames > 0 else { continue }
            player.scheduleSegment(file, startingFrame: startFrame, frameCount: frames, at: AVAudioTime(sampleTime: AVAudioFramePosition(clip.start * fileRate), atRate: fileRate))
            player.volume = clip.gain
            player.play()
        }
        let out = try AVAudioFile(forWriting: url, settings: Recorder.fileSettings(format: "wav24", sampleRate: format.sampleRate, channels: 2), commonFormat: .pcmFormatFloat32, interleaved: false)
        let total = AVAudioFramePosition((s.length + 0.25) * format.sampleRate)
        guard let buffer = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: engine.manualRenderingMaximumFrameCount) else { return }
        while engine.manualRenderingSampleTime < total {
            let frames = min(AVAudioFrameCount(total - engine.manualRenderingSampleTime), buffer.frameCapacity)
            let status = try engine.renderOffline(frames, to: buffer)
            if status == .success { try out.write(from: buffer) } else if status == .error { break }
        }
        engine.stop()
    }

    private func build(_ engine: AVAudioEngine, _ s: StudioSession, folder: URL, players: inout [String: (AVAudioPlayerNode, AVAudioFile)], mixers: inout [String: AVAudioMixerNode]) {
        StudioEngine.buildGraph(engine, s, folder: folder, players: &players, mixers: &mixers)
    }

    nonisolated private static func buildGraph(_ engine: AVAudioEngine, _ s: StudioSession, folder: URL, players: inout [String: (AVAudioPlayerNode, AVAudioFile)], mixers: inout [String: AVAudioMixerNode]) {
        for lane in s.lanes {
            let m = AVAudioMixerNode()
            engine.attach(m)
            engine.connect(m, to: engine.mainMixerNode, format: nil)
            mixers[lane.id] = m
        }
        for clip in s.clips {
            guard let mixer = mixers[clip.laneID], let file = try? AVAudioFile(forReading: folder.appending(path: clip.file)) else { continue }
            let p = AVAudioPlayerNode()
            engine.attach(p)
            engine.connect(p, to: mixer, format: file.processingFormat)
            players[clip.id] = (p, file)
        }
    }
}

/// Opens once the host clock passes the start time (audio thread).
final class HostGate: @unchecked Sendable {
    let start: UInt64
    init(start: UInt64) { self.start = start }
    func isOpen(_ when: AVAudioTime) -> Bool { !when.isHostTimeValid || when.hostTime >= start }
}

/// Metronome clicks generated on the audio thread: higher on the downbeat.
final class ClickState: @unchecked Sendable {
    private let lock = NSLock()
    private var sampleRate: Double = 48_000
    private var beatSeconds: Double = 0.6
    private var beatsPerBar = 4
    private var enabled = false
    private var running = false
    private var lead: Double = 0
    /// Timeline seconds at the first rendered frame after start.
    private var timelineAtStart: Double = 0
    private var startHost: UInt64 = 0
    private var frame: Int64 = 0

    func configure(sampleRate: Double) { lock.withLock { self.sampleRate = sampleRate } }

    func setTempo(bpm: Double, beatsPerBar: Int, enabled: Bool) {
        lock.withLock {
            beatSeconds = 60 / max(30, bpm)
            self.beatsPerBar = max(1, beatsPerBar)
            self.enabled = enabled
        }
    }

    func start(atTimelineSeconds t: Double, leadSeconds: Double, hostStart: UInt64, sampleRate: Double) {
        lock.withLock {
            timelineAtStart = t
            lead = leadSeconds
            startHost = hostStart
            self.sampleRate = sampleRate
            frame = 0
            running = true
        }
    }

    func stop() { lock.withLock { running = false } }

    func render(frameCount: AVAudioFrameCount, buffers: UnsafeMutablePointer<AudioBufferList>) -> OSStatus {
        let abl = UnsafeMutableAudioBufferListPointer(buffers)
        guard let out = abl.first?.mData?.assumingMemoryBound(to: Float.self) else { return noErr }
        lock.lock()
        let on = running && (enabled || lead > 0)
        let rate = sampleRate, beat = beatSeconds, bar = beatsPerBar, base = timelineAtStart, leadIn = lead
        let first = frame
        frame += Int64(frameCount)
        lock.unlock()
        for i in 0..<Int(frameCount) {
            guard on else { out[i] = 0; continue }
            let t = base + Double(first + Int64(i)) / rate
            let clickOnly = t < base + leadIn || enabled
            guard clickOnly else { out[i] = 0; continue }
            let beatIndex = (t / beat).rounded(.down)
            let into = t - beatIndex * beat
            if into < 0.03 {
                let downbeat = Int(beatIndex) % bar == 0
                let freq = downbeat ? 1600.0 : 1000.0
                let env = Float(1 - into / 0.03)
                out[i] = Float(sin(2 * .pi * freq * into)) * 0.35 * env * env
            } else {
                out[i] = 0
            }
        }
        return noErr
    }
}
