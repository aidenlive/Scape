import Charts
import ScapeKit
import SwiftUI

/// Notifications (notes, plays, invitations, stems) and a link to listening stats.
struct ActivityView: View {
    @Environment(AppModel.self) private var app
    @Environment(Router.self) private var router

    var body: some View {
        let inbox = app.inbox!
        List {
            if !inbox.invites.isEmpty {
                Section("Invitations") {
                    ForEach(inbox.invites) { invite in
                        VStack(alignment: .leading, spacing: ScapeSpace.s2) {
                            Text("\(invite.inviterName) invited you to “\(invite.project.title)” as \(invite.member.role.label.lowercased())")
                            HStack {
                                Button("Join") { app.attempt { try await inbox.respond(invite, accept: true) } }.buttonStyle(.borderedProminent)
                                Button("Decline") { app.attempt { try await inbox.respond(invite, accept: false) } }.buttonStyle(.bordered)
                            }
                        }
                        .padding(.vertical, ScapeSpace.s1)
                    }
                }
            }
            Section {
                NavigationLink(value: Route.analytics(projectID: nil)) {
                    Label("Listening Across Your Library", systemImage: "chart.bar.xaxis")
                }
            }
            Section {
                ForEach(inbox.items) { n in
                    Button {
                        Task { await inbox.markRead(n) }
                        if let href = n.href { router.open(path: href) }
                    } label: {
                        NotificationRow(notification: n)
                    }
                    .foregroundStyle(ScapeColor.onSurface)
                    .swipeActions {
                        if n.readAt == nil {
                            Button { Task { await inbox.markRead(n) } } label: { Label("Read", systemImage: "envelope.open") }
                        }
                    }
                }
            } header: {
                if !inbox.items.isEmpty { Text("Notifications") }
            }
        }
        .overlay {
            if inbox.loaded && inbox.items.isEmpty && inbox.invites.isEmpty {
                ContentUnavailableView("All Quiet", systemImage: "bell", description: Text("New notes, plays of your links, invitations and finished stems show up here."))
            }
        }
        .navigationTitle("Activity")
        .refreshable { await inbox.refresh() }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Menu("Options", systemImage: "ellipsis") {
                    Button("Mark All as Read", systemImage: "envelope.open") { Task { await inbox.markAllRead() } }
                        .disabled(inbox.unread == 0)
                    Button("Clear Read", systemImage: "trash") { Task { await inbox.clearRead() } }
                }
            }
        }
        .task { if !inbox.loaded { await inbox.refresh() } }
    }
}

struct NotificationRow: View {
    @Environment(AppModel.self) private var app
    var notification: AppNotification

    var body: some View {
        HStack(alignment: .top, spacing: ScapeSpace.s3) {
            Image(systemName: app.inbox.icon(for: notification.kind))
                .foregroundStyle(notification.readAt == nil ? AnyShapeStyle(.tint) : AnyShapeStyle(ScapeColor.onSurface3))
                .frame(width: 28, height: 28)
            VStack(alignment: .leading, spacing: 2) {
                Text(notification.title)
                    .font(.subheadline.weight(notification.readAt == nil ? .semibold : .regular))
                if !notification.body.isEmpty {
                    Text(notification.body).font(.subheadline).foregroundStyle(ScapeColor.onSurface2).lineLimit(3)
                }
                Text(notification.createdAt.date, format: .relative(presentation: .named))
                    .font(.caption).foregroundStyle(ScapeColor.onSurface3)
            }
            Spacer(minLength: 0)
            if notification.readAt == nil {
                Circle().fill(.tint).frame(width: 8, height: 8).accessibilityLabel("Unread")
            }
        }
        .accessibilityElement(children: .combine)
    }
}

/// Plays, listeners and completion for a project or the whole library (Swift Charts).
struct AnalyticsView: View {
    @Environment(AppModel.self) private var app
    @Environment(Router.self) private var router
    let projectID: String?
    @State private var summary: AnalyticsSummary?
    @State private var days = 30
    @State private var failed = false

