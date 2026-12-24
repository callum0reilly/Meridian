#!/bin/sh
# Builds the Unreal edition of GTA: Dublin.
#   unreal/build.sh code      compile the game for the editor
#   unreal/build.sh art       Blender models -> Unreal assets and level (after code)
#   unreal/build.sh app       package unreal/build/Mac/GTA7Dublin.app (after art)
#   unreal/build.sh           all three
# Needs Unreal 5.9, Xcode and Blender. UE=... and BLENDER=... override the paths.
set -e
cd "$(dirname "$0")/.."
UE="${UE:-/Users/Shared/Epic Games/UE_5.9}"
BLENDER="${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}"
proj="$PWD/unreal/GTA7Dublin/GTA7Dublin.uproject"
what="${1:-all}"

if [ "$what" = code ] || [ "$what" = all ]; then
  node tools/gta/export-cpp.mjs unreal/GTA7Dublin/Source/GTA7Dublin/CityData.h
  "$UE/Engine/Build/BatchFiles/Mac/Build.sh" GTA7DublinEditor Mac Development "$proj" -waitmutex
fi

if [ "$what" = art ] || [ "$what" = all ]; then
  GTA_ASSETS="$(mktemp -d)"; export GTA_ASSETS
  trap 'rm -rf "$GTA_ASSETS"' EXIT
  node tools/gta/export-city.mjs "$GTA_ASSETS/src.json"
  "$BLENDER" -b --factory-startup --python-exit-code 1 --python tools/gta/build_assets.py -- \
    "$GTA_ASSETS/src.json" "$GTA_ASSETS" --unreal | grep '^ASSET'
  mkdir -p unreal/GTA7Dublin/Content/Data
  node -e 'const fs=require("fs");const [i,o]=process.argv.slice(1);fs.writeFileSync(o,JSON.parse(fs.readFileSync(i)).lamps.map((l)=>l.join(",")).join("\n"))' \
    "$GTA_ASSETS/city.json" unreal/GTA7Dublin/Content/Data/lamps.csv
  "$UE/Engine/Binaries/Mac/UnrealEditor-Cmd" "$proj" -run=pythonscript \
    -script="$PWD/unreal/GTA7Dublin/Scripts/import_art.py" -unattended -nosplash -AllowCommandletRendering -stdout > unreal/GTA7Dublin/Saved/import.log 2>&1 || true
  # The commandlet's exit code is unreliable; the script's own report is not.
  cat "$GTA_ASSETS/import.txt" 2>/dev/null || { echo "art import failed:"; grep -E "Traceback|Error|error" -A8 unreal/GTA7Dublin/Saved/import.log | head -40; exit 1; }
fi

if [ "$what" = app ] || [ "$what" = all ]; then
  "$UE/Engine/Build/BatchFiles/RunUAT.sh" BuildCookRun -project="$proj" -noP4 -platform=Mac -clientconfig=Development \
    -build -cook -stage -pak -archive -archivedirectory="$PWD/unreal/build" -unattended -utf8output
fi
