import ScapeKit
import SwiftUI

/// Connect to a Scape server, then sign in or create an account.
struct OnboardingView: View {
    @Environment(AppModel.self) private var app
    @State private var step: Step = .server
    @State private var server = ""
    @State private var name = ""
    @State private var email = ""
    @State private var password = ""
    @State private var invite = ""
    @State private var creating = false
    @State private var busy = false
    @State private var error: String?
    @FocusState private var focus: Field?

    enum Step { case server, account }
    enum Field { case server, name, email, password, invite }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    VStack(alignment: .leading, spacing: ScapeSpace.s4) {
                        ScapeMark(size: 48)
                        Text(step == .server ? "Your music, on your server." : creating ? "Create your account" : "Sign in")
                            .font(.largeTitle.weight(.bold))
                            .fixedSize(horizontal: false, vertical: true)
                        Text(step == .server
                             ? "Scape keeps every version of your unreleased music on a server you run. Enter its address to connect."
                             : "On \(app.serverURL?.host() ?? "your server").")
                            .foregroundStyle(ScapeColor.onSurface2)
                    }
                    .padding(.vertical, ScapeSpace.s4)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())
                }

                switch step {
                case .server:
                    Section {
                        TextField("music.example.com", text: $server)
                            .textContentType(.URL)
                            .keyboardType(.URL)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .focused($focus, equals: .server)
                            .submitLabel(.continue)
                            .onSubmit(connect)
                    } header: {
                        Text("Server address")
                    } footer: {
                        Text("Self-hosting guide: run `make up` on any machine, or the Docker image.")
                    }
                case .account:
                    Section {
                        if creating {
                            TextField("Name", text: $name)
                                .textContentType(.name)
                                .focused($focus, equals: .name)
                                .submitLabel(.next)
                                .onSubmit { focus = .email }
                        }
                        TextField("Email", text: $email)
                            .textContentType(.username)
                            .keyboardType(.emailAddress)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .focused($focus, equals: .email)
                            .submitLabel(.next)
                            .onSubmit { focus = .password }
                        SecureField(creating ? "Password (10 or more characters)" : "Password", text: $password)
                            .textContentType(creating ? .newPassword : .password)
                            .focused($focus, equals: .password)
                            .submitLabel(.go)
                            .onSubmit(submit)
                        if creating, app.serverInfo?.registration == "invite" {
                            TextField("Invite code", text: $invite)
                                .textInputAutocapitalization(.never)
                                .autocorrectionDisabled()
                                .focused($focus, equals: .invite)
                        }
                    } footer: {
                        if app.serverInfo?.registration != "closed" || app.serverInfo?.needsSetup == true {
                            Button(creating ? "I already have an account" : "Create an account") {
                                withAnimation { creating.toggle(); error = nil }
                            }
                            .font(.footnote.weight(.semibold))
                            .padding(.top, ScapeSpace.s2)
                        }
                    }
                }

                if let error {
                    Section {
                        Label(error, systemImage: "exclamationmark.triangle.fill")
                            .foregroundStyle(ScapeColor.error)
                    }
                }
            }
            .scrollDismissesKeyboard(.interactively)
            .safeAreaInset(edge: .bottom) {
                Button(action: step == .server ? connect : submit) {
                    Group {
                        if busy { ProgressView() } else {
                            Text(step == .server ? "Continue" : creating ? "Create Account" : "Sign In")
                        }
                    }
                    .frame(maxWidth: .infinity)
                }
                .buttonStyle(.glassProminent)
                .controlSize(.large)
                .disabled(busy || !canSubmit)
                .padding(.horizontal, ScapeSpace.s5)
                .padding(.bottom, ScapeSpace.s3)
            }
            .toolbar {
                if step == .account {
                    ToolbarItem(placement: .topBarLeading) {
                        Button("Server", systemImage: "chevron.backward") { withAnimation { step = .server; error = nil } }
                    }
                }
            }
            .onAppear {
                if let url = app.serverURL { server = url.absoluteString }
                focus = .server
            }
            .frame(maxWidth: 640)
            .frame(maxWidth: .infinity)
        }
    }

    private var canSubmit: Bool {
        switch step {
        case .server: !server.trimmingCharacters(in: .whitespaces).isEmpty
        case .account: !email.isEmpty && password.count >= (creating ? 10 : 1) && (!creating || !name.isEmpty)
        }
    }

    private func connect() {
        guard canSubmit else { return }
        busy = true
        error = nil
        Task {
            defer { busy = false }
            do {
                let info = try await app.connect(to: server)
                creating = info.needsSetup
                withAnimation { step = .account }
                focus = creating ? .name : .email
            } catch {
                self.error = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
            }
        }
    }

    private func submit() {
        guard canSubmit else { return }
        busy = true
        error = nil
        Task {
            defer { busy = false }
            do {
                if creating {
                    try await app.register(name: name, email: email, password: password, inviteCode: invite.isEmpty ? nil : invite)
                } else {
                    try await app.signIn(email: email, password: password)
                }
            } catch {
                self.error = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
            }
        }
    }
}
