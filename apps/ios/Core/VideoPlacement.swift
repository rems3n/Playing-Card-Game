import Foundation

/// Positions are fractions of the available travel, so rotation or a larger
/// hand never leaves the grab target behind the cards or off screen.
struct VideoPlacement {
  enum Size { case minimized, small, regular, large, maximum }
  var size: Size = .regular
  var location: CGPoint?

  func rect(in area: CGSize, slot: CGRect, drag: CGSize = .zero) -> CGRect {
    let target: CGSize
    switch size {
    case .minimized: target = CGSize(width: min(98, slot.width), height: 44)
    case .small: target = CGSize(width: min(78, slot.width), height: 56)
    case .regular: target = slot.size
    case .large: target = CGSize(width: 184, height: 146)
    case .maximum: target = area
    }
    let w = min(area.width, target.width), h = min(area.height, target.height)
    let x = area.width - w, y = area.height - h
    let left = location.map { $0.x * x } ?? (slot.midX - w / 2)
    let top = location.map { $0.y * y } ?? slot.minY
    return CGRect(x: min(x, max(0, left + drag.width)), y: min(y, max(0, top + drag.height)),
                  width: w, height: h)
  }

  mutating func move(_ delta: CGSize, in area: CGSize, slot: CGRect) {
    let frame = rect(in: area, slot: slot, drag: delta)
    location = CGPoint(x: frame.minX / max(1, area.width - frame.width),
                       y: frame.minY / max(1, area.height - frame.height))
  }
}
