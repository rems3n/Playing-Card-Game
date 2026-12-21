import Foundation

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

struct Problem: LocalizedError {
  let message: String
  init(_ message: String) { self.message = message }
  var errorDescription: String? { message }
}

enum Site {
  static let web = "https://cardarena-web-production.up.railway.app"
  static let server = "https://cardarena-api-production.up.railway.app"
  static func code(_ raw: String) -> String? {
    var value = raw.lowercased().trimmingCharacters(in: .whitespacesAndNewlines)
    if let url = URL(string: value), url.scheme != nil {
      guard
        (url.scheme == "https" && url.host == URL(string: web)?.host
          && url.path.hasPrefix("/room/")) || (url.scheme == "cardarena" && url.host == "room")
      else { return nil }
      value = url.lastPathComponent
    }
    let code = value.replacingOccurrences(of: "-", with: "").replacingOccurrences(of: " ", with: "")
    return code.range(of: "^[a-z0-9]{8}$", options: .regularExpression) != nil ? code : nil
  }
}

struct History: Decodable { let games: [ResultRow] }
struct AccountInfo: Decodable { let profile: Profile }
struct Imported: Decodable { let count: Int }
struct Confirmed: Decodable { let success: Bool }
struct CallConfig: Decodable { let enabled: Bool }
struct Ticket: Decodable { let url: String, token: String }
struct ServerFailure: Decodable { let error: String? }
struct WebCookie: Codable { let name: String, value: String }

/// All authentication secrets stay on the server or in the app's Keychain.
/// The web credentials flow uses an isolated, short-lived cookie jar.
struct Service {
  let web: String, server: String
  init(web: String = Site.web, server: String = Site.server) {
    self.web = web
    self.server = server
  }
  private func request<T: Decodable>(
    _ type: T.Type, _ url: String, method: String = "GET", content: Data? = nil,
    headers: [String: String] = [:], session: URLSession = .shared,
    receive: (([WebCookie]) -> Void)? = nil
  ) async throws -> T {
    guard let dest = URL(string: url) else { throw Problem("Invalid address.") }
    var req = URLRequest(url: dest, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
    req.httpMethod = method
    req.httpBody = content
    if headers["Cookie"] != nil { req.httpShouldHandleCookies = false }
    for (key, value) in headers { req.setValue(value, forHTTPHeaderField: key) }
    let (data, response) = try await session.data(for: req)
    guard let http = response as? HTTPURLResponse, (200...299).contains(http.statusCode) else {
      let failure = try? JSONDecoder().decode(ServerFailure.self, from: data)
      throw Problem(failure?.error ?? "Couldn’t reach Gusty’s Cards. Try again.")
    }
    if let receive {
      let responseCookies = http.value(forHTTPHeaderField: "Set-Cookie") ?? ""
      let parsed = HTTPCookie.cookies(
        withResponseHeaderFields: ["Set-Cookie": responseCookies], for: dest)
      let stored = session.configuration.httpCookieStorage?.cookies(for: dest) ?? []
      receive(
        (parsed + stored.filter { item in !parsed.contains { $0.name == item.name } }).map {
          WebCookie(name: $0.name, value: $0.value)
        })
    }
    return try JSONDecoder().decode(type, from: data)
  }
  func api<T: Decodable>(
    _ type: T.Type, _ path: String, token: String? = nil, method: String = "GET",
    body: [String: Any]? = nil
  ) async throws -> T {
    var fields = ["Content-Type": "application/json"]
    if let token { fields["Authorization"] = "Bearer " + token }
    return try await request(
      type, server + path, method: method,
      content: try body.map { try JSONSerialization.data(withJSONObject: $0) }, headers: fields)
  }
  func guest(_ name: String, old: Session?) async throws -> Session {
    var data = ["displayName": name]
    if let old { data["token"] = old.token }
    return try await api(Session.self, "/api/auth/guest", method: "POST", body: data)
  }
  func refresh(_ cookies: [WebCookie]) async throws -> Session {
    guard !cookies.isEmpty else { throw Problem("Please sign in again.") }
    let header = cookies.map { $0.name + "=" + $0.value }.joined(separator: "; ")
    let client = URLSession(configuration: .ephemeral)
    defer { client.finishTasksAndInvalidate() }
    let session = try await request(
      Session.self, web + "/api/game-session", method: "POST", content: Data("{}".utf8),
      headers: ["Content-Type": "application/json", "Cookie": header], session: client)
    guard session.userId != nil else { throw Problem("Please sign in again.") }
    return session
  }
  func login(_ fields: [String: String]) async throws -> (Session, [WebCookie]) {
    struct CSRF: Decodable { let csrfToken: String }
    struct Callback: Decodable { let url: String }
    let client = URLSession(configuration: .ephemeral)
    defer { client.finishTasksAndInvalidate() }
    var challenge = [WebCookie]()
    let csrf = try await request(CSRF.self, web + "/api/auth/csrf", session: client) {
      challenge = $0
    }
    guard let token = challenge.first(where: { $0.name.hasSuffix("authjs.csrf-token") }) else {
      throw Problem("Unable to start sign-in. Try again.")
    }
    var cookies = [WebCookie]()
    var values = fields
    values["csrfToken"] = csrf.csrfToken
    values["callbackUrl"] = web + "/"
    let allowed = CharacterSet(
      charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~")
    let content = values.map { key, val in
      key + "=" + (val.addingPercentEncoding(withAllowedCharacters: allowed) ?? "")
    }.joined(separator: "&")
    let res = try await request(
      Callback.self, web + "/api/auth/callback/credentials", method: "POST",
      content: Data(content.utf8),
      headers: [
        "Content-Type": "application/x-www-form-urlencoded", "X-Auth-Return-Redirect": "1",
        "Cookie": token.name + "=" + token.value,
      ], session: client
    ) { cookies = $0.filter { $0.name.contains("authjs.session-token") } }
    let query = URLComponents(string: res.url)?.queryItems ?? []
    if query.contains(where: { $0.name == "error" }) {
      let code = query.first { $0.name == "code" }?.value ?? ""
      throw Problem(
        [
          "taken": "That username is taken.", "slow": "Wait a few minutes before trying again.",
          "invalid": "Check your name and password.",
        ][code] ?? "Check your username, password or recovery code.")
    }
    return (try await refresh(cookies), cookies)
  }
}
