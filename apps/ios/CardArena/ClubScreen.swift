import SwiftUI

struct ClubScreen: View {
  @EnvironmentObject var arena: Arena
  @State private var club: Club?
  @State private var group = ""
  @State private var game = ""
  @State private var name = ""
  @State private var code = ""
  @State private var busy = false
  @State private var error = ""
  @State private var refresh = 0

  private func save(_ action: String) {
    busy = true
    Task {
      defer { busy = false }
      do {
        try await arena.updateClub(["action": action, "title": name, "code": code, "group": group])
        code = ""
        name = ""
        group = ""
        refresh += 1
      } catch { self.error = error.localizedDescription }
    }
  }
  var body: some View {
    List {
      Section("Leaderboard") {
        Picker("Group", selection: $group) {
          Text("Friends & me").tag("")
          ForEach(club?.groups ?? []) { g in Text(g.title).tag(g.id) }
        }
        Picker("Game", selection: $game) {
          Text("All games").tag("")
          ForEach(Game.allCases) { g in Text(g.name).tag(g.rawValue) }
        }
        if let selected = club?.groups.first(where: { $0.id == group }) {
          if let invite = selected.code {
            Text(invite).monospaced().textSelection(.enabled)
            ShareLink("Share invite code", item: invite)
          } else {
            Button("Leave group", role: .destructive) { save("leave") }
          }
        }
        if club == nil && error.isEmpty { ProgressView() }
        ForEach(club?.standings ?? []) { s in
          LabeledContent(s.name + (s.mine ? " (you)" : "")) {
            Text(String(s.wins) + " wins / " + String(s.played) + " games")
          }
        }
        Text("Wins in completed games across tables. Tutorials are excluded.").font(.footnote)
      }
      if !error.isEmpty { Text(error).foregroundStyle(.red) }
      Section("Private groups") {
        TextField("Group name", text: $name)
        Button("Create group") { save("create") }.disabled(name.isEmpty || name.count > 48)
        Text("Select your group above to share the invite code.").font(.footnote)
        TextField("Invite code", text: $code).textInputAutocapitalization(.never)
          .autocorrectionDisabled()
        Button("Join group") { save("join") }.disabled(code.isEmpty)
      }
      Section("Tutorial progress") {
        ForEach(club?.progress ?? [], id: \.game) { p in
          LabeledContent(
            p.game.name, value: String(p.correct) + " of " + String(p.attempts) + " correct")
        }
        if club?.progress.isEmpty == true { Text("Choose Tutorial, then tap Coach and Test me.") }
      }
    }.navigationTitle("Groups & stats").disabled(busy)
      .task(id: group + "/" + game + "/" + String(refresh)) {
        error = ""
        do {
          let fresh = try await arena.standings(group: group, game: game)
          if !Task.isCancelled { club = fresh }
        } catch { if !Task.isCancelled { self.error = error.localizedDescription } }
      }
  }
}

struct DeskTools: View {
  @EnvironmentObject var arena: Arena
  let game: Match
  @Binding var panel: Panel?
  var body: some View {
    if let g = game.guide {
      VStack(spacing: 0) {
        if game.config?.tutorial == true {
          if game.is45 {
            Text(g.tip).font(.subheadline.weight(.medium)).foregroundStyle(Color.honey)
              .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
              .padding(.horizontal, 12).padding(.vertical, 6)
              .frame(maxWidth: .infinity).accessibilityIdentifier("auctionLesson")
          } else {
            Button { panel = .coach } label: {
              Text(g.tip).font(.subheadline.bold()).lineLimit(1).foregroundStyle(Color.honey)
                .padding(.horizontal).frame(maxWidth: .infinity, minHeight: 32)
            }
          }
        }
        HStack(spacing: 10) {
          Button("Rules") { panel = .rules }
          if !g.ranks.isEmpty {
            Button(g.trump.isEmpty ? "Card ranks" : "Trump & ranks") { panel = .ranks }
          }
          if game.config?.tutorial == true {
            Button("Coach") { panel = .coach }
          }
          if !game.over && game.pausedBy == nil {
            Button("Ⅱ Pause") { arena.move("game:pause", ["paused": true], lock: false) }
              .disabled(!arena.connected)
          }
        }.font(.subheadline.bold()).lineLimit(1).minimumScaleFactor(0.78)
          .buttonStyle(.bordered).frame(minHeight: 44)
      }.frame(maxWidth: .infinity).tint(.white).background(Color.pine)
    }
  }
}
struct StudyScreen: View {
  @EnvironmentObject var arena: Arena
  @Environment(\.dismiss) var dismiss
  let ranks: Bool
  @State private var question = ""
  @State private var cards: [String] = []
  @State private var test = false
  @State private var feedback = ""
  @State private var saved = ""

