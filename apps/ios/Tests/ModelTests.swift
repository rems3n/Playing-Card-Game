import XCTest

@testable import TableCore

final class ModelTests: XCTestCase {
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
