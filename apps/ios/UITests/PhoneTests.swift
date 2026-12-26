import XCTest
import UIKit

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

  func testAuctionLessonAndRanks() throws {
    let app = XCUIApplication()
    var state = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(Hands.auction.utf8)) as? [String:Any])
    state["config"] = ["tutorial": true, "maxPlayers": 4, "targetScore": 120] as [String:Any]
    let tip = "Play 2♦. None of your cards can beat K♣. Save your stronger cards for later."
    let guide: [String:Any] = [
      "title": "Auction 45s", "rules": [], "tip": tip, "moves": [],
      "quiz": ["question":"Which card wins?", "choices":["5♣","J♣"], "answer":0, "why":"The 5 wins."] as [String:Any],
      "ranks": ["♥ K Q J"], "trump": ["5♣","J♣","A♥"],
      "auctionRanks": ["C":["trump":["5♣","J♣","A♥"],"plain":["K♣","Q♣","J♣"]]]
    ]
    state["guide"] = guide
    app.launchEnvironment["TEST_HAND"] = String(decoding: try JSONSerialization.data(withJSONObject: state), as: UTF8.self)
    app.launch()
    let hint = app.staticTexts["auctionLesson"]
    XCTAssertTrue(hint.waitForExistence(timeout: 15))
    XCTAssertEqual(hint.label, tip)
    XCTAssertGreaterThan(hint.frame.height, 32)
    app.buttons["Trump & ranks"].tap()
    XCTAssertTrue(app.staticTexts["Strongest"].waitForExistence(timeout: 4))
    XCTAssertTrue(app.staticTexts["Ace of hearts, third strongest trump"].exists)
    XCTAssertTrue(app.staticTexts["Weakest"].exists)
  }

  func testBackgammonChoice() {
    let app = XCUIApplication()
    app.launch()
    let game = app.buttons["Backgammon"].firstMatch
    XCTAssertTrue(game.waitForExistence(timeout: 15))
    XCTAssertTrue(game.isHittable)
    game.tap()
    XCTAssertTrue(app.staticTexts["Race all 15 checkers home"].waitForExistence(timeout: 5))
    XCTAssertFalse(app.steppers["seats"].exists)
    XCTAssertEqual(app.buttons["start"].label, "Create private table")
    app.buttons["Practice"].firstMatch.tap()
    XCTAssertEqual(app.buttons["start"].label, "Start practice")
    XCTAssertTrue(app.buttons["How to play Backgammon"].exists)
    let image = XCTAttachment(screenshot: app.screenshot())
    image.lifetime = .keepAlways
    add(image)
  }

  func testBackgammonBoardAndSelection() throws {
    let app = XCUIApplication()
    var state = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(Hands.seven.utf8)) as? [String:Any])
    let players = try XCTUnwrap(state["players"] as? [[String:Any]])
    state["players"] = Array(players.prefix(2))
    state["gameType"] = "backgammon"
    state["config"] = ["maxPlayers": 2, "targetScore": 1]
    state["mySeat"] = 0
    state["currentPlayerSeat"] = 0
    state["myHand"] = [Any]()
    state["legalMoves"] = [Any]()
    state["currentTrick"] = [Any]()
    state["scores"] = [0,0]
    state["roundScores"] = [0,0]
    let board: [String:Any] = [
      "points": [0,-2,0,0,0,0,5,0,3,0,0,0,-5,5,0,0,0,-3,0,-5,0,0,0,0,2],
      "bar":[0,0], "off":[0,0], "roll":[6,1], "remaining":[6,1],
      "moves":[["from":24,"to":18,"die":6],["from":24,"to":23,"die":1]],
      "revision":0, "canUndo":false, "last":"Opening roll"
    ]
    state["backgammon"] = board
    app.launchEnvironment["TEST_HAND"] = String(decoding: try JSONSerialization.data(withJSONObject: state), as: UTF8.self)
    app.launch()
    let source = app.buttons["Point 24, 2 checkers"]
    XCTAssertTrue(source.waitForExistence(timeout: 15))
    XCTAssertTrue(app.staticTexts["Choose a checker"].exists)
    source.tap()
    XCTAssertTrue(app.staticTexts["Choose a destination"].waitForExistence(timeout: 5))
    XCTAssertTrue(app.buttons["Point 18, 0 checkers"].isEnabled)
    XCTAssertTrue(app.buttons["Point 23, 0 checkers"].isEnabled)
    XCTAssertFalse(app.buttons["Point 19, 5 checkers"].isEnabled)
    let image = XCTAttachment(screenshot: app.screenshot())
    image.lifetime = .keepAlways
    add(image)
  }

  private func bidding(_ hand: String, count: Int) throws -> XCUIApplication {
    let app = XCUIApplication()
    var state = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(hand.utf8)) as? [String: Any])
    state["phase"] = "bidding"
    state["bids"] = Array(repeating: NSNull(), count: (state["players"] as? [Any])?.count ?? 0)
    state["legalBids"] = count == 7 ? Array(0...7) : [-1, 15, 20, 25, 30]
    state["currentTrick"] = []
    state["legalMoves"] = []
    if count == 5 {
      state.removeValue(forKey: "trumpSuit")
      state.removeValue(forKey: "declarerSeat")
      state.removeValue(forKey: "contract")
    }
    app.launchEnvironment["TEST_HAND"] = String(decoding: try JSONSerialization.data(withJSONObject: state), as: UTF8.self)
    app.launch()
    let handCards = app.descendants(matching: .any).matching(identifier: "bidCard")
    XCTAssertTrue(handCards.firstMatch.waitForExistence(timeout: 15))
    XCTAssertEqual(handCards.count, count)
    XCTAssertFalse(app.buttons["bidCard"].exists)
    XCTAssertTrue(app.buttons["legalBid"].firstMatch.isHittable)
    let image = XCTAttachment(screenshot: app.screenshot())
    image.lifetime = .keepAlways
    add(image)
    return app
  }

  func testAuctionBidding() throws {
    let app = try bidding(Hands.auction, count: 5)
    XCTAssertFalse(app.descendants(matching: .any)["turnedTrump"].exists)
  }

  func testSevenBiddingAndCallOptions() throws {
    let app = try bidding(Hands.seven, count: 7)
    let trump = app.descendants(matching: .any)["turnedTrump"]
    XCTAssertEqual(trump.label, "Trump, 7 of Hearts")
    XCTAssertGreaterThan(trump.frame.height, 90)
    app.buttons["videoCall"].tap()
    XCTAssertTrue(app.buttons["Join to listen"].waitForExistence(timeout: 6))
    let mic = app.switches["joinMic"].firstMatch
    XCTAssertEqual(mic.value as? String, "0")
    mic.coordinate(withNormalizedOffset: CGVector(dx: 0.93, dy: 0.5)).tap()
    XCTAssertTrue(app.buttons["Join with audio"].waitForExistence(timeout: 4))
    mic.coordinate(withNormalizedOffset: CGVector(dx: 0.93, dy: 0.5)).tap()
    let camera = app.switches["joinCamera"].firstMatch
    XCTAssertTrue(camera.exists)
    camera.coordinate(withNormalizedOffset: CGVector(dx: 0.93, dy: 0.5)).tap()
    XCTAssertTrue(app.buttons["Join with video"].waitForExistence(timeout: 4))
    XCTAssertEqual(app.switches["joinMic"].firstMatch.value as? String, "0")
  }

  func testSixPlayerDraw() throws {
    let app = XCUIApplication()
    var state = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(Hands.auction.utf8)) as? [String: Any])
    var players = try XCTUnwrap(state["players"] as? [[String: Any]])
    for i in 4...5 {
      var player = players[0]
      player["seatIndex"] = i
      player["displayName"] = "Player " + String(i+1)
      players.append(player)
    }
    state["players"] = players
    state["config"] = ["maxPlayers": 6, "targetScore": 120, "teamCount": 3]
    state["phase"] = "drawing"
    state["scores"] = [35, 15, 60, 35, 15, 60]
    state["roundScores"] = [0, 0, 0, 0, 0, 0]
    state["currentTrick"] = []
    state["legalMoves"] = []
    state["minKeep"] = 2
    state["trumpSuit"] = "D"
    app.launchEnvironment["TEST_HAND"] = String(decoding: try JSONSerialization.data(withJSONObject: state), as: UTF8.self)
    app.launch()
    let cards = app.buttons.matching(identifier: "drawCard")
    XCTAssertTrue(cards.firstMatch.waitForExistence(timeout: 15))
    XCTAssertEqual(cards.count, 5)
    XCTAssertEqual(app.descendants(matching: .any)["calledTrump"].label, "Trump, Diamonds")
    XCTAssertTrue(app.buttons["keep"].isHittable)
    let image = XCTAttachment(screenshot: app.screenshot())
    image.lifetime = .keepAlways
    add(image)
    let last = cards.element(boundBy: 4)
    XCTAssertFalse(last.isSelected)
    last.tap()
    XCTAssertTrue(last.isSelected)
    app.buttons["scores"].tap()
    XCTAssertTrue(app.staticTexts["Team C · You & Player 6"].waitForExistence(timeout: 6))
    XCTAssertTrue(app.staticTexts["Team A · Player 1 & Player 4"].exists)
    XCTAssertTrue(app.staticTexts["Team B · Player 2 & Player 5"].exists)
  }

  func testSoloAuctionFinish() throws {
    let app = XCUIApplication()
    var state = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(Hands.auction.utf8)) as? [String: Any])
    let players = try XCTUnwrap(state["players"] as? [[String: Any]])
    state["players"] = Array(players.prefix(3))
    state["config"] = ["maxPlayers": 3, "teamCount": 3, "targetScore": 120]
    state["phase"] = "game_over"
    state["currentTrick"] = []
    state["winnerSeat"] = 0
    state["declarerSeat"] = 0
    state["scores"] = [120, 85, 125]
    state["roundScores"] = [15, 0, 15]
    state["auctionStats"] = Array(repeating: ["tricks": 12, "high": 3, "contracts": 6, "made": 4], count: 3)
    state["roundNumber"] = 9
    app.launchEnvironment["TEST_HAND"] = String(decoding: try JSONSerialization.data(withJSONObject: state), as: UTF8.self)
    app.launch()
    XCTAssertTrue(app.staticTexts["Player 1 won"].waitForExistence(timeout: 15))
    XCTAssertTrue(app.staticTexts["Game summary · 10 hands"].exists)
    XCTAssertTrue(app.staticTexts["Bids made"].exists)
  }

  func testCutThroatPlay() throws {
    let app = XCUIApplication()
    var state = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(Hands.auction.utf8)) as? [String: Any])
    let players = try XCTUnwrap(state["players"] as? [[String: Any]])
    state["players"] = Array(players.prefix(3))
    state["config"] = ["maxPlayers": 3, "teamCount": 3, "targetScore": 120]
    state["declarerSeat"] = 2
    state["dealerSeat"] = 1
    state["currentTrick"] = []
    state["suggestedCard"] = ["suit": "D", "rank": 2]
    app.launchEnvironment["TEST_HAND"] = String(decoding: try JSONSerialization.data(withJSONObject: state), as: UTF8.self)
    app.launch()
    let roster = app.staticTexts["auctionRoster"]
    XCTAssertTrue(roster.waitForExistence(timeout: 15))
    XCTAssertTrue(roster.label.contains("Cut-throat"))
    let first = app.buttons.matching(identifier: "legalCard").firstMatch
    XCTAssertFalse(first.label.contains("suggested"))
    app.buttons["Table menu"].tap()
    let toggle = app.switches["auctionHints"].firstMatch
    XCTAssertTrue(toggle.waitForExistence(timeout: 5))
    XCTAssertEqual(toggle.value as? String, "0")
    toggle.coordinate(withNormalizedOffset: CGVector(dx: 0.93, dy: 0.5)).tap()
    app.navigationBars.firstMatch.buttons["Done"].tap()
    XCTAssertTrue(first.waitForExistence(timeout: 5))
    XCTAssertTrue(first.label.contains("suggested"))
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
    if count == 7 {
      XCTAssertEqual(app.descendants(matching: .any)["turnedTrump"].label, "Trump, 7 of Hearts")
    }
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
    if count == 5 {
      XCTAssertTrue(first.exists)
      XCTAssertLessThan(first.frame.maxY, app.navigationBars["Table chat"].frame.minY)
    }
  }
}