    var body: some View {
        List {
            Section {
                Picker("Period", selection: $days) {
                    Text("7 Days").tag(7)
                    Text("30 Days").tag(30)
                    Text("90 Days").tag(90)
                    Text("1 Year").tag(365)
                }
                .pickerStyle(.segmented)
                .listRowBackground(Color.clear)
            }
            if let s = summary {
                Section {
                    Grid(horizontalSpacing: ScapeSpace.s4, verticalSpacing: ScapeSpace.s4) {
                        GridRow {
                            stat("Plays", "\(Int(s.totalPlays))")
                            stat("Listeners", "\(Int(s.uniqueListeners))")
                        }
                        GridRow {
                            stat("Listened", Duration.seconds(s.totalSeconds).formatted(.units(allowed: [.hours, .minutes], width: .abbreviated)))
                            stat("Finished", s.completionRate.formatted(.percent.precision(.fractionLength(0))))
                        }
                    }
                    .padding(.vertical, ScapeSpace.s2)
                }
                if !s.byDay.isEmpty {
                    Section("Plays per Day") {
                        Chart(s.byDay, id: \.day) { d in
                            BarMark(x: .value("Day", dayDate(d.day), unit: .day), y: .value("Plays", d.plays))
                                .foregroundStyle(ScapeColor.primary)
                                .cornerRadius(2)
                        }
                        .chartYAxis { AxisMarks(position: .leading) }
                        .frame(height: 180)
                        .accessibilityLabel("Plays per day")
                    }
                }
                if !s.byTrack.isEmpty {
                    Section("Tracks") {
                        ForEach(s.byTrack, id: \.trackId) { t in
                            Button { router.push(.track(t.trackId)) } label: {
                                HStack {
                                    VStack(alignment: .leading) {
                                        Text(t.title)
                                        Text("\(Int(t.listeners)) listeners · \(Int(t.avgPercent))% heard on average")
                                            .font(.caption).foregroundStyle(ScapeColor.onSurface2)
                                    }
                                    Spacer()
                                    Text("\(Int(t.plays))").monospacedDigit()
                                }
                            }
                            .foregroundStyle(ScapeColor.onSurface)
                        }
                    }
                }
                if !s.byLink.isEmpty {
                    Section("Links") {
                        ForEach(s.byLink, id: \.linkId) { l in
                            LabeledContent(l.title.isEmpty ? "Link" : l.title, value: "\(Int(l.opens)) opens · \(Int(l.plays)) plays")
                        }
                    }
                }
                if !s.recent.isEmpty {
                    Section("Recent Listens") {
                        ForEach(s.recent.prefix(20), id: \.self) { r in
                            VStack(alignment: .leading) {
                                Text("\(r.listenerName ?? "Someone") · \(r.title)")
                                Text("\(TimeFormat.string(r.seconds))\(r.completed ? " · finished" : "")\(r.via.map { " · via \($0)" } ?? "") · \(r.at.date.formatted(.relative(presentation: .named)))")
                                    .font(.caption).foregroundStyle(ScapeColor.onSurface2)
                            }
                        }
                    }
                }
            } else if failed {
                ContentUnavailableView("Listening Stats Unavailable", systemImage: "wifi.slash", description: Text("They load from your server when you're online."))
            } else {
                ProgressView().frame(maxWidth: .infinity)
            }
        }
        .navigationTitle(projectID.flatMap { app.library.projects[$0]?.title } ?? "Listening")
        .task(id: days) { await load() }
        .refreshable { await load() }
    }

    private func stat(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(value).font(.title.weight(.bold)).monospacedDigit()
            Text(label).font(.caption).foregroundStyle(ScapeColor.onSurface2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    private func dayDate(_ s: String) -> Date {
        (try? Date(s + "T00:00:00Z", strategy: .iso8601)) ?? .now
    }

    private func load() async {
        var q = ["days": String(days)]
        if let projectID { q["projectId"] = projectID }
        do {
            summary = try await app.api.get("/api/analytics", query: q)
            failed = false
        } catch {
            failed = summary == nil
        }
    }
}
