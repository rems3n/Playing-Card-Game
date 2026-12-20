import XCTest
final class PhoneTests:XCTestCase {
    func testLaunch(){
        let app=XCUIApplication()
        app.launch()
        XCTAssertTrue(app.staticTexts["Auction 45s"].waitForExistence(timeout:10))
    }
}
