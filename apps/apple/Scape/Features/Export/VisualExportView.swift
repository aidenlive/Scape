import AVFoundation
import CoreText
import ScapeKit
import SwiftUI

/// Makes a short video of a track for social posts: artwork, title and a
/// waveform that plays along, with the audio excerpt. Rendered on device.
struct VisualExportView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @Environment(\.self) private var environment
    let trackID: String

    enum Shape: String, CaseIterable, Identifiable {
        case story = "Story", square = "Square"
        var id: Self { self }
        var size: CGSize { self == .story ? CGSize(width: 1080, height: 1920) : CGSize(width: 1080, height: 1080) }
    }

    @State private var shape: Shape = .story
    @State private var start: Double = 0
    @State private var length: Double = 30
    @State private var progress: Double?
    @State private var output: URL?

    var body: some View {
        NavigationStack {
            Group {
            if let track = app.library.tracks[trackID], let version = app.library.currentVersion(of: track) {
                Form {
                    Section {
                        Picker("Shape", selection: $shape) { ForEach(Shape.allCases) { Text($0.rawValue).tag($0) } }
                            .pickerStyle(.segmented)
                        VStack(alignment: .leading) {
                            LabeledContent("Starts At", value: TimeFormat.string(start))
                            Slider(value: $start, in: 0...max(0.1, version.duration - 5)) { Text("Start") }
                        }
                        Picker("Length", selection: $length) {
                            Text("15 s").tag(15.0)
                            Text("30 s").tag(30.0)
                            Text("60 s").tag(60.0)
                        }
                    }
                    Section {
                        if let output {
                            ShareLink(item: output) { Label("Share Video", systemImage: "square.and.arrow.up") }
                        } else if let progress {
                            ProgressView("Rendering", value: progress)
                        } else {
                            Button("Make Video", systemImage: "film") { make(track, version) }
                        }
                    } footer: {
                        Text("H.264 video with AAC audio, ready for Stories, Reels and posts.")
                    }
                }
                .navigationTitle("Make a Video")
                .inlineNavigationTitle()
                .onChange(of: shape) { _, _ in output = nil }
                .onChange(of: start) { _, _ in output = nil }
                .onChange(of: length) { _, _ in output = nil }
            } else {
                ContentUnavailableView("Nothing to Export", systemImage: "film")
            }
            }
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark") { dismiss() } } }
        }
    }

    private func make(_ track: Track, _ version: Version) {
        progress = 0
        let title = track.title
        let subtitle = app.library.projects[track.projectId]?.artist.nonEmpty ?? app.library.projects[track.projectId]?.title ?? ""
        let blob = app.library.artworkBlob(for: track)
        let cover = ScapeColor.cover(app.library.coverName(for: track)).resolve(in: environment).cgColor
        let size = shape.size
        let excerpt = start...min(version.duration, start + length)
        Task {
            do {
                let audio = try await app.audio.file(for: version)
                let art = await blob.asyncMap { await app.images.image(for: $0) } ?? nil
                let spec = VideoRenderer.Spec(size: size, title: title, subtitle: subtitle, artwork: art, background: cover, peaks: version.peaks, duration: version.duration, excerpt: excerpt)
                let url = try await VideoRenderer.render(spec, audio: audio) { p in
                    Task { @MainActor in progress = p }
                }
                output = url
                progress = nil
            } catch {
                progress = nil
                app.show(error)
            }
        }
    }
}

extension String {
    var nonEmpty: String? { isEmpty ? nil : self }
}

extension Optional {
    func asyncMap<T>(_ f: (Wrapped) async -> T) async -> T? {
        guard let self else { return nil }
        return await f(self)
    }
}

enum VideoRenderer {
    struct Spec: @unchecked Sendable {
        var size: CGSize
        var title: String
        var subtitle: String
        var artwork: DecodedImage?
        var background: CGColor
        var peaks: [Double]
        var duration: Double
        var excerpt: ClosedRange<Double>
    }

    static let fps: Int32 = 30

    static func render(_ spec: Spec, audio: URL, progress: @escaping @Sendable (Double) -> Void) async throws -> URL {
        let silent = FileManager.default.temporaryDirectory.appending(path: "scape-video-\(UUID().uuidString).mp4")
        try await writeFrames(spec, to: silent, progress: progress)
        let final = FileManager.default.temporaryDirectory.appending(path: "\(spec.title.replacingOccurrences(of: "/", with: "-")).mp4")
        try? FileManager.default.removeItem(at: final)
        try await mux(video: silent, audio: audio, excerpt: spec.excerpt, to: final)
        try? FileManager.default.removeItem(at: silent)
        return final
    }

