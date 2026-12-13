#!/usr/bin/env bash
set -euo pipefail

mkdir -p public/wasm
zig build-exe wasm/backdrop-sim.zig \
  -target wasm32-freestanding \
  -O ReleaseSmall \
  -fstrip \
  -fno-entry \
  -rdynamic \
  -femit-bin=public/wasm/backdrop-sim.wasm

ls -lh public/wasm/backdrop-sim.wasm
gzip -c public/wasm/backdrop-sim.wasm | wc -c | awk '{printf "gzip bytes: %d (%.2f kB)\n", $1, $1/1024}'
