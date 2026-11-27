import AVFoundation
import Foundation

/// The playback graph:
///
///   file players (one, or one per stem) → submix → varispeed → time-pitch → main mixer
///
/// Pitch and tempo are independent (AVAudioUnitTimePitch); "varispeed" mode
/// changes both together, like a tape machine. Segments are scheduled ahead,
/// so A–B loops repeat without a gap.
@MainActor
final class PlayerEngine {
    private let engine = AVAudioEngine()
    private let submix = AVAudioMixerNode()
    private let varispeed = AVAudioUnitVarispeed()
    private let timePitch = AVAudioUnitTimePitch()
    private var players: [AVAudioPlayerNode] = []
    private var files: [AVAudioFile] = []

    /// Segments handed to the players since the last start, in file seconds.
    private var segments: [(start: Double, length: Double)] = []
    private var generation = 0
    private var pausedAt: Double = 0
    private(set) var isPlaying = false
    private(set) var duration: Double = 0
    private var sampleRate: Double = 44_100

    /// Playback range: trim or the whole file.
    var range: ClosedRange<Double> = 0...0
    /// A–B loop inside `range`, or nil.
    private(set) var loop: ClosedRange<Double>?

    /// Called on the main actor when playback reaches the end of `range` (not when looping).
    var onEnded: (() -> Void)?

