import AVFoundation
import Foundation
import Observation

/// Writes the microphone or interface input to a file, with a level meter.
/// Used by quick recording; the Studio records through its own engine.
@Observable
@MainActor
final class Recorder {
    private(set) var isRecording = false
    private(set) var level: Float = 0
    private(set) var elapsed: Double = 0
    private(set) var peaks: [Float] = []

    @ObservationIgnored private let engine = AVAudioEngine()
    @ObservationIgnored private var sink: RecordingSink?
    @ObservationIgnored private var meterTask: Task<Void, Never>?

    /// Asks for microphone access; false if the person declined.
    static func requestPermission() async -> Bool {
        await AVAudioApplication.requestRecordPermission()
    }

    static func configureSession() throws {
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetoothA2DP])
        try session.setPreferredIOBufferDuration(0.005)
        try session.setActive(true)
    }

    /// File settings for the account's recording format.
    nonisolated static func fileSettings(format: String, sampleRate: Double, channels: AVAudioChannelCount) -> [String: Any] {
        var s: [String: Any] = [
            AVFormatIDKey: kAudioFormatLinearPCM,
            AVSampleRateKey: sampleRate,
            AVNumberOfChannelsKey: channels,
            AVLinearPCMIsBigEndianKey: false,
            AVLinearPCMIsNonInterleaved: false,
        ]
        switch format {
        case "wav16": s[AVLinearPCMBitDepthKey] = 16; s[AVLinearPCMIsFloatKey] = false
        case "wav32f": s[AVLinearPCMBitDepthKey] = 32; s[AVLinearPCMIsFloatKey] = true
        default: s[AVLinearPCMBitDepthKey] = 24; s[AVLinearPCMIsFloatKey] = false
        }
        return s
    }

    func start(to url: URL, format: String) throws {
        try Self.configureSession()
        let input = engine.inputNode
        let inFormat = input.outputFormat(forBus: 0)
        let file = try AVAudioFile(forWriting: url, settings: Self.fileSettings(format: format, sampleRate: inFormat.sampleRate, channels: min(2, inFormat.channelCount)), commonFormat: .pcmFormatFloat32, interleaved: false)
        let sink = RecordingSink(file: file, sampleRate: inFormat.sampleRate)
        self.sink = sink
        input.installTap(onBus: 0, bufferSize: 2048, format: inFormat) { buffer, _ in
            sink.write(buffer)
        }
        engine.prepare()
        try engine.start()
        isRecording = true
        elapsed = 0
        peaks = []
        meterTask = Task { [weak self] in
            while !Task.isCancelled {
                guard let self, let sink = self.sink else { return }
                let (lvl, frames) = sink.snapshot()
                self.level = lvl
                self.elapsed = Double(frames) / sink.sampleRate
                self.peaks.append(lvl)
                try? await Task.sleep(for: .milliseconds(50))
            }
        }
    }

    /// Stops and closes the file.
    func stop() {
        meterTask?.cancel()
        engine.inputNode.removeTap(onBus: 0)
        engine.stop()
        sink?.close()
        sink = nil
        isRecording = false
        level = 0
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
}

/// Receives input buffers on the audio thread. The lock guards the file and meter.
final class RecordingSink: @unchecked Sendable {
    private var file: AVAudioFile?
    private let lock = NSLock()
    private var level: Float = 0
    private var frames: Int64 = 0
    let sampleRate: Double

    init(file: AVAudioFile, sampleRate: Double) {
        self.file = file
        self.sampleRate = sampleRate
    }

    func write(_ buffer: AVAudioPCMBuffer) {
        var peak: Float = 0
        if let data = buffer.floatChannelData {
            let n = Int(buffer.frameLength)
            for c in 0..<Int(buffer.format.channelCount) {
                for i in 0..<n { peak = max(peak, abs(data[c][i])) }
            }
        }
        lock.lock()
        try? file?.write(from: buffer)
        frames += Int64(buffer.frameLength)
        level = max(peak, level * 0.85)
        lock.unlock()
    }

    func snapshot() -> (Float, Int64) {
        lock.lock()
        defer { lock.unlock() }
        return (level, frames)
    }

    func close() {
        lock.lock()
        file = nil
        lock.unlock()
    }
}
