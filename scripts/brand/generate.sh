#!/bin/sh
# Called by scripts/brand/Dockerfile. Writes the generated files under $1, at their repository paths.
set -eu
out="$1"
web="$out/apps/web/public"
icons="$out/apps/desktop/src-tauri/icons"
launcher="$out/apps/desktop/launcher"
mkdir -p "$web" "$icons" "$launcher" "$out/site/src/assets" tmp

png() { rsvg-convert -w "$2" -h "$2" "$1" -o "$3"; }

# Web app (PWA manifest, browsers, iOS home screen)
cp logo.svg "$web/favicon.svg"
png logo.svg 192 "$web/icon-192.png"
png logo.svg 512 "$web/icon-512.png"
png logo-maskable.svg 512 "$web/icon-maskable-512.png"
png logo-maskable.svg 180 "$web/apple-touch-icon.png"

# Desktop (Tauri bundle icons)
cp logo.svg "$launcher/logo.svg"
png logo.svg 32 "$icons/32x32.png"
png logo.svg 128 "$icons/128x128.png"
png logo.svg 256 "$icons/128x128@2x.png"
png logo.svg 512 "$icons/icon.png"
for s in 16 24 32 48 64 128 256 512 1024; do png logo.svg "$s" "tmp/$s.png"; done
convert tmp/16.png tmp/24.png tmp/32.png tmp/48.png tmp/64.png tmp/256.png "$icons/icon.ico"
png2icns "$icons/icon.icns" tmp/16.png tmp/32.png tmp/128.png tmp/256.png tmp/512.png tmp/1024.png >/dev/null

# Social preview for the website (2560 x 1280)
rsvg-convert -w 2560 -h 1280 social-preview.svg -o "$out/site/src/assets/social-preview.png"

# Strip metadata so the files are reproducible, and keep 8-bit RGBA: Tauri refuses icons in other colour types.
find "$out" -name '*.png' -exec mogrify -strip -define png:format=png32 {} +
rm -rf tmp
