import ScapeKit
import SwiftUI

/// Cover art: the uploaded image, or a generated cover in the project's colour.
struct ArtworkView: View {
    @Environment(AppModel.self) private var app
    var blobID: String?
    var cover: String
    var seed: String
    var cornerRadius: CGFloat = ScapeRadius.sm
    /// Share-link image path for guests.
    var path: String? = nil
    var headers: [String: String] = [:]

    @State private var image: UIImage?

    var body: some View {
        ZStack {
            if let image {
                Image(uiImage: image)
                    .resizable()
                    .scaledToFill()
                    .transition(.opacity)
            } else {
                GeneratedCover(seed: seed, color: ScapeColor.cover(cover))
            }
        }
        .aspectRatio(1, contentMode: .fit)
        .clipShape(.rect(cornerRadius: cornerRadius, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                .strokeBorder(ScapeColor.artRing, lineWidth: 1)
        }
        .accessibilityHidden(true)
        .task(id: blobID) {
            guard let blobID else { image = nil; return }
            if let cached = app.images.cached(blobID) { image = cached; return }
            let loaded = await app.images.image(for: blobID, path: path, headers: headers)
            withAnimation(.easeOut(duration: 0.2)) { image = loaded }
        }
    }
}

/// The generated cover: layered line work under a thin ring, seeded so a
/// project always gets the same picture (same idea as the web client's).
struct GeneratedCover: View {
    var seed: String
    var color: Color

    var body: some View {
        Canvas { ctx, size in
            var rng = SeededRandom(seed)
            let w = size.width, h = size.height
            ctx.fill(Path(CGRect(origin: .zero, size: size)), with: .color(color))
            ctx.fill(Path(CGRect(origin: .zero, size: size)), with: .linearGradient(
                Gradient(colors: [ScapeColor.artLine.opacity(0.1), .clear]),
                startPoint: .zero, endPoint: CGPoint(x: 0, y: h * 0.7)
            ))
            let lines = 9 + Int(rng.next() * 6)
            let ring = CGPoint(x: (0.24 + rng.next() * 0.52) * w, y: (0.2 + rng.next() * 0.16) * h)
            let r = (0.05 + rng.next() * 0.06) * w
            ctx.stroke(Path(ellipseIn: CGRect(x: ring.x - r, y: ring.y - r, width: r * 2, height: r * 2)),
                       with: .color(ScapeColor.artMark.opacity(0.75)), lineWidth: max(0.6, w * 0.007))
            for i in 0..<lines {
                let f = Double(i) / Double(lines)
                let y = h * (0.44 + Double(i) * 0.54 / Double(lines))
                let amp = (1 - f) * (0.05 + rng.next() * 0.11) * h
                let freq = 0.8 + rng.next() * 2.4
                let phase = rng.next() * .pi * 2
                var p = Path()
                p.move(to: CGPoint(x: 0, y: y))
                var x = 0.0
                while x <= w {
                    let yy = y - abs(sin((x / w) * .pi * freq + phase)) * amp
                    p.addLine(to: CGPoint(x: x, y: yy))
                    x += max(1, w / 40)
                }
                ctx.stroke(p, with: .color(ScapeColor.artLine.opacity(0.18 + f * 0.62)), lineWidth: max(0.5, w * (0.0035 + f * 0.004)))
            }
        }
    }
}

/// Deterministic pseudo-random numbers from a string seed.
struct SeededRandom {
    private var state: UInt64

    init(_ seed: String) {
        var h: UInt64 = 1469598103934665603
        for b in seed.utf8 { h = (h ^ UInt64(b)) &* 1099511628211 }
        state = h == 0 ? 1 : h
    }

    mutating func next() -> Double {
        state ^= state << 13
        state ^= state >> 7
        state ^= state << 17
        return Double(state % 1_000_000) / 1_000_000
    }
}

/// A person's picture, or their initial.
struct AvatarView: View {
    @Environment(AppModel.self) private var app
    var name: String
    var blobID: String?
    var size: CGFloat = 32
    @State private var image: UIImage?

    var body: some View {
        ZStack {
            if let image {
                Image(uiImage: image).resizable().scaledToFill()
            } else {
                Circle().fill(ScapeColor.surface3)
                Text(String(name.prefix(1)).uppercased())
                    .font(.system(size: size * 0.42, weight: .semibold))
                    .foregroundStyle(ScapeColor.onSurface2)
            }
        }
        .frame(width: size, height: size)
        .clipShape(.circle)
        .accessibilityHidden(true)
        .task(id: blobID) {
            guard let blobID else { image = nil; return }
            image = await app.images.image(for: blobID)
        }
    }
}
