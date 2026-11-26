import ScapeKit
import SwiftUI

@main
struct ScapeApp: App {
    @State private var app = AppModel()
    @State private var router = Router()
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(app)
                .environment(router)
                .task { await app.bootstrap() }
                .onOpenURL { router.handle($0) }
        }
        .onChange(of: scenePhase) { _, phase in
            switch phase {
            case .background: Task { await app.enteredBackground() }
            case .active: Task { await app.enteredForeground() }
            default: break
            }
        }
    }
}

/// Picks the screen for the session phase and applies appearance settings.
struct RootView: View {
    @Environment(AppModel.self) private var app
    @Environment(Router.self) private var router

    var body: some View {
        Group {
            switch app.phase {
            case .launching:
                LaunchView()
            case .signedOut:
                OnboardingView()
            case .signedIn:
                MainView()
            }
        }
        .tint(ScapeColor.accent(app.settings.accent))
        .environment(\.accentKey, app.settings.accent)
        .preferredColorScheme(colorScheme)
        .overlay(alignment: .top) { BannerOverlay() }
        .animation(.default, value: app.phase)
        .onChange(of: app.phase) { _, phase in
            if phase != .signedIn { router.reset() }
        }
    }

    private var colorScheme: ColorScheme? {
        switch app.settings.theme {
        case .system: nil
        case .dark: .dark
        case .light: .light
        }
    }
}

struct LaunchView: View {
    var body: some View {
        ZStack {
            ScapeColor.background.ignoresSafeArea()
            ScapeMark(size: 56)
        }
        .accessibilityLabel("Scape is loading")
    }
}

/// The Scape mark: a line that swells and dips, on the inverse surface.
struct ScapeMark: View {
    var size: CGFloat = 28

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: size * 0.25, style: .continuous).fill(ScapeColor.inverseSurface)
            Path { p in
                let k = size / 32
                p.move(to: CGPoint(x: 5.5 * k, y: 16 * k))
                p.addLine(to: CGPoint(x: 8.5 * k, y: 16 * k))
                p.addCurve(to: CGPoint(x: 14 * k, y: 10 * k), control1: CGPoint(x: 11.1 * k, y: 16 * k), control2: CGPoint(x: 11.5 * k, y: 10 * k))
                p.addCurve(to: CGPoint(x: 19.5 * k, y: 22 * k), control1: CGPoint(x: 16.5 * k, y: 10 * k), control2: CGPoint(x: 16.9 * k, y: 22 * k))
                p.addCurve(to: CGPoint(x: 25 * k, y: 16 * k), control1: CGPoint(x: 22.1 * k, y: 22 * k), control2: CGPoint(x: 22.5 * k, y: 16 * k))
                p.addLine(to: CGPoint(x: 26.5 * k, y: 16 * k))
            }
            .stroke(ScapeColor.onInverseSurface, style: StrokeStyle(lineWidth: 2.1 * size / 32, lineCap: .round, lineJoin: .round))
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

/// Transient messages, in a Liquid Glass capsule under the status bar.
struct BannerOverlay: View {
    @Environment(AppModel.self) private var app
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        ZStack {
            if let banner = app.banner {
                HStack(spacing: ScapeSpace.s2) {
                    Image(systemName: banner.systemImage ?? icon(banner.tone))
                        .foregroundStyle(banner.tone == .error ? ScapeColor.error : banner.tone == .success ? ScapeColor.success : ScapeColor.onSurface)
                    Text(banner.text)
                        .font(.subheadline.weight(.medium))
                        .lineLimit(3)
                }
                .padding(.horizontal, ScapeSpace.s4)
                .padding(.vertical, ScapeSpace.s3)
                .glassEffect(.regular, in: .capsule)
                .padding(.horizontal, ScapeSpace.s4)
                .transition(reduceMotion ? .opacity : .move(edge: .top).combined(with: .opacity))
                .onTapGesture { app.banner = nil }
                .accessibilityAddTraits(.isStaticText)
                .task(id: banner.id) {
                    UIAccessibility.post(notification: .announcement, argument: banner.text)
                    try? await Task.sleep(for: .seconds(banner.tone == .error ? 6 : 3))
                    if app.banner?.id == banner.id { app.banner = nil }
                }
            }
        }
        .animation(.scape(reduceMotion), value: app.banner)
    }

    private func icon(_ tone: Banner.Tone) -> String {
        switch tone {
        case .info: "info.circle"
        case .success: "checkmark.circle"
        case .error: "exclamationmark.triangle"
        }
    }
}
