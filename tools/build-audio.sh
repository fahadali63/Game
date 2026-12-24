#!/usr/bin/env bash
# Rebuilds public/audio from CC0 sources. Needs git, ffmpeg (libvorbis + aac).
#   tools/build-audio.sh [work-dir]
# Sources (all CC0 1.0, public domain):
#   - Kenney Interface Sounds + Impact Sounds   https://kenney.nl
#   - Freesound field recordings, curated by github.com/funcoder/omarchy-ambient (see CREDITS.md)
#   - Synthesised stingers from github.com/constructive-io/media-engine-library-foley
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WORK="${1:-${TMPDIR:-/tmp}/stillwater-audio-src}"
OUT="$ROOT/public/audio"
mkdir -p "$WORK" "$OUT/sfx" "$OUT/ambience"

clone() { [ -d "$WORK/$2" ] || git clone -q --depth 1 "https://github.com/$1.git" "$WORK/$2"; }
clone mge372585-png/kenney-audio-packs kenney
clone funcoder/omarchy-ambient ambient
clone constructive-io/media-engine-library-foley foley
for z in interface-sounds impact-sounds; do
  [ -d "$WORK/k-$z" ] || unzip -qo "$WORK/kenney/kenney_$z.zip" -d "$WORK/k-$z"
done
KI="$WORK/k-interface-sounds/Audio"; KM="$WORK/k-impact-sounds/Audio"; FO="$WORK/foley/sounds"; AM="$WORK/ambient/sounds"

# sfx NAME SOURCE GAIN_DB [extra filters]
# Every one-shot: gentle low-pass to take the edge off, 4 ms fade in, short
# fade out, peak normalised then trimmed by GAIN_DB so the mix stays soft.
sfx() {
  local name=$1 src=$2 gain=$3 extra=${4:-}
  local dur; dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$src")
  local fo; fo=$(awk -v d="$dur" 'BEGIN{f=d*0.25; if(f>0.4)f=0.4; if(f<0.01)f=0.005; printf "%.3f", f}')
  local st; st=$(awk -v d="$dur" -v f="$fo" 'BEGIN{printf "%.3f", d-f}')
  local filt="lowpass=f=11000,afade=t=in:d=0.004,afade=t=out:st=$st:d=$fo${extra:+,$extra}"
  ffmpeg -v error -y -i "$src" -af "$filt" -ar 44100 -ac 1 "$WORK/tmp.wav"
  local peak; peak=$(ffmpeg -hide_banner -i "$WORK/tmp.wav" -af volumedetect -f null - 2>&1 | grep -oE 'max_volume: [-0-9.]+' | cut -d' ' -f2)
  local adj; adj=$(awk -v p="$peak" -v g="$gain" 'BEGIN{printf "%.2f", -1 - p + g}')
  ffmpeg -v error -y -i "$WORK/tmp.wav" -af "volume=${adj}dB" -c:a libvorbis -q:a 5 "$OUT/sfx/$name.ogg"
  ffmpeg -v error -y -i "$WORK/tmp.wav" -af "volume=${adj}dB" -c:a aac -b:a 96k "$OUT/sfx/$name.m4a"
}

# Water pours cut from the stream recording (CC0, IceVFX on Freesound).
pour() {
  local name=$1 start=$2 len=$3
  ffmpeg -v error -y -ss "$start" -t "$len" -i "$AM/stream.ogg" -af "highpass=f=250,lowpass=f=9000,afade=t=in:d=0.08,afade=t=out:st=$(awk -v l="$len" 'BEGIN{print l-0.35}'):d=0.35" -ac 1 "$WORK/pour.wav"
  sfx "$name" "$WORK/pour.wav" -6
}

