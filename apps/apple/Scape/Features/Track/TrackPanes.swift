import PhotosUI
import ScapeKit
import SwiftUI

// MARK: - Notes

struct NotesPane: View {
    @Environment(AppModel.self) private var app
    var track: Track
    var version: Version?
    var onCompose: (NoteDraft) -> Void

    enum Filter: String, CaseIterable, Identifiable { case open = "Open", version = "This Version", all = "All"; var id: Self { self } }
    @State private var filter: Filter = .open
    @State private var editing: Comment?
    @State private var editText = ""

    var body: some View {
        let all = app.library.comments(on: track.id)
        let shown = all.filter {
            switch filter {
            case .open: !$0.resolved
            case .version: $0.versionId == nil || $0.versionId == version?.id
            case .all: true
            }
        }
        let canComment = app.library.can(.comment, project: track.projectId)
        VStack(alignment: .leading, spacing: ScapeSpace.s4) {
            HStack {
                Picker("Show", selection: $filter) {
                    ForEach(Filter.allCases) { Text($0.rawValue).tag($0) }
                }
                .pickerStyle(.menu)
                .fixedSize()
                Spacer()
                if canComment {
                    Button("Add Note", systemImage: "plus.bubble") {
                        let at = app.player.isCurrent(track: track.id) ? app.player.position : nil
                        onCompose(NoteDraft(trackID: track.id, versionID: version?.id, at: at))
                    }
                    .buttonStyle(.bordered)
                }
            }
            if shown.isEmpty {
                ContentUnavailableView(
                    all.isEmpty ? "No Notes Yet" : "Nothing Open",
                    systemImage: "text.bubble",
                    description: Text(all.isEmpty ? "Notes are pinned to a moment. Tap the speech bubble while it plays, or press and hold on the waveform to mark a part." : "Every note here is resolved.")
                )
            } else {
                LazyVStack(alignment: .leading, spacing: 0) {
                    ForEach(shown) { c in
                        NoteRow(comment: c, versionLabel: c.versionId.flatMap { app.library.versions[$0]?.label }) { t in
                            seek(t)
                        }
                        .contextMenu { actions(c, canComment: canComment) }
                        Divider()
                    }
                }
            }
        }
        .alert("Edit Note", isPresented: Binding(get: { editing != nil }, set: { if !$0 { editing = nil } })) {
            TextField("Note", text: $editText)
            Button("Cancel", role: .cancel) {}
            Button("Save") { if let c = editing { app.editComment(c, body: editText) } }
        }
    }

    @ViewBuilder
    private func actions(_ c: Comment, canComment: Bool) -> some View {
        if let at = c.at { Button("Play from \(TimeFormat.string(at))", systemImage: "play") { seek(at) } }
        if canComment {
            Button(c.resolved ? "Reopen" : "Resolve", systemImage: c.resolved ? "arrow.uturn.backward" : "checkmark.circle") { app.setResolved(c, !c.resolved) }
        }
        if c.authorId == app.library.me?.id {
            Button("Edit", systemImage: "pencil") { editText = c.body; editing = c }
        }
        if c.authorId == app.library.me?.id || app.library.can(.delete, project: track.projectId) {
            Button("Delete", systemImage: "trash", role: .destructive) { app.trash(.comments, c.id) }
        }
        Button("Copy", systemImage: "doc.on.doc") { PlatformServices.copy(c.body) }
    }

    private func seek(_ t: Double) {
        if app.player.isCurrent(track: track.id) { app.player.seek(to: t) } else {
            var pins: [String: String] = [:]
            if let v = version { pins[track.id] = v.id }
            app.player.play(tracks: app.library.tracks(in: track.projectId).map(\.id), startAt: track.id, versions: pins, at: t)
        }
    }
}

struct NoteRow: View {
    @Environment(AppModel.self) private var app
    var comment: Comment
    var versionLabel: String?
    var onSeek: (Double) -> Void

