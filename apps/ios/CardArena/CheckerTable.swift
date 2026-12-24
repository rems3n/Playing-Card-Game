import SwiftUI

struct CheckerSections: View {
  var body: some View {
        Section("Race to point 1") {
          Text("Each player rolls one die. Ties reroll. The higher roll starts and uses both dice. You move from 24 toward 1.")
          Text("Tap a highlighted stack, then a destination. Each die moves one checker. Doubles give four moves. Use as many dice as possible. If only one works, use the higher one when you can.")
        }
        Section("The bar") {
          Text("Two opposing checkers block a point. Land on a lone opponent to send it to the bar. Re-enter from the bar first. A 1 enters on 24, a 6 on 19.")
        }
        Section("Bear off") {
          Text("Bring all 15 to points 1–6. Tap a stack and choose Bear off with an exact roll. A larger die can remove your farthest checker.")
          Text("First to take all 15 off wins 1 point. If your opponent has none off, win 2 for a gammon, or 3 if they still have a checker in your home or on the bar.")
        }
  }
}

struct CheckerTable: View {
  @EnvironmentObject var arena: Arena
  let game: Match
  let board: CheckerBoard
  let wide: Bool
  @Binding var choice: Int?
  private var seat: Int { game.mySeat }
  private var from: Int? { board.bar[seat] > 0 ? 25 : choice }
  private var destinations: [CheckerMove] { board.moves.filter { $0.from == from } }
  private func send(_ kind: String, _ move: CheckerMove? = nil) {
    var action: [String: Any] = ["kind": kind, "revision": board.revision]
    if let move { action["move"] = ["from": move.from, "to": move.to, "die": move.die] }
    arena.move("game:board", ["action": action])
  }
  var body: some View {
    let layout = wide ? AnyLayout(HStackLayout(spacing: 8)) : AnyLayout(VStackLayout(spacing: 6))
    layout {
      VStack(spacing: 3) {
        player(1-seat)
        GeometryReader { geo in
          let width = geo.size.width / 13
          let height = geo.size.height * 0.48
          HStack(spacing: 0) {
            group(0, width, height)
            VStack {
              Text(String(board.bar[1-seat]))
              Spacer()
              Text(String(board.bar[seat]))
            }.font(.caption.bold()).padding(.vertical, 12).frame(width: width)
              .background(Color.brown.opacity(0.7)).accessibilityLabel("Bar, \(board.bar[seat]) of yours")
            group(6, width, height)
          }
        }.background(Color.pine).overlay(Rectangle().stroke(Color.brown, lineWidth: 3))
        player(seat)
      }
      controls.frame(width: wide ? 164 : nil)
    }.onChange(of: board.revision) { _, _ in choice = nil }
      .disabled(!arena.connected || arena.sending)
  }
  func player(_ i: Int) -> some View {
    HStack {
      Circle().fill(i == 0 ? Color.white : Color.black).frame(width: 14, height: 14)
        .overlay(Circle().stroke(.gray))
      Text(game.name(i)).bold().lineLimit(1)
      Spacer()
      Text("\(board.off[i])/15 off")
    }.font(.caption).foregroundStyle(i == game.currentPlayerSeat ? Color.honey : Color.white)
  }
  func group(_ start: Int, _ width: CGFloat, _ height: CGFloat) -> some View {
    HStack(spacing: 0) {
      ForEach(start..<(start+6), id: \.self) { i in
        VStack(spacing: 0) {
          point(13+i, width, height)
          Spacer(minLength: 0)
          point(12-i, width, height)
        }
      }
    }
  }
  func point(_ n: Int, _ w: CGFloat, _ h: CGFloat) -> some View {
    let p = seat == 0 ? n : 25-n
    let v = board.points[p]
    let move = destinations.first { $0.to == p }
    let source = board.moves.contains { $0.from == p }
    let top = n > 12
    let size = max(2, min(w-2, (h-15)/5))
    return Button {
      if let move { send("move", move) } else { choice = choice == p ? nil : p }
    } label: {
      ZStack {
        Path { path in
          let edge: CGFloat = top ? 13 : h-13
          path.move(to: CGPoint(x: 1, y: edge))
          path.addLine(to: CGPoint(x: w-1, y: edge))
          path.addLine(to: CGPoint(x: w/2, y: top ? h : 0))
          path.closeSubpath()
        }.fill(n.isMultiple(of: 2) ? Color.orange.opacity(0.72) : Color(red: 0.91, green: 0.79, blue: 0.59))
        Text(String(n)).font(.system(size: 10, weight: .bold)).position(x: w/2, y: top ? 6 : h-6)
        ForEach(0..<min(5, abs(v)), id: \.self) { j in
          let y = 14 + (CGFloat(j)+0.5)*size
          Circle().fill(v > 0 ? Color.white : Color.black)
            .overlay(Circle().stroke(Color.gray, lineWidth: 1))
            .overlay {
              if j == 4 && abs(v) > 5 {
                Text(String(abs(v))).font(.caption2.bold()).foregroundStyle(v > 0 ? Color.black : Color.white)
              }
            }.frame(width: size, height: size).position(x: w/2, y: top ? y : h-y)
        }
        if let move {
          Text(String(move.die)).font(.caption.bold()).foregroundStyle(Color.black)
            .frame(width: 20, height: 20).background(Color.honey, in: Circle())
        }
      }.frame(width: w, height: h).contentShape(Rectangle())
        .overlay(Rectangle().strokeBorder(Color.honey, lineWidth: move != nil || from == p ? 3 : source ? 1 : 0))
    }.buttonStyle(.plain).disabled(!source && move == nil)
      .accessibilityLabel("Point \(n), \(abs(v)) checkers")
  }
  var prompt: String {
    if !game.mine { return game.name(game.currentPlayerSeat) + "’s turn" }
    if board.roll.isEmpty { return "Your turn" }
    if board.moves.isEmpty { return board.remaining.isEmpty ? "Moves complete" : "No moves left" }
    if board.bar[seat] > 0 { return "Enter from the bar" }
    return from == nil ? "Choose a checker" : "Choose a destination"
  }
  var controls: some View {
    VStack(spacing: 4) {
      Text(prompt).font(.subheadline.bold()).foregroundStyle(Color.honey)
      Text(board.last).font(.caption).lineLimit(1).minimumScaleFactor(0.7)
      HStack(spacing: 4) {
        ForEach(board.remaining.indices, id: \.self) { i in
          Image(systemName: "die.face.\(board.remaining[i]).fill").font(.title2)
        }
      }
      if game.mine {
        HStack(spacing: 5) {
          if board.canUndo { Button("Undo") { send("undo") } }
          if board.roll.isEmpty { Button("Roll dice") { send("roll") } }
          else if let out = destinations.first(where: { $0.to == 0 }) {
            Button("Bear off") { send("move", out) }
          } else if board.moves.isEmpty {
            Button(board.canUndo ? "End turn" : "Pass") { send("end") }
          }
        }.buttonStyle(.borderedProminent).tint(Color.honey).foregroundStyle(Color.pine)
          .font(.subheadline.bold()).frame(minHeight: 40)
      }
    }
  }
}
