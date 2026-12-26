import SwiftUI

struct CheckerSections: View {
  var body: some View {
    Section("Race to point 1") {
      Text(
        "Each player rolls one die. Ties reroll. The higher roll starts and uses both dice. You move from 24 toward 1."
      )
      Text(
        "Tap a highlighted stack, then a destination. Each die moves one checker. Doubles give four moves. Use as many dice as possible. If only one works, use the higher one when you can."
      )
    }
    Section("The bar") {
      Text(
        "Two opposing checkers block a point. Land on a lone opponent to send it to the bar. Re-enter from the bar first. A 1 enters on 24, a 6 on 19."
      )
    }
    Section("Bear off") {
      Text(
        "Bring all 15 to points 1–6. Tap a stack and then your highlighted tray or Bear off with an exact roll. A larger die can remove your farthest checker."
      )
      Text(
        "First to take all 15 off wins 1 point. If your opponent has none off, win 2 for a gammon, or 3 if they still have a checker in your home or on the bar."
      )
    }
  }
}

private let maple = Color(red: 0.96, green: 0.79, blue: 0.53)
private let terracotta = Color(red: 0.79, green: 0.35, blue: 0.23)
private let mintRing = Color(red: 0.40, green: 1, blue: 0.84)
private let walnut = LinearGradient(
  colors: [
    Color(red: 0.39, green: 0.18, blue: 0.1), Color(red: 0.66, green: 0.36, blue: 0.20),
    Color(red: 0.45, green: 0.21, blue: 0.12),
  ],
  startPoint: .leading, endPoint: .trailing)

// Disabled points and trays still convey the board position. Keep them
// at full contrast and reserve the colored rings for available moves.
private struct BoardButtonStyle: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    configuration.label.opacity(configuration.isPressed ? 0.82 : 1)
  }
}

private struct Piece: View {
  let seat: Int
  let size: CGFloat
  var count = 0
  var source = false
  var picked = false
  var body: some View {
    let light = seat == 0
    let rim = light ? Color.brown.opacity(0.5) : Color.white.opacity(0.34)
    let colors: [Color] =
      light
      ? [.white, Color(red: 1, green: 0.94, blue: 0.81), Color(red: 0.70, green: 0.49, blue: 0.3)]
      : [
        Color(red: 0.36, green: 0.41, blue: 0.47), Color(red: 0.11, green: 0.14, blue: 0.19),
        .black,
      ]
    ZStack {
      Circle().fill(
        RadialGradient(
          colors: colors, center: UnitPoint(x: 0.38, y: 0.25), startRadius: 0, endRadius: size * 0.8
        )
      )
      .overlay(Circle().strokeBorder(rim, lineWidth: 1))
      .shadow(color: .black.opacity(0.54), radius: 1, y: 1.6)
      Circle().strokeBorder(rim, lineWidth: max(0.75, size / 22)).padding(size * 0.14)
      if count > 0 {
        Text(String(count)).font(
          .system(size: min(18, size * 0.54), weight: .heavy, design: .rounded)
        )
        .foregroundStyle(light ? Color.pine : .white)
      }
      if source || picked {
        Circle().strokeBorder(.black.opacity(0.9), lineWidth: 3)
        Circle().strokeBorder(picked ? mintRing : Color.honey, lineWidth: 2.2)
      }
    }.frame(width: size, height: size)
  }
}

