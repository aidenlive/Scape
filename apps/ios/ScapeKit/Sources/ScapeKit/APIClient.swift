import Foundation

public enum APIError: Error, Sendable, LocalizedError {
    /// No connection, timeout or DNS failure: the caller should treat it as offline.
    case offline(String)
    case http(status: Int, code: String, message: String)
    case decoding(String)
    case invalidServer

    public var isOffline: Bool { if case .offline = self { true } else { false } }
    public var status: Int? { if case .http(let s, _, _) = self { s } else { nil } }
    public var code: String? { if case .http(_, let c, _) = self { c } else { nil } }

    public var errorDescription: String? {
        switch self {
        case .offline: "You're offline. Changes are saved on this device and sync when you reconnect."
        case .http(_, _, let message): message
        case .decoding: "The server sent something this version of Scape doesn't understand."
        case .invalidServer: "That isn't a Scape server address."
        }
    }
}

/// Talks to one Scape server. Bearer-token auth, JSON in and out.
public actor APIClient {
    public static let clientName = "scape-ios/1.0"

    public private(set) var baseURL: URL?
    public private(set) var token: String?
    private let session: URLSession
    private let keychain: Keychain
    private let defaults: UserDefaults

    private static let serverKey = "scape.server"
    private static let tokenAccount = "session-token"

    public init(keychain: Keychain = Keychain(), defaults: UserDefaults = .standard) {
        self.keychain = keychain
        self.defaults = defaults
        let cfg = URLSessionConfiguration.default
        cfg.waitsForConnectivity = false
        cfg.timeoutIntervalForRequest = 30
        cfg.httpAdditionalHeaders = ["x-scape-client": Self.clientName]
        session = URLSession(configuration: cfg)
        baseURL = defaults.string(forKey: Self.serverKey).flatMap(URL.init(string:))
        token = keychain.string(for: Self.tokenAccount)
    }

    // MARK: Configuration

    public var isSignedIn: Bool { baseURL != nil && token != nil }

    /// Normalises "music.example.com" to "https://music.example.com".
    public static func normalizeServer(_ text: String) -> URL? {
        var t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        while t.hasSuffix("/") { t.removeLast() }
        guard !t.isEmpty else { return nil }
        if !t.contains("://") {
            let local = t.hasPrefix("localhost") || t.hasPrefix("127.") || t.hasPrefix("192.168.") || t.hasPrefix("10.") || t.hasSuffix(".local") || t.contains(".local:")
            t = (local ? "http://" : "https://") + t
        }
        guard let url = URL(string: t), url.host() != nil, ["http", "https"].contains(url.scheme ?? "") else { return nil }
        return url
    }

    public func setServer(_ url: URL?) {
        baseURL = url
        defaults.set(url?.absoluteString, forKey: Self.serverKey)
    }

    public func setToken(_ token: String?) {
        self.token = token
        keychain.set(token, for: Self.tokenAccount)
    }

    /// Absolute URL for a server path ("/api/stream/…?t=…"), or the URL itself if absolute.
    public func absolute(_ path: String) throws -> URL {
        if let u = URL(string: path), u.scheme != nil { return u }
        guard let base = baseURL, let u = URL(string: path, relativeTo: base) else { throw APIError.invalidServer }
        return u.absoluteURL
    }

    /// An authenticated request for a path, for downloads the caller drives itself.
    public func authorizedRequest(_ path: String, method: String = "GET") throws -> URLRequest {
        var req = URLRequest(url: try absolute(path))
        req.httpMethod = method
        if let token { req.setValue("Bearer \(token)", forHTTPHeaderField: "authorization") }
        req.setValue(Self.clientName, forHTTPHeaderField: "x-scape-client")
        return req
    }

    // MARK: Requests

    public func get<T: Decodable & Sendable>(_ path: String, query: [String: String] = [:], as: T.Type = T.self, extraHeaders: [String: String] = [:]) async throws -> T {
        try await send("GET", path, query: query, body: Optional<JSONValue>.none, extraHeaders: extraHeaders)
    }

    public func post<T: Decodable & Sendable, B: Encodable & Sendable>(_ path: String, _ body: B, as: T.Type = T.self, extraHeaders: [String: String] = [:]) async throws -> T {
        try await send("POST", path, body: body, extraHeaders: extraHeaders)
    }

    public func patch<T: Decodable & Sendable, B: Encodable & Sendable>(_ path: String, _ body: B, as: T.Type = T.self) async throws -> T {
        try await send("PATCH", path, body: body)
    }

    public func put<T: Decodable & Sendable, B: Encodable & Sendable>(_ path: String, _ body: B, as: T.Type = T.self) async throws -> T {
        try await send("PUT", path, body: body)
    }

    /// For endpoints that answer `{ ok: true }` or nothing useful.
    public func perform<B: Encodable & Sendable>(_ method: String, _ path: String, _ body: B, extraHeaders: [String: String] = [:]) async throws {
        let _: JSONValue = try await send(method, path, body: body, extraHeaders: extraHeaders)
    }

    public func perform(_ method: String, _ path: String, extraHeaders: [String: String] = [:]) async throws {
        let _: JSONValue = try await send(method, path, body: Optional<JSONValue>.none, extraHeaders: extraHeaders)
    }

    public func send<T: Decodable & Sendable, B: Encodable & Sendable>(_ method: String, _ path: String, query: [String: String] = [:], body: B?, extraHeaders: [String: String] = [:]) async throws -> T {
        var req = try authorizedRequest(path, method: method)
        if !query.isEmpty, var comps = URLComponents(url: req.url!, resolvingAgainstBaseURL: true) {
            comps.queryItems = (comps.queryItems ?? []) + query.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) }
            req.url = comps.url
        }
        for (k, v) in extraHeaders { req.setValue(v, forHTTPHeaderField: k) }
        if let body {
            req.httpBody = try JSONCoding.encoder.encode(body)
            req.setValue("application/json", forHTTPHeaderField: "content-type")
        }
        return try await run(req)
    }

    /// Sends raw bytes (image upload, upload part).
    public func sendData<T: Decodable & Sendable>(_ method: String, _ path: String, data: Data, contentType: String, as: T.Type = T.self) async throws -> T {
        var req = try authorizedRequest(path, method: method)
        req.setValue(contentType, forHTTPHeaderField: "content-type")
        req.timeoutInterval = 300
        do {
            let (d, r) = try await session.upload(for: req, from: data)
            return try decode(d, r)
        } catch let e as URLError {
            throw APIError.offline(e.localizedDescription)
        }
    }

    private func run<T: Decodable>(_ req: URLRequest) async throws -> T {
        do {
            let (data, response) = try await session.data(for: req)
            return try decode(data, response)
        } catch let e as URLError {
            throw APIError.offline(e.localizedDescription)
        }
    }

    private func decode<T: Decodable>(_ data: Data, _ response: URLResponse) throws -> T {
        guard let http = response as? HTTPURLResponse else { throw APIError.invalidServer }
        guard (200..<300).contains(http.statusCode) else {
            if let body = try? JSONCoding.decoder.decode(APIErrorBody.self, from: data) {
                throw APIError.http(status: http.statusCode, code: body.error, message: body.message)
            }
            throw APIError.http(status: http.statusCode, code: "http_\(http.statusCode)", message: HTTPURLResponse.localizedString(forStatusCode: http.statusCode).capitalized)
        }
        if T.self == JSONValue.self && data.isEmpty { return JSONValue.null as! T }
        do {
            return try JSONCoding.decoder.decode(T.self, from: data)
        } catch {
            throw APIError.decoding(String(describing: error))
        }
    }

    // MARK: Server-sent events

    /// The request for the server-sent event stream; the caller reads it with
    /// `URLSession.bytes(for:)` so the byte stream never crosses an actor boundary.
    public func eventsRequest() throws -> URLRequest {
        var req = try authorizedRequest("/api/events")
        req.timeoutInterval = 60 * 60 * 24
        req.setValue("text/event-stream", forHTTPHeaderField: "accept")
        return req
    }

    // MARK: Uploads

    /// Size of each upload part: a multiple of 256 KiB, as the server requires.
    public static let partSize = 8 * 1024 * 1024

    /// Uploads a file in resumable parts. `resumeID` continues an earlier upload.
    public func upload(
        file: URL, filename: String, mime: String, kind: String = "audio",
        hints: (audio: AudioInfo?, peaks: [Double]?) = (nil, nil),
        resumeID: String? = nil,
        onSession: @Sendable (String) async -> Void = { _ in },
        onProgress: @Sendable (Int64, Int64) async -> Void = { _, _ in }
    ) async throws -> UploadResponse {
        let size = Int64((try FileManager.default.attributesOfItem(atPath: file.path)[.size] as? NSNumber)?.int64Value ?? 0)
        var uploadID = resumeID
        var received: Int64 = 0
        if let id = uploadID {
            do {
                let s: UploadSession = try await get("/api/uploads/\(id)")
                received = Int64(s.received)
            } catch let e as APIError where e.status == 404 {
                uploadID = nil
            }
        }
        if uploadID == nil {
            struct Create: Encodable, Sendable { var filename: String; var size: Int64; var mime: String; var kind: String }
            let s: UploadSession = try await post("/api/uploads", Create(filename: filename, size: size, mime: mime, kind: kind))
            uploadID = s.uploadId
            await onSession(s.uploadId)
        }
        guard let id = uploadID else { throw APIError.invalidServer }
        let handle = try FileHandle(forReadingFrom: file)
        defer { try? handle.close() }
        var attempt = 0
        while received < size {
            try Task.checkCancellation()
            try handle.seek(toOffset: UInt64(received))
            let part = try handle.read(upToCount: Self.partSize) ?? Data()
            do {
                struct Progress: Decodable, Sendable { var received: Int64 }
                let r: Progress = try await sendData("PUT", "/api/uploads/\(id)?offset=\(received)", data: part, contentType: "application/octet-stream")
                received = r.received
                attempt = 0
                await onProgress(received, size)
            } catch let e as APIError {
                if case .http(409, "offset_mismatch", let msg) = e { received = Int64(msg) ?? 0; continue }
                if let s = e.status, s < 500, s != 408, s != 429 { throw e }
                attempt += 1
                if attempt > 8 { throw e }
                try await Task.sleep(for: .milliseconds(min(30_000, 500 * (1 << attempt))))
                if let s: UploadSession = try? await get("/api/uploads/\(id)") { received = Int64(s.received) }
            }
        }
        struct Complete: Encodable, Sendable { var audio: AudioInfo?; var peaks: [Double]? }
        return try await post("/api/uploads/\(id)/complete", Complete(audio: hints.audio, peaks: hints.peaks))
    }

    /// One-shot upload for images (artwork, avatars).
    public func uploadImage(_ data: Data, filename: String, mime: String) async throws -> UploadResponse {
        let name = filename.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? "image.jpg"
        return try await sendData("POST", "/api/blobs?filename=\(name)&kind=image", data: data, contentType: mime)
    }
}
