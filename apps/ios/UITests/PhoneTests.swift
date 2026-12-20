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
}
