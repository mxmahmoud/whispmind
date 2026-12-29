# Inside the recorder (web.sh starts it): video.sh <scene>… turns the pictures in out/<scene>/cut into videos for a website.
# Each is encoded in several qualities at once; the best one of at most MAX bytes is taken. The qualities end where letters
# begin to suffer: a clip that is still too large there is kept as it is. The sound of a clip that has one comes on top of that.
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
  # Looking 25 pictures ahead and no further: with more, this encoder breaks off at some clips.
  for q in $(seq 24 3 48); do
    ffmpeg "${pictures[@]}" -vf "$vf" "${common[@]}" -c:v libaom-av1 -cpu-used 3 -row-mt 1 -tiles 2x1 -lag-in-frames 25 -crf "$q" -b:v 0 \
      -aom-params tune-content=screen "$tries/$q.webm" &
    jobs+=($!)
  done
  for job in "${jobs[@]}"; do wait "$job"; done
  clip="$scene-$DEMO_LANG"
  # What is heard: each recording at its second, all of them as loud as speech on the web usually is (-16 LUFS).
  sound=""
  if [ -f "out/$scene/cut/sound.json" ]; then
    sound="$tries/sound.wav"
    node -e '
      const sounds = JSON.parse(require("fs").readFileSync(process.argv[1]));
      const files = sounds.flatMap(({ file }) => ["-i", file]);
      const placed = sounds.map(({ at }, i) => `[${i}:a]adelay=${Math.round(at * 1000)}[s${i}]`);
      const mix = `${placed.join(";")};${sounds.map((_, i) => `[s${i}]`).join("")}amix=inputs=${sounds.length}:normalize=0,apad=whole_dur=${process.argv[3]}[mix]`;
      const { status } = require("child_process").spawnSync("ffmpeg", ["-v", "error", "-y", ...files, "-filter_complex", mix, "-map", "[mix]", "-ar", "48000", "-ac", "1", "-t", process.argv[3], process.argv[2]], { stdio: "inherit" });
      process.exit(status);
    ' "out/$scene/cut/sound.json" "$tries/mix.wav" "$(ls "out/$scene/cut"/*.png | wc -l | awk '{ print $1 / 30 }')"
    loud=$(ffmpeg -hide_banner -i "$tries/mix.wav" -af ebur128 -f null - 2>&1 | grep -oE 'I: +-[0-9.]+' | tail -1 | grep -oE -- '-[0-9.]+')
    ffmpeg -v error -y -i "$tries/mix.wav" -af "volume=$(awk "BEGIN { print -16 - $loud }")dB,alimiter=limit=0.84:level=0,aresample=48000" "$sound"
    cp "out/$scene/cut/subtitles.vtt" "$TO/$clip.vtt"
  fi
  for kind in mp4 webm; do
    for best in $(ls "$tries"/*."$kind" | sort -V); do
      if [ "$(stat -c %s "$best")" -le $MAX ]; then break; fi
    done
    if [ -n "$sound" ]; then
      if [ "$kind" = mp4 ]; then codec=(-c:a aac -b:a 64k -movflags +faststart); else codec=(-c:a libopus -b:a 40k); fi
      ffmpeg -v error -y -i "$best" -i "$sound" -map 0:v -map 1:a -c:v copy "${codec[@]}" -map_metadata -1 -fflags +bitexact "$TO/$clip.$kind"
    else
      cp "$best" "$TO/$clip.$kind"
    fi
    # How like the pictures it is, from 0 to 1.
    like=$(ffmpeg -hide_banner -framerate 30 -i "out/$scene/cut/%05d.png" -i "$best" -lavfi "[0:v]$vf[a];[1:v]format=yuv420p[b];[b][a]ssim" -f null - 2>&1 | grep -oE 'All:[0-9.]+')
    echo "$clip.$kind: $(stat -c %s "$TO/$clip.$kind") bytes, quality $(basename "$best" ".$kind"), likeness ${like#All:}"
  done
  still="out/$scene/cut/$(cat "out/$scene/cut/still.txt").png"
  cwebp -quiet -q 82 -m 6 "$still" -o "$TO/$clip.webp"
  ffmpeg -v error -y -i "$still" -vf "$vf" -colorspace bt709 -color_primaries bt709 -color_trc iec61966-2-1 -color_range tv \
    -c:v libaom-av1 -still-picture 1 -cpu-used 3 -crf 26 -b:v 0 -map_metadata -1 -f avif "$TO/$clip.avif"
  stat -c '%n: %s bytes' "$TO/$clip.webp" "$TO/$clip.avif"
done
