import XCTest

final class PhoneTests: XCTestCase {
  override func setUp() { continueAfterFailure = false }
  func testLaunch() {
    let app = XCUIApplication()
    app.launch()
    XCTAssertTrue(app.buttons["start"].waitForExistence(timeout: 15))
    app.buttons["Seven-Six"].firstMatch.tap()
    XCTAssertTrue(app.staticTexts["7 cards down to 1 and back"].waitForExistence(timeout: 5))
    app.buttons["Practice"].firstMatch.tap()
    XCTAssertEqual(app.buttons["start"].label, "Start practice")
    app.buttons["Join"].firstMatch.tap()
    XCTAssertTrue(app.textFields["Table code or invitation link"].exists)
    app.tabBars.buttons["My games"].tap()
    XCTAssertTrue(app.navigationBars["My games"].waitForExistence(timeout: 4))
  }

  func testAuctionPlay() { checkSelection(Hands.auction, count: 5) }
  func testSevenPlay() { checkSelection(Hands.seven, count: 7) }

  private func checkSelection(_ hand: String, count: Int) {
    let app = XCUIApplication()
    app.launchEnvironment["TEST_HAND"] = hand
    app.launch()
    let legal = app.buttons.matching(identifier: "legalCard")
    let first = legal.firstMatch
    XCTAssertTrue(first.waitForExistence(timeout: 15))
    XCTAssertEqual(legal.count + app.buttons.matching(identifier: "handCard").count, count)
    XCTAssertFalse(app.buttons["confirmPlay"].exists)
    XCTAssertTrue(first.isHittable)
    XCTAssertGreaterThan(first.frame.height, first.frame.width)
    first.tap()
    XCTAssertTrue(app.buttons["confirmPlay"].waitForExistence(timeout: 4))
    XCTAssertTrue(app.buttons["confirmPlay"].isHittable)
    let image = XCTAttachment(screenshot: app.screenshot())
    image.lifetime = .keepAlways
    add(image)
    first.tap()
    XCTAssertFalse(app.buttons["confirmPlay"].exists)
    app.buttons["chat"].tap()
    XCTAssertTrue(app.navigationBars["Table chat"].waitForExistence(timeout: 4))
  }
}
