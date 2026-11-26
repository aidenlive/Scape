import AVFoundation
import Foundation
import MediaPlayer
import Observation
import ScapeKit
import UIKit

/// One entry in the play queue: a track at a version, from the library or from a share link.
struct QueueItem: Identifiable, Hashable {
    let id = UUID()
    var trackID: String
    var versionID: String
    var share: ShareSource?
}

/// What a guest needs to play from a share link.
struct ShareSource: Hashable {
    var token: String
    var session: String?
    var listenerKey: String
    var listenerName: String?
    var title: String
    var artist: String
    var artworkBlobID: String?
    var version: PublicVersion

    var headers: [String: String] { session.map { ["x-share-session": $0] } ?? [:] }
}

/// The app's player: queue, transport, loop, pitch and tempo, stems, the lock
/// screen and Control Center, and listening reports for analytics.
@Observable
@MainActor
final class Player {
    enum Repeat: String, CaseIterable { case off, all, one }

    private unowned let app: AppModel
    @ObservationIgnored private let engine = PlayerEngine()

    private(set) var queue: [QueueItem] = []
    private(set) var index: Int?
    private(set) var isPlaying = false
    private(set) var isLoading = false
    private(set) var position: Double = 0
    private(set) var duration: Double = 0
    private(set) var error: String?
    var shuffle = false
    var repeatMode: Repeat = .off
    private(set) var loop: ClosedRange<Double>?
    /// Loop start set, waiting for the end point.
    private(set) var loopIn: Double?
    private(set) var pitch: Double = 0
    private(set) var tempo: Double = 1
    private(set) var varispeed = false
    /// Stem playback: the stems loaded instead of the mix, with per-stem state.
    private(set) var stems: [Stem] = []
    private(set) var mutedStems: Set<String> = []
    private(set) var soloStems: Set<String> = []
    /// Shown full screen.
    var nowPlayingPresented = false

    @ObservationIgnored private var ticker: Task<Void, Never>?
    @ObservationIgnored private var listen = ListenReport()
    @ObservationIgnored private var artworkCache: (String, MPMediaItemArtwork)?

    private struct ListenReport {
        var id = UUID().uuidString.lowercased()
        var versionID: String?
        var seconds: Double = 0
        var lastTick: Double?
        var lastSent: Double = 0
    }

