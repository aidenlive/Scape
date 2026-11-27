#if os(macOS)
import AppKit
import ScapeKit
import SwiftUI

/// Now Playing in its own window, as Mac music apps do.
struct NowPlayingWindow: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        Group {
            if app.phase == .signedIn, app.player?.current != nil {
                NowPlayingView()
            } else {
                ContentUnavailableView("Not Playing", systemImage: "waveform", description: Text("Play a track to see it here."))
            }
        }
        .frame(minWidth: 640, minHeight: 440)
        .tint(ScapeColor.accent(app.settings.accent))
    }
}

/// The app's Settings window (⌘,). Settings live on the account, so it needs
/// a signed-in session.
struct SettingsWindow: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        Group {
            if app.phase == .signedIn {
                SettingsView()
            } else {
                ContentUnavailableView("Sign In to Scape", systemImage: "person.crop.circle", description: Text("Settings are saved to your account."))
            }
        }
        .frame(minWidth: 560, idealWidth: 620, minHeight: 520, idealHeight: 700)
        .tint(ScapeColor.accent(app.settings.accent))
    }
}

/// Menu bar commands: File for adding music, Playback for the transport and Go
/// for the sidebar's sections.
struct ScapeCommands: Commands {
    let app: AppModel
    let router: Router

    private var signedIn: Bool { app.phase == .signedIn }
    private var hasTrack: Bool { app.player?.current != nil }

    var body: some Commands {
        CommandGroup(replacing: .newItem) {
            Button("New Project") {
                Task {
                    let id = await app.createProject(title: "Untitled Project")
                    router.push(.project(id))
                }
            }
            .keyboardShortcut("n")
            .disabled(!signedIn)
            Button("Import Audio…") { router.importAudio() }
                .keyboardShortcut("o")
                .disabled(!signedIn)
            Button("Record an Idea…") { router.sheet = .record(trackID: nil, projectID: nil) }
                .keyboardShortcut("r", modifiers: [.command, .shift])
                .disabled(!signedIn)
        }

        CommandMenu("Playback") {
            // Space plays and pauses through SpacebarTransport, which steps
            // aside while a text field is being edited; a bare menu key
            // equivalent would swallow spaces typed into fields.
            Button(app.player?.isPlaying == true ? "Pause" : "Play") { app.player?.toggle() }
                .keyboardShortcut(.return, modifiers: [.command])
                .disabled(!hasTrack)
            Button("Next") { app.player?.next() }
                .keyboardShortcut(.rightArrow)
                .disabled(!hasTrack)
            Button("Previous") { app.player?.previous() }
                .keyboardShortcut(.leftArrow)
                .disabled(!hasTrack)
            Divider()
            Button("Skip Forward") { app.player?.skip(by: app.settings.skipSeconds) }
                .keyboardShortcut(.rightArrow, modifiers: [.command, .option])
                .disabled(!hasTrack)
            Button("Skip Back") { app.player?.skip(by: -app.settings.skipSeconds) }
                .keyboardShortcut(.leftArrow, modifiers: [.command, .option])
                .disabled(!hasTrack)
            Button(app.player?.loop != nil ? "Clear Loop" : app.player?.loopIn != nil ? "Set Loop End" : "Set Loop Start") { app.player?.markLoopPoint() }
                .keyboardShortcut("l")
                .disabled(!hasTrack)
            Divider()
            Button("Now Playing") { app.player?.nowPlayingPresented = true }
                .keyboardShortcut("p", modifiers: [.command, .option])
                .disabled(!hasTrack)
            Button("Queue") { router.sheet = .queue }
                .keyboardShortcut("u", modifiers: [.command, .option])
                .disabled(!signedIn)
        }

        CommandMenu("Go") {
            Group {
                Button("Home") { router.tab = .home }.keyboardShortcut("1")
                Button("Library") { router.tab = .library }.keyboardShortcut("2")
                Button("Studio") { router.tab = .studio }.keyboardShortcut("3")
                Button("Activity") { router.tab = .activity }.keyboardShortcut("4")
                Divider()
                Button("Search") { router.tab = .search }.keyboardShortcut("f")
                Button("Uploads") { router.sheet = .uploads }
            }
            .disabled(!signedIn)
        }
    }
}
/// Space toggles playback anywhere in the app's windows except while typing.
@MainActor
enum SpacebarTransport {
    private static var monitor: Any?

    static func install(_ app: AppModel) {
        guard monitor == nil else { return }
        monitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak app] event in
            let isSpace = event.keyCode == 49 && event.modifierFlags.intersection(.deviceIndependentFlagsMask).isEmpty
            guard isSpace else { return event }
            // Local monitors run on the main thread.
            let handled = MainActor.assumeIsolated { () -> Bool in
                guard !(NSApp.keyWindow?.firstResponder is NSText),
                      let player = app?.player, player.current != nil else { return false }
                player.toggle()
                return true
            }
            return handled ? nil : event
        }
    }
}
#endif