    var body: some View {
        let user = comment.authorId.flatMap { app.library.users[$0] }
        let name = comment.authorId == app.library.me?.id ? (app.library.me?.name ?? "You") : (user?.name ?? (comment.authorName.isEmpty ? "Guest" : comment.authorName))
        HStack(alignment: .top, spacing: ScapeSpace.s3) {
            AvatarView(name: name, blobID: user?.avatarBlobId ?? (comment.authorId == app.library.me?.id ? app.library.me?.avatarBlobId : nil), size: 30)
            VStack(alignment: .leading, spacing: ScapeSpace.s1) {
                HStack(spacing: ScapeSpace.s2) {
                    Text(name).font(.subheadline.weight(.semibold))
                    if comment.shareLinkId != nil { Text("via link").font(.caption).foregroundStyle(ScapeColor.onSurface3) }
                    if let at = comment.at {
                        Button {
                            onSeek(at)
                        } label: {
                            Text(comment.atEnd.map { "\(TimeFormat.string(at))–\(TimeFormat.string($0))" } ?? TimeFormat.string(at))
                                .font(.scapeTimecode)
                                .padding(.horizontal, ScapeSpace.s2)
                                .padding(.vertical, 2)
                                .background(ScapeColor.primary.opacity(0.14), in: .capsule)
                                .foregroundStyle(.tint)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("Play from \(TimeFormat.string(at))")
                    }
                    if let versionLabel { Text(versionLabel).font(.caption).foregroundStyle(ScapeColor.onSurface3) }
                    Spacer()
                    Text(comment.createdAt.date, format: .relative(presentation: .numeric, unitsStyle: .abbreviated))
                        .font(.caption)
                        .foregroundStyle(ScapeColor.onSurface3)
                }
                Text(comment.body)
                    .font(.body)
                    .foregroundStyle(comment.resolved ? ScapeColor.onSurface3 : ScapeColor.onSurface)
                    .strikethrough(comment.resolved, color: ScapeColor.onSurface3)
                    .textSelection(.enabled)
                if comment.resolved {
                    Label("Resolved", systemImage: "checkmark.circle.fill").font(.caption).foregroundStyle(ScapeColor.success)
                }
            }
        }
        .padding(.vertical, ScapeSpace.s3)
        .accessibilityElement(children: .combine)
        .accessibilityAction(named: "Play from here") { if let at = comment.at { onSeek(at) } }
    }
}

// MARK: - Versions

struct VersionsPane: View {
    @Environment(AppModel.self) private var app
    @Environment(Router.self) private var router
    var track: Track
    @State private var renaming: Version?
    @State private var label = ""
    @State private var confirmDelete: Version?

