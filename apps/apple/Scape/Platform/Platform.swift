import AVFoundation
import ImageIO
import SwiftUI
import UniformTypeIdentifiers
#if os(iOS)
import UIKit
#elseif os(macOS)
import AppKit
#endif

// The one place that knows which Apple platform it is on. Features call these
// helpers so the same SwiftUI code runs natively on iPhone, iPad and Mac.

// MARK: Images

/// A decoded bitmap, safe to hand between tasks. Images come from ImageIO, so
/// decoding and downsampling work the same on every platform.
final class DecodedImage: @unchecked Sendable {
    let cgImage: CGImage
    init(_ cgImage: CGImage) { self.cgImage = cgImage }

    var image: Image { Image(decorative: cgImage, scale: 1) }

    var size: CGSize { CGSize(width: cgImage.width, height: cgImage.height) }

    #if os(iOS)
    /// For system APIs that take a UIKit image, such as Now Playing artwork.
    var platformImage: UIImage { UIImage(cgImage: cgImage) }
    #else
    /// For system APIs that take an AppKit image, such as Now Playing artwork.
    var platformImage: NSImage { NSImage(cgImage: cgImage, size: size) }
    #endif

    /// Decodes `data`, downsampled so the longest side is at most `maxPixels`,
    /// with the EXIF orientation applied.
    static func decode(_ data: Data, maxPixels: Int) -> DecodedImage? {
        guard let source = CGImageSourceCreateWithData(data as CFData, [kCGImageSourceShouldCache: false] as CFDictionary) else { return nil }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceThumbnailMaxPixelSize: maxPixels,
        ]
        guard let cg = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
        return DecodedImage(cg)
    }

    /// JPEG data at the given quality.
    func jpeg(quality: Double) -> Data? {
        let out = NSMutableData()
        guard let dest = CGImageDestinationCreateWithData(out as CFMutableData, UTType.jpeg.identifier as CFString, 1, nil) else { return nil }
        CGImageDestinationAddImage(dest, cgImage, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
        guard CGImageDestinationFinalize(dest) else { return nil }
        return out as Data
    }
}

enum ImageEncoding {
    /// JPEG of at most `maxSide` pixels on the long edge, for artwork and avatars.
    static func jpeg(_ data: Data, maxSide: Int = 2000) -> Data? {
        DecodedImage.decode(data, maxPixels: maxSide)?.jpeg(quality: 0.88)
    }
}

// MARK: Layout class

/// Width and height classes on every platform. A Mac window is always regular.
enum LayoutClass: Sendable { case compact, regular }

extension EnvironmentValues {
    var widthClass: LayoutClass {
        #if os(iOS)
        horizontalSizeClass == .compact ? .compact : .regular
        #else
        .regular
        #endif
    }

    var heightClass: LayoutClass {
        #if os(iOS)
        verticalSizeClass == .compact ? .compact : .regular
        #else
        .regular
        #endif
    }
}

// MARK: Toolbars and text entry

extension ToolbarItemPlacement {
    /// Leading edge of the navigation bar; the navigation area of a Mac toolbar.
    static var barLeading: ToolbarItemPlacement {
        #if os(iOS)
        .topBarLeading
        #else
        .navigation
        #endif
    }

    /// Trailing edge of the navigation bar; the primary actions of a Mac toolbar.
    static var barTrailing: ToolbarItemPlacement {
        #if os(iOS)
        .topBarTrailing
        #else
        .primaryAction
        #endif
    }
}

/// What a text field holds, so each platform can pick its keyboard and autofill.
enum EntryKind {
    case url, email, username, name, password, newPassword, decimal, plain
}

extension View {
    /// An inline navigation title on iPhone and iPad. Mac windows already title the toolbar.
    func inlineNavigationTitle() -> some View {
        #if os(iOS)
        navigationBarTitleDisplayMode(.inline)
        #else
        self
        #endif
    }

    /// Keyboard, autofill and capitalisation for a kind of entry.
    func entry(_ kind: EntryKind) -> some View {
        #if os(iOS)
        let keyboard: UIKeyboardType = switch kind {
        case .url: .URL
        case .email, .username: .emailAddress
        case .decimal: .decimalPad
        default: .default
        }
        let content: UITextContentType? = switch kind {
        case .url: .URL
        case .email: .emailAddress
        case .username: .username
        case .name: .name
        case .password: .password
        case .newPassword: .newPassword
        case .decimal, .plain: nil
        }
        let literal = kind != .name
        return keyboardType(keyboard)
            .textContentType(content)
            .textInputAutocapitalization(literal ? .never : .words)
            .autocorrectionDisabled(literal)
        #else
        let content: NSTextContentType? = switch kind {
        case .username, .email: .username
        case .password, .newPassword: .password
        default: nil
        }
        return textContentType(content)
            .autocorrectionDisabled(kind != .name)
        #endif
    }
}

