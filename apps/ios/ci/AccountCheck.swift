import Foundation

@main struct AccountCheck {
  static func main() async {
    do {
      let client = Service(web: "http://127.0.0.1:3000", server: "http://127.0.0.1:3001")
      let guest = try await client.guest("Swift tester", old: nil)
      let same = try await client.guest("Swift again", old: guest)
      precondition(guest.participantId == same.participantId)
      print("Guest start & resume OK")
      let name = "ios" + UUID().uuidString.lowercased().prefix(8)
      let password = "&+ /%?" + UUID().uuidString
      let backup = UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased()
      let (user, cookies) = try await client.login([
        "mode": "create", "username": name, "displayName": "Tester", "password": password,
        "newCode": backup,
      ])
      let refreshed = try await client.refresh(cookies)
      precondition(user.userId != nil && user.userId == refreshed.userId)
      print("Account create & refresh OK")
      let (again, _) = try await client.login([
        "mode": "login", "username": name, "password": password,
      ])
      precondition(again.userId == user.userId)
      let (other, _) = try await client.login([
        "mode": "create", "username": name + "b", "displayName": "Friend", "password": password,
        "newCode": UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased(),
      ])
      let profile = try await client.api(
        AccountInfo.self, "/api/users/me", token: again.token, method: "PATCH",
        body: ["displayName": "Updated tester"])
      precondition(profile.profile.displayName == "Updated tester")
      _ = try await client.api(
        Confirmed.self, "/api/friends/request", token: again.token, method: "POST",
        body: ["targetUsername": name + "b"])
      let list = try await client.api(Friends.self, "/api/friends", token: other.token)
      _ = try await client.api(
        Confirmed.self, "/api/friends/respond", token: other.token, method: "POST",
        body: ["friendshipId": list.requests[0].id, "accept": true])
      let mine = try await client.api(Friends.self, "/api/friends", token: again.token)
      precondition(mine.friends[0].id == other.userId)
      _ = try await client.api(History.self, "/api/games/history", token: again.token)
      print("Sign-in, profile edit, friends, history OK")
      let (reset, _) = try await client.login([
        "mode": "recover", "username": name, "recoveryCode": backup,
        "newCode": UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased(),
        "password": password + "2",
      ])
      precondition(reset.userId == user.userId)
      print("Recovery OK")
    } catch {
      print("FAILED", error)
      exit(1)
    }
  }
}