    var body: some View {
        let versions = app.library.versions(of: track.id).reversed()
        let canEdit = app.library.can(.edit, project: track.projectId)
        let current = app.library.currentVersion(of: track)
        VStack(alignment: .leading, spacing: ScapeSpace.s3) {
            if canEdit {
                HStack {
                    Button("Add Version", systemImage: "square.and.arrow.down") { router.importAudio(track: track.id) }
                    Button("Record Take", systemImage: "mic") { router.sheet = .record(trackID: track.id, projectID: track.projectId) }
                }
                .buttonStyle(.bordered)
            }
            ForEach(Array(versions)) { v in
                let playing = app.player.isCurrent(track: track.id) && app.player.current?.versionID == v.id
                Button {
                    if app.player.isCurrent(track: track.id) { app.player.switchVersion(v.id) }
                    else { app.player.play(tracks: [track.id], versions: [track.id: v.id]) }
                } label: {
                    HStack(spacing: ScapeSpace.s3) {
                        Image(systemName: playing ? "speaker.wave.2.fill" : sourceIcon(v.source))
                            .foregroundStyle(playing ? AnyShapeStyle(.tint) : AnyShapeStyle(ScapeColor.onSurface2))
                            .symbolEffect(.variableColor.iterative, isActive: playing && app.player.isPlaying)
                            .frame(width: 28)
                        VStack(alignment: .leading, spacing: 2) {
                            HStack(spacing: ScapeSpace.s2) {
                                Text(v.label).font(.body.weight(.semibold))
                                if v.id == current?.id {
                                    Text("Current").font(.caption2.weight(.bold)).textCase(.uppercase).foregroundStyle(.tint)
                                }
                            }
                            Text("\(v.createdAt.date.formatted(date: .abbreviated, time: .shortened)) · \(app.library.name(ofUser: v.ownerId)) · \(TimeFormat.string(v.duration))")
                                .font(.caption).foregroundStyle(ScapeColor.onSurface2)
                            Text(app.settings.showFileExtensions ? v.filename : AudioFormats.describe(v.audio))
                                .font(.caption).foregroundStyle(ScapeColor.onSurface3).lineLimit(1)
                        }
                        Spacer()
                        statusIcon(v)
                    }
                    .padding(ScapeSpace.s3)
                    .background(playing ? ScapeColor.surface3 : ScapeColor.surface, in: .rect(cornerRadius: ScapeRadius.sm))
                }
                .buttonStyle(.plain)
                .contextMenu {
                    if canEdit && v.id != current?.id {
                        Button("Make Current", systemImage: "checkmark.circle") { app.setCurrentVersion(v) }
                    }
                    if canEdit {
                        Button("Rename", systemImage: "pencil") { label = v.label; renaming = v }
                        if v.blobId != nil { Button("Trim, Fade and Gain", systemImage: "scissors") { router.sheet = .edit(versionID: v.id) } }
                    }
                    if app.audio.isOffline(v) {
                        Button("Remove Download", systemImage: "trash.circle") { app.audio.removeOffline([v]) }
                    } else if v.blobId != nil {
                        Button("Download", systemImage: "arrow.down.circle") { app.audio.makeOffline([v]) }
                    }
                    if canEdit {
                        Divider()
                        Button("Delete Version", systemImage: "trash", role: .destructive) { confirmDelete = v }
                    }
                }
            }
        }
        .alert("Rename Version", isPresented: Binding(get: { renaming != nil }, set: { if !$0 { renaming = nil } })) {
            TextField("Label", text: $label)
            Button("Cancel", role: .cancel) {}
            Button("Save") { if let v = renaming { app.updateVersion(v.id, ["label": .string(label)]) } }
        }
        .confirmationDialog("Delete \(confirmDelete?.label ?? "version")?", isPresented: Binding(get: { confirmDelete != nil }, set: { if !$0 { confirmDelete = nil } }), titleVisibility: .visible) {
            Button("Move to Trash", role: .destructive) {
                guard let v = confirmDelete else { return }
                app.trash(.versions, v.id)
                if app.library.currentVersion(of: track)?.id == v.id, let other = app.library.versions(of: track.id).last(where: { $0.id != v.id }) {
                    app.setCurrentVersion(other)
                }
            }
        }
    }

    private func sourceIcon(_ s: VersionSource) -> String {
        switch s {
        case .upload: "waveform"
        case .recording: "mic"
        case .mixdown: "slider.horizontal.3"
        case .edit: "scissors"
        case .stem: "square.split.1x2"
        }
    }

    @ViewBuilder
    private func statusIcon(_ v: Version) -> some View {
        if case .uploading(let f)? = app.uploads.states[v.id] {
            Gauge(value: f) { EmptyView() }.gaugeStyle(.accessoryCircularCapacity).scaleEffect(0.45).frame(width: 24, height: 24)
                .accessibilityLabel("Uploading \(Int(f * 100)) percent")
        } else if app.uploads.pendingFile(for: v.id) != nil {
            Image(systemName: "icloud.and.arrow.up").foregroundStyle(ScapeColor.onSurface3).accessibilityLabel("Waiting to upload")
        } else if app.audio.isOffline(v) {
            Image(systemName: "arrow.down.circle.fill").foregroundStyle(ScapeColor.onSurface3).accessibilityLabel("Downloaded")
        }
    }
}

// MARK: - Details

struct DetailsPane: View {
    @Environment(AppModel.self) private var app
    var track: Track
    @State private var title = ""
    @State private var bpm = ""
    @State private var tags = ""
    @State private var notes = ""
    @State private var photo: PhotosPickerItem?
    @FocusState private var focus: Field?

    enum Field { case title, bpm, tags, notes }

