#!/usr/bin/env bash
# Checks a finished .apk of the Android app: that it is the app, for the Android levels, the processors and the
# permissions we mean, with our network settings in it, and ready for devices with 16 KB memory pages. No pull request
# builds the .apk, so a change that got lost on the way (Gradle merges manifests and shortens paths) shows here.
#
# It prints everything it reads first and judges afterwards, all points in one go: the log of a build is then enough
# to see what is wrong, also when a tool begins to write its output another way.
#
# Usage: bash scripts/check-android-apk.sh <file.apk> <folder of the Android build tools> <readelf> [--signed]
#   The build tools are those of an Android SDK (aapt2, zipalign, apksigner), readelf is the NDK's llvm-readelf or
#   that of binutils. --signed also checks the signature and shows the key's fingerprint.
set -euo pipefail
export LC_ALL=C

apk="${1:?the .apk}"
tools="${2:?the folder of the Android build tools}"
readelf="${3:?the readelf to use}"
signed="${4:-}"
if [ -n "$signed" ] && [ "$signed" != "--signed" ]; then echo "unknown option: $signed" >&2; exit 2; fi
if [ ! -f "$apk" ]; then echo "::error::There is no .apk at $apk."; exit 1; fi

# Linux has sha256sum; older versions of macOS have only shasum, which prints the same.
if ! command -v sha256sum > /dev/null; then
  if ! command -v shasum > /dev/null; then
    echo "::error::Neither sha256sum nor shasum was found: this script needs one of them to compute a SHA-256."
    exit 1
  fi
  sha256sum() { shasum -a 256; }
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

heading() { printf '\n== %s\n' "$1"; }
# Runs a command and keeps what it prints, errors too, for the judgement. Its failing doesn't end the script here.
keep() {
  local file="$work/$1"
  shift
  "$@" > "$file" 2>&1 || echo "(${1##*/} ended with exit code $?)" >> "$file"
}

heading "File"
echo "$(wc -c < "$apk" | tr -d ' ') bytes, SHA-256 $(sha256sum < "$apk" | cut -d ' ' -f 1)"

heading "aapt2 dump badging"
keep badging "$tools/aapt2" dump badging "$apk"
cat "$work/badging"

# The permissions we mean, one of them for Android 12 and earlier alone. The app has no others, but for one that AndroidX
# adds and that gives it nothing: its own name stands before it, and it only keeps other apps from sending messages to some
# of its receivers.
ours="INTERNET ACCESS_LOCAL_NETWORK RECORD_AUDIO MODIFY_AUDIO_SETTINGS POST_NOTIFICATIONS RECEIVE_BOOT_COMPLETED USE_EXACT_ALARM ACCESS_NETWORK_STATE"
for name in $ours; do echo "uses-permission: name='android.permission.$name'"; done > "$work/ours"
older="uses-permission: name='android.permission.SCHEDULE_EXACT_ALARM' maxSdkVersion='32'"
echo "$older" >> "$work/ours"
androidx="uses-permission: name='app.whispmind.android.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION'"
heading "Other permissions (from libraries)"
{ grep '^uses-permission' "$work/badging" || true; } | { grep -vxFf "$work/ours" || true; } > "$work/others"
if [ -s "$work/others" ]; then cat "$work/others"; else echo "none"; fi

heading "aapt2 dump xmltree, AndroidManifest.xml"
keep manifest "$tools/aapt2" dump xmltree --file AndroidManifest.xml "$apk"
cat "$work/manifest"

# The manifest names the network settings by a number, and the list of resources has the file for it: a release build
# may shorten its path (res/8G.xml).
heading "Network settings"
keep resources "$tools/aapt2" dump resources "$apk"
id=$(sed -n 's/.*:networkSecurityConfig([0-9a-fx]*)=@\(0x[0-9a-f]*\).*/\1/p' "$work/manifest")
awk -v id="$id" '$1 == "resource" || $1 == "type" { ours = id != "" && $2 == id } ours' "$work/resources" > "$work/resource"
cat "$work/resource"
path=$(sed -n 's/.*(file) \([^ ]*\) .*/\1/p' "$work/resource")
: > "$work/settings"
if [ -n "$path" ] && [ "$(printf '%s\n' "$path" | wc -l)" -eq 1 ]; then
  echo "In the .apk: $path"
  keep settings "$tools/aapt2" dump xmltree --file "$path" "$apk"
  cat "$work/settings"
else
  path=""
fi

# The widgets, each with a file of its own for Android 16 and later that keeps it off the lock screen.
heading "Widgets"
: > "$work/categories"
for name in today tasks quick list; do
  file=$(awk -v name="xml/widget_$name" '$1 == "resource" { ours = $3 == name } ours && $1 == "(v36)" { print $3 }' "$work/resources")
  category=none
  if [ -n "$file" ]; then
    keep widget "$tools/aapt2" dump xmltree --file "$file" "$apk"
    category=$(sed -n 's/.*:widgetCategory([0-9a-fx]*)=\(0x[0-9a-f]*\).*/\1/p' "$work/widget")
  fi
  echo "$name ${category:-none}" >> "$work/categories"
done
cat "$work/categories"

