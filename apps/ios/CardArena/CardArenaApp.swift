import SwiftUI
@main
struct CardArenaApp: App {
    var body: some Scene {
        WindowGroup {
            NavigationStack {
                List(Game.allCases) { game in Text(game.name) }.navigationTitle("CardArena")
            }
        }
    }
}