private struct OffRack: View {
  let count: Int
  let seat: Int
  let active: Bool
  var body: some View {
    HStack(spacing: 4) {
      ForEach(0..<3, id: \.self) { group in
        HStack(spacing: 1.6) {
          ForEach(0..<5, id: \.self) { i in
            let full = group * 5 + i < count
            let dark: [Color] = [.gray, Color(red: 0.14, green: 0.17, blue: 0.21), .black]
            let light: [Color] = [.white, Color.cream, maple]
            let empty: [Color] = [Color.white.opacity(0.10), Color.white.opacity(0.17)]
            RoundedRectangle(cornerRadius: 3)
              .fill(
                LinearGradient(
                  colors: full ? (seat == 0 ? light : dark) : empty, startPoint: .leading,
                  endPoint: .trailing)
              )
              .overlay(
                RoundedRectangle(cornerRadius: 3).strokeBorder(full ? .white.opacity(0.6) : .clear))
          }
        }
      }
    }.frame(height: 17).padding(4)
      .background(Color.black.opacity(0.44), in: RoundedRectangle(cornerRadius: 7))
      .overlay(
        RoundedRectangle(cornerRadius: 7).strokeBorder(
          active ? mintRing : maple.opacity(0.54), lineWidth: active ? 2 : 1)
      )
      .accessibilityHidden(true)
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
  private var removal: CheckerMove? { destinations.first { $0.to == 0 } }
  private func send(_ kind: String, _ move: CheckerMove? = nil) {
    var action: [String: Any] = ["kind": kind, "revision": board.revision]
    if let move { action["move"] = ["from": move.from, "to": move.to, "die": move.die] }
    arena.move("game:board", ["action": action])
  }
  var body: some View {
    GeometryReader { geo in
      let w = geo.size.width
      let h = geo.size.height
      if wide {
        let rail = min(212, max(164, w * 0.27))
        let short = h < 222
        HStack(spacing: 10) {
          field.frame(width: w - rail - 10, height: h)
          VStack(spacing: 2) {
            player(1 - seat, short: short)
            Spacer(minLength: 0)
            controls(compact: h < 286)
            Spacer(minLength: 0)
            player(seat, short: short)
          }.frame(width: rail, height: h)
        }
      } else {
        let height = max(150, min(w * 1.14, h - (h < 510 ? 233 : 269)))
        VStack(spacing: 4) {
          Spacer(minLength: 0)
          player(1 - seat)
          field.frame(height: height)
          player(seat)
          Spacer(minLength: 0)
          controls(compact: h < 510)
        }.frame(width: w, height: h)
      }
    }.onChange(of: board.revision) { _, _ in choice = nil }
      .disabled(!arena.connected || arena.sending)
  }
  private func pipCount(_ i: Int) -> Int {
    var total = board.bar[i] * 25
    for n in 1...24 {
      total += max(0, board.points[n] * (i == 0 ? 1 : -1)) * (i == 0 ? n : 25 - n)
    }
    return total
  }
  private func player(_ i: Int, short: Bool = false) -> some View {
    let active = i == game.currentPlayerSeat
    let target = i == seat && removal != nil
    let total = board.off[i]
    let owner = i == seat ? "Your" : "Opponent’s"
    return Button {
      if target { send("move", removal) }
    } label: {
      VStack(spacing: short ? 1 : 3) {
        HStack(spacing: 6) {
          Piece(seat: i, size: short ? 14 : 17)
          Text(game.name(i)).bold().lineLimit(1).foregroundStyle(active ? Color.honey : .white)
          Spacer(minLength: 0)
          Text("\(pipCount(i)) pips").monospacedDigit().font(.caption)
        }.font(short ? .caption : .subheadline)
        HStack(spacing: 6) {
          OffRack(count: total, seat: i, active: target)
          Text("\(total)/15 off")
            .font(.system(size: wide ? 12 : 14, weight: .bold, design: .rounded))
            .foregroundStyle(target ? mintRing : .white).fixedSize()
        }
      }.padding(.horizontal, wide ? 4 : 9).padding(.vertical, short ? 1 : wide ? 3 : 6)
        .background(Color.black.opacity(0.18), in: RoundedRectangle(cornerRadius: 10))
        .overlay(
          RoundedRectangle(cornerRadius: 10).strokeBorder(
            target ? mintRing : .white.opacity(0.12), lineWidth: target ? 2 : 1)
        )
        .contentShape(Rectangle())
    }.buttonStyle(BoardButtonStyle()).disabled(!target)
      .accessibilityLabel("\(owner) bear-off tray, \(total) of 15, \(pipCount(i)) pips")
      .accessibilityIdentifier(i == seat ? "myOffTray" : "opponentOffTray")
  }
  private var field: some View {
    GeometryReader { geo in
      let unit = geo.size.width / 13
      let height = geo.size.height
      HStack(spacing: 0) {
        group(0, unit, height)
        centerBar(unit, height)
        group(6, unit, height)
      }.background(
        RadialGradient(
          colors: [
            Color(red: 0.13, green: 0.39, blue: 0.34), Color(red: 0.035, green: 0.22, blue: 0.21),
          ], center: .center, startRadius: 0, endRadius: geo.size.width * 0.66)
      )
      .overlay(Rectangle().strokeBorder(.black.opacity(0.3), lineWidth: 1.5))
    }
    .padding(wide ? 5 : 6)
    .background(walnut, in: RoundedRectangle(cornerRadius: 9))
    .overlay(RoundedRectangle(cornerRadius: 9).strokeBorder(maple.opacity(0.8)))
    .shadow(color: .black.opacity(0.36), radius: 5, y: 4)
    .overlay {
      if board.roll.count == 2 {
        TableThrow(values: board.roll, opponent: game.currentPlayerSeat != seat)
          .opacity(board.canUndo || choice != nil ? 0 : 1)
          .id(game.trickNumber).allowsHitTesting(false).accessibilityHidden(true)
      }
    }
  }
  private func centerBar(_ width: CGFloat, _ height: CGFloat) -> some View {
    let d = min(36, width - 2)
    return VStack(spacing: 0) {
      ForEach([1 - seat, seat], id: \.self) { i in
        ZStack {
          if board.bar[i] > 0 {
            Piece(seat: i, size: d, count: board.bar[i], picked: i == seat && game.mine)
          } else {
            RoundedRectangle(cornerRadius: 2).fill(maple.gradient).frame(
              width: width * 0.74, height: 7
            )
            .shadow(color: .black.opacity(0.54), radius: 1, y: 1)
          }
        }.frame(width: width, height: height / 2)
      }
    }.background(walnut).overlay(Rectangle().strokeBorder(.black.opacity(0.25)))
      .accessibilityElement(children: .ignore)
      .accessibilityLabel("Bar, \(board.bar[seat]) of yours, \(board.bar[1-seat]) of theirs")
  }
  private func group(_ start: Int, _ width: CGFloat, _ height: CGFloat) -> some View {
    HStack(spacing: 0) {
      ForEach(start..<(start + 6), id: \.self) { i in
        VStack(spacing: 0) {
          point(13 + i, width, height * 0.5)
          point(12 - i, width, height * 0.5)
        }
      }
    }
  }
  private func point(_ n: Int, _ w: CGFloat, _ h: CGFloat) -> some View {
    let p = seat == 0 ? n : 25 - n
    let v = board.points[p]
    let move = destinations.first { $0.to == p }
    let source = board.moves.contains { $0.from == p }
    return Button {
      if let move { send("move", move) } else { choice = choice == p ? nil : p }
    } label: {
      BoardPoint(number: n, value: v, w: w, h: h, die: move?.die, source: source, picked: from == p)
    }.buttonStyle(BoardButtonStyle()).disabled(!source && move == nil)
      .accessibilityLabel("Point \(n), \(abs(v)) checkers")
      .accessibilityValue(move.map { "Move here with \($0.die)" } ?? (source ? "Available" : ""))
  }
  var prompt: String {
    if !game.mine { return game.name(game.currentPlayerSeat) + "’s turn" }
    if board.roll.isEmpty { return "Your turn" }
    if board.moves.isEmpty { return board.remaining.isEmpty ? "Moves complete" : "No moves left" }
    if board.bar[seat] > 0 { return "Enter from the bar" }
    if removal != nil { return "Tap your tray to bear off" }
    return from == nil ? "Choose a checker" : "Choose a destination"
  }
  private var actionRow: some View {
    HStack(spacing: 6) {
      if board.canUndo {
        Button {
          send("undo")
        } label: {
          Text("Undo").frame(maxWidth: .infinity, minHeight: 44)
            .background(.white.opacity(0.14), in: RoundedRectangle(cornerRadius: 10))
        }
      }
      if board.roll.isEmpty || removal != nil || board.moves.isEmpty {
        Button {
          if board.roll.isEmpty {
            send("roll")
          } else if let removal {
            send("move", removal)
          } else {
            send("end")
          }
        } label: {
          Text(
            board.roll.isEmpty
              ? "Roll dice" : removal != nil ? "Bear off" : board.canUndo ? "End turn" : "Pass"
          )
          .frame(maxWidth: .infinity, minHeight: 44).foregroundStyle(Color.pine)
          .background(Color.honey, in: RoundedRectangle(cornerRadius: 10))
        }
      }
    }.buttonStyle(.plain).font(.subheadline.bold())
  }
  private func controls(compact: Bool) -> some View {
    let dice =
      board.roll.count == 2 && board.roll[0] == board.roll[1]
      ? Array(repeating: board.roll[0], count: 4) : board.roll
    return VStack(spacing: compact ? 1 : 4) {
      Text(prompt).font(.subheadline.bold()).lineLimit(1).minimumScaleFactor(0.76).foregroundStyle(
        Color.honey)
      if !wide && !compact { Text(board.last).font(.caption).lineLimit(1).minimumScaleFactor(0.72) }
      if !dice.isEmpty {
        HStack(spacing: 5) {
          ForEach(dice.indices, id: \.self) { i in
            let used =
              dice[0...i].filter { $0 == dice[i] }.count
              > board.remaining.filter { $0 == dice[i] }.count
            Image(systemName: "die.face.\(dice[i]).fill").font(.system(size: compact ? 22 : 29))
              .opacity(used ? 0.35 : 1)
          }
        }
      }
      if game.mine { actionRow }
    }.frame(minHeight: wide ? nil : compact ? 78 : 100)
  }
}

private struct BoardPoint: View {
  let number, value: Int
  let w, h: CGFloat
  let die: Int?
  let source, picked: Bool
  var body: some View {
    let top = number > 12
    let labelHeight: CGFloat = h < 135 ? 15 : 19
    let edge = top ? labelHeight : h - labelHeight
    let shade = number.isMultiple(of: 2) ? terracotta : maple
    let count = min(5, abs(value))
    let size = min(w * 0.94, (h - labelHeight) * 0.42)
    let space = max(1, h - labelHeight - size - (die == nil ? 7 : 21))
    let step = min(size * 0.96, space / CGFloat(max(1, count - 1)))
    ZStack {
      Path { path in
        path.move(to: CGPoint(x: 0.7, y: edge))
        path.addLine(to: CGPoint(x: w - 0.7, y: edge))
        path.addLine(to: CGPoint(x: w / 2, y: top ? h * 0.92 : h * 0.08))
        path.closeSubpath()
      }.fill(
        LinearGradient(
          colors: [shade, shade.opacity(0.82)], startPoint: .leading, endPoint: .trailing))
      Text(String(number)).font(.system(size: labelHeight - 5, weight: .bold, design: .rounded))
        .foregroundStyle(source ? Color.honey : Color.white)
        .position(x: w / 2, y: top ? labelHeight / 2 : h - labelHeight / 2)
      ForEach(0..<count, id: \.self) { j in
        let last = j == count - 1
        let badge = abs(value) > 5 || (count >= 3 && step < size * 0.76)
        let offset = labelHeight + size / 2 + 1 + CGFloat(j) * step
        Piece(
          seat: value > 0 ? 0 : 1, size: size, count: last && badge ? abs(value) : 0,
          source: last && source, picked: last && picked
        )
        .position(x: w / 2, y: top ? offset : h - offset)
      }
      if let die {
        Text(String(die)).font(.system(size: 13, weight: .heavy)).foregroundStyle(Color.pine)
          .frame(width: 20, height: 20).background(mintRing, in: Circle())
          .position(x: w / 2, y: top ? h - 12 : 12)
      }
    }.frame(width: w, height: h).contentShape(Rectangle())
      .background((picked || die != nil) ? mintRing.opacity(0.17) : Color.clear)
      .overlay(
        RoundedRectangle(cornerRadius: 5).strokeBorder(
          (picked || die != nil) ? mintRing : .clear, lineWidth: 2))
  }
}

private struct TableThrow: View {
  let values: [Int]
  let opponent: Bool
  @Environment(\.accessibilityReduceMotion) private var reduced
  @State private var start: Date?
  var body: some View {
    ZStack {
      Color.clear
      if let start {
        TimelineView(.animation(minimumInterval: 1.0 / 60)) { tick in
          let elapsed = max(0, tick.date.timeIntervalSince(start))
          Canvas { context, size in
            context.opacity = min(1, max(0, (1.55 - elapsed) / 0.25))
            for index in 0...1 {
              let t =
                reduced
                ? 1 : min(1, max(0, (elapsed - Double(index) * 0.045) / (index == 0 ? 0.71 : 0.78)))
              draw(&context, size, t, index)
            }
          }
        }
      }
    }.task {
      start = Date()
      try? await Task.sleep(for: .milliseconds(1560))
      if !Task.isCancelled { start = nil }
    }
  }

