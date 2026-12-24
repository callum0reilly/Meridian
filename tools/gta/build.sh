#!/bin/sh
# Rebuild the GTA: Dublin models from city.js. Needs Blender 5+.
#   tools/gta/build.sh [city|cars|people|props]     (default: the lot)
#   BLENDER=/path/to/Blender tools/gta/build.sh
set -e
cd "$(dirname "$0")/../.."
BLENDER="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
node tools/gta/export-city.mjs "$tmp/city.json"
for part in ${1:-city cars people props}; do
  "$BLENDER" -b --factory-startup --python-exit-code 1 --python tools/gta/build_assets.py -- \
    "$tmp/city.json" assets/gta --only "$part" > "$tmp/$part.log" 2>&1 &
  pids="$pids $!:$part"
done
for p in $pids; do
  wait "${p%%:*}" || { cat "$tmp/${p##*:}.log"; exit 1; }
  grep '^ASSET' "$tmp/${p##*:}.log"
done
