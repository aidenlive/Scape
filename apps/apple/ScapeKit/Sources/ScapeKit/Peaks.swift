import Foundation

/// Waveform peaks (packages/core/src/waveform.ts): `bucketCount` [min, max]
/// pairs in -1…1, rounded to 3 decimals and normalised so quiet demos stay readable.
public enum Peaks {
    public static let bucketCount = 1200

    /// Computes peaks from deinterleaved channel samples.
    public static func compute(channels: [[Float]], buckets: Int = bucketCount) -> [Double] {
        let length = channels.first?.count ?? 0
        var out = [Double](repeating: 0, count: buckets * 2)
        guard length > 0, !channels.isEmpty else { return out }
        let size = Double(length) / Double(buckets)
        for b in 0..<buckets {
            let start = Int((Double(b) * size).rounded(.down))
            let end = max(start + 1, Int((Double(b + 1) * size).rounded(.down)))
            var lo: Float = 1, hi: Float = -1
            let stride = max(1, (end - start) / 512)
            var i = start
            while i < end && i < length {
                var v: Float = 0
                for c in channels { v += c[i] }
                v /= Float(channels.count)
                lo = min(lo, v)
                hi = max(hi, v)
                i += stride
            }
            if lo > hi { lo = 0; hi = 0 }
            out[b * 2] = round3(Double(lo))
            out[b * 2 + 1] = round3(Double(hi))
        }
        return normalize(out)
    }

    /// Accumulates peaks while samples stream in (for long files and live recording).
    public struct Accumulator: Sendable {
        public let totalFrames: Int
        public let buckets: Int
        private var mins: [Float]
        private var maxs: [Float]
        private var frame = 0

        public init(totalFrames: Int, buckets: Int = Peaks.bucketCount) {
            self.totalFrames = max(1, totalFrames)
            self.buckets = buckets
            mins = .init(repeating: 1, count: buckets)
            maxs = .init(repeating: -1, count: buckets)
        }

        /// Adds `count` frames of mono-mixed samples.
        public mutating func add(_ samples: UnsafeBufferPointer<Float>) {
            for v in samples {
                let b = min(buckets - 1, frame * buckets / totalFrames)
                if v < mins[b] { mins[b] = v }
                if v > maxs[b] { maxs[b] = v }
                frame += 1
            }
        }

        public func result() -> [Double] {
            var out = [Double](repeating: 0, count: buckets * 2)
            for b in 0..<buckets where mins[b] <= maxs[b] {
                out[b * 2] = Peaks.round3(Double(mins[b]))
                out[b * 2 + 1] = Peaks.round3(Double(maxs[b]))
            }
            return Peaks.normalize(out)
        }
    }

    public static func normalize(_ peaks: [Double]) -> [Double] {
        let m = peaks.reduce(0) { max($0, abs($1)) }
        guard m > 0, m <= 0.98 else { return peaks }
        let k = 1 / m
        return peaks.map { round3($0 * k) }
    }

    /// Amplitudes 0…1 resampled to `n` columns, for drawing at any width.
    public static func amplitudes(_ peaks: [Double], count n: Int) -> [Float] {
        let buckets = peaks.count / 2
        guard buckets > 0, n > 0 else { return .init(repeating: 0, count: max(0, n)) }
        var out = [Float](repeating: 0, count: n)
        for i in 0..<n {
            let a = i * buckets / n
            let b = max(a + 1, (i + 1) * buckets / n)
            var amp = 0.0
            var j = a
            while j < b && j < buckets {
                amp = max(amp, abs(peaks[j * 2]), abs(peaks[j * 2 + 1]))
                j += 1
            }
            out[i] = Float(amp)
        }
        return out
    }

    static func round3(_ v: Double) -> Double { (v * 1000).rounded() / 1000 }
}
