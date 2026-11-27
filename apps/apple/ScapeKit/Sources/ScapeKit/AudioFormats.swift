import Foundation

/// Audio format knowledge shared with the server (packages/core/src/audio.ts).
public struct AudioFormat: Sendable, Hashable {
    public var ext: String
    public var mime: String
    public var label: String
    public var lossless: Bool
}

public enum AudioFormats {
    public static let all: [AudioFormat] = [
        .init(ext: "wav", mime: "audio/wav", label: "WAV", lossless: true),
        .init(ext: "wave", mime: "audio/wav", label: "WAV", lossless: true),
        .init(ext: "flac", mime: "audio/flac", label: "FLAC", lossless: true),
        .init(ext: "aif", mime: "audio/aiff", label: "AIFF", lossless: true),
        .init(ext: "aiff", mime: "audio/aiff", label: "AIFF", lossless: true),
        .init(ext: "aifc", mime: "audio/aiff", label: "AIFF-C", lossless: true),
        .init(ext: "alac", mime: "audio/mp4", label: "ALAC", lossless: true),
        .init(ext: "caf", mime: "audio/x-caf", label: "CAF", lossless: true),
        .init(ext: "wv", mime: "audio/x-wavpack", label: "WavPack", lossless: true),
        .init(ext: "ape", mime: "audio/x-ape", label: "Monkey's Audio", lossless: true),
        .init(ext: "mp3", mime: "audio/mpeg", label: "MP3", lossless: false),
        .init(ext: "m4a", mime: "audio/mp4", label: "M4A", lossless: false),
        .init(ext: "mp4", mime: "audio/mp4", label: "MP4", lossless: false),
        .init(ext: "aac", mime: "audio/aac", label: "AAC", lossless: false),
        .init(ext: "ogg", mime: "audio/ogg", label: "Ogg Vorbis", lossless: false),
        .init(ext: "oga", mime: "audio/ogg", label: "Ogg", lossless: false),
        .init(ext: "opus", mime: "audio/ogg; codecs=opus", label: "Opus", lossless: false),
        .init(ext: "webm", mime: "audio/webm", label: "WebM", lossless: false),
        .init(ext: "wma", mime: "audio/x-ms-wma", label: "WMA", lossless: false),
        .init(ext: "amr", mime: "audio/amr", label: "AMR", lossless: false),
    ]

    /// Extensions AVFoundation decodes on iOS without a server rendition.
    public static let nativelyPlayable: Set<String> = ["wav", "wave", "flac", "aif", "aiff", "aifc", "alac", "caf", "mp3", "m4a", "mp4", "aac"]

    public static func ext(of filename: String) -> String {
        (filename as NSString).pathExtension.lowercased()
    }

    public static func format(for filename: String) -> AudioFormat? {
        let e = ext(of: filename)
        return all.first { $0.ext == e }
    }

    public static func isAudio(_ filename: String) -> Bool { format(for: filename) != nil }

    public static func mime(for filename: String) -> String {
        format(for: filename)?.mime ?? "application/octet-stream"
    }

    public static func prettyCodec(_ codec: String) -> String {
        if codec.hasPrefix("pcm_") { return codec.contains("f32") || codec.contains("f64") ? "PCM float" : "PCM" }
        let map = ["flac": "FLAC", "alac": "ALAC", "mp3": "MP3", "aac": "AAC", "opus": "Opus", "vorbis": "Vorbis",
                   "wavpack": "WavPack", "ape": "APE", "wmav2": "WMA", "amr_nb": "AMR"]
        return map[codec] ?? codec.uppercased()
    }

    /// "FLAC · 24-bit · 48 kHz · stereo"
    public static func describe(_ a: AudioInfo) -> String {
        var parts: [String] = []
        if let c = a.codec { parts.append(prettyCodec(c)) }
        if let b = a.bitDepth, a.lossless { parts.append("\(Int(b))-bit") }
        if let r = a.sampleRate {
            let k = r / 1000
            parts.append(r.truncatingRemainder(dividingBy: 1000) == 0 ? "\(Int(k)) kHz" : String(format: "%.1f kHz", k))
        }
        if !a.lossless, let br = a.bitrate { parts.append("\(Int((br / 1000).rounded())) kbps") }
        if let ch = a.channels { parts.append(ch == 1 ? "mono" : ch == 2 ? "stereo" : "\(Int(ch)) ch") }
        return parts.joined(separator: " · ")
    }
}

public enum TimeFormat {
    /// m:ss or h:mm:ss, optionally with tenths.
    public static func string(_ seconds: Double, tenths: Bool = false) -> String {
        let s0 = seconds.isFinite && seconds > 0 ? seconds : 0
        let total = tenths ? (s0 * 10).rounded(.down) / 10 : s0.rounded(.down)
        let h = Int(total) / 3600
        let m = (Int(total) % 3600) / 60
        let s = total - Double(h * 3600 + m * 60)
        let ss = tenths ? String(format: "%04.1f", s) : String(format: "%02d", Int(s))
        return h > 0 ? String(format: "%d:%02d:", h, m) + ss : "\(m):" + ss
    }

    /// Parses "1:23", "1:02:03", "83", "83.5".
    public static func parse(_ text: String) -> Double? {
        let t = text.trimmingCharacters(in: .whitespaces)
        guard !t.isEmpty else { return nil }
        let parts = t.split(separator: ":", omittingEmptySubsequences: false)
        guard parts.count <= 3 else { return nil }
        var acc = 0.0
        for p in parts {
            guard let n = Double(p) else { return nil }
            acc = acc * 60 + n
        }
        return acc
    }
}

public enum ByteFormat {
    public static func string(_ bytes: Double) -> String {
        ByteCountFormatter.string(fromByteCount: Int64(max(0, bytes)), countStyle: .file)
    }
}

public enum Pitch {
    public static func ratio(semitones: Double) -> Double { pow(2, semitones / 12) }
    public static func semitones(ratio: Double) -> Double { 12 * log2(ratio) }
}
