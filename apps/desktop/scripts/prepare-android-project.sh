#!/usr/bin/env bash
# Makes the Android project that `tauri android init` generates (src-tauri/gen/android, not in the repository) the
# project of Whispmind's app. Three things change:
#   - our activity (android/MainActivity.kt) takes the place of the generated one: it keeps the page clear of the
#     system bars and asks for the local network; beside it goes what lets the pages of a server hear and read aloud with
#     what the phone itself has (android/Speech.kt), what shows notifications (android/Notices.kt and NoticeKeeper.kt, with
#     their sign, android/ic_notice.xml), the widgets for the home screen (android/Widget….kt, and all of android/res),
#     what both share (android/Servers.kt), and what opens links to other websites in the browser (android/Links.kt);
#   - our network settings (android/network_security_config.xml) take the place of the manifest's switch for plain HTTP, and
#     beside them it says that the app's own views, such as the widgets, run from right to left where the language does;
#   - the manifest names the permissions for the local network, for the microphone and for notifications, says that the app
#     also runs without a microphone, and that it looks for the phone's speech recognition, its voices and its camera app, and names what
#     Android may start of the app without its window: for a reminder, after a restart, to ask the servers what is new, and
#     for a widget, one of which has a setup (WidgetSetup). The activity names what holding the app's icon offers (android/res/xml/shortcuts.xml).
#
# What is replaced here belongs to Tauri's template, which can change with every update of @tauri-apps/cli. So every
# check comes before the first write: a template other than the one these changes were written for stops the build and
# leaves the project as it was, rather than lose something of the template unseen.
#
# Usage, from apps/desktop:
#   ANDROID_ACTIVITY_SHA256=<hash> bash scripts/prepare-android-project.sh src-tauri/gen/android
#     after `tauri android init`, once. The hash is that of the generated MainActivity.kt; it is kept in
#     .github/workflows/desktop.yml.
#   bash scripts/prepare-android-project.sh --verify src-tauri/gen/android
#     after `tauri android build`: the changes are still in the project.
set -euo pipefail
export LC_ALL=C

verify_only=
if [ "${1:-}" = "--verify" ]; then verify_only=1; shift; fi
project="${1:?the folder of the generated Android project}"

ours="$(cd "$(dirname "${BASH_SOURCE[0]}")/../android" && pwd)"
main="$project/app/src/main"
manifest="$main/AndroidManifest.xml"
settings="$main/res/xml/network_security_config.xml"
sign="$main/res/drawable/ic_notice.xml"

