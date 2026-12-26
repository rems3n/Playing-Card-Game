import SwiftUI

/// Keep every game visible, even when a phone is too narrow for three text segments.
struct GameChoices: View {
  @Binding var selection: Game
  @Environment(\.dynamicTypeSize) private var textSize
  private let games = Game.allCases
  var body: some View {
    let columns = textSize >= .xxLarge ? 2 : 4
    LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 5), count: columns), spacing: 6) {
      ForEach(games) { item in
        let selected = selection == item
        Button {
          selection = item
        } label: {
          VStack(spacing: 5) {
            Image(systemName: item == .backgammon ? "dice.fill" :
              item == .auction || item == .hearts ? "suit.heart.fill" :
              item == .bridge ? "suit.diamond.fill" : item == .rummy ? "rectangle.stack.fill" :
              item == .seven ? "suit.club.fill" : "suit.spade.fill")
              .font(.body).foregroundStyle(selected ? Color.honey : Color.felt)
            Text(item.name).font(.subheadline.bold()).lineLimit(1).minimumScaleFactor(0.72)
          }
          .frame(maxWidth: .infinity, minHeight: 50).padding(.horizontal, 2)
          .foregroundStyle(selected ? Color.white : Color.pine)
          .background(selected ? Color.pine : Color.felt.opacity(0.09),
                      in: RoundedRectangle(cornerRadius: 13))
          .contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityLabel(item.name)
          .accessibilityAddTraits(selected ? .isSelected : [])
      }
    }
  }
}

struct BackgammonPreview: View {
  var body: some View {
    Canvas { ctx, size in
      let w = size.width / 13
      let h = size.height
      let stacks = [5, 0, 0, 0, -3, 0, -5, 0, 0, 0, 0, 2]
      let wood = Color(red: 0.66, green: 0.38, blue: 0.20)
      ctx.fill(Path(CGRect(x: 6*w, y: 0, width: w, height: h)), with: .color(wood))
      for i in stacks.indices {
        let x = CGFloat(i < 6 ? i : i+1) * w
        for row in 0...1 {
          let top = row == 0
          let start = top ? CGFloat.zero : h
          var point = Path()
          point.move(to: CGPoint(x: x, y: start))
          point.addLine(to: CGPoint(x: x+w, y: start))
          point.addLine(to: CGPoint(x: x+w/2, y: top ? h*0.44 : h*0.56))
          point.closeSubpath()
          ctx.fill(point, with: .color((i+row).isMultiple(of: 2) ? Color.honey : Color.orange))
          let ivory = (stacks[i] > 0) == top
          for j in 0..<abs(stacks[i]) {
            let d = min(w*0.93, h*0.09)
            let y = top ? CGFloat(j)*d : h-CGFloat(j+1)*d
            let disc = Path(ellipseIn: CGRect(x: x+(w-d)/2, y: y, width: d, height: d))
            ctx.fill(disc, with: .color(ivory ? Color.cream : Color.black))
            ctx.stroke(disc, with: .color(.gray), lineWidth: 0.5)
          }
        }
      }
    }
    .frame(width: 84, height: 64).background(Color.pine)
    .overlay(Rectangle().stroke(Color.brown, lineWidth: 3))
    .accessibilityHidden(true)
  }
}