extension PhoneTests {
  func testNewGameChoicesAndTutorial() throws {
    let app = XCUIApplication()
    app.launch()
    XCTAssertTrue(app.buttons["start"].waitForExistence(timeout: 15))
    for game in ["Bridge", "Hearts", "Spades", "Rummy"] {
      XCTAssertTrue(app.buttons[game].firstMatch.isHittable)
    }
    app.buttons["Bridge"].firstMatch.tap()
    XCTAssertTrue(app.staticTexts["Four deals · Duplicate scoring"].waitForExistence(timeout: 5))
    app.buttons["Tutorial"].firstMatch.tap()
    XCTAssertEqual(app.buttons["start"].label, "Start tutorial")
  }

  func testBridgeAuctionAndCoach() throws {
    let app = XCUIApplication()
    var state = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(Hands.auction.utf8)) as? [String: Any])
    state["gameType"] = "bridge"
    state["config"] = ["tutorial":true, "teamCount":2] as [String:Any]
    state["phase"] = "bidding"
    state["currentPlayerSeat"] = 0
    state["mySeat"] = 0
    state["controller"] = 0
    state["dealerSeat"] = 0
    state["currentTrick"] = [Any]()
    state["legalMoves"] = [Any]()
    state["legalBids"] = Array(0...35)
    state["myHand"] = (2...14).map { ["suit":"D","rank":$0] as [String:Any] }
    state.removeValue(forKey: "trumpSuit")
    let bridge: [String:Any] = ["calls":[Any](),"contract":"","vulnerable":[false,false]]
    let quiz: [String:Any] = ["question":"How many tricks does 3NT require?", "choices":["Nine","Three"],"answer":0,"why":"Add six to the level."]
    let guide: [String:Any] = ["title":"Bridge","rules":["Dealer starts."],"tip":"Choose a call.","moves":[Any](),"trump":[String](),"ranks":["Ace high"],"quiz":quiz]
    state["bridge"] = bridge
    state["guide"] = guide
    app.launchEnvironment["TEST_HAND"] = String(decoding:try JSONSerialization.data(withJSONObject:state),as:UTF8.self)
    app.launch()
    XCTAssertTrue(app.buttons["1NT"].waitForExistence(timeout:15))
    app.buttons["1NT"].tap()
    XCTAssertTrue(app.buttons["Confirm 1NT"].isEnabled)
    app.buttons["Coach"].tap()
    XCTAssertTrue(app.buttons["Test me"].waitForExistence(timeout:5))
    app.buttons["Test me"].tap()
    app.buttons["Nine"].tap()
    XCTAssertTrue(app.staticTexts["Correct. Add six to the level."].waitForExistence(timeout:5))
  }
}