package_line='package app.whispmind.android'
target_line='        targetSdk = 37'
internet_line='    <uses-permission android:name="android.permission.INTERNET" />'
network_line='    <uses-permission android:name="android.permission.ACCESS_LOCAL_NETWORK" />'
# For the voice chat: when a page asks for the microphone, wry asks Android for both permissions, and refuses the page if
# one of them is not in the manifest. Without the last line, a store would offer the app only to devices that have a
# microphone.
record_line='    <uses-permission android:name="android.permission.RECORD_AUDIO" />'
audio_line='    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />'
microphone_line='    <uses-feature android:name="android.hardware.microphone" android:required="false" />'
# To show notifications (asked for from Android 13 on). The others are granted without a question: to be started again after
# a restart of the phone, to be woken at the time of a reminder and not a while later (the first for Android 12 only, where
# the second is not known yet), and to have Android wait for a network before it lets the app ask the servers.
notices_lines=(
  '    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />'
  '    <uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />'
  '    <uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" android:maxSdkVersion="32" />'
  '    <uses-permission android:name="android.permission.USE_EXACT_ALARM" />'
  '    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />'
)
# From Android 11 on, an app is told that there is no speech recognition, no voice and no camera app unless it names what it looks for.
# The camera app takes the photo for a form, so the app needs no permission for the camera: named here, the web view would ask for it.
queries_lines=(
  '    <queries>'
  '        <intent><action android:name="android.speech.RecognitionService" /></intent>'
  '        <intent><action android:name="android.intent.action.TTS_SERVICE" /></intent>'
  '        <intent><action android:name="android.media.action.IMAGE_CAPTURE" /></intent>'
  '    </queries>'
)
added_lines=("$network_line" "$record_line" "$audio_line" "$microphone_line" "${notices_lines[@]}" "${queries_lines[@]}")
# Inside the application: no other app can call them. Android sends the receivers what the filters name, lets the job and the
# rows of a widget be fetched by itself alone, and opens the setup for the home screen.
application_line='    </application>'
parts_lines=(
  '        <receiver android:name=".NoticesReceiver" android:exported="false">'
  '            <intent-filter>'
  '                <action android:name="android.intent.action.BOOT_COMPLETED" />'
  '                <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />'
  '                <action android:name="android.intent.action.TIME_SET" />'
  '                <action android:name="android.intent.action.TIMEZONE_CHANGED" />'
  '                <action android:name="android.intent.action.LOCALE_CHANGED" />'
  '                <action android:name="android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED" />'
  '            </intent-filter>'
  '        </receiver>'
  '        <service android:name=".NoticesJob" android:exported="false" android:permission="android.permission.BIND_JOB_SERVICE" />'
  '        <receiver android:name=".WidgetPress" android:exported="false" />'
  '        <service android:name=".WidgetRowsService" android:exported="false" android:permission="android.permission.BIND_REMOTEVIEWS" />'
  '        <activity android:name=".WidgetSetup" android:exported="false" android:label="@string/widget_list" android:theme="@style/Setup" android:excludeFromRecents="true" android:taskAffinity="" android:windowSoftInputMode="adjustResize" android:configChanges="orientation|screenSize|smallestScreenSize|screenLayout|keyboard|keyboardHidden" />'
)
# Android lists the widgets by their label. It sends them what the filter names although no other app can.
for name in Today Tasks Quick List; do
  parts_lines+=(
    "        <receiver android:name=\".${name}Widget\" android:exported=\"false\" android:label=\"@string/widget_${name,,}\">"
    '            <intent-filter>'
    '                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />'
    '            </intent-filter>'
    "            <meta-data android:name=\"android.appwidget.provider\" android:resource=\"@xml/widget_${name,,}\" />"
    '        </receiver>'
  )
done
# At the end of the activity, the only one there is.
activity_line='        </activity>'
shortcuts_line='            <meta-data android:name="android.app.shortcuts" android:resource="@xml/shortcuts" />'
# What goes beside the activity, and into the folder of resources.
beside=(Speech.kt Links.kt Notices.kt NoticeKeeper.kt Servers.kt WidgetRows.kt WidgetKept.kt WidgetKeeper.kt Widgets.kt WidgetChoices.kt WidgetSetup.kt)
resources() { (cd "$ours/res" && find . -type f | sort | cut -c3-); }
# As it stands in the manifest: Gradle fills the braces in, not this script.
cleartext='android:usesCleartextTraffic="${usesCleartextTraffic}"'
reference='android:networkSecurityConfig="@xml/network_security_config"'
# Without it, Android mirrors nothing for Arabic, and the start of a line stays on the left.
mirrored='android:supportsRtl="true"'

# Stops the build: what was expected and found, then the file in question, if one is given.
changed() {
  echo "::error::Tauri's Android template changed: $1; read the new template, then adapt apps/desktop/scripts/prepare-android-project.sh (docs/DESKTOP.md, Android)"
  if [ -n "${2:-}" ]; then cat "$2"; fi
  exit 1
}
# How many lines of a file are exactly this one, and how often a text is in a file.
lines() { grep -cxF -- "$1" "$2" || true; }
times() { { grep -oF -- "$1" "$2" || true; } | wc -l | tr -d ' '; }
# The activity, wherever the template puts it: one path a line.
activities() { if [ -d "$main/java" ]; then find "$main/java" -name MainActivity.kt; fi; }

