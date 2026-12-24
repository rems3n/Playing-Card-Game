#!/bin/bash
set -euo pipefail
mkdir -p build
phone=$(xcrun simctl list devices available -j | python3 -c 'import json,sys; phones=[d for k,g in json.load(sys.stdin)["devices"].items() if "iOS" in k for d in g if d["name"].startswith("iPhone")]; print(next((d for d in phones if d["name"]=="iPhone 17"), phones[0])["udid"])')
args=(-quiet -project CardArena.xcodeproj -scheme CardArena -destination "platform=iOS Simulator,id=$phone" -derivedDataPath build/Derived -parallel-testing-enabled NO)
if [ "$1" = build ]; then
  xcrun simctl boot "$phone" || xcrun simctl bootstatus "$phone"
  xcodebuild "${args[@]}" build-for-testing
  plist=build/Derived/Build/Products/Debug-iphonesimulator/CardArena.app/Info.plist
  [[ "$(plutil -extract CFBundleIdentifier raw -o - "$plist")" == "Com.cardarena1212.app" ]]
  python3 -c 'import plistlib,sys; assert plistlib.load(open(sys.argv[1], "rb"))["UIDeviceFamily"] == [1], "Expected an iPhone-only app"' "$plist"
  [[ "$(plutil -extract CFBundleDisplayName raw -o - "$plist")" == "Gusty’s Cards" ]]
else
  xcodebuild "${args[@]:1}" -resultBundlePath build/Simulator.xcresult test-without-building
  xcrun xcresulttool get test-results summary --path build/Simulator.xcresult > build/tests.json
  python3 -c 'import json; s=json.load(open("build/tests.json")); print(s["result"], s["passedTests"], "iPhone tests passed"); assert s["passedTests"] >= 3 and s["failedTests"] == 0'
fi
