#!/bin/sh
# soundtrack.sh events.json out.m4a : mix, bring to about -14 LUFS, limit the peaks, encode
set -e
D="$(cd "$(dirname "$0")" && pwd)"; W="$(mktemp -d)"
python3 "$D/mix.py" "$1" "$W/mix.wav"
I=$(ffmpeg -hide_banner -i "$W/mix.wav" -af ebur128 -f null - 2>&1 | awk '/I:/{v=$2} END{print v}')
G=$(awk "BEGIN{print -13.6-($I)}")
ffmpeg -v error -y -i "$W/mix.wav" -af "volume=${G}dB,aresample=192000,alimiter=limit=0.70:attack=3:release=60:level=false,aresample=48000" -c:a aac -b:a 256k "$2"
rm -r "$W"