# Right after the changes, and again after the build: `tauri android build` works on the same project and could write
# its files again.
verify() {
  local wrong="" activity line name
  activity=$(activities)
  if [ ! -f "$manifest" ]; then
    wrong="there is no AndroidManifest.xml"
  elif [ "$(times "$reference" "$manifest")" -ne 1 ] || [ "$(times android:usesCleartextTraffic "$manifest")" -ne 0 ]; then
    wrong="the manifest does not name the network settings once, or has the switch for plain HTTP"
  elif [ "$(times "$mirrored" "$manifest")" -ne 1 ]; then
    wrong="the manifest does not say once that the app supports languages from right to left (supportsRtl)"
  elif ! cmp -s "$ours/network_security_config.xml" "$settings"; then
    wrong="res/xml/network_security_config.xml is not apps/desktop/android/network_security_config.xml"
  elif [ ! -f "$activity" ] || ! cmp -s "$ours/MainActivity.kt" "$activity"; then
    wrong="MainActivity.kt is not apps/desktop/android/MainActivity.kt"
  elif ! cmp -s "$ours/ic_notice.xml" "$sign"; then
    wrong="res/drawable/ic_notice.xml is not apps/desktop/android/ic_notice.xml"
  else
    for name in "${beside[@]}"; do
      cmp -s "$ours/$name" "$(dirname "$activity")/$name" || wrong="$name is not apps/desktop/android/$name"
    done
    while IFS= read -r name; do
      cmp -s "$ours/res/$name" "$main/res/$name" || wrong="res/$name is not apps/desktop/android/res/$name"
    done < <(resources)
    [ "$(grep -xF -B 1 -- "$activity_line" "$manifest" || true)" = "$shortcuts_line
$activity_line" ] || wrong="the activity in the manifest does not end with the app's shortcuts"
    for line in "${added_lines[@]}"; do
      [ "$(lines "$line" "$manifest")" -eq 1 ] || wrong="the manifest does not have this line once: ${line#"${line%%[! ]*}"}"
    done
    [ "$(grep -xF -B "${#parts_lines[@]}" -- "$application_line" "$manifest" || true)" = "$(printf '%s\n' "${parts_lines[@]}" "$application_line")" ] ||
      wrong="the manifest does not end its application with the parts for notifications and widgets (NoticesReceiver, NoticesJob, WidgetPress, WidgetRowsService, WidgetSetup, the widgets)"
  fi
  if [ -n "$wrong" ]; then
    echo "::error::The Android project does not hold Whispmind's changes: $wrong. After a build this means that the build wrote the project's files again: apps/desktop/scripts/prepare-android-project.sh then has to make its changes at another point."
    exit 1
  fi
}

if [ -n "$verify_only" ]; then
  verify
  echo "The Android project still holds Whispmind's changes."
  exit 0
fi

# Our own side first: what is wrong here is not the template's doing.
if [ -z "${ANDROID_ACTIVITY_SHA256:-}" ]; then
  echo "::error::ANDROID_ACTIVITY_SHA256 is not set: the SHA-256 of the MainActivity.kt that Tauri generates, kept in .github/workflows/desktop.yml."
  exit 1
fi
for name in network_security_config.xml ic_notice.xml MainActivity.kt "${beside[@]}"; do
  if [ ! -f "$ours/$name" ] || { [ "${name%.kt}" != "$name" ] && [ "$(head -n 1 "$ours/$name")" != "$package_line" ]; }; then
    echo "::error::apps/desktop/android needs $name; a file in Kotlin begins \"$package_line\"."
    exit 1
  fi
done
if [ -z "$(resources)" ]; then echo "::error::apps/desktop/android/res holds no files: the widgets need theirs."; exit 1; fi
# Linux has sha256sum; older versions of macOS have only shasum, which prints the same.
if ! command -v sha256sum > /dev/null; then
  if ! command -v shasum > /dev/null; then
    echo "::error::Neither sha256sum nor shasum was found: this script needs one of them to compute a SHA-256."
    exit 1
  fi
  sha256sum() { shasum -a 256; }
fi

for file in app/build.gradle.kts app/src/main/AndroidManifest.xml; do
  [ -f "$project/$file" ] || changed "expected $file, found none"
done

# The level the app targets decides how Android treats it: the page behind the system bars, the permission for the
# local network, the switch for plain HTTP that no longer counts. Another level has to be read about first.
found=$(lines "$target_line" "$project/app/build.gradle.kts")
[ "$found" -eq 1 ] || changed "expected the line '$target_line' once in app/build.gradle.kts, found $found"

found=$(lines "$internet_line" "$manifest")
[ "$found" -eq 1 ] || changed "expected the line '$internet_line' once in the manifest, found $found"
found=$(lines "$application_line" "$manifest")
[ "$found" -eq 1 ] || changed "expected the line '$application_line' once in the manifest, found $found"
found=$(lines "$activity_line" "$manifest")
[ "$found" -eq 1 ] || changed "expected the line '$activity_line' once in the manifest, found $found"
for name in ACCESS_LOCAL_NETWORK RECORD_AUDIO MODIFY_AUDIO_SETTINGS android.hardware.microphone POST_NOTIFICATIONS \
  RECEIVE_BOOT_COMPLETED EXACT_ALARM ACCESS_NETWORK_STATE supportsRtl '<queries' '<receiver' '<service' android.app.shortcuts; do
  found=$(times "$name" "$manifest")
  [ "$found" -eq 0 ] || changed "expected no $name in the manifest, found $found"
done
found=$(times "$cleartext" "$manifest")
[ "$found" -eq 1 ] || changed "expected $cleartext once in the manifest, found $found"
found=$(times networkSecurityConfig "$manifest")
[ "$found" -eq 0 ] || changed "expected no networkSecurityConfig in the manifest, found $found"
[ -d "$main/res/xml" ] || changed "expected the folder app/src/main/res/xml, found none"
[ ! -e "$settings" ] || changed "expected no network_security_config.xml in app/src/main/res/xml, found one"
[ -d "$main/res/drawable" ] || changed "expected the folder app/src/main/res/drawable, found none"
[ ! -e "$sign" ] || changed "expected no ic_notice.xml in app/src/main/res/drawable, found one"
while IFS= read -r name; do
  [ ! -e "$main/res/$name" ] || changed "expected no $name in app/src/main/res, found one"
done < <(resources)

activity=$(activities)
found=$(printf '%s' "$activity" | grep -c . || true)
[ "$found" -eq 1 ] || changed "expected one MainActivity.kt under app/src/main/java, found $found"
found=$(head -n 1 "$activity")
[ "$found" = "$package_line" ] || changed "expected a MainActivity.kt that begins \"$package_line\", found \"$found\""
for name in "${beside[@]}"; do
  [ ! -e "$(dirname "$activity")/$name" ] || changed "expected no $name beside MainActivity.kt, found one"
done
# A template that puts something new into its activity must not lose it unseen: the file is printed, so that the log is
# enough to judge it.
found=$(sha256sum < "$activity" | cut -d ' ' -f 1)
[ "$found" = "$ANDROID_ACTIVITY_SHA256" ] ||
  changed "expected a MainActivity.kt with the SHA-256 $ANDROID_ACTIVITY_SHA256, found $found (the file follows)" "$activity"

# All as expected: from here on the project is written to.
#
# Android refuses plain HTTP in release builds unless the app allows it. Whispmind servers on a home network are often
# reached that way (http://192.168.1.20:3000), which the desktop app allows, and Android can only list the allowed
# addresses when the app is built, while people type their own: so the app allows plain HTTP, and the launcher warns
# before saving a server outside the device without HTTPS. Android ignores the template's switch for it as soon as an
# app names a network settings file: the file says it instead, and the switch goes.
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
printf '%s\n' "${added_lines[@]}" > "$work/added"
printf '%s\n' "${parts_lines[@]}" > "$work/parts"
awk -v internet="$internet_line" -v added="$work/added" -v old="$cleartext" -v new="$reference $mirrored" \
  -v application="$application_line" -v parts="$work/parts" -v activity="$activity_line" -v shortcuts="$shortcuts_line" '
  { at = index($0, old) }
  at { $0 = substr($0, 1, at - 1) new substr($0, at + length(old)) }
  $0 == activity { print shortcuts }
  $0 == application { while ((getline line < parts) > 0) print line }
  { print }
  $0 == internet { while ((getline line < added) > 0) print line }
' "$manifest" > "$work/AndroidManifest.xml"

cp "$ours/MainActivity.kt" "$activity"
for name in "${beside[@]}"; do cp "$ours/$name" "$(dirname "$activity")/$name"; done
cp "$ours/ic_notice.xml" "$sign"
cp -R "$ours/res/." "$main/res/"
# What Gradle runs with testUniversalDebugUnitTest, and never puts into the app.
tests="$project/app/src/test/java/app/whispmind/android"
mkdir -p "$tests"
cp "$ours/test/"*.kt "$tests/"
cp "$ours/network_security_config.xml" "$settings"
cp "$work/AndroidManifest.xml" "$manifest"

verify
echo "The Android project has Whispmind's activity, speech, links, notifications, widgets, network settings and permissions."