// MARK: Sheets

extension View {
    /// Mac sheets size to their content, and a form's ideal size is small, so
    /// give sheets a comfortable window-sized frame there. iPhone and iPad
    /// size sheets with detents.
    func sheetSizing(_ size: SheetSize = .standard) -> some View {
        #if os(macOS)
        frame(minWidth: size.width.lowerBound, idealWidth: size.width.upperBound,
              minHeight: size.height.lowerBound, idealHeight: size.height.upperBound)
        #else
        self
        #endif
    }
}

struct SheetSize: Sendable {
    var width: ClosedRange<CGFloat>
    var height: ClosedRange<CGFloat>
    static let standard = SheetSize(width: 480...560, height: 420...620)
    static let compact = SheetSize(width: 400...460, height: 240...320)
    static let wide = SheetSize(width: 640...780, height: 520...720)
}

// MARK: System services

@MainActor
enum PlatformServices {
    /// A short description of this device for the server's session list.
    static var deviceName: String {
        #if os(iOS)
        "\(UIDevice.current.model) · Scape for \(UIDevice.current.userInterfaceIdiom == .pad ? "iPadOS" : "iOS")"
        #else
        "\(Host.current().localizedName ?? "Mac") · Scape for macOS"
        #endif
    }

    /// The platform name shown in Settings.
    static var productName: String {
        #if os(iOS)
        UIDevice.current.userInterfaceIdiom == .pad ? "Scape for iPadOS" : "Scape for iOS"
        #else
        "Scape for macOS"
        #endif
    }

    static func copy(_ string: String) {
        #if os(iOS)
        UIPasteboard.general.string = string
        #else
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(string, forType: .string)
        #endif
    }

    static func copy(_ url: URL) {
        #if os(iOS)
        UIPasteboard.general.url = url
        #else
        NSPasteboard.general.clearContents()
        NSPasteboard.general.writeObjects([url as NSURL])
        #endif
    }

    static func open(_ url: URL) {
        #if os(iOS)
        UIApplication.shared.open(url)
        #else
        NSWorkspace.shared.open(url)
        #endif
    }

    /// The system's privacy settings for the microphone.
    static func openMicrophoneSettings() {
        #if os(iOS)
        if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
        #else
        if let url = URL(string: "x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Privacy_Microphone") {
            NSWorkspace.shared.open(url)
        }
        #endif
    }

    /// Speaks `text` with VoiceOver, if it's running.
    static func announce(_ text: String) {
        AccessibilityNotification.Announcement(text).post()
    }

    /// Keeps the process alive for a finite task, such as an upload, if the
    /// app leaves the foreground. Call the returned closure when done.
    static func beginBackgroundWork(_ name: String) -> @MainActor @Sendable () -> Void {
        #if os(iOS)
        let id = UIApplication.shared.beginBackgroundTask(withName: name)
        return { UIApplication.shared.endBackgroundTask(id) }
        #else
        nonisolated(unsafe) let activity = ProcessInfo.processInfo.beginActivity(options: [.userInitiated, .idleSystemSleepDisabled], reason: name)
        return { ProcessInfo.processInfo.endActivity(activity) }
        #endif
    }
}

// MARK: Audio session

/// iOS routes audio through a shared session that each mode must claim. A Mac
/// has no session: the engine talks to the selected device directly.
enum AudioSessionControl {
    static func activatePlayback() throws {
        #if os(iOS)
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playback, mode: .default, policy: .longFormAudio, options: [])
        try session.setActive(true)
        #endif
    }

    static func activateRecording(lowLatency: Bool) throws {
        #if os(iOS)
        let session = AVAudioSession.sharedInstance()
        try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetoothA2DP])
        if lowLatency { try session.setPreferredIOBufferDuration(0.005) }
        try session.setActive(true)
        #endif
    }

    /// Seconds between a sound reaching the microphone and the engine seeing it,
    /// plus the output's delay, so a take can be shifted onto the beat.
    @MainActor
    static func roundTripLatency(of engine: AVAudioEngine) -> TimeInterval {
        #if os(iOS)
        let session = AVAudioSession.sharedInstance()
        return session.inputLatency + session.outputLatency
        #else
        return engine.inputNode.presentationLatency + engine.outputNode.presentationLatency
        #endif
    }

    static func deactivate() {
        #if os(iOS)
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        #endif
    }
}
