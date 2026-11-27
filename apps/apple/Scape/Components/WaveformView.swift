import ScapeKit
import SwiftUI

/// A note marker drawn on the waveform.
struct WaveformMarker: Identifiable, Hashable {
    var id: String
    var at: Double
    var end: Double?
    var resolved: Bool
}

/// The interactive waveform: tap or drag to seek, long-press and drag to
/// select a region (loop or note). Draws the played part, the trim, the loop
/// and note markers. VoiceOver adjusts it like a slider.
struct WaveformView: View {
    var peaks: [Double]
    var duration: Double
    var position: Double
    var range: ClosedRange<Double>? = nil
    var loop: ClosedRange<Double>? = nil
    var markers: [WaveformMarker] = []
    var style: SettingsModel.WaveformStyle = .hairline
    var skip: Double = 5
    var onSeek: (Double) -> Void = { _ in }
    var onSelect: ((ClosedRange<Double>) -> Void)? = nil
    var onMarker: ((WaveformMarker) -> Void)? = nil

    @State private var scrub: Double?
    @State private var selection: ClosedRange<Double>?
    @State private var selecting = false
    /// Set when a selection gesture took over, so its end doesn't also seek.
    @State private var suppressSeek = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var shown: Double { scrub ?? position }

    var body: some View {
        GeometryReader { geo in
            let width = geo.size.width
            ZStack(alignment: .topLeading) {
                Canvas { ctx, size in draw(ctx, size) }
                ForEach(markers) { m in
                    marker(m, width: width, height: geo.size.height)
                }
                if let scrub {
                    Text(TimeFormat.string(scrub))
                        .font(.scapeTimecode)
                        .monospacedDigit()
                        .padding(.horizontal, ScapeSpace.s2)
                        .padding(.vertical, ScapeSpace.s1)
                        .glassEffect(.regular, in: .capsule)
                        .position(x: min(max(x(scrub, width), 32), width - 32), y: -14)
                        .transition(.opacity)
                }
            }
            .contentShape(.rect)
            .gesture(seekGesture(width: width))
            .simultaneousGesture(selectGesture(width: width))
        }
        .accessibilityElement()
        .accessibilityLabel("Playback position")
        .accessibilityValue("\(TimeFormat.string(position)) of \(TimeFormat.string(duration))")
        .accessibilityAdjustableAction { direction in
            switch direction {
            case .increment: onSeek(position + skip)
            case .decrement: onSeek(position - skip)
            @unknown default: break
            }
        }
        .sensoryFeedback(.selection, trigger: selecting)
    }

    private func x(_ t: Double, _ width: CGFloat) -> CGFloat {
        duration > 0 ? CGFloat(t / duration) * width : 0
    }

    private func time(_ x: CGFloat, _ width: CGFloat) -> Double {
        guard width > 0 else { return 0 }
        let t = Double(min(max(0, x), width) / width) * duration
        if let range { return min(max(t, range.lowerBound), range.upperBound) }
        return t
    }

    // MARK: Drawing

