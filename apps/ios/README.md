# Gusty’s Cards for iPhone

Native SwiftUI client for Auction 45s, Seven-Six and Backgammon. Runs on iOS 17 or newer. The Railway game server deals the cards, tells each player which actions are legal and computes scores. The web and iPhone clients can use the same table. Games need a network connection, including practice with bots.

## Start a game

In Play, choose a game and tap Host or Practice. Enter a name and tap the start button. Backgammon always uses two seats. Join takes a code and opens the game selected by the host. Share the host's invitation with other players. The HTTPS link works on the web. In the app, choose Join and paste that link or enter the code. The app also accepts cardarena://room/<code>. An account is optional. Sign in with your web username to use saved friends and game history. Save your recovery code separately.

## Automated checks

Pushes touching this directory or the iOS workflow on feature/cardarena-ios or main run the core Swift tests, generate the Xcode project, compile with Xcode and run the iPhone simulator tests. The simulator tests use anonymous bot hands from the real game engine. They check card selection before a move leaves the phone. Look in the simulator-results artifact for the XCTest result bundle and screenshots. GitHub bills macOS runner usage according to the repository plan.

For local development use Xcode 26, Homebrew and XcodeGen. From this directory run

```sh
brew install xcodegen
swift test
bash ci/prepare.sh
bash ci/test.sh build
bash ci/test.sh simulator
```

The account integration check creates two throwaway profiles on a local development stack only. Start the development web and game servers with a disposable database on ports 3000 and 3001, then run

```sh
swiftc Core/*.swift ci/AccountCheck.swift -o /tmp/arena-check
/tmp/arena-check
```

## Connect Apple once

The registered iPhone app is **Gusty’s Cards**, bundle ID `Com.cardarena1212.app`. Use the existing App Store Connect record. Keep CardArena as the internal Xcode scheme and the URL scheme for previously shared links.

The dedicated App Manager team key authenticates uploads. A separate iOS Distribution identity signs the app with its App Store profile. Team keys can affect other apps, and the certificate can sign other apps with matching profiles. Keep these credentials in the [ios-beta environment](https://github.com/rems3n/Playing-Card-Game/settings/environments/31540746314/edit), restricted to feature/cardarena-ios. Only trusted maintainers should be able to write to that branch. Never commit credentials or print their values.

| Type | Name | Value |
| --- | --- | --- |
| Environment secret | ASC_KEY_ID | Key ID from Apple's team key list |
| Environment secret | ASC_ISSUER_ID | Issuer ID shown above the team key list |
| Environment secret | ASC_PRIVATE_KEY | Entire contents of the downloaded .p8 including both delimiter lines, preserving newlines |
| Environment secret | APPLE_TEAM_ID | Team ID from [Membership](https://developer.apple.com/account/). An existing variable of this name also works. |
| Environment secret | IOS_CERTIFICATE_P12 | Base64 of the password-protected distribution certificate and private key (.p12) |
| Environment secret | IOS_CERTIFICATE_PASSWORD | Password for the .p12 |
| Environment secret | IOS_PROFILE | Base64 of the matching App Store .mobileprovision |

Renew the signing identity and matching profile before December 23, 2027. Replace the last three secrets together and verify a new upload before retiring the old identity.

To check which settings are present, start the final commit message of an iOS change with `[ios-setup] ` on the iOS branch. This diagnostic reports only missing names. It does not sign a build or contact Apple.

## Ship a beta

Start the last commit message of a push touching apps/ios or the iOS workflow on feature/cardarena-ios with `[ios-beta] `. Other pushes never upload. Watch [Actions](https://github.com/rems3n/Playing-Card-Game/actions). After validation passes, the release job checks the profile against the bundle, team, certificate and expiry, signs the archive and uploads to App Store Connect. On exit it removes the temporary keychain, API key and profile. The release job also checks that Apple reports IN_BETA_TESTING. Use an [ios-status] commit for a read-only status check. Reassess the internal export setting and archive check before changing encryption or distribution.

Owner Beta is set up for automatic internal distribution. Install TestFlight on your phone and enable automatic updates for Gusty’s Cards. Use an external group for friends and family who do not have an App Store Connect role. Complete any required beta review and export compliance steps. Never give testers developer access just to play.

Before inviting others, verify a mixed web and iPhone game, returning from the background, voice notes in both directions, call permissions, the smallest supported display, large text and VoiceOver on a physical iPhone. Before any public App Store submission, address account deletion, chat reporting and blocking, privacy disclosures and distribution requirements. This workflow does not submit to the public App Store.
