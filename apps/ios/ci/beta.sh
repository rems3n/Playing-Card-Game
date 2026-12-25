#!/bin/bash
# Ephemeral GitHub macOS runner. Scope manual signing to the app's Release target.
set -euo pipefail
umask 077
: "${ASC_KEY_ID:?Missing ASC_KEY_ID in ios-beta}"
: "${ASC_PRIVATE_KEY:?Missing ASC_PRIVATE_KEY in ios-beta}"
: "${ASC_ISSUER_ID:?Missing ASC_ISSUER_ID in ios-beta}"
: "${APPLE_TEAM_ID:?Missing APPLE_TEAM_ID in ios-beta}"
: "${IOS_CERTIFICATE_P12:?Missing IOS_CERTIFICATE_P12 in ios-beta}"
: "${IOS_CERTIFICATE_PASSWORD:?Missing IOS_CERTIFICATE_PASSWORD in ios-beta}"
: "${IOS_PROFILE:?Missing IOS_PROFILE in ios-beta}"
bundle=Com.cardarena1212.app
[[ "$APPLE_TEAM_ID" =~ ^[A-Z0-9]{10}$ && "$ASC_KEY_ID" =~ ^[A-Za-z0-9]+$ ]] || exit 2

temp=$(mktemp -d)
kc="$temp/gusty.keychain-db"
installed=''
cleanup() {
  if [[ -n "$installed" ]]; then rm -f "$installed"; fi
  security delete-keychain "$kc" >/dev/null 2>&1 || true
  rm -rf "$temp"
}
trap cleanup EXIT

key="$temp/AuthKey_${ASC_KEY_ID}.p8"
printf '%s\n' "$ASC_PRIVATE_KEY" > "$key"
printf '%s' "$IOS_CERTIFICATE_P12" | /usr/bin/base64 -D > "$temp/dist.p12"
printf '%s' "$IOS_PROFILE" | /usr/bin/base64 -D > "$temp/app.mobileprovision"
unset ASC_PRIVATE_KEY IOS_CERTIFICATE_P12 IOS_PROFILE

pass=$(openssl rand -hex 32)
security create-keychain -p "$pass" "$kc"
security set-keychain-settings -lut 7200 "$kc"
security unlock-keychain -p "$pass" "$kc"
security import "$temp/dist.p12" -k "$kc" -P "$IOS_CERTIFICATE_PASSWORD" -T /usr/bin/codesign -T /usr/bin/security
unset IOS_CERTIFICATE_PASSWORD
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$pass" "$kc" >/dev/null
security list-keychains -d user -s "$kc" "$HOME/Library/Keychains/login.keychain-db"
identity=$(security find-identity -v -p codesigning "$kc" | awk '/(iPhone|Apple) Distribution:/ {print $2}')
[[ "$identity" =~ ^[A-Fa-f0-9]{40}$ ]] || { echo 'Expected one valid distribution certificate'; exit 3; }

security cms -D -i "$temp/app.mobileprovision" > "$temp/profile.plist"
uuid=$(python3 - "$temp/profile.plist" "$APPLE_TEAM_ID.$bundle" "$identity" <<'PY'
import datetime, hashlib, plistlib, sys, uuid
with open(sys.argv[1], 'rb') as f:
    p = plistlib.load(f)
e = p["Entitlements"]
if (e["application-identifier"] != sys.argv[2] or e.get("get-task-allow")
        or p.get("ProvisionedDevices") or p.get("ProvisionsAllDevices")
        or not e.get("beta-reports-active")):
    sys.exit("Expected the Gusty's Cards App Store profile")
if p["ExpirationDate"] <= datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None):
    sys.exit("Distribution profile has expired")
if sys.argv[3].lower() not in [hashlib.sha1(cert).hexdigest() for cert in p["DeveloperCertificates"]]:
    sys.exit("Provisioning profile does not match signing certificate")
uuid.UUID(p["UUID"])
print(p["UUID"])
PY
)
profileName=$(/usr/libexec/PlistBuddy -c 'Print :Name' "$temp/profile.plist")
[[ "$profileName" =~ ^[A-Za-z0-9._\ -]+$ ]] || { echo 'Use a simple provisioning profile name'; exit 4; }
profiles="$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles"
mkdir -p "$profiles"
[[ ! -e "$profiles/$uuid.mobileprovision" ]] || exit 4
installed="$profiles/$uuid.mobileprovision"
cp "$temp/app.mobileprovision" "$installed"
echo 'Verified and installed the App Store profile and distribution identity.'

archive="$temp/CardArena.xcarchive"
build="${GITHUB_RUN_NUMBER:-1}.${GITHUB_RUN_ATTEMPT:-1}"
xcodebuild -quiet -project CardArena.xcodeproj -scheme CardArena -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$archive" \
  CURRENT_PROJECT_VERSION="$build" IOS_TEAM="$APPLE_TEAM_ID" IOS_PROFILE_NAME="$profileName" archive
python3 -c 'import plistlib,sys; assert plistlib.load(open(sys.argv[1], "rb"))["UIDeviceFamily"] == [1], "Expected an iPhone-only archive"' \
  "$archive/Products/Applications/CardArena.app/Info.plist"
python3 -c 'import plistlib,sys; assert plistlib.load(open(sys.argv[1], "rb")).get("ITSAppUsesNonExemptEncryption") is False, "Missing internal beta declaration"' \
  "$archive/Products/Applications/CardArena.app/Info.plist"
echo 'Archive complete. Starting App Store Connect upload.'
cat >"$temp/ExportOptions.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>method</key><string>app-store-connect</string>
<key>destination</key><string>upload</string>
<key>teamID</key><string>$APPLE_TEAM_ID</string>
<key>signingStyle</key><string>manual</string>
<key>signingCertificate</key><string>$identity</string>
<key>provisioningProfiles</key><dict><key>$bundle</key><string>$profileName</string></dict>
<key>manageAppVersionAndBuildNumber</key><true/>
<key>uploadSymbols</key><true/>
</dict></plist>
PLIST
xcodebuild -exportArchive -archivePath "$archive" -exportPath "$temp/Export" \
  -exportOptionsPlist "$temp/ExportOptions.plist" -allowProvisioningUpdates \
  -authenticationKeyPath "$key" -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "$ASC_ISSUER_ID"
