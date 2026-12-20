import XCTest
@testable import TableCore

final class ModelTests: XCTestCase {
    func testConfiguration() {
        XCTAssertEqual(Game.auction.seats,[2,4,6])
        XCTAssertEqual(Game.seven.seats.last,7)
        XCTAssertEqual(Game.auction.goal,120)
        XCTAssertEqual(Game.allCases.count,5)
        XCTAssertEqual(Card(suit:.hearts,rank:14).spoken,"Ace of Hearts")
    }
}
