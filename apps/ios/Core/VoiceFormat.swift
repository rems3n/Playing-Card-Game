import Foundation

enum VoiceFormat {
  static let bytesPerSecond = 24000
  static func wav(_ pcm: Data) -> Data {
    var data = Data()
    func string(_ s: String) { data.append(contentsOf: s.utf8) }
    func number<T: FixedWidthInteger>(_ n: T) {
      var little = n.littleEndian
      withUnsafeBytes(of: &little) { data.append(contentsOf: $0) }
    }
    string("RIFF")
    number(UInt32(pcm.count + 36))
    string("WAVEfmt ")
    number(UInt32(16))
    number(UInt16(1))
    number(UInt16(1))
    number(UInt32(12000))
    number(UInt32(bytesPerSecond))
    number(UInt16(2))
    number(UInt16(16))
    string("data")
    number(UInt32(pcm.count))
    data.append(pcm)
    return data
  }
  // AVAudioRecorder may add metadata or padding before the data chunk.
  static func raw(_ wav: Data) throws -> Data {
    let invalid = Problem("Please record a longer voice note.")
    guard wav.count >= 44, wav.prefix(4) == Data("RIFF".utf8), wav[8..<12] == Data("WAVE".utf8)
    else { throw invalid }
    var offset = 12
    func number(_ i: Int) -> Int { (0..<4).reduce(0) { $0 | Int(wav[i + $1]) << (8 * $1) } }
    while offset + 8 <= wav.count {
      let size = number(offset + 4)
      let start = offset + 8
      guard size <= wav.count - start else { throw invalid }
      if wav[offset..<offset + 4] == Data("data".utf8) {
        guard size >= 2400 && size % 2 == 0 else { throw invalid }
        return wav.subdata(in: start..<(start + min(size, 20 * bytesPerSecond)))
      }
      offset = start + size + (size % 2)
    }
    throw invalid
  }
}
