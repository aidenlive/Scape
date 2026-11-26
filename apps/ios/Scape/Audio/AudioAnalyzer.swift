import AVFoundation
import ScapeKit

/// Reads a local audio file's format and computes its waveform, so an import
/// is playable and drawn immediately, before the upload finishes. The server
/// re-probes with ffmpeg and its values win once the upload completes.
enum AudioAnalyzer {
    struct Result: Sendable {
        var audio: AudioInfo
        var peaks: [Double]
    }

    static func analyze(_ url: URL, filename: String) async throws -> Result {
        try await Task.detached(priority: .userInitiated) {
            try analyzeSync(url, filename: filename)
        }.value
    }

    private static func analyzeSync(_ url: URL, filename: String) throws -> Result {
        let file = try AVAudioFile(forReading: url)
        let format = file.fileFormat
        let desc = format.streamDescription.pointee
        let frames = Int(file.length)
        let rate = format.sampleRate
        let codec = codecName(desc.mFormatID, flags: desc.mFormatFlags, bits: desc.mBitsPerChannel)
        let lossless = AudioFormats.format(for: filename)?.lossless ?? [kAudioFormatLinearPCM, kAudioFormatAppleLossless, kAudioFormatFLAC].contains(desc.mFormatID)
        let bitDepth = desc.mBitsPerChannel > 0 ? Double(desc.mBitsPerChannel) : (format.settings[AVLinearPCMBitDepthKey] as? NSNumber)?.doubleValue
        let duration = rate > 0 ? Double(frames) / rate : 0
        let bytes = (try? url.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0
        let bitrate = duration > 0 ? Double(bytes) * 8 / duration : nil

        // Peaks from a mono mix, read in 1-second blocks to keep memory flat.
        var acc = Peaks.Accumulator(totalFrames: max(1, frames))
        let processing = file.processingFormat
        let block = AVAudioFrameCount(max(4096, Int(rate)))
        guard let buffer = AVAudioPCMBuffer(pcmFormat: processing, frameCapacity: block) else {
            throw CocoaError(.fileReadCorruptFile)
        }
        var mono = [Float](repeating: 0, count: Int(block))
        while file.framePosition < file.length {
            try file.read(into: buffer, frameCount: block)
            let n = Int(buffer.frameLength)
            guard n > 0, let channels = buffer.floatChannelData else { break }
            let chCount = Int(processing.channelCount)
            for i in 0..<n {
                var v: Float = 0
                for c in 0..<chCount { v += channels[c][i] }
                mono[i] = v / Float(chCount)
            }
            mono.withUnsafeBufferPointer { ptr in
                acc.add(UnsafeBufferPointer(rebasing: ptr[0..<n]))
            }
        }

        let info = AudioInfo(
            codec: codec, container: AudioFormats.ext(of: filename), sampleRate: rate, channels: Double(format.channelCount),
            bitDepth: lossless ? bitDepth : nil, bitrate: lossless ? nil : bitrate, duration: duration, lossless: lossless
        )
        return Result(audio: info, peaks: acc.result())
    }

    private static func codecName(_ id: AudioFormatID, flags: AudioFormatFlags, bits: UInt32) -> String {
        switch id {
        case kAudioFormatLinearPCM:
            let float = flags & kAudioFormatFlagIsFloat != 0
            return float ? "pcm_f\(bits)le" : "pcm_s\(bits)le"
        case kAudioFormatAppleLossless: return "alac"
        case kAudioFormatFLAC: return "flac"
        case kAudioFormatMPEGLayer3: return "mp3"
        case kAudioFormatMPEG4AAC, kAudioFormatMPEG4AAC_HE, kAudioFormatMPEG4AAC_HE_V2: return "aac"
        case kAudioFormatOpus: return "opus"
        default: return "audio"
        }
    }
}
