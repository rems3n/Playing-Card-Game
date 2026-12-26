import XCTest

@testable import TableCore

#if canImport(CoreGraphics)
  import CoreGraphics
#endif

final class ModelTests: XCTestCase {
  func testAuctionPairsAndHistory() throws {
    XCTAssertEqual((0..<6).map { $0 % AuctionTeams.count(6) }, [0,1,2,0,1,2])
    XCTAssertEqual(AuctionTeams.count(4), 2)
    for teams in [2, 3] {
      for seat in 0..<6 {
        let json = #"{"id":"a","gameType":"forty-fives","myScore":120,"mySeat":\#(seat),"players":[],"winnerSeat":2,"finalScores":[0,0,120,0,0,120],"config":{"teamCount":\#(teams)}}"#
        let result = try JSONDecoder().decode(ResultRow.self, from: Data(json.utf8))
        XCTAssertEqual(result.outcome, seat % teams == 2 % teams ? "Won" : "Finished")
      }
    }
  }

  func testCutThroatHistory() throws {
    for count in [3,5,7] { XCTAssertEqual(AuctionTeams.count(count), count) }
    let json = #"{"id":"a","gameType":"forty-fives","myScore":130,"mySeat":0,"players":[],"winnerSeat":2,"finalScores":[130,75,120],"config":{"teamCount":3}}"#
    XCTAssertEqual(try JSONDecoder().decode(ResultRow.self, from: Data(json.utf8)).outcome, "Finished")
  }

  func testConfiguration() {
    XCTAssertEqual(Game.auction.seats, Array(2...7))
    XCTAssertEqual(Game.seven.seats.last, 7)
    XCTAssertEqual(Game.auction.goal, 120)
    XCTAssertEqual(Game.allCases.count, 7)
    XCTAssertEqual(Game.backgammon.seats, [2])
    XCTAssertEqual(Game.backgammon.goal, 1)
    XCTAssertEqual(Game.bridge.seats, [4])
    XCTAssertTrue(Game.bridge.teams)
    XCTAssertEqual(BridgeState.label(15), "3NT")
    XCTAssertEqual(BridgeState.label(-2), "Redouble")
    XCTAssertEqual(Card(suit: .hearts, rank: 14).spoken, "Ace of Hearts")
  }
}
extension ModelTests {
  func testLinks() {
    XCTAssertEqual(
      Site.code("https://cardarena-web-production.up.railway.app/room/ABCDe678?x=1"), "abcde678")
    XCTAssertEqual(Site.code("cardarena://room/abcde678"), "abcde678")
    XCTAssertEqual(Site.code("abcd-e678"), "abcde678")
    XCTAssertNil(Site.code("https://other.example/room/abcde678"))
    XCTAssertNil(Site.code("abcdefgh1234"))
  }
}
extension ModelTests {
  func testAudio() {
    let raw = Data(repeating: 47, count: 24000)
    XCTAssertEqual(try VoiceFormat.raw(VoiceFormat.wav(raw)), raw)
    XCTAssertThrowsError(try VoiceFormat.raw(Data([10])))
    XCTAssertEqual(
      try VoiceFormat.raw(VoiceFormat.wav(Data(repeating: 0, count: 600000))).count, 480000)
  }
  func testClockwiseLayout() {
    for count in 2...7 {
      for me in 0..<count {
        let positions = (0..<count).map { SeatLayout.position($0, me: me, count: count) }
        XCTAssertEqual(positions[me], CGPoint(x: 0.5, y: 1))
        for point in positions { XCTAssertEqual(positions.filter { $0 == point }.count, 1) }
      }
    }
  }
}

final class VideoPlacementTests: XCTestCase {
  func testResizeKeepsOriginAndClampsToFelt() {
    let slot = CGRect(x: 64, y: 0, width: 120, height: 80)
    let area = CGSize(width: 320, height: 240)
    let tile = VideoPlacement().resized(from: slot, by: CGSize(width: 40, height: -10), in: area)
    XCTAssertEqual(tile.rect(in: area, slot: slot), CGRect(x: 64, y: 0, width: 160, height: 70))
    let huge = tile.resized(from: slot, by: CGSize(width: 500, height: 500), in: area)
    XCTAssertEqual(huge.rect(in: area, slot: slot), CGRect(origin: .zero, size: area))
  }

  func testDragAndRotationKeepTileOutOfHand() {
    let slot = CGRect(x: 100, y: 0, width: 90, height: 86)
    var tile = VideoPlacement()
    let area = CGSize(width: 360, height: 310)
    XCTAssertEqual(tile.rect(in: area, slot: slot), slot)
    tile.move(CGSize(width: 800, height: 900), in: area, slot: slot)
    XCTAssertEqual(tile.location, CGPoint(x: 1, y: 1))
    let rotated = CGSize(width: 310, height: 148)
    for size in [VideoPlacement.Size.minimized, .small, .regular, .large, .maximum] {
      tile.size = size
      let frame = tile.rect(in: rotated, slot: slot)
      XCTAssertTrue(CGRect(origin: .zero, size: rotated).contains(frame))
      XCTAssertEqual(frame.maxY, rotated.height)
      XCTAssertGreaterThanOrEqual(frame.height, 44)
    }
    tile.size = .regular
    tile.move(CGSize(width: -900, height: -800), in: rotated, slot: slot)
    XCTAssertEqual(tile.location, .zero)
  }
}
