#!/bin/sh
# Compiles the Unreal edition's rules on their own and tests them. No Unreal needed.
set -e
cd "$(dirname "$0")"
out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT
src=../GTA7Dublin/Source/GTA7Dublin
clang++ -std=c++20 -O1 -g -Wall -Wextra -Wshadow -fsanitize=address,undefined -I"$src" sim_test.cpp "$src/DublinSim.cpp" -o "$out/t"
"$out/t"
