#!/bin/sh
# Called by scripts/brand/Dockerfile. Writes the generated files under $1, at their repository paths.
set -eu
out="$1"
web="$out/apps/web/public"
icons="$out/apps/desktop/src-tauri/icons"
launcher="$out/apps/desktop/launcher"
android="$out/apps/desktop/android/icon"
ios="$out/apps/desktop/ios/icon"
site="$out/site/src/assets"
mkdir -p "$web" "$icons" "$launcher" "$android" "$ios" "$site" tmp

# --- The pictures the files are made of ---

# The picture on its tile, for 64 pixels and more.
dwebp -quiet logo.webp -o logo.png

# The bold shape on a tile of the picture's colours, for less than that.
shape() { sed -n 's/.* d="\([^"]*\)".*/\1/p' "$1"; }
gradient='<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#3fd4c8"/><stop offset=".45" stop-color="#2f8fbf"/><stop offset="1" stop-color="#1f56ae"/></linearGradient>'
printf '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">%s<rect width="1024" height="1024" rx="222" fill="url(#g)"/><path fill="#effffd" d="%s"/></svg>\n' \
  "$gradient" "$(shape mark-small.svg)" > tmp/small.svg

# The drawing without its tile, on a square of $1 pixels, moved by $2,$3: for systems that cut the shape of the icon
# themselves. Its edges run out into the colours of the tile's four corners, which go on around it.
dwebp -quiet drawing.webp -o tmp/drawing-640.png
convert tmp/drawing-640.png -resize 1024x1024 tmp/drawing.png
full() {
  right=$(($2 + 1023)) bottom=$(($3 + 1023))
  convert -size "$1x$1" xc: -sparse-color bilinear \
    "$2,$3 rgb(62,212,201) $right,$3 rgb(45,148,186) $2,$bottom rgb(43,131,182) $right,$bottom rgb(30,86,170)" \
    tmp/drawing.png -geometry "+$2+$3" -compose Over -composite "$4"
}
full 1024 0 0 tmp/full.png
# The drawing in the middle, inside the circle of 80 % that every system leaves whole.
full 1150 97 78 tmp/maskable.png
# Android's own icons are cut more: the middle two thirds are seen, and a circle of 61 % is left whole.
full 1420 232 213 tmp/android.png

# --- Formats and sizes: <input> <size> <output> ---

bold() { rsvg-convert -w "$1" -h "$1" tmp/small.svg -o "$2"; }
# At most 256 colours, without dithering: a third of the size, and the soft transitions stay smooth.
few() { convert "$1" -resize "$2x$2" -strip png32:- | pngquant --strip --speed 1 --nofs 256 - > "$3"; }
palette_png() { few "$1" "$2" tmp/few.png; rm -f "$3"; zopflipng -y tmp/few.png "$3" > /dev/null; }
rgba_png() { few "$1" "$2" tmp/few.png; node pack.mjs png tmp/few.png "$3"; }
webp() { convert "$1" -resize "$2x$2" -strip png32:tmp/webp.png; cwebp -quiet -m 6 -q 90 -alpha_q 100 tmp/webp.png -o "$3"; }

# Web app (PWA manifest, browsers, iOS home screen, the picture on the sign-in page)
cp tmp/small.svg "$web/favicon.svg"
webp logo.png 192 "$web/logo.webp"
palette_png logo.png 192 "$web/icon-192.png"
webp logo.png 512 "$web/icon-512.webp"
palette_png tmp/maskable.png 512 "$web/icon-maskable-512.png"
palette_png tmp/full.png 180 "$web/apple-touch-icon.png"

# Desktop (Tauri bundle icons)
cp "$web/logo.webp" "$launcher/logo.webp"
for s in 16 24 32 48 64; do bold "$s" "tmp/bold.png"; node pack.mjs png tmp/bold.png "tmp/bold-$s.png"; done
for s in 64 128 256 512 1024; do rgba_png logo.png "$s" "tmp/picture-$s.png"; done
cp tmp/bold-32.png "$icons/32x32.png"
cp tmp/picture-128.png "$icons/128x128.png"
cp tmp/picture-256.png "$icons/128x128@2x.png"
node pack.mjs ico "$icons/icon.ico" tmp/bold-16.png tmp/bold-24.png tmp/bold-32.png tmp/bold-48.png tmp/picture-64.png tmp/picture-256.png
# 16, 32 and 48 pixels in the old formats that every program reads; then PNGs. ic11 and ic12 are 16 and 32 points on
# screens with twice the pixels, so they show the bold shape too.
png2icns "$icons/icon.icns" tmp/bold-16.png tmp/bold-32.png tmp/bold-48.png > /dev/null
node pack.mjs icns "$icons/icon.icns" ic11=tmp/bold-32.png ic12=tmp/bold-64.png \
  ic07=tmp/picture-128.png ic08=tmp/picture-256.png ic09=tmp/picture-512.png ic10=tmp/picture-1024.png

# iPhone and iPad app, for `tauri icon`: the same picture as on the home screen, in the largest size that iOS takes.
palette_png tmp/full.png 1024 "$ios/icon.png"

# Android app: what apps/desktop/android/icon/icon.json names, for `tauri icon`. The one-colour shape is for themed icons.
# 432 pixels are the largest size Android takes, so that one is used as it is.
palette_png tmp/android.png 432 "$android/foreground.png"
printf '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-320 -350 1700 1700"><path d="%s"/></svg>\n' "$(shape mark-small.svg)" > "$android/one-colour.svg"
# The sign of its notifications: the same shape, 22 of the 24 dp high as Android asks. A vector of Android's has no origin
# of its own, so the shape is moved.
cat > "$android/../ic_notice.xml" << END
<?xml version="1.0" encoding="utf-8"?>
<!-- The sign of a notification: the app's logo as one shape, made by scripts/brand/generate.sh. Android gives it a colour. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="900"
    android:viewportHeight="900">
    <group
        android:translateX="-90"
        android:translateY="-57">
        <path
            android:fillColor="#FFFFFFFF"
            android:pathData="$(shape mark-small.svg)" />
    </group>
</vector>
END

# Link preview of the pages in site/ (1280 x 640)
rsvg-convert -w 1280 -h 640 social-preview.svg -o tmp/social.png
convert tmp/social.png -strip -sampling-factor 4:4:4 -interlace JPEG -quality 84 "$site/social-preview.jpg"

rm -rf tmp logo.png
