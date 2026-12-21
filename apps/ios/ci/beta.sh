#!/bin/bash
# Run only for a protected, explicit beta release. Apple handles the distribution
# certificate and provisioning through Xcode's automatic signing.
set -euo pipefail
: "${ASC_KEY_ID:?Set the App Store Connect key ID in ios-beta}"
: "${ASC_PRIVATE_KEY:?Set the App Store Connect key contents in ios-beta}"
: "${ASC_ISSUER_ID:?Set the App Store Connect issuer ID in ios-beta}"
: "${APPLE_TEAM_ID:?Set the developer team identifier in ios-beta}"
BUNDLE_ID=${BUNDLE_ID:-Com.cardarena1212.app}
umask 077
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
key="$temp/AuthKey_${ASC_KEY_ID}.p8"
printf '%s\n' "$ASC_PRIVATE_KEY" > "$key"
unset ASC_PRIVATE_KEY
auth=(-allowProvisioningUpdates -authenticationKeyPath "$key" -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID")
archive="$temp/CardArena.xcarchive"
build="${GITHUB_RUN_NUMBER:-1}.${GITHUB_RUN_ATTEMPT:-1}"
xcodebuild -quiet -project CardArena.xcodeproj -scheme CardArena -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$archive" \
  CURRENT_PROJECT_VERSION="$build" PRODUCT_BUNDLE_IDENTIFIER="$BUNDLE_ID" \
  DEVELOPMENT_TEAM="$APPLE_TEAM_ID" CODE_SIGN_STYLE=Automatic "${auth[@]}" archive
cat >"$temp/ExportOptions.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>method</key><string>app-store-connect</string>
<key>destination</key><string>upload</string>
<key>teamID</key><string>$APPLE_TEAM_ID</string>
<key>signingStyle</key><string>automatic</string>
<key>manageAppVersionAndBuildNumber</key><true/>
<key>uploadSymbols</key><true/>
</dict></plist>
PLIST
xcodebuild -exportArchive -archivePath "$archive" -exportPath "$temp/Export" \
  -exportOptionsPlist "$temp/ExportOptions.plist" "${auth[@]}"