    private static func writeFrames(_ spec: Spec, to url: URL, progress: @escaping @Sendable (Double) -> Void) async throws {
        let writer = try AVAssetWriter(outputURL: url, fileType: .mp4)
        let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
            AVVideoCodecKey: AVVideoCodecType.h264,
            AVVideoWidthKey: spec.size.width,
            AVVideoHeightKey: spec.size.height,
        ])
        input.expectsMediaDataInRealTime = false
        let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
            kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
            kCVPixelBufferWidthKey as String: spec.size.width,
            kCVPixelBufferHeightKey as String: spec.size.height,
        ])
        writer.add(input)
        writer.startWriting()
        writer.startSession(atSourceTime: .zero)
        let seconds = spec.excerpt.upperBound - spec.excerpt.lowerBound
        let frames = Int(seconds * Double(fps))
        for f in 0..<frames {
            while !input.isReadyForMoreMediaData { try await Task.sleep(for: .milliseconds(5)) }
            guard let pool = adaptor.pixelBufferPool else { break }
            var pb: CVPixelBuffer?
            CVPixelBufferPoolCreatePixelBuffer(nil, pool, &pb)
            guard let buffer = pb else { continue }
            draw(spec, into: buffer, at: spec.excerpt.lowerBound + Double(f) / Double(fps))
            adaptor.append(buffer, withPresentationTime: CMTime(value: CMTimeValue(f), timescale: fps))
            if f % 15 == 0 { progress(Double(f) / Double(max(1, frames)) * 0.9) }
        }
        input.markAsFinished()
        await writer.finishWriting()
        if let e = writer.error { throw e }
    }

    /// Draws one frame with Core Graphics and Core Text, which behave the same
    /// on every platform. Layout is worked out top-down, then flipped into
    /// Core Graphics' bottom-up space.
    private static func draw(_ spec: Spec, into buffer: CVPixelBuffer, at time: Double) {
        CVPixelBufferLockBaseAddress(buffer, [])
        defer { CVPixelBufferUnlockBaseAddress(buffer, []) }
        guard let ctx = CGContext(data: CVPixelBufferGetBaseAddress(buffer), width: Int(spec.size.width), height: Int(spec.size.height),
                                  bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(buffer), space: CGColorSpace(name: CGColorSpace.sRGB)!,
                                  bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue) else { return }
        let w = spec.size.width, h = spec.size.height
        func flip(_ r: CGRect) -> CGRect { CGRect(x: r.minX, y: h - r.maxY, width: r.width, height: r.height) }
        let white = CGColor(srgbRed: 1, green: 1, blue: 1, alpha: 1)

        ctx.setFillColor(spec.background)
        ctx.fill(CGRect(origin: .zero, size: spec.size))
        ctx.setFillColor(CGColor(srgbRed: 0, green: 0, blue: 0, alpha: 0.25))
        ctx.fill(CGRect(origin: .zero, size: spec.size))

        let side = min(w, h) * (h > w ? 0.78 : 0.56)
        let artRect = CGRect(x: (w - side) / 2, y: h > w ? h * 0.16 : h * 0.08, width: side, height: side)
        if let art = spec.artwork?.cgImage {
            ctx.saveGState()
            ctx.addPath(CGPath(roundedRect: flip(artRect), cornerWidth: 36, cornerHeight: 36, transform: nil))
            ctx.clip()
            // Aspect fill: crop the longer side.
            let iw = CGFloat(art.width), ih = CGFloat(art.height)
            let scale = max(side / iw, side / ih)
            let drawn = CGSize(width: iw * scale, height: ih * scale)
            let target = flip(artRect)
            ctx.draw(art, in: CGRect(x: target.midX - drawn.width / 2, y: target.midY - drawn.height / 2, width: drawn.width, height: drawn.height))
            ctx.restoreGState()
        }

        let titleSize = w * 0.064, subSize = w * 0.036
        var y = artRect.maxY + h * 0.045
        text(spec.title, size: titleSize, bold: true, color: white, in: flip(CGRect(x: w * 0.08, y: y, width: w * 0.84, height: titleSize * 2.6)), centered: true, ctx: ctx)
        y += titleSize * 1.5
        text(spec.subtitle, size: subSize, bold: false, color: white.copy(alpha: 0.7)!, in: flip(CGRect(x: w * 0.08, y: y, width: w * 0.84, height: subSize * 1.6)), centered: true, ctx: ctx)

        // Waveform of the whole track with the excerpt's progress.
        let wave = CGRect(x: w * 0.08, y: h - (h > w ? h * 0.16 : h * 0.17), width: w * 0.84, height: h * 0.06)
        let cols = 120
        let amps = Peaks.amplitudes(spec.peaks, count: cols)
        let played = spec.duration > 0 ? time / spec.duration : 0
        for (i, a) in amps.enumerated() {
            let x = wave.minX + CGFloat(i) / CGFloat(cols) * wave.width
            let bh = max(4, CGFloat(a) * wave.height)
            let bar = flip(CGRect(x: x, y: wave.midY - bh / 2, width: wave.width / CGFloat(cols) * 0.6, height: bh))
            ctx.setFillColor(Double(i) / Double(cols) <= played ? white : white.copy(alpha: 0.3)!)
            ctx.addPath(CGPath(roundedRect: bar, cornerWidth: 2, cornerHeight: 2, transform: nil))
            ctx.fillPath()
        }
        let small = w * 0.026
        text("Scape", size: small, bold: false, color: white.copy(alpha: 0.6)!, in: flip(CGRect(x: wave.minX, y: wave.maxY + h * 0.02, width: w * 0.4, height: small * 1.6)), centered: false, ctx: ctx)
    }

    /// Lays out text in a rect, top-aligned, truncating what doesn't fit.
    private static func text(_ string: String, size: CGFloat, bold: Bool, color: CGColor, in rect: CGRect, centered: Bool, ctx: CGContext) {
        let font = CTFontCreateUIFontForLanguage(bold ? .emphasizedSystem : .system, size, nil)
            ?? CTFontCreateWithName("Helvetica" as CFString, size, nil)
        var alignment: CTTextAlignment = centered ? .center : .left
        let style = withUnsafePointer(to: &alignment) { ptr in
            var setting = CTParagraphStyleSetting(spec: .alignment, valueSize: MemoryLayout<CTTextAlignment>.size, value: ptr)
            return CTParagraphStyleCreate(&setting, 1)
        }
        let attributed = NSAttributedString(string: string, attributes: [
            NSAttributedString.Key(kCTFontAttributeName as String): font,
            NSAttributedString.Key(kCTForegroundColorAttributeName as String): color,
            NSAttributedString.Key(kCTParagraphStyleAttributeName as String): style,
        ])
        let setter = CTFramesetterCreateWithAttributedString(attributed)
        let frame = CTFramesetterCreateFrame(setter, CFRange(location: 0, length: 0), CGPath(rect: rect, transform: nil), nil)
        ctx.saveGState()
        ctx.textMatrix = .identity
        CTFrameDraw(frame, ctx)
        ctx.restoreGState()
    }

    private static func mux(video: URL, audio: URL, excerpt: ClosedRange<Double>, to url: URL) async throws {
        let composition = AVMutableComposition()
        let videoAsset = AVURLAsset(url: video)
        let audioAsset = AVURLAsset(url: audio)
        guard let vSrc = try await videoAsset.loadTracks(withMediaType: .video).first,
              let aSrc = try await audioAsset.loadTracks(withMediaType: .audio).first,
              let vTrack = composition.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid),
              let aTrack = composition.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) else {
            throw CocoaError(.fileReadCorruptFile)
        }
        let length = CMTime(seconds: excerpt.upperBound - excerpt.lowerBound, preferredTimescale: 600)
        try vTrack.insertTimeRange(CMTimeRange(start: .zero, duration: length), of: vSrc, at: .zero)
        try aTrack.insertTimeRange(CMTimeRange(start: CMTime(seconds: excerpt.lowerBound, preferredTimescale: 600), duration: length), of: aSrc, at: .zero)
        guard let session = AVAssetExportSession(asset: composition, presetName: AVAssetExportPresetHighestQuality) else { throw CocoaError(.fileWriteUnknown) }
        try await session.export(to: url, as: .mp4)
    }
}
