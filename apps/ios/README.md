# Gusty’s Cards for iPhone

Native SwiftUI client for Auction 45s and Seven-Six. Runs on iOS 17 or newer. The Railway game server deals the cards, tells each player which actions are legal and computes scores. The web and iPhone clients can use the same table. Games need a network connection, including practice with bots.

## Start a game

Choose Host or Practice, enter a name, select the game and number of seats, then tap the large button. Share the host's invitation with other players. The HTTPS link works on the web. In the app, choose Join and paste that link or enter the code. The app also accepts cardarena://room/<code>. An account is optional. Sign in with your web username to use saved friends and game history. Save your recovery code separately.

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

1. In [Users and Access → Integrations](https://appstoreconnect.apple.com/access/integrations/api) request API access if needed. Generate a dedicated **Team** key for this workflow. Use the least access sufficient for provisioning, signing and uploading. Start with App Manager. Check permission for cloud-managed distribution certificates if Apple rejects signing. A team key can affect other apps on the team. Download the private key once and store it securely.
2. Open the [environment](https://github.com/rems3n/Playing-Card-Game/settings/environments) called `ios-beta` or create it if absent. Restrict deployment to trusted branches (initially `feature/cardarena-ios`) or protected release tags. Add the following entries directly in GitHub. Never put the private key in source, a chat, a screenshot or an issue.

| Type | Name | Value |
| --- | --- | --- |
| Environment secret | ASC_KEY_ID | Key ID from Apple's team key list |
| Environment secret | ASC_ISSUER_ID | Issuer ID shown above the team key list |
| Environment secret | ASC_PRIVATE_KEY | Entire contents of the downloaded .p8 including both delimiter lines, preserving newlines |
| Environment secret | APPLE_TEAM_ID | Team ID from [Membership](https://developer.apple.com/account/). An existing variable of this name also works. |
| Environment variable | BUNDLE_ID | Only needed if different from Com.cardarena1212.app |

If environments are unavailable on your GitHub plan, use the same names in [Actions secrets](https://github.com/rems3n/Playing-Card-Game/settings/secrets/actions) and [Actions variables](https://github.com/rems3n/Playing-Card-Game/settings/variables/actions) only if all workflows and writers are trusted. Repository secrets have a wider scope.

To check which settings are present, start the final commit message of an iOS change with `[ios-setup] ` on the iOS branch. This diagnostic reports only missing names. It does not sign a build or contact Apple.

## Ship a beta

After Apple setup, update a file under apps/ios with the release notes and start the push's final commit message with `[ios-beta] ` on an allowed branch. Alternatively push a trusted `ios-beta-*` tag at a tested commit if the environment allows it. Ordinary development commits never upload. Watch [Actions](https://github.com/rems3n/Playing-Card-Game/actions). Validation must pass before the release job can request Apple credentials. That job archives the app, asks Xcode for automatic signing, and uploads to App Store Connect. The temporary key is removed on exit. Apple processing and compliance prompts happen after upload.

Create an internal TestFlight group with automatic distribution enabled and add yourself. Install TestFlight on your phone and enable automatic updates for Gusty’s Cards. Use an external group for friends and family who do not have an App Store Connect role. Complete any required beta review and export compliance steps. Never give testers developer access just to play.

Before inviting others, verify a mixed web and iPhone game, returning from the background, voice notes in both directions, call permissions, the smallest supported display, large text and VoiceOver on a physical iPhone. Before any public App Store submission, address account deletion, chat reporting and blocking, privacy disclosures and distribution requirements. This workflow does not submit to the public App Store.