  private func submit(_ i: Int, _ quiz: TutorialGuide.Quiz, _ game: Game) {
    guard feedback.isEmpty else { return }
    let correct = i == quiz.answer
    let answer = quiz.choices[quiz.answer]
    feedback = (correct ? "Correct. " : "The correct answer is “" + answer + (answer.hasSuffix(".") ? "” " : "”. ")) + quiz.why
    guard arena.signedIn else {
      saved = "Create an account to track future quizzes."
      return
    }
    Task {
      do {
        try await arena.updateClub(["action": "lesson", "game": game.rawValue, "correct": correct])
        saved = "Saved to your profile."
      } catch { saved = "Progress couldn’t sync." }
    }
  }
  private func ask() {
    let q = question.isEmpty ? "Compare my choices" : question
    arena.coachLog.append("You · " + ([q] + cards).joined(separator: " · "))
    arena.move("game:ask", ["question": q, "cards": cards], lock: false)
    cards.removeAll()
    question = ""
  }
  var body: some View {
    NavigationStack {
      if let match = arena.match, let g = match.guide {
        List {
          if ranks, match.is45, let chart = g.auctionRanks {
            AuctionRanks(ranks: chart, trump: match.trumpSuit)
              .listRowInsets(EdgeInsets(top: 8, leading: 10, bottom: 8, trailing: 10))
          } else if ranks {
            if match.is45 { Text("The ace of hearts is always the third strongest trump.") }
            if !g.trump.isEmpty {
              Section("Trump · strongest first") {
                ForEach(g.trump.indices, id: \.self) { i in
                  LabeledContent(String(i + 1), value: g.trump[i]).font(.headline)
                }
              }
            }
            Section(match.gameType == .rummy ? "Melds & values" : "Plain suits · strongest first") {
              ForEach(g.ranks, id: \.self) { row in Text(row) }
            }
          } else {
            Section(match.is45 ? "What to do now" : "At this table") {
              Text(g.tip)
              DisclosureGroup("Strategy and rules") {
                ForEach(g.rules, id: \.self) { text in Text(text) }
              }
            }
            Section {
              Button(test ? "Hide quiz" : "Test me") { test.toggle() }
              if test {
                Text(g.quiz.question).bold()
                ForEach(g.quiz.choices.indices, id: \.self) { i in
                  Button(g.quiz.choices[i]) { submit(i, g.quiz, match.gameType) }.disabled(
                    !feedback.isEmpty)
                }
                if !feedback.isEmpty {
                  Text(feedback)
                  Text(saved).font(.footnote)
                }
              }
            }
            chat(g)
          }
        }.navigationTitle(ranks ? "Card rankings" : "Coach")
          .navigationBarTitleDisplayMode(.inline)
          .toolbar { Button("Done") { dismiss() } }
          .onChange(of: match.actionKey) { _, _ in cards.removeAll() }
          .onChange(of: g.quiz.question + String(match.trickNumber) + String(match.roundNumber)) {
            _, _ in
            feedback = ""
            saved = ""
          }
      }
    }
  }
  @ViewBuilder private func chat(_ g: TutorialGuide) -> some View {
    Section("Ask the coach") {
      if !g.moves.isEmpty {
        Text("Select up to two choices to compare.").font(.footnote)
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 54))]) {
          ForEach(g.moves, id: \.label) { move in
            Button(move.label) {
              if cards.contains(move.label) {
                cards.removeAll { $0 == move.label }
              } else {
                cards = Array(cards.suffix(1)) + [move.label]
              }
            }.buttonStyle(.borderedProminent)
              .tint(cards.contains(move.label) ? Color.orange : Color.felt)
          }
        }
      }
      ForEach(arena.coachLog.indices, id: \.self) { i in Text(arena.coachLog[i]) }
      TextField("Why make this move?", text: $question, axis: .vertical)
      Button("Ask") { ask() }
        .disabled(
          !arena.connected || question.utf16.count > 450 || (question.isEmpty && cards.isEmpty))
    }
  }
}
