#!/usr/bin/env bash
# Makes the Xcode project that `tauri ios init` generates (src-tauri/gen/apple, not in the repository) the project of
# Whispmind's app for iPhone and iPad. One thing changes: what iOS shows when it asks for a permission gets its translations
# (ios/*.lproj/InfoPlist.strings). They go beside the app's Info.plist, and XcodeGen, which Tauri itself uses, writes the
# project anew with them. The sentences in English, and all else that Info.plist needs, are in src-tauri/Info.ios.plist, which
# `tauri ios build` merges by itself.
#
# The project belongs to Tauri's template, which can change with every update of @tauri-apps/cli. So every check comes
# before the first write: with a template other than the one this was written for, the build stops.
#
# Usage, from apps/desktop, once, after `tauri ios init`:
#   bash scripts/prepare-ios-project.sh src-tauri/gen/apple
#
# It runs on a Mac, whose bash is 3.2: nothing newer than that here.
set -euo pipefail
export LC_ALL=C

project="${1:?the folder of the generated Xcode project}"
ours="$(cd "$(dirname "${BASH_SOURCE[0]}")/../ios" && pwd)"

changed() {
  echo "::error::Tauri's iOS template changed: $1; read the new template, then adapt apps/desktop/scripts/prepare-ios-project.sh (docs/DESKTOP.md, iPhone and iPad)"
  if [ -f "$project/project.yml" ]; then cat "$project/project.yml"; fi
  exit 1
}

languages=0
for texts in "$ours"/*.lproj/InfoPlist.strings; do
  if [ -f "$texts" ]; then languages=$((languages + 1)); fi
done
if [ "$languages" -eq 0 ]; then echo "::error::apps/desktop/ios holds no texts (<language>.lproj/InfoPlist.strings)."; exit 1; fi

[ -f "$project/project.yml" ] || changed "expected project.yml, found none"
name=$(sed -n 's/^name: *//p' "$project/project.yml")
app="$project/${name}_iOS"
if [ -z "$name" ] || [ ! -d "$app" ]; then changed "expected the folder <name>_iOS for the app, found none"; fi
# All of that folder is in the app: that is how the texts get there.
found=$(grep -cxF -- "      - path: ${name}_iOS" "$project/project.yml" || true)
[ "$found" -eq 1 ] || changed "expected the line '      - path: ${name}_iOS' once in project.yml, found $found"
for there in "$app"/*.lproj; do
  [ ! -e "$there" ] || changed "expected no translations in ${name}_iOS, found $(basename "$there")"
done

cp -R "$ours"/*.lproj "$app/"
xcodegen generate --spec "$project/project.yml"

pbxproj="$project/$name.xcodeproj/project.pbxproj"
for texts in "$ours"/*.lproj; do
  language=$(basename "$texts" .lproj)
  if ! grep -qF "$language.lproj/InfoPlist.strings" "$pbxproj"; then
    echo "::error::XcodeGen left the texts in $language out of the Xcode project."
    exit 1
  fi
done
echo "The Xcode project has Whispmind's texts in $languages languages."
