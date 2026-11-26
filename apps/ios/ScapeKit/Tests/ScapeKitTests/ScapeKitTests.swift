import Foundation
import Testing
@testable import ScapeKit

@Suite("Library rules match the web client")
struct LibraryRulesTests {
    @Test func versionLabels() {
        #expect(LibraryRules.nextVersionLabel([]) == "v1")
        #expect(LibraryRules.nextVersionLabel(["v1", "v2"]) == "v3")
        #expect(LibraryRules.nextVersionLabel(["v7 louder vox", "mix"]) == "v8")
    }

    @Test func titlesAndSongKeys() {
        #expect(LibraryRules.title(fromFilename: "Night_Drive v3.wav") == "Night Drive")
        #expect(LibraryRules.title(fromFilename: ".wav") == "Untitled")
        #expect(LibraryRules.songKey("Night Drive (final mix).wav") == LibraryRules.songKey("night drive v2.aiff"))
        #expect(LibraryRules.songKey("Glass Hours.flac") != LibraryRules.songKey("Night Drive.flac"))
    }

    @Test func coverColourIsStable() {
        // Same 32-bit hash as packages/core: a project keeps its colour across clients.
        let c = LibraryRules.pickColor(seed: "0d7c7c4e-5d9b-4a53-9c5e-1b2c3d4e5f60")
        #expect(LibraryRules.coverColors.contains(c))
        #expect(c == LibraryRules.pickColor(seed: "0d7c7c4e-5d9b-4a53-9c5e-1b2c3d4e5f60"))
        #expect(c != "cover-1")
    }

    @Test func fuzzySearch() {
        #expect(LibraryRules.fuzzyScore("night", "Night Drive") != nil)
        #expect(LibraryRules.fuzzyScore("ndrv", "Night Drive") != nil)
        #expect(LibraryRules.fuzzyScore("xyz", "Night Drive") == nil)
        #expect((LibraryRules.fuzzyScore("dri", "Night Drive") ?? 0) > (LibraryRules.fuzzyScore("ndr", "Night Drive") ?? 0))
    }

    @Test func roles() {
        #expect(Role.editor.can(.upload))
        #expect(!Role.editor.can(.manageMembers))
        #expect(Role.commenter.can(.comment))
        #expect(!Role.viewer.can(.comment))
        #expect(Role.owner > Role.editor)
    }
}

@Suite struct FormattingTests {
    @Test func time() {
        #expect(TimeFormat.string(83) == "1:23")
        #expect(TimeFormat.string(3723) == "1:02:03")
        #expect(TimeFormat.string(5.47, tenths: true) == "0:05.4")
        #expect(TimeFormat.parse("1:02:03") == 3723)
        #expect(TimeFormat.parse("83.5") == 83.5)
        #expect(TimeFormat.parse("a:1") == nil)
    }

    @Test func audioDescription() {
        let a = AudioInfo(codec: "flac", container: "flac", sampleRate: 48000, channels: 2, bitDepth: 24, bitrate: nil, duration: 200, lossless: true)
        #expect(AudioFormats.describe(a) == "FLAC · 24-bit · 48 kHz · stereo")
        #expect(AudioFormats.isAudio("take.AIFF"))
        #expect(!AudioFormats.isAudio("cover.jpg"))
    }
}

@Suite struct PeaksTests {
    @Test func computeAndNormalise() {
        let n = 48_000
        let ch = (0..<n).map { Float(sin(Double($0) / 20) * 0.5) }
        let peaks = Peaks.compute(channels: [ch], buckets: 100)
        #expect(peaks.count == 200)
        // Quiet audio is scaled so the loudest bucket reaches 1.
        #expect(peaks.map(abs).max()! > 0.98)
        let amps = Peaks.amplitudes(peaks, count: 50)
        #expect(amps.count == 50)
    }

    @Test func accumulatorMatchesBatch() {
        let ch = (0..<10_000).map { Float(($0 % 100) - 50) / 60 }
        var acc = Peaks.Accumulator(totalFrames: ch.count, buckets: 50)
        ch.withUnsafeBufferPointer { acc.add($0) }
        let a = acc.result()
        #expect(a.count == 100)
        #expect(a.map(abs).max()! > 0.98)
    }
}

@Suite struct RecordDecodingTests {
    @Test func incompleteRecordsStillDecode() async {
        let dir = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        let store = LocalStore(directory: dir)
        // A server record missing optional fields, plus a field this client doesn't know.
        let batch = await store.applyServer(["tracks": [["id": "t1", "projectId": "p1", "title": "Night Drive", "futureField": "kept"]]], rev: 5, users: [])
        #expect(batch.tracks.first?.title == "Night Drive")
        #expect(batch.tracks.first?.tags == [])
        #expect(await store.record(.tracks, id: "t1")?["futureField"] == "kept")
        #expect(await store.currentMeta().rev == 5)
    }

    @Test func localEditsSurviveAPull() async {
        let dir = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        let store = LocalStore(directory: dir)
        _ = await store.applyServer(["projects": [["id": "p1", "title": "Old", "rev": 1]]], rev: 1, users: [])
        _ = await store.write(.projects, patch: ["id": "p1", "title": "New"])
        // A pull arriving before the push must not undo the queued edit.
        let b = await store.applyServer(["projects": [["id": "p1", "title": "Old", "rev": 2]]], rev: 2, users: [])
        #expect(b.projects.first?.title == "New")
        #expect(await store.pendingOpCount == 1)
        await store.acknowledge(opIDs: Set(await store.pendingOps(limit: 10).map(\.opId)))
        #expect(await store.pendingOpCount == 0)
    }

    @Test func persistsAcrossLaunches() async {
        let dir = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        let store = LocalStore(directory: dir)
        _ = await store.write(.folders, patch: ["id": "f1", "name": "Demos", "ownerId": "u1"])
        await store.flush()
        let reopened = LocalStore(directory: dir)
        #expect(await reopened.everything().folders.first?.name == "Demos")
        #expect(await reopened.pendingOpCount == 1)
    }

    @Test func serverNormalisation() {
        #expect(APIClient.normalizeServer("music.example.com")?.absoluteString == "https://music.example.com")
        #expect(APIClient.normalizeServer("192.168.1.20:8080/")?.absoluteString == "http://192.168.1.20:8080")
        #expect(APIClient.normalizeServer("  ") == nil)
    }
}