    var body: some View {
        let canEdit = app.library.can(.edit, project: track.projectId)
        VStack(alignment: .leading, spacing: ScapeSpace.s5) {
            Grid(alignment: .leading, horizontalSpacing: ScapeSpace.s4, verticalSpacing: ScapeSpace.s3) {
                GridRow {
                    Text("Title").foregroundStyle(ScapeColor.onSurface2)
                    TextField("Title", text: $title).focused($focus, equals: .title).onSubmit(save)
                }
                Divider()
                GridRow {
                    Text("Tempo").foregroundStyle(ScapeColor.onSurface2)
                    TextField("BPM", text: $bpm).entry(.decimal).focused($focus, equals: .bpm)
                }
                Divider()
                GridRow {
                    Text("Key").foregroundStyle(ScapeColor.onSurface2)
                    Picker("Key", selection: Binding(get: { track.musicalKey ?? "" }, set: { app.updateTrack(track.id, ["musicalKey": $0.isEmpty ? .null : .string($0)]) })) {
                        Text("None").tag("")
                        ForEach(LibraryRules.musicalKeys, id: \.self) { Text($0).tag($0) }
                        if let k = track.musicalKey, !LibraryRules.musicalKeys.contains(k) { Text(k).tag(k) }
                    }
                    .labelsHidden()
                    .pickerStyle(.menu)
                }
                Divider()
                GridRow {
                    Text("Tags").foregroundStyle(ScapeColor.onSurface2)
                    TextField("demo, needs vocals", text: $tags).entry(.plain).focused($focus, equals: .tags).onSubmit(save)
                }
            }
            .disabled(!canEdit)
            VStack(alignment: .leading, spacing: ScapeSpace.s2) {
                Text("Lyrics and Notes").font(.headline)
                TextField("Lyrics, chords, to-dos…", text: $notes, axis: .vertical)
                    .lineLimit(6...40)
                    .focused($focus, equals: .notes)
                    .padding(ScapeSpace.s3)
                    .background(ScapeColor.surface, in: .rect(cornerRadius: ScapeRadius.sm))
                    .disabled(!canEdit)
            }
            if canEdit {
                HStack {
                    let pickTitle = track.artworkBlobId == nil ? "Track Artwork" : "Replace Track Artwork"
                    PhotosPicker(selection: $photo, matching: .images) {
                        Label(pickTitle, systemImage: "photo")
                    }
                    if track.artworkBlobId != nil {
                        Button("Use Project Artwork", role: .destructive) { app.updateTrack(track.id, ["artworkBlobId": nil]) }
                    }
                }
                .buttonStyle(.bordered)
            }
        }
        .onAppear(perform: load)
        .onChange(of: track.id) { _, _ in load() }
        .onChange(of: focus) { old, _ in if old != nil { save() } }
        .onDisappear(perform: save)
        .onChange(of: photo) { _, item in
            guard let item else { return }
            app.attempt {
                guard let data = try await item.loadTransferable(type: Data.self), let jpeg = ImageEncoding.jpeg(data) else { return }
                try await app.setArtwork(jpeg, on: .tracks, id: track.id)
            }
        }
        #if os(iOS)
        .toolbar {
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button("Done") { focus = nil }
            }
        }
        #endif
    }

    private func load() {
        title = track.title
        bpm = track.bpm.map { String(format: "%g", $0) } ?? ""
        tags = track.tags.joined(separator: ", ")
        notes = track.notes
    }

    private func save() {
        guard app.library.can(.edit, project: track.projectId), let current = app.library.tracks[track.id] else { return }
        var patch: JSONObject = [:]
        let t = title.trimmingCharacters(in: .whitespaces)
        if !t.isEmpty, t != current.title { patch["title"] = .string(t) }
        let b = Double(bpm.replacingOccurrences(of: ",", with: "."))
        if b != current.bpm { patch["bpm"] = b.map(JSONValue.number) ?? .null }
        let tagList = tags.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        if tagList != current.tags { patch["tags"] = .array(tagList.map(JSONValue.string)) }
        if notes != current.notes { patch["notes"] = .string(notes) }
        if !patch.isEmpty { app.updateTrack(track.id, patch) }
    }
}

// MARK: - Stems

struct StemsPane: View {
    @Environment(AppModel.self) private var app
    var track: Track
    var version: Version?
    @State private var model: StemModel = .htdemucs
    @State private var twoStems = false