    init() {
        engine.attach(submix)
        engine.attach(varispeed)
        engine.attach(timePitch)
        engine.connect(submix, to: varispeed, format: nil)
        engine.connect(varispeed, to: timePitch, format: nil)
        engine.connect(timePitch, to: engine.mainMixerNode, format: nil)
        timePitch.overlap = 8
        NotificationCenter.default.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.recoverFromConfigurationChange() }
        }
    }

    // MARK: Loading

    /// Loads one file, or several of equal length played together (stems).
    func load(_ urls: [URL]) throws {
        stopNodes()
        for p in players { engine.detach(p) }
        players = []
        files = try urls.map { try AVAudioFile(forReading: $0) }
        guard let first = files.first else { duration = 0; return }
        sampleRate = first.processingFormat.sampleRate
        duration = files.map { Double($0.length) / $0.processingFormat.sampleRate }.max() ?? 0
        for f in files {
            let p = AVAudioPlayerNode()
            engine.attach(p)
            engine.connect(p, to: submix, format: f.processingFormat)
            players.append(p)
        }
        range = 0...duration
        loop = nil
        pausedAt = 0
    }

    var isLoaded: Bool { !files.isEmpty }

    // MARK: Transport

    func play(from time: Double? = nil) throws {
        guard isLoaded else { return }
        try startEngineIfNeeded()
        let start = clamp(time ?? pausedAt)
        schedule(from: start)
        let now = AVAudioTime(hostTime: mach_absolute_time() + AVAudioTime.hostTime(forSeconds: 0.03))
        for p in players { p.play(at: now) }
        isPlaying = true
    }

    func pause() {
        pausedAt = currentTime
        stopNodes()
        isPlaying = false
    }

    func seek(to time: Double) throws {
        let t = clamp(time)
        if isPlaying { try play(from: t) } else { pausedAt = t }
    }

    func stop() {
        stopNodes()
        isPlaying = false
        pausedAt = range.lowerBound
        engine.pause()
    }

    var currentTime: Double {
        guard isPlaying, let node = players.first, let nodeTime = node.lastRenderTime,
              let playerTime = node.playerTime(forNodeTime: nodeTime) else { return pausedAt }
        var t = max(0, Double(playerTime.sampleTime) / playerTime.sampleRate)
        for seg in segments {
            if t < seg.length { return seg.start + t }
            t -= seg.length
        }
        return segments.last.map { $0.start + $0.length } ?? pausedAt
    }

    // MARK: Loop

    func setLoop(_ r: ClosedRange<Double>?) throws {
        if let r, r.upperBound - r.lowerBound >= 0.05 {
            loop = max(r.lowerBound, range.lowerBound)...min(r.upperBound, range.upperBound)
        } else {
            loop = nil
        }
        if isPlaying {
            let now = currentTime
            let inLoop = loop.map { $0.contains(now) } ?? true
            try play(from: inLoop ? now : loop?.lowerBound ?? now)
        }
    }

    // MARK: Sound

    /// Semitones, −24…24 (fractions are cents).
    var pitch: Double {
        get { Double(timePitch.pitch) / 100 }
        set { timePitch.pitch = Float(max(-24, min(24, newValue)) * 100) }
    }

    /// Playback rate, 0.25…2. With `varispeed` on, pitch moves with it.
    var tempo: Double = 1 { didSet { applyRate() } }
    var varispeedMode = false { didSet { applyRate() } }

    private func applyRate() {
        let r = Float(max(0.25, min(2, tempo)))
        if varispeedMode {
            varispeed.rate = r
            timePitch.rate = 1
        } else {
            varispeed.rate = 1
            timePitch.rate = r
        }
    }

    var volume: Float {
        get { engine.mainMixerNode.outputVolume }
        set { engine.mainMixerNode.outputVolume = max(0, min(1, newValue)) }
    }

    /// Per-player gain for stems (mute and solo resolved by the caller).
    func setGain(_ gain: Float, player index: Int) {
        guard players.indices.contains(index) else { return }
        players[index].volume = gain
    }

    // MARK: Scheduling

    private func schedule(from start: Double) {
        stopNodes()
        generation += 1
        segments = []
        let gen = generation
        if let loop, loop.contains(start) || start < loop.lowerBound {
            let first = max(start, loop.lowerBound)
            enqueue(first, loop.upperBound, gen: gen, looping: true)
            enqueue(loop.lowerBound, loop.upperBound, gen: gen, looping: true)
        } else {
            enqueue(start, range.upperBound, gen: gen, looping: false)
        }
    }

    /// Schedules [from, to) on every player. A looping segment schedules the
    /// next repetition as soon as this one has been consumed.
    private func enqueue(_ from: Double, _ to: Double, gen: Int, looping: Bool) {
        let length = max(0, to - from)
        guard length > 0.001 else {
            if !looping { DispatchQueue.main.async { [weak self] in self?.finished(gen: gen) } }
            return
        }
        segments.append((from, length))
        for (i, (p, f)) in zip(players, files).enumerated() {
            let rate = f.processingFormat.sampleRate
            let startFrame = AVAudioFramePosition(from * rate)
            let frames = AVAudioFrameCount(max(0, min(Double(f.length - startFrame), length * rate)))
            guard frames > 0 else { continue }
            let notify = i == 0
            p.scheduleSegment(f, startingFrame: startFrame, frameCount: frames, at: nil,
                              completionCallbackType: looping ? .dataConsumed : .dataPlayedBack) { [weak self] _ in
                guard notify else { return }
                Task { @MainActor in
                    guard let self, self.generation == gen, self.isPlaying else { return }
                    if looping, let loop = self.loop {
                        self.enqueue(loop.lowerBound, loop.upperBound, gen: gen, looping: true)
                    } else if !looping {
                        self.finished(gen: gen)
                    }
                }
            }
        }
    }

    private func finished(gen: Int) {
        guard gen == generation, isPlaying else { return }
        stopNodes()
        isPlaying = false
        pausedAt = range.upperBound
        onEnded?()
    }

    private func stopNodes() {
        generation += 1
        for p in players { p.stop() }
    }

    private func clamp(_ t: Double) -> Double {
        min(max(t, range.lowerBound), max(range.lowerBound, range.upperBound - 0.01))
    }

    private func startEngineIfNeeded() throws {
        if !engine.isRunning {
            engine.prepare()
            try engine.start()
        }
    }

    private func recoverFromConfigurationChange() {
        // Route or sample-rate change (headphones, AirPlay): restart where we were.
        let wasPlaying = isPlaying
        let at = currentTime
        stopNodes()
        isPlaying = false
        pausedAt = at
        if wasPlaying { try? play(from: at) }
    }

    /// Renders the graph's output format (for meters and exports).
    var outputFormat: AVAudioFormat { engine.mainMixerNode.outputFormat(forBus: 0) }
}