# UI
sfx ui-tap "$KI/select_001.ogg" -10
sfx ui-select "$KI/select_003.ogg" -10
sfx ui-toggle "$KI/toggle_002.ogg" -10
sfx ui-open "$KI/maximize_006.ogg" -12
sfx ui-close "$KI/minimize_006.ogg" -12
sfx ui-back "$KI/back_002.ogg" -12
sfx ui-confirm "$KI/confirmation_002.ogg" -9
sfx ui-soft-no "$KI/bong_001.ogg" -16 "lowpass=f=3000"
sfx ui-reward "$KI/confirmation_004.ogg" -8
# Tide Pools
for i in 0 1 2 3 4; do sfx "glass-$((i+1))" "$KM/impactGlass_light_00$i.ogg" -9; done
pour water-pour-1 12 0.9
pour water-pour-2 47 1.1
pour water-pour-3 95 1.0
sfx pool-complete "$KI/glass_004.ogg" -6
# Lantern Links
sfx lantern-tick-1 "$KI/tick_001.ogg" -14
sfx lantern-tick-2 "$KI/tick_002.ogg" -14
sfx lantern-connect-1 "$KI/pluck_001.ogg" -8
sfx lantern-connect-2 "$KI/pluck_002.ogg" -8
sfx lantern-cut "$KI/scratch_002.ogg" -14
# Meadow & Garden
for i in 0 1 2; do sfx "rustle-$((i+1))" "$KM/footstep_grass_00$i.ogg" -10; done
for i in 4 5 7; do sfx "bloom-$i" "$KI/maximize_00$i.ogg" -9; done
sfx water-sprinkle "$KI/drop_004.ogg" -10
sfx harvest "$KI/confirmation_003.ogg" -8
# Sand & Stone
for i in 1 2 3; do sfx "rake-$i" "$KI/scratch_00$i.ogg" -16 "lowpass=f=5000"; done
for i in 0 1 2; do sfx "stone-$((i+1))" "$KM/impactSoft_heavy_00$i.ogg" -6; done
sfx stone-pick "$KM/impactSoft_medium_001.ogg" -10
# Breathe & stingers (synthesised, CC0)
sfx bowl "$FO/bell.flac" -6
sfx breath-cue "$KM/impactBell_heavy_004.ogg" -14 "lowpass=f=4000"
sfx chime "$FO/chime.flac" -6
sfx solved "$FO/open.flac" -5
sfx session-end "$FO/close.flac" -6

# ambience NAME START LEN : seamless loop. The tail is crossfaded into the
# head (3 s), then loudness normalised to -24 LUFS so layers mix evenly.
ambience() {
  local name=$1 start=$2 len=$3 xf=3
  ffmpeg -v error -y -ss "$start" -t "$(awk -v l="$len" -v x="$xf" 'BEGIN{print l+x}')" -i "$AM/$name.ogg" -ac 2 -ar 44100 "$WORK/amb.wav"
  ffmpeg -v error -y -i "$WORK/amb.wav" -i "$WORK/amb.wav" -filter_complex \
    "[0:a]atrim=start=$xf,asetpts=PTS-STARTPTS[body];[1:a]atrim=end=$xf,asetpts=PTS-STARTPTS[head];[body][head]acrossfade=d=$xf:c1=qsin:c2=qsin[x];[x]loudnorm=I=-24:TP=-3:LRA=11[out]" \
    -map "[out]" -ar 44100 "$WORK/amb2.wav"
  ffmpeg -v error -y -i "$WORK/amb2.wav" -c:a libvorbis -q:a 2 "$OUT/ambience/$name.ogg"
  ffmpeg -v error -y -i "$WORK/amb2.wav" -c:a aac -b:a 80k "$OUT/ambience/$name.m4a"
}
ambience rain 30 48
ambience window 10 48
ambience wind 20 48
ambience waves 15 52
ambience stream 130 48
ambience birds 20 70
ambience crickets 40 48

cp "$WORK/ambient/CREDITS.md" "$WORK/ambient-credits.md"
echo "Done: $(find "$OUT" -type f | wc -l) files, $(du -sh "$OUT" | cut -f1)"
