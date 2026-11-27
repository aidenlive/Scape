import SwiftUI
#if os(iOS)
import UIKit
#else
import AppKit
#endif

/// Builds a dynamic colour from generated token components. Light and dark
/// follow the system appearance; "Increase Contrast" picks the high-contrast
/// values the design build defines.
func token(
    light: (Double, Double, Double, Double),
    dark: (Double, Double, Double, Double),
    highContrastLight: (Double, Double, Double, Double)? = nil,
    highContrastDark: (Double, Double, Double, Double)? = nil
) -> Color {
    func pick(dark isDark: Bool, high isHigh: Bool) -> (Double, Double, Double, Double) {
        switch (isDark, isHigh) {
        case (true, true): highContrastDark ?? dark
        case (true, false): dark
        case (false, true): highContrastLight ?? light
        case (false, false): light
        }
    }
    #if os(iOS)
    return Color(uiColor: UIColor { traits in
        let c = pick(dark: traits.userInterfaceStyle == .dark, high: traits.accessibilityContrast == .high)
        return UIColor(red: c.0, green: c.1, blue: c.2, alpha: c.3)
    })
    #else
    return Color(nsColor: NSColor(name: nil) { appearance in
        let match = appearance.bestMatch(from: [.aqua, .darkAqua, .accessibilityHighContrastAqua, .accessibilityHighContrastDarkAqua])
        let isDark = match == .darkAqua || match == .accessibilityHighContrastDarkAqua
        let isHigh = match == .accessibilityHighContrastAqua || match == .accessibilityHighContrastDarkAqua
        let c = pick(dark: isDark, high: isHigh)
        return NSColor(srgbRed: c.0, green: c.1, blue: c.2, alpha: c.3)
    })
    #endif
}

extension ScapeColor {
    /// Cover colour by stored token name (`cover-1` … `cover-11`).
    static func cover(_ name: String) -> Color {
        switch name {
        case "cover-2": cover2
        case "cover-3": cover3
        case "cover-4": cover4
        case "cover-5": cover5
        case "cover-6": cover6
        case "cover-7": cover7
        case "cover-8": cover8
        case "cover-9": cover9
        case "cover-10": cover10
        case "cover-11": cover11
        default: cover1
        }
    }

    /// Studio lane colour by index.
    static func lane(_ index: Int) -> Color {
        [lane1, lane2, lane3, lane4, lane5, lane6, lane7, lane8][((index % 8) + 8) % 8]
    }

    static func accent(_ key: String) -> Color {
        switch key {
        case "sky": accentSky
        case "violet": accentViolet
        case "pink": accentPink
        case "mono": accentMono
        default: accentLime
        }
    }

    static func onAccent(_ key: String) -> Color {
        switch key {
        case "sky": onAccentSky
        case "violet": onAccentViolet
        case "pink": onAccentPink
        case "mono": onAccentMono
        default: onAccentLime
        }
    }
}

/// Type roles. Everything is built on text styles so Dynamic Type scales it;
/// display roles are tighter and heavier, timecodes use monospaced digits.
extension Font {
    static let scapeDisplay = Font.system(.largeTitle, design: .default).weight(.bold)
    static let scapeTitle = Font.system(.title2, design: .default).weight(.semibold)
    static let scapeHeadline = Font.system(.headline, design: .default)
    static let scapeBody = Font.system(.body)
    static let scapeCaption = Font.system(.caption)
    static let scapeTimecode = Font.system(.caption, design: .monospaced).weight(.medium)
    static let scapeTimecodeLarge = Font.system(.body, design: .monospaced).weight(.medium)
}

/// The accent the person picked in Settings, available to every view.
private struct AccentKeyKey: EnvironmentKey { static let defaultValue = "lime" }
extension EnvironmentValues {
    var accentKey: String {
        get { self[AccentKeyKey.self] }
        set { self[AccentKeyKey.self] = newValue }
    }
}

/// Spring used for state changes; replaced by a short ease when Reduce Motion is on.
extension Animation {
    static func scape(_ reduceMotion: Bool) -> Animation {
        reduceMotion ? .easeInOut(duration: 0.15) : .spring(response: 0.38, dampingFraction: 0.86)
    }
}