    var body: some View {
        VStack(alignment: .leading, spacing: ScapeSpace.s4) {
            if let version {
                let stems = app.library.stems(of: version.id)
                let jobs = app.library.stemJobs(of: version.id)
                let running = jobs.first { $0.status == .queued || $0.status == .running }
                if !stems.isEmpty {
                    VStack(alignment: .leading, spacing: ScapeSpace.s3) {
                        HStack {
                            Text("Stems of \(version.label)").font(.headline)
                            Spacer()
                            if app.player.stems.isEmpty || app.player.version?.id != version.id {
                                Button("Play Stems", systemImage: "play.fill") {
                                    if !app.player.isCurrent(track: track.id) || app.player.current?.versionID != version.id {
                                        app.player.play(tracks: [track.id], versions: [track.id: version.id])
                                    }
                                    app.player.playStems(stems)
                                }
                                .buttonStyle(.glassProminent)
                            } else {
                                Button("Full Mix", systemImage: "waveform") { app.player.playMix() }.buttonStyle(.glass)
                            }
                        }
                        ForEach(stems) { s in stemRow(s) }
                    }
                }
                if let running {
                    VStack(alignment: .leading, spacing: ScapeSpace.s2) {
                        Label(running.status == .queued ? "Waiting to separate…" : "Separating stems…", systemImage: "wand.and.stars")
                        ProgressView(value: app.library.stemProgress[running.id] ?? running.progress)
                        Button("Cancel", role: .destructive) {
                            app.attempt { try await app.api.perform("DELETE", "/api/stems/jobs/\(running.id)") }
                        }
                        .buttonStyle(.bordered)
                    }
                    .padding(ScapeSpace.s4)
                    .background(ScapeColor.surface, in: .rect(cornerRadius: ScapeRadius.sm))
                } else if app.serverInfo?.features.stems == true, app.library.can(.edit, project: track.projectId), version.blobId != nil {
                    VStack(alignment: .leading, spacing: ScapeSpace.s3) {
                        Text(stems.isEmpty ? "Separate this version into vocals, drums, bass and the rest, on your server." : "Separate again with another model.")
                            .foregroundStyle(ScapeColor.onSurface2)
                        Picker("Model", selection: $model) {
                            ForEach(StemModel.allCases.filter { app.serverInfo?.features.stemModels.contains($0.rawValue) ?? true }, id: \.self) { m in
                                Text(m.label).tag(m)
                            }
                        }
                        Toggle("Vocals and instrumental only", isOn: $twoStems)
                        Button("Separate Stems", systemImage: "wand.and.stars") { request(version) }
                            .buttonStyle(.glassProminent)
                    }
                } else if stems.isEmpty {
                    ContentUnavailableView("No Stems", systemImage: "square.split.1x2", description: Text(app.serverInfo?.features.stems == true ? "Only editors can separate stems." : "Stem separation isn't installed on this server. Use the stems Docker image to turn it on."))
                }
                if let failed = jobs.last, failed.status == .failed, running == nil {
                    Label(failed.error ?? "Separation failed.", systemImage: "exclamationmark.triangle")
                        .foregroundStyle(ScapeColor.error)
                        .font(.footnote)
                }
            }
        }
    }

    private func stemRow(_ s: Stem) -> some View {
        let active = !app.player.stems.isEmpty && app.player.stems.contains { $0.id == s.id }
        return HStack(spacing: ScapeSpace.s3) {
            VStack(alignment: .leading) {
                Text(s.name.replacingOccurrences(of: "_", with: " ").capitalized).font(.body.weight(.medium))
                MiniWaveform(peaks: s.peaks, progress: active && s.duration > 0 ? app.player.position / s.duration : 0).frame(height: 24)
            }
            if active {
                Toggle("Solo", isOn: Binding(get: { app.player.soloStems.contains(s.id) }, set: { _ in app.player.toggleSolo(s) }))
                    .toggleStyle(.button)
                Toggle("Mute", isOn: Binding(get: { app.player.mutedStems.contains(s.id) }, set: { _ in app.player.toggleMute(s) }))
                    .toggleStyle(.button)
            }
        }
        .padding(ScapeSpace.s3)
        .background(ScapeColor.surface, in: .rect(cornerRadius: ScapeRadius.sm))
    }

    private func request(_ version: Version) {
        struct Body: Encodable, Sendable { var versionId: String; var model: String; var twoStems: String? }
        let body = Body(versionId: version.id, model: model.rawValue, twoStems: twoStems ? "vocals" : nil)
        app.attempt {
            let r: StemJobEnvelope = try await app.api.post("/api/stems", body)
            var batch = RecordBatch()
            batch.stemJobs = [r.job]
            app.library.apply(batch)
            app.show("Separating stems on your server. You'll get a notification when they're ready.", tone: .info, systemImage: "wand.and.stars")
        }
    }
}
