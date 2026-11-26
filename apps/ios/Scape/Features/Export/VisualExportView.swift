import AVFoundation
import ScapeKit
import SwiftUI

/// Makes a short video of a track for social posts: artwork, title and a
/// waveform that plays along, with the audio excerpt. Rendered on device.
struct VisualExportView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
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
                .navigationBarTitleDisplayMode(.inline)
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
        let cover = UIColor(ScapeColor.cover(app.library.coverName(for: track)))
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
        var artwork: UIImage?
        var background: UIColor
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

    private static func draw(_ spec: Spec, into buffer: CVPixelBuffer, at time: Double) {
        CVPixelBufferLockBaseAddress(buffer, [])
        defer { CVPixelBufferUnlockBaseAddress(buffer, []) }
        guard let ctx = CGContext(data: CVPixelBufferGetBaseAddress(buffer), width: Int(spec.size.width), height: Int(spec.size.height),
                                  bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(buffer), space: CGColorSpaceCreateDeviceRGB(),
                                  bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue) else { return }
        let w = spec.size.width, h = spec.size.height
        // UIKit drawing (text, images) expects a flipped context.
        ctx.translateBy(x: 0, y: h)
        ctx.scaleBy(x: 1, y: -1)
        UIGraphicsPushContext(ctx)
        defer { UIGraphicsPopContext() }
        spec.background.setFill()
        UIRectFill(CGRect(origin: .zero, size: spec.size))
        UIColor.black.withAlphaComponent(0.25).setFill()
        UIRectFill(CGRect(origin: .zero, size: spec.size))
        let side = min(w, h) * (h > w ? 0.78 : 0.56)
        let artRect = CGRect(x: (w - side) / 2, y: h > w ? h * 0.16 : h * 0.08, width: side, height: side)
        if let art = spec.artwork {
            let path = UIBezierPath(roundedRect: artRect, cornerRadius: 36)
            ctx.saveGState()
            path.addClip()
            art.draw(in: artRect)
            ctx.restoreGState()
        }
        let para = NSMutableParagraphStyle()
        para.alignment = .center
        let titleFont = UIFont.systemFont(ofSize: w * 0.064, weight: .bold)
        let subFont = UIFont.systemFont(ofSize: w * 0.036, weight: .medium)
        var y = artRect.maxY + h * 0.045
        (spec.title as NSString).draw(in: CGRect(x: w * 0.08, y: y, width: w * 0.84, height: titleFont.lineHeight * 2.2),
                                      withAttributes: [.font: titleFont, .foregroundColor: UIColor.white, .paragraphStyle: para])
        y += titleFont.lineHeight * 1.25
        (spec.subtitle as NSString).draw(in: CGRect(x: w * 0.08, y: y, width: w * 0.84, height: subFont.lineHeight * 1.4),
                                         withAttributes: [.font: subFont, .foregroundColor: UIColor.white.withAlphaComponent(0.7), .paragraphStyle: para])
        // Waveform of the whole track with the excerpt's progress.
        let wave = CGRect(x: w * 0.08, y: h - (h > w ? h * 0.16 : h * 0.17), width: w * 0.84, height: h * 0.06)
        let cols = 120
        let amps = Peaks.amplitudes(spec.peaks, count: cols)
        let played = spec.duration > 0 ? time / spec.duration : 0
        for (i, a) in amps.enumerated() {
            let x = wave.minX + CGFloat(i) / CGFloat(cols) * wave.width
            let bh = max(4, CGFloat(a) * wave.height)
            let bar = UIBezierPath(roundedRect: CGRect(x: x, y: wave.midY - bh / 2, width: wave.width / CGFloat(cols) * 0.6, height: bh), cornerRadius: 2)
            (Double(i) / Double(cols) <= played ? UIColor.white : UIColor.white.withAlphaComponent(0.3)).setFill()
            bar.fill()
        }
        let small = UIFont.monospacedDigitSystemFont(ofSize: w * 0.026, weight: .medium)
        ("Scape" as NSString).draw(at: CGPoint(x: wave.minX, y: wave.maxY + h * 0.02), withAttributes: [.font: small, .foregroundColor: UIColor.white.withAlphaComponent(0.6)])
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