    init(app: AppModel) {
        self.app = app
        engine.onEnded = { [weak self] in self?.ended() }
        configureRemoteCommands()
        let center = NotificationCenter.default
        center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in
            let type = (note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt).flatMap(AVAudioSession.InterruptionType.init)
            let options = (note.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt).map(AVAudioSession.InterruptionOptions.init) ?? []
            MainActor.assumeIsolated { self?.interrupted(type, resume: options.contains(.shouldResume)) }
        }
        center.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main) { [weak self] note in
            let reason = (note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt).flatMap(AVAudioSession.RouteChangeReason.init)
            // Headphones unplugged: pause, as every iOS player does.
            if reason == .oldDeviceUnavailable { MainActor.assumeIsolated { self?.pause() } }
        }
    }

    // MARK: Current item

    var current: QueueItem? { index.flatMap { queue.indices.contains($0) ? queue[$0] : nil } }
    var track: Track? { current.flatMap { app.library.tracks[$0.trackID] } }
    var version: Version? { current.flatMap { app.library.versions[$0.versionID] } }

    var title: String { current?.share?.title ?? track?.title ?? "" }
    var subtitle: String {
        if let s = current?.share { return s.artist }
        guard let track else { return "" }
        let project = app.library.projects[track.projectId]?.title ?? ""
        return [project, version?.label].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
    }
    var artworkBlobID: String? { current?.share?.artworkBlobID ?? track.flatMap { app.library.artworkBlob(for: $0) } }
    var coverName: String { track.map { app.library.coverName(for: $0) } ?? LibraryRules.defaultCover }
    var peaks: [Double] { current?.share?.version.peaks ?? version?.peaks ?? [] }
    var playableRange: ClosedRange<Double> {
        if let s = current?.share?.version { return s.trimStart...max(s.trimStart, s.trimEnd ?? s.duration) }
        return version?.playableRange ?? 0...max(0, duration)
    }

    func isCurrent(track id: String) -> Bool { current?.trackID == id }

    // MARK: Starting playback

    /// Plays tracks from the library starting at `start`; each plays its current version
    /// unless `versions` pins one.
    func play(tracks ids: [String], startAt start: String? = nil, versions: [String: String] = [:], at time: Double? = nil) {
        let items = ids.compactMap { id -> QueueItem? in
            guard let t = app.library.tracks[id] else { return nil }
            let vid = versions[id] ?? app.library.currentVersion(of: t)?.id
            return vid.map { QueueItem(trackID: id, versionID: $0) }
        }
        guard !items.isEmpty else { return }
        queue = items
        let startIndex = start.flatMap { s in items.firstIndex { $0.trackID == s } } ?? 0
        if shuffle { queue.shuffle(); index = queue.firstIndex { $0.trackID == items[startIndex].trackID } ?? 0 } else { index = startIndex }
        Task { await loadCurrent(autoplay: true, at: time) }
    }

    /// Switches to another version of the playing track at the same playhead.
    func switchVersion(_ versionID: String) {
        guard let i = index, queue.indices.contains(i), queue[i].versionID != versionID else { return }
        let at = position
        let wasPlaying = isPlaying
        queue[i].versionID = versionID
        Task { await loadCurrent(autoplay: wasPlaying, at: at) }
    }

    func playShare(_ items: [ShareSource], startAt: Int) {
        queue = items.map { QueueItem(trackID: $0.version.id, versionID: $0.version.id, share: $0) }
        index = min(max(0, startAt), queue.count - 1)
        Task { await loadCurrent(autoplay: true, at: nil) }
    }

    func enqueueNext(_ trackID: String) {
        guard let t = app.library.tracks[trackID], let v = app.library.currentVersion(of: t) else { return }
        let item = QueueItem(trackID: trackID, versionID: v.id)
        if let i = index { queue.insert(item, at: min(queue.count, i + 1)) } else { queue = [item]; index = 0; Task { await loadCurrent(autoplay: true, at: nil) } }
        app.show("Plays next", tone: .info, systemImage: "text.line.first.and.arrowtriangle.forward")
    }

    func removeFromQueue(at offsets: IndexSet) {
        guard let i = index else { return }
        let currentID = queue[i].id
        queue.remove(atOffsets: offsets)
        index = queue.firstIndex { $0.id == currentID }
        if index == nil { stop() }
    }

    func moveInQueue(from: IndexSet, to: Int) {
        guard let i = index else { return }
        let currentID = queue[i].id
        queue.move(fromOffsets: from, toOffset: to)
        index = queue.firstIndex { $0.id == currentID }
    }

    private func loadCurrent(autoplay: Bool, at time: Double?) async {
        guard let item = current else { return }
        flushListen(completed: false)
        engine.stop()
        isPlaying = false
        isLoading = true
        error = nil
        stems = []
        mutedStems = []
        soloStems = []
        loop = nil
        loopIn = nil
        position = time ?? 0
        updateNowPlaying()
        do {
            let url: URL
            if let share = item.share {
                url = try await app.audio.fetch(
                    blob: "share-\(share.version.id)", filename: share.version.filename,
                    path: "/api/s/\(share.token)/stream", headers: share.headers,
                    body: ["versionId": .string(share.version.id)]
                )
            } else {
                guard let v = app.library.versions[item.versionID] else { throw APIError.http(status: 404, code: "missing", message: "That version is no longer available.") }
                url = try await app.audio.file(for: v)
            }
            guard current?.id == item.id else { return }
            try engine.load([url])
            engine.range = playableRange
            engine.tempo = tempo
            engine.varispeedMode = varispeed
            engine.pitch = pitch
            duration = engine.duration
            isLoading = false
            let resume = time ?? resumePoint(for: item.versionID)
            position = resume ?? playableRange.lowerBound
            if autoplay { play(at: position) } else { try engine.seek(to: position) }
        } catch {
            isLoading = false
            self.error = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
            app.show("Couldn't play “\(title)”: \(self.error ?? "")", tone: .error)
        }
        updateNowPlaying()
    }

    // MARK: Transport

    func play(at time: Double? = nil) {
        guard engine.isLoaded else {
            if current != nil { Task { await loadCurrent(autoplay: true, at: time) } }
            return
        }
        do {
            try AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, policy: .longFormAudio, options: [])
            try AVAudioSession.sharedInstance().setActive(true)
            try engine.play(from: time)
            isPlaying = true
            startTicker()
        } catch {
            app.show("Playback couldn't start: \(error.localizedDescription)", tone: .error)
        }
        updateNowPlaying()
    }

    func pause() {
        guard isPlaying else { return }
        engine.pause()
        isPlaying = false
        position = engine.currentTime
        saveResumePoint()
        flushListen(completed: false)
        updateNowPlaying()
    }

    func toggle() { isPlaying ? pause() : play() }

    func stop() {
        flushListen(completed: false)
        engine.stop()
        isPlaying = false
        queue = []
        index = nil
        position = 0
        duration = 0
        ticker?.cancel()
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    func seek(to time: Double) {
        let t = min(max(time, playableRange.lowerBound), playableRange.upperBound)
        try? engine.seek(to: t)
        position = t
        updateNowPlaying()
    }

    func skip(by seconds: Double) { seek(to: position + seconds) }

    func next() {
        guard let i = index else { return }
        if i + 1 < queue.count { index = i + 1 } else if repeatMode == .all, !queue.isEmpty { index = 0 } else { return }
        Task { await loadCurrent(autoplay: true, at: nil) }
    }

    func previous() {
        guard let i = index else { return }
        if position - playableRange.lowerBound > 3 || i == 0 { seek(to: playableRange.lowerBound); return }
        index = i - 1
        Task { await loadCurrent(autoplay: true, at: nil) }
    }

    func jump(to item: QueueItem) {
        guard let i = queue.firstIndex(of: item) else { return }
        index = i
        Task { await loadCurrent(autoplay: true, at: nil) }
    }

    private func ended() {
        isPlaying = false
        flushListen(completed: true)
        clearResumePoint()
        if repeatMode == .one {
            play(at: playableRange.lowerBound)
        } else if app.settings.autoplayNext, let i = index, i + 1 < queue.count || repeatMode == .all {
            next()
        } else {
            position = playableRange.lowerBound
            try? engine.seek(to: position)
            updateNowPlaying()
        }
    }

    private func interrupted(_ type: AVAudioSession.InterruptionType?, resume: Bool) {
        switch type {
        case .began: if isPlaying { engine.pause(); isPlaying = false; position = engine.currentTime; updateNowPlaying() }
        case .ended: if resume { play() }
        default: break
        }
    }

    // MARK: Loop, pitch, tempo

    /// Sets the loop start, then the end; a third press clears it.
    func markLoopPoint() {
        if loop != nil { setLoop(nil); return }
        if let a = loopIn {
            let b = position
            setLoop(min(a, b)...max(a, b))
            loopIn = nil
        } else {
            loopIn = position
        }
    }

    func setLoop(_ r: ClosedRange<Double>?) {
        loop = r.flatMap { $0.upperBound - $0.lowerBound >= 0.05 ? $0 : nil }
        loopIn = nil
        try? engine.setLoop(loop)
    }

    func setPitch(_ semitones: Double) {
        pitch = (max(-12, min(12, semitones)) * 100).rounded() / 100
        engine.pitch = pitch
    }

    func setTempo(_ rate: Double) {
        tempo = (max(0.5, min(2, rate)) * 100).rounded() / 100
        engine.tempo = tempo
        updateNowPlaying()
    }

    func setVarispeed(_ on: Bool) {
        varispeed = on
        engine.varispeedMode = on
    }

    func resetSound() {
        setPitch(0)
        setTempo(1)
        setVarispeed(!app.settings.preservePitchOnTempo)
    }

    // MARK: Stems

    /// Plays the version's stems in place of the mix, in sync.
    func playStems(_ list: [Stem]) {
        guard !list.isEmpty else { return }
        let at = position
        let wasPlaying = isPlaying
        isLoading = true
        Task {
            do {
                var urls: [URL] = []
                for s in list { urls.append(try await app.audio.fetch(blob: s.blobId, filename: "\(s.name).flac", path: nil)) }
                engine.stop()
                try engine.load(urls)
                engine.range = playableRange
                engine.tempo = tempo
                engine.varispeedMode = varispeed
                engine.pitch = pitch
                stems = list
                mutedStems = []
                soloStems = []
                isLoading = false
                if wasPlaying { play(at: at) } else { try engine.seek(to: at) }
            } catch {
                isLoading = false
                app.show(error)
            }
        }
    }

    func playMix() {
        let at = position
        let wasPlaying = isPlaying
        Task { await loadCurrent(autoplay: wasPlaying, at: at) }
    }

    func toggleMute(_ stem: Stem) {
        if mutedStems.contains(stem.id) { mutedStems.remove(stem.id) } else { mutedStems.insert(stem.id) }
        applyStemGains()
    }

    func toggleSolo(_ stem: Stem) {
        if soloStems.contains(stem.id) { soloStems.remove(stem.id) } else { soloStems.insert(stem.id) }
        applyStemGains()
    }

    private func applyStemGains() {
        for (i, s) in stems.enumerated() {
            let audible = soloStems.isEmpty ? !mutedStems.contains(s.id) : soloStems.contains(s.id)
            engine.setGain(audible ? 1 : 0, player: i)
        }
    }

    // MARK: Position ticker

    private func startTicker() {
        ticker?.cancel()
        ticker = Task { [weak self] in
            while !Task.isCancelled {
                guard let self, self.isPlaying else { return }
                self.position = self.engine.currentTime
                self.tickListen()
                try? await Task.sleep(for: .milliseconds(100))
            }
        }
    }

    // MARK: Resume points

    private func resumeKey(_ versionID: String) -> String { "scape.resume.\(versionID)" }

    private func resumePoint(for versionID: String) -> Double? {
        guard app.settings.resumePosition else { return nil }
        let t = UserDefaults.standard.double(forKey: resumeKey(versionID))
        return t > 1 && t < duration - 5 ? t : nil
    }

    private func saveResumePoint() {
        guard let v = current?.versionID, current?.share == nil else { return }
        UserDefaults.standard.set(position, forKey: resumeKey(v))
    }

    private func clearResumePoint() {
        guard let v = current?.versionID else { return }
        UserDefaults.standard.removeObject(forKey: resumeKey(v))
    }

    // MARK: Listening reports

    private func tickListen() {
        let now = Date().timeIntervalSinceReferenceDate
        if listen.versionID != current?.versionID {
            listen = ListenReport()
            listen.versionID = current?.versionID
        }
        if let last = listen.lastTick { listen.seconds += min(1, now - last) * tempo }
        listen.lastTick = now
        if listen.seconds - listen.lastSent >= 15 { sendListen(completed: false) }
    }

    private func flushListen(completed: Bool) {
        listen.lastTick = nil
        if listen.seconds - listen.lastSent >= 1 || completed { sendListen(completed: completed) }
        if completed { listen = ListenReport() }
    }

    private func sendListen(completed: Bool) {
        guard let versionID = listen.versionID, listen.seconds > 0 else { return }
        listen.lastSent = listen.seconds
        struct Report: Encodable, Sendable { var id: String; var versionId: String; var seconds: Double; var completed: Bool; var listenerKey: String?; var name: String? }
        let share = current?.share
        let body = Report(id: listen.id, versionId: share?.version.id ?? versionID, seconds: listen.seconds.rounded(), completed: completed, listenerKey: share?.listenerKey, name: share?.listenerName)
        let api = app.api
        let path = share.map { "/api/s/\($0.token)/plays" } ?? "/api/plays"
        let headers = share?.headers ?? [:]
        Task.detached { try? await api.perform("POST", path, body, extraHeaders: headers) }
    }

    // MARK: Lock screen and Control Center

    private func configureRemoteCommands() {
        let c = MPRemoteCommandCenter.shared()
        c.playCommand.addTarget { [weak self] _ in Task { @MainActor in self?.play() }; return .success }
        c.pauseCommand.addTarget { [weak self] _ in Task { @MainActor in self?.pause() }; return .success }
        c.togglePlayPauseCommand.addTarget { [weak self] _ in Task { @MainActor in self?.toggle() }; return .success }
        c.nextTrackCommand.addTarget { [weak self] _ in Task { @MainActor in self?.next() }; return .success }
        c.previousTrackCommand.addTarget { [weak self] _ in Task { @MainActor in self?.previous() }; return .success }
        c.changePlaybackPositionCommand.addTarget { [weak self] event in
            guard let e = event as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }
            let t = e.positionTime
            Task { @MainActor in self?.seek(to: t) }
            return .success
        }
    }

    private func updateNowPlaying() {
        guard current != nil else { return }
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: title,
            MPMediaItemPropertyArtist: subtitle,
            MPMediaItemPropertyPlaybackDuration: playableRange.upperBound,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: position,
            MPNowPlayingInfoPropertyPlaybackRate: isPlaying ? tempo : 0,
            MPNowPlayingInfoPropertyDefaultPlaybackRate: 1,
            MPNowPlayingInfoPropertyMediaType: MPNowPlayingInfoMediaType.audio.rawValue,
        ]
        if let blob = artworkBlobID {
            if let cached = artworkCache, cached.0 == blob {
                info[MPMediaItemPropertyArtwork] = cached.1
            } else if let image = app.images.cached(blob) {
                let art = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
                artworkCache = (blob, art)
                info[MPMediaItemPropertyArtwork] = art
            } else {
                Task { [weak self] in
                    if await self?.app.images.image(for: blob) != nil { self?.updateNowPlaying() }
                }
            }
        }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
        MPNowPlayingInfoCenter.default().playbackState = isPlaying ? .playing : .paused
    }
}
