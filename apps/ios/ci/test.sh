#!/bin/bash
set -euo pipefail
mkdir -p build
phone=$(xcrun simctl list devices available -j | python3 -c 'import json,sys; print(next(d["udid"] for group in json.load(sys.stdin)["devices"].values() for d in group if d["name"].startswith("iPhone")))')
xcodebuild -quiet -project CardArena.xcodeproj -scheme CardArena -destination "platform=iOS Simulator,id=$phone" -resultBundlePath build/Simulator.xcresult -derivedDataPath build/Derived test
