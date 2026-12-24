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
          .overlay {
            if board.roll.count == 2 {
              TableThrow(values: board.roll, opponent: game.currentPlayerSeat != seat)
                .id(game.trickNumber).allowsHitTesting(false).accessibilityHidden(true)
            }
          }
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
              let t = reduced ? 1 : min(1, max(0, (elapsed - Double(index) * 0.045) / (index == 0 ? 0.71 : 0.78)))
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
    let edge = max(25.0, min(48.0, Double(size.width)*0.09, Double(size.height)*0.12))
    let direction = opponent ? -1.0 : 1.0
    let travel = (1-t)*(1-t)
    let x = Double(size.width) * (0.5 + direction * (0.23 - 0.54*travel)) + (index == 0 ? -0.7 : 0.7)*edge
    let y = Double(size.height) * (0.5 + direction * 0.32*travel) + (index == 0 ? -0.15 : 0.15)*edge
    let bounce = abs(sin(t * 3 * .pi)) * (1-t) * edge * 0.85
    let shadow = CGRect(x:x-edge*0.54, y:y-edge*0.35, width:edge*1.08, height:edge*0.9)
    ctx.fill(Path(ellipseIn:shadow),with:.color(.black.opacity(0.30 / (1+bounce/10))))
    let rx = travel * (index == 0 ? -10 : 8)
    let ry = travel * (index == 0 ? 8 : -10)
    let rz = (index == 0 ? -0.16 : 0.21) + 2*travel
    typealias Vector = SIMD3<Double>
    func rotate(_ v: Vector) -> Vector {
      let a = v.y*cos(rx)-v.z*sin(rx), b = v.y*sin(rx)+v.z*cos(rx)
      let c = v.x*cos(ry)+b*sin(ry)
      return Vector(c*cos(rz)-a*sin(rz), c*sin(rz)+a*cos(rz), b*cos(ry)-v.x*sin(ry))
    }
    let front = values[index]
    let side = [0,2,6,2,2,1,5][front]
    let top = [0,3,3,6,1,3,3][front]
    let axes = [rotate(Vector(0,0,1)),rotate(Vector(1,0,0)),rotate(Vector(0,1,0))]
    for k in 0..<3 {
      let normal = axes[k]
      let center = normal * (normal.z > 0 ? 0.5 : -0.5)
      let u = axes[(k+1)%3], v = axes[(k+2)%3]
      let number = [front,side,top][k]
      let value = normal.z > 0 ? number : 7-number
      func project(_ a: Double, _ b: Double) -> CGPoint {
        let p = center + u*a + v*b
        let scale = edge * (1 + bounce/200)
        return CGPoint(x:x+p.x*scale, y:y-bounce+p.y*scale)
      }
      var face = Path()
      face.move(to:project(-0.5,-0.5))
      face.addLine(to:project(0.5,-0.5))
      face.addLine(to:project(0.5,0.5))
      face.addLine(to:project(-0.5,0.5))
      face.closeSubpath()
      let light = 0.72+abs(normal.z)*0.28
      ctx.fill(face,with:.color(Color(red:light,green:light*0.96,blue:light*0.83)))
      ctx.stroke(face,with:.color(.brown.opacity(0.6)),lineWidth:0.6)
      let dots = [[],[4],[0,8],[0,4,8],[0,2,6,8],[0,2,4,6,8],[0,2,3,5,6,8]]
      for dot in dots[value] {
        var pip = Path()
        for step in 0...12 {
          let angle = Double(step)*Double.pi/6
          let a = Double(dot%3-1)*0.29 + cos(angle)*0.09
          let b = Double(dot/3-1)*0.29 + sin(angle)*0.09
          if step == 0 { pip.move(to:project(a,b)) } else { pip.addLine(to:project(a,b)) }
        }
        ctx.fill(pip,with:.color(Color.pine))
      }
    }
  }
}