    private func draw(_ ctx: GraphicsContext, _ size: CGSize) {
        let w = size.width, h = size.height
        let columnWidth: CGFloat = style == .bars ? 3 : 2
        let count = max(1, Int(w / columnWidth))
        let amps = Peaks.amplitudes(peaks, count: count)
        let playedX = x(shown, w)
        let mid = style == .mirror ? h / 2 : h
        var played = Path()
        var rest = Path()
        for (i, a) in amps.enumerated() {
            let cx = CGFloat(i) * columnWidth
            let amp = max(1, CGFloat(a) * (style == .mirror ? h / 2 : h) * 0.96)
            let rect: CGRect
            switch style {
            case .mirror: rect = CGRect(x: cx, y: mid - amp, width: columnWidth - 1, height: amp * 2)
            case .bars: rect = CGRect(x: cx, y: h - amp, width: columnWidth - 1, height: amp)
            case .hairline: rect = CGRect(x: cx, y: (h - amp) / 2, width: 1, height: amp)
            }
            if cx < playedX { played.addRoundedRect(in: rect, cornerSize: CGSize(width: 0.5, height: 0.5)) }
            else { rest.addRoundedRect(in: rect, cornerSize: CGSize(width: 0.5, height: 0.5)) }
        }
        ctx.fill(rest, with: .color(ScapeColor.waveRest))
        ctx.fill(played, with: .color(ScapeColor.wavePlayed))

        // Trimmed-away parts are dimmed.
        if let range, duration > 0 {
            let dim = GraphicsContext.Shading.color(ScapeColor.background.opacity(0.6))
            ctx.fill(Path(CGRect(x: 0, y: 0, width: x(range.lowerBound, w), height: h)), with: dim)
            let end = x(range.upperBound, w)
            ctx.fill(Path(CGRect(x: end, y: 0, width: w - end, height: h)), with: dim)
        }
        if let region = selection ?? loop, duration > 0 {
            let r = CGRect(x: x(region.lowerBound, w), y: 0, width: max(2, x(region.upperBound, w) - x(region.lowerBound, w)), height: h)
            ctx.fill(Path(roundedRect: r, cornerRadius: 3), with: .color(ScapeColor.primary.opacity(0.16)))
            ctx.stroke(Path(roundedRect: r, cornerRadius: 3), with: .color(ScapeColor.primary.opacity(0.7)), lineWidth: 1)
        }
        // Playhead.
        ctx.fill(Path(CGRect(x: playedX - 0.75, y: 0, width: 1.5, height: h)), with: .color(ScapeColor.onSurface))
    }

    @ViewBuilder
    private func marker(_ m: WaveformMarker, width: CGFloat, height: CGFloat) -> some View {
        Button {
            onMarker?(m)
        } label: {
            Circle()
                .fill(m.resolved ? ScapeColor.onSurface3 : ScapeColor.primary)
                .frame(width: 8, height: 8)
                .frame(width: 30, height: 30)
                .contentShape(.rect)
        }
        .buttonStyle(.plain)
        .position(x: x(m.at, width), y: height + 12)
        .accessibilityLabel("Note at \(TimeFormat.string(m.at))")
    }

    // MARK: Gestures

    private func seekGesture(width: CGFloat) -> some Gesture {
        DragGesture(minimumDistance: 0)
            .onChanged { v in
                guard !selecting else { return }
                withAnimation(.scape(reduceMotion)) { scrub = time(v.location.x, width) }
            }
            .onEnded { v in
                if suppressSeek || selecting {
                    suppressSeek = false
                    scrub = nil
                    return
                }
                onSeek(time(v.location.x, width))
                withAnimation(.scape(reduceMotion)) { scrub = nil }
            }
    }

    private func selectGesture(width: CGFloat) -> some Gesture {
        LongPressGesture(minimumDuration: 0.35)
            .sequenced(before: DragGesture(minimumDistance: 0))
            .onChanged { value in
                guard onSelect != nil else { return }
                if case .second(true, let drag?) = value {
                    if !selecting { selecting = true; suppressSeek = true; scrub = nil }
                    let a = time(drag.startLocation.x, width), b = time(drag.location.x, width)
                    selection = min(a, b)...max(a, b)
                }
            }
            .onEnded { _ in
                if let s = selection, s.upperBound - s.lowerBound > 0.2 { onSelect?(s) }
                selection = nil
                selecting = false
            }
    }
}

/// A compact, non-interactive waveform for rows.
struct MiniWaveform: View {
    var peaks: [Double]
    var progress: Double = 0

    var body: some View {
        Canvas { ctx, size in
            let count = max(1, Int(size.width / 2))
            let amps = Peaks.amplitudes(peaks, count: count)
            var played = Path(), rest = Path()
            let px = size.width * progress
            for (i, a) in amps.enumerated() {
                let x = CGFloat(i) * 2
                let hh = max(1, CGFloat(a) * size.height)
                let r = CGRect(x: x, y: (size.height - hh) / 2, width: 1, height: hh)
                if x < px { played.addRect(r) } else { rest.addRect(r) }
            }
            ctx.fill(rest, with: .color(ScapeColor.waveRest))
            ctx.fill(played, with: .color(ScapeColor.wavePlayed))
        }
        .accessibilityHidden(true)
    }
}