# Which parts of the app other apps can start.
heading "Open to other apps"
awk '/^ *E: / { part = $2; name = "" }
  part !~ /^(activity|activity-alias|service|receiver|provider)$/ { next }
  /:name\(/ && name == "" { split($0, cut, "\""); name = cut[2] }
  /:exported\([0-9a-fx]*\)=true/ { print name }' "$work/manifest" > "$work/open"
cat "$work/open"

heading "Native libraries"
keep libraries unzip -l "$apk" 'lib/*'
cat "$work/libraries"
mkdir "$work/files"
unzip -q "$apk" 'lib/*' -d "$work/files" || true
folders=$({ ls "$work/files/lib" 2> /dev/null || true; } | tr '\n' ' ')

heading "zipalign -c -P 16 -v 4 (the libraries and the result)"
aligned=1
"$tools/zipalign" -c -P 16 -v 4 "$apk" > "$work/zipalign" 2>&1 || aligned=
grep -E ' lib/|BAD|^Verif' "$work/zipalign" || cat "$work/zipalign"

heading "readelf -lW"
unfit=""
while IFS= read -r library; do
  name="${library#"$work/files/"}"
  keep segments "$readelf" -lW "$library"
  echo "$name"
  grep -E '^ *(LOAD|GNU_RELRO) ' "$work/segments" || cat "$work/segments"
  # The alignment is the last column, a hexadecimal number.
  alignments=$(awk '$1 == "LOAD" { print $NF }' "$work/segments" | sort -u)
  for alignment in ${alignments:-none}; do
    if ! [[ "$alignment" =~ ^0x[0-9a-f]+$ ]] || ((alignment == 0 || alignment % 0x4000 != 0)); then
      unfit="$unfit $name ($alignment)"
    fi
  done
done < <(find "$work/files" -name '*.so' | sort)

signature=1
if [ -n "$signed" ]; then
  heading "apksigner verify"
  "$tools/apksigner" verify --verbose --print-certs "$apk" 2>&1 || signature=
fi

heading "Result"
failed=
wrong() { echo "::error::The .apk is not as expected: $1"; failed=1; }
has() { grep -qF -- "$2" "$work/$1"; }

has badging "package: name='app.whispmind.android' " || wrong "its package is not app.whispmind.android."
# aapt2 calls it sdkVersion up to the build tools of Android 14, minSdkVersion since.
grep -qxE "(minSdkVersion|sdkVersion):'24'" "$work/badging" || wrong "its minimum level is not 24 (Android 7)."
has badging "targetSdkVersion:'37'" || wrong "its target level is not 37 (Android 17)."
for name in $ours; do
  grep -qxF -- "uses-permission: name='android.permission.$name'" "$work/badging" || wrong "it does not name the permission $name."
done
grep -qxF -- "$older" "$work/badging" || wrong "it does not name the permission SCHEDULE_EXACT_ALARM, for Android 12 and earlier alone."
while IFS= read -r other; do
  [ "$other" = "$androidx" ] || wrong "it names another permission: $other"
done < "$work/others"
# Else a store offers it only to devices that have one.
grep -qx " *uses-feature-not-required: name='android.hardware.microphone'" "$work/badging" || wrong "it does not say that it runs without a microphone."
# Else Android tells it that the phone has no speech recognition, no voice and no camera app.
for service in android.speech.RecognitionService android.intent.action.TTS_SERVICE android.media.action.IMAGE_CAPTURE; do
  has manifest "=\"$service\"" || wrong "its manifest does not say that it looks for $service."
done
# What hands the camera app the place for a photo, by the name that the web view calls it by. Tauri's template brings it. Without it,
# "Take a photo" in a form opens the list of files.
has manifest '="app.whispmind.android.fileprovider"' || wrong "its manifest has no file provider for photos (app.whispmind.android.fileprovider)."
# Else no reminder comes with the app closed, and no widget is there. The build may shorten names, but not those the manifest has.
for part in NoticesReceiver NoticesJob WidgetPress WidgetRowsService WidgetSetup TodayWidget TasksWidget QuickWidget ListWidget; do
  has manifest "=\"app.whispmind.android.$part\"" || wrong "its manifest does not name $part."
done
open=$({ grep '^app\.whispmind\.' "$work/open" || true; } | tr '\n' ' ')
[ "$open" = "app.whispmind.android.MainActivity " ] || wrong "of its own parts, other apps can start not the window alone, but: ${open:-none}"
has manifest '="android.app.shortcuts"' || wrong "its manifest does not name the shortcuts of its icon."
while read -r name category; do
  # home_screen and not_keyguard
  [[ "$category" =~ ^0x0*9$ ]] || wrong "its widget $name may be shown on the lock screen (category $category)."
done < "$work/categories"
if has badging "application-debuggable"; then wrong "it can be debugged."; fi
for abi in arm64-v8a x86_64; do
  grep '^native-code:' "$work/badging" | grep -qF "'$abi'" || wrong "it does not name $abi among its processors."
done
[ -n "$id" ] || wrong "its manifest names no network settings (networkSecurityConfig)."
if has manifest "usesCleartextTraffic"; then wrong "its manifest has the switch for plain HTTP (usesCleartextTraffic)."; fi
if [ -z "$path" ]; then
  wrong "the file of its network settings was not found among its resources."
else
  has settings "cleartextTrafficPermitted=true" || wrong "its network settings do not allow plain HTTP."
  has settings 'src="system"' || wrong "its network settings do not trust the system's certificate authorities."
  has settings 'src="user"' || wrong "its network settings do not trust the certificate authorities added on the device."
fi
[ "$folders" = "arm64-v8a x86_64 " ] || wrong "its libraries are not for arm64-v8a and x86_64 alone, but for: ${folders:-none}"
[ -n "$aligned" ] || wrong "zipalign finds it not aligned for 16 KB pages."
[ -z "$unfit" ] || wrong "libraries whose segments are not aligned to 16 KB (0x4000):$unfit"
[ -n "$signature" ] || wrong "apksigner does not accept its signature."

if [ -n "$failed" ]; then exit 1; fi
echo "The .apk is as expected."
