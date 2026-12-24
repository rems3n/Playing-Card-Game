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

  func testConfiguration() {
    XCTAssertEqual(Game.auction.seats, [2, 4, 6])
    XCTAssertEqual(Game.seven.seats.last, 7)
    XCTAssertEqual(Game.auction.goal, 120)
    XCTAssertEqual(Game.allCases.count, 5)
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
