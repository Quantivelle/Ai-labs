#!/usr/bin/env bash
# Builds the desktop sidecar binary into src-tauri/binaries/ with the
# target-triple suffix Tauri expects for `externalBin`, e.g.
# ai-labs-sidecar-x86_64-unknown-linux-gnu (suffix stripped at bundle
# time). At desktop packaging time this binary is wired in through
# `externalBin` in tauri.conf.json (kept out for now: Tauri's build
# script requires the file to exist at compile time). Run on the
# target platform; needs Python 3 and PyInstaller:
#
#   python3 -m venv /tmp/sidecar-venv
#   /tmp/sidecar-venv/bin/pip install pyinstaller
#   ./sidecar/build.sh
set -euo pipefail

cd "$(dirname "$0")/.."
TRIPLE="$(rustc -vV | sed -n 's/host: //p')"
OUT="src-tauri/binaries/ai-labs-sidecar-${TRIPLE}"
PYINSTALLER="${PYINSTALLER:-pyinstaller}"

mkdir -p src-tauri/binaries
"$PYINSTALLER" --onefile --clean --name "ai-labs-sidecar-${TRIPLE}" \
  --distpath src-tauri/binaries sidecar/main.py
echo "Built ${OUT}"