extension PhoneTests {
  func testBearOffTraysRotateWithSelection() throws {
    let app = XCUIApplication()
    let device = XCUIDevice.shared
    device.orientation = .portrait
    defer { device.orientation = .portrait }
    var state = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(Hands.seven.utf8)) as? [String:Any])
    let players = try XCTUnwrap(state["players"] as? [[String:Any]])
    state["players"] = Array(players.prefix(2))
    state["gameType"] = "backgammon"
    state["config"] = ["maxPlayers":2,"targetScore":1]
    state["mySeat"] = 0
    state["currentPlayerSeat"] = 0
    state["myHand"] = [Any]()
    state["legalMoves"] = [Any]()
    state["currentTrick"] = [Any]()
    state["scores"] = [0,0]
    state["roundScores"] = [0,0]
    var points = Array(repeating:0, count:25)
    points[1] = 3
    points[4] = 6
    points[20] = -5
    points[23] = -7
    let board: [String:Any] = [
      "points":points,"bar":[0,0],"off":[6,3],"roll":[4,1],"remaining":[4,1],
      "moves":[["from":4,"to":0,"die":4],["from":1,"to":0,"die":1],["from":4,"to":3,"die":1]],
      "revision":12,"canUndo":false,"last":"Ivory rolled 4 and 1"
    ]
    state["backgammon"] = board
    let quiz: [String:Any] = ["question":"Which point is blocked?","choices":["Two","One"],"answer":0,"why":"A single checker can be hit."]
    let guide: [String:Any] = ["title":"Backgammon","rules":["Play both dice."],"tip":"Bear off.","moves":[Any](),"trump":[String](),"ranks":[String](),"quiz":quiz]
    state["guide"] = guide
    app.launchEnvironment["TEST_HAND"] = String(decoding:try JSONSerialization.data(withJSONObject:state),as:UTF8.self)
    app.launch()
    let mine = app.buttons["myOffTray"]
    let theirs = app.buttons["opponentOffTray"]
    XCTAssertTrue(mine.waitForExistence(timeout:15))
    XCTAssertTrue(mine.label.contains("6 of 15"))
    XCTAssertTrue(theirs.label.contains("3 of 15"))
    XCTAssertFalse(mine.isEnabled)
    app.buttons["Point 4, 6 checkers"].tap()
    XCTAssertTrue(mine.isEnabled)
    for orientation in [UIDeviceOrientation.portrait, .landscapeLeft] {
      device.orientation = orientation
      XCTAssertTrue(mine.isHittable)
      XCTAssertTrue(theirs.isHittable)
      XCTAssertTrue(app.buttons["Bear off"].isHittable)
      XCTAssertTrue(app.buttons["Point 3, 0 checkers"].isEnabled)
      // App-only captures can crop the rotated viewport to portrait bounds.
      let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
      image.name = orientation.isLandscape ? "Bear off landscape" : "Bear off portrait"
      image.lifetime = .keepAlways
      add(image)
    }
    mine.tap()
  }
}