  // Project each visible cube face and its pips through the same rotation.
  private func draw(_ ctx: inout GraphicsContext, _ size: CGSize, _ t: Double, _ index: Int) {
    let edge = max(25.0, min(48.0, Double(size.width) * 0.09, Double(size.height) * 0.12))
    let direction = opponent ? -1.0 : 1.0
    let travel = (1 - t) * (1 - t)
    let x =
      Double(size.width) * (0.5 + direction * (0.23 - 0.54 * travel)) + (index == 0 ? -0.7 : 0.7)
      * edge
    let y =
      Double(size.height) * (0.5 + direction * 0.32 * travel) + (index == 0 ? -0.15 : 0.15) * edge
    let bounce = abs(sin(t * 3 * .pi)) * (1 - t) * edge * 0.85
    let shadow = CGRect(
      x: x - edge * 0.54, y: y - edge * 0.35, width: edge * 1.08, height: edge * 0.9)
    ctx.fill(Path(ellipseIn: shadow), with: .color(.black.opacity(0.30 / (1 + bounce / 10))))
    let rx = travel * (index == 0 ? -10 : 8)
    let ry = travel * (index == 0 ? 8 : -10)
    let rz = (index == 0 ? -0.16 : 0.21) + 2 * travel
    typealias Vector = SIMD3<Double>
    func rotate(_ v: Vector) -> Vector {
      let a = v.y * cos(rx) - v.z * sin(rx)
      let b = v.y * sin(rx) + v.z * cos(rx)
      let c = v.x * cos(ry) + b * sin(ry)
      return Vector(
        c * cos(rz) - a * sin(rz), c * sin(rz) + a * cos(rz), b * cos(ry) - v.x * sin(ry))
    }
    let front = values[index]
    let side = [0, 2, 6, 2, 2, 1, 5][front]
    let top = [0, 3, 3, 6, 1, 3, 3][front]
    let axes = [rotate(Vector(0, 0, 1)), rotate(Vector(1, 0, 0)), rotate(Vector(0, 1, 0))]
    for k in 0..<3 {
      let normal = axes[k]
      let center = normal * (normal.z > 0 ? 0.5 : -0.5)
      let u = axes[(k + 1) % 3]
      let v = axes[(k + 2) % 3]
      let number = [front, side, top][k]
      let value = normal.z > 0 ? number : 7 - number
      func project(_ a: Double, _ b: Double) -> CGPoint {
        let p = center + u * a + v * b
        let scale = edge * (1 + bounce / 200)
        return CGPoint(x: x + p.x * scale, y: y - bounce + p.y * scale)
      }
      var face = Path()
      face.move(to: project(-0.5, -0.5))
      face.addLine(to: project(0.5, -0.5))
      face.addLine(to: project(0.5, 0.5))
      face.addLine(to: project(-0.5, 0.5))
      face.closeSubpath()
      let light = 0.72 + abs(normal.z) * 0.28
      ctx.fill(face, with: .color(Color(red: light, green: light * 0.96, blue: light * 0.83)))
      ctx.stroke(face, with: .color(.brown.opacity(0.6)), lineWidth: 0.6)
      let dots = [
        [], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8],
      ]
      for dot in dots[value] {
        var pip = Path()
        for step in 0...12 {
          let angle = Double(step) * Double.pi / 6
          let a = Double(dot % 3 - 1) * 0.29 + cos(angle) * 0.09
          let b = Double(dot / 3 - 1) * 0.29 + sin(angle) * 0.09
          if step == 0 { pip.move(to: project(a, b)) } else { pip.addLine(to: project(a, b)) }
        }
        ctx.fill(pip, with: .color(Color.pine))
      }
    }
  }
}
