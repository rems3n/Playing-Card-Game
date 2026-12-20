import Foundation

#if canImport(CoreGraphics)
  import CoreGraphics
#endif

enum SeatLayout {
  // Clockwise from the viewer. Align upper and lower rows independently.
  static func position(_ seat: Int, me: Int, count: Int) -> CGPoint {
    let i = (seat - me + count) % count
    let west = CGPoint(x: 1.0 / 6, y: 1)
    let east = CGPoint(x: 5.0 / 6, y: 1)
    if i == 0 { return CGPoint(x: 0.5, y: 1) }
    switch count {
    case 2: return CGPoint(x: 0.5, y: 0)
    case 3: return CGPoint(x: i == 1 ? 0.25 : 0.75, y: 0)
    case 4:
      return [
        CGPoint(x: 0, y: 0), CGPoint(x: 1.0 / 6, y: 0.5), CGPoint(x: 0.5, y: 0),
        CGPoint(x: 5.0 / 6, y: 0.5),
      ][i]
    default:
      if i == 1 { return west }
      if i == count - 1 { return east }
      return CGPoint(x: (CGFloat(i) - 1.5) / CGFloat(count - 3), y: 0)
    }
  }
}
