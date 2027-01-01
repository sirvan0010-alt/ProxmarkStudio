#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TEMP="$ROOT/_temp"
VERSION="0.2.9"
ARCHIVE="$TEMP/tauri-plugin-proxmark3-$VERSION.crate"
EXTRACT="$TEMP/plugin-crate"
PLUGIN="$EXTRACT/tauri-plugin-proxmark3-$VERSION"
URL="https://github.com/xianglin1998/tauri-plugin-proxmark3/releases/download/v$VERSION/tauri-plugin-proxmark3-$VERSION.crate"
SHA256="458d3a9fa93b87a35ddaedbdafce75af26f271963dce542bfcfe1ee9fbad50d8"

mkdir -p "$TEMP"
if [ ! -f "$ARCHIVE" ]; then
  echo "Downloading tauri-plugin-proxmark3 $VERSION..."
  curl -fL "$URL" -o "$ARCHIVE"
fi

if command -v sha256sum >/dev/null 2>&1; then
  ACTUAL="$(sha256sum "$ARCHIVE" | awk '{print $1}')"
else
  ACTUAL="$(shasum -a 256 "$ARCHIVE" | awk '{print $1}')"
fi
if [ "$ACTUAL" != "$SHA256" ]; then
  rm -f "$ARCHIVE"
  echo "Plugin archive checksum mismatch: expected=$SHA256 actual=$ACTUAL" >&2
  exit 1
fi

# Always start from the checksum-verified crate archive. Never reuse a
# previously patched or partially extracted directory.
rm -rf "$EXTRACT"
mkdir -p "$EXTRACT"
tar -xzf "$ARCHIVE" -C "$EXTRACT"
if [ ! -f "$PLUGIN/Cargo.toml" ]; then
  echo "Extraction failed; expected $PLUGIN/Cargo.toml" >&2
  exit 1
fi

node "$ROOT/scripts/patch-proxmark-plugin.mjs" "$PLUGIN"
echo "Proxmark3 plugin $VERSION ready with the pinned Phase 6 P0 + Phase 4.1 cancellation + APP-001 pull-stream ACL overlays."
