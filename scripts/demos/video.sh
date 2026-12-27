# Inside the recorder (web.sh starts it): video.sh <scene>… turns the pictures in out/<scene>/cut into videos for a website.
# Each is encoded in several qualities at once; the best one of at most MAX bytes is taken. The qualities end where letters
# begin to suffer: a clip that is still too large there is kept as it is.
set -euo pipefail
MAX="${MAX:-400000}"
TO=/to
# The colours of the pictures, said in the file as well, or browsers would guess them.
vf="scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p"
common=(-colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -g 300 -an -map_metadata -1 -fflags +bitexact)

for scene in "$@"; do
  pictures=(-v error -y -framerate 30 -i "out/$scene/cut/%05d.png")
  tries="out/$scene/tries"
  mkdir -p "$tries"
  jobs=()
  for q in $(seq 20 32); do
    ffmpeg "${pictures[@]}" -vf "$vf" "${common[@]}" -c:v libx264 -profile:v high -preset veryslow -tune animation -bf 8 -refs 4 -crf "$q" \
      -movflags +faststart "$tries/$q.mp4" &
    jobs+=($!)
  done
  for q in $(seq 24 3 48); do
    ffmpeg "${pictures[@]}" -vf "$vf" "${common[@]}" -c:v libaom-av1 -cpu-used 3 -row-mt 1 -tiles 2x1 -crf "$q" -b:v 0 \
      -aom-params tune-content=screen "$tries/$q.webm" &
    jobs+=($!)
  done
  for job in "${jobs[@]}"; do wait "$job"; done
  clip="$scene-$DEMO_LANG"
  for kind in mp4 webm; do
    for best in $(ls "$tries"/*."$kind" | sort -V); do
      if [ "$(stat -c %s "$best")" -le $MAX ]; then break; fi
    done
    cp "$best" "$TO/$clip.$kind"
    # How like the pictures it is, from 0 to 1.
    like=$(ffmpeg -hide_banner -framerate 30 -i "out/$scene/cut/%05d.png" -i "$best" -lavfi "[0:v]$vf[a];[1:v]format=yuv420p[b];[b][a]ssim" -f null - 2>&1 | grep -oE 'All:[0-9.]+')
    echo "$clip.$kind: $(stat -c %s "$best") bytes, quality $(basename "$best" ".$kind"), likeness ${like#All:}"
  done
  still="out/$scene/cut/$(cat "out/$scene/cut/still.txt").png"
  cwebp -quiet -q 82 -m 6 "$still" -o "$TO/$clip.webp"
  ffmpeg -v error -y -i "$still" -vf "$vf" -colorspace bt709 -color_primaries bt709 -color_trc iec61966-2-1 -color_range tv \
    -c:v libaom-av1 -still-picture 1 -cpu-used 3 -crf 26 -b:v 0 -map_metadata -1 -f avif "$TO/$clip.avif"
  stat -c '%n: %s bytes' "$TO/$clip.webp" "$TO/$clip.avif"
done
