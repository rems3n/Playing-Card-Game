#!/bin/bash
set -euo pipefail
cp ../mobile/assets/icon.png CardArena/Assets.xcassets/AppIcon.appiconset/Icon.png
xcodegen generate
