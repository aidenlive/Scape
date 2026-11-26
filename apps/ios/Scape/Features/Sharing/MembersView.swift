import ScapeKit
import SwiftUI

/// People on a project: invite by email, change roles, remove.
struct MembersView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    let projectID: String
    @State private var email = ""
    @State private var role: Role = .commenter
    @State private var busy = false

    var body: some View {
        let project = app.library.projects[projectID]
        let members = app.library.members(of: projectID)
        let canManage = app.library.can(.manageMembers, project: projectID)
        NavigationStack {
            Form {
                Section {
                    if let project {
                        HStack(spacing: ScapeSpace.s3) {
                            AvatarView(name: app.library.name(ofUser: project.ownerId), blobID: app.library.users[project.ownerId]?.avatarBlobId ?? (project.ownerId == app.library.me?.id ? app.library.me?.avatarBlobId : nil), size: 36)
                            VStack(alignment: .leading) {
                                Text(project.ownerId == app.library.me?.id ? "You" : app.library.name(ofUser: project.ownerId))
                                Text("Owner").font(.caption).foregroundStyle(ScapeColor.onSurface2)
                            }
                        }
                    }
                    ForEach(members) { m in
                        HStack(spacing: ScapeSpace.s3) {
                            let name = m.userId.flatMap { app.library.users[$0]?.name } ?? m.email
                            AvatarView(name: name, blobID: m.userId.flatMap { app.library.users[$0]?.avatarBlobId }, size: 36)
                            VStack(alignment: .leading) {
                                Text(name).lineLimit(1)
                                Text(m.isActive ? m.email : "Invited · \(m.email)").font(.caption).foregroundStyle(ScapeColor.onSurface2).lineLimit(1)
                            }
                            Spacer()
                            if canManage {
                                Menu {
                                    Picker("Role", selection: Binding(get: { m.role }, set: { changeRole(m, $0) })) {
                                        ForEach([Role.editor, .commenter, .viewer], id: \.self) { r in
                                            Text(r.label).tag(r)
                                        }
                                    }
                                    Button("Remove", role: .destructive) { remove(m) }
                                } label: {
                                    Text(m.role.label).font(.subheadline)
                                }
                            } else {
                                Text(m.role.label).font(.subheadline).foregroundStyle(ScapeColor.onSurface2)
                            }
                        }
                    }
                } header: {
                    Text("People")
                }

                if canManage {
                    Section {
                        TextField("Email", text: $email)
                            .textContentType(.emailAddress)
                            .keyboardType(.emailAddress)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                        Picker("Role", selection: $role) {
                            ForEach([Role.editor, .commenter, .viewer], id: \.self) { r in Text(r.label).tag(r) }
                        }
                        Button("Send Invitation", systemImage: "paperplane") { invite() }
                            .disabled(busy || !email.contains("@"))
                    } header: {
                        Text("Invite")
                    } footer: {
                        Text(role.summary + " They join when they accept in Scape; someone without an account can sign up with this email.")
                    }
                }
            }
            .navigationTitle("People")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done", systemImage: "checkmark") { dismiss() } } }
        }
    }

    private func invite() {
        struct Body: Encodable, Sendable { var projectId: String; var email: String; var role: String }
        busy = true
        let body = Body(projectId: projectID, email: email.trimmingCharacters(in: .whitespaces), role: role.rawValue)
        app.attempt {
            defer { busy = false }
            let r: MemberEnvelope = try await app.api.post("/api/members", body)
            var batch = RecordBatch()
            batch.members = [r.member]
            app.library.apply(batch)
            app.show(r.registered == false ? "Invited \(body.email). They'll see it once they create an account." : "Invited \(body.email)", tone: .success, systemImage: "paperplane")
            email = ""
        }
    }

    private func changeRole(_ m: Member, _ r: Role) {
        struct Body: Encodable, Sendable { var role: String }
        app.attempt {
            let res: MemberEnvelope = try await app.api.patch("/api/members/\(m.id)", Body(role: r.rawValue))
            var batch = RecordBatch()
            batch.members = [res.member]
            app.library.apply(batch)
        }
    }

    private func remove(_ m: Member) {
        app.attempt {
            try await app.api.perform("DELETE", "/api/members/\(m.id)")
            await app.removeLocally(.members, ids: [m.id])
        }
    }
}
