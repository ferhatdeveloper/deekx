#!/usr/bin/env bash
# Download Deekx Engine binary from a GitHub Actions artifact into
# src-tauri/resources/rustdesk/deekx-engine[.exe]
#
# Does NOT clone rustdesk. Requires: gh (GitHub CLI), authenticated.
#
# Usage:
#   ./scripts/fetch-engine-artifact.sh --run-id <run_id>
#   ./scripts/fetch-engine-artifact.sh --run-id <run_id> --name deekx-engine-windows
#   DEEKX_ENGINE_ARTIFACT=https://... ./scripts/fetch-engine-artifact.sh --url
#
# Artifact names (see .github/workflows/engine-build.yml):
#   deekx-engine-windows  → deekx-engine.exe
#   deekx-engine-macos    → deekx-engine
#
# Docs: docs/DEEKX_ENGINE.md · AGPL: vendor/deekx-engine/LICENSE
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST_DIR="$ROOT/src-tauri/resources/rustdesk"
ARTIFACT_NAME="${DEEKX_ENGINE_ARTIFACT_NAME:-deekx-engine-windows}"
RUN_ID=""
USE_URL=0
OUT_NAME=""

usage() {
  sed -n '2,18p' "$0" | sed 's/^# \{0,1\}//'
  exit "${1:-0}"
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --run-id) RUN_ID="${2:-}"; shift 2 ;;
    --name) ARTIFACT_NAME="${2:-}"; shift 2 ;;
    --url) USE_URL=1; shift ;;
    -h|--help) usage 0 ;;
    *) echo "Unknown arg: $1" >&2; usage 1 ;;
  esac
done

mkdir -p "$DEST_DIR"

case "$ARTIFACT_NAME" in
  *windows*|*.exe) OUT_NAME="deekx-engine.exe" ;;
  *macos*|*linux*|*) OUT_NAME="deekx-engine" ;;
esac

# Optional: direct URL (repo variable DEEKX_ENGINE_ARTIFACT / env)
if [[ "$USE_URL" -eq 1 ]]; then
  url="${DEEKX_ENGINE_ARTIFACT:-}"
  if [[ -z "$url" ]]; then
    echo "DEEKX_ENGINE_ARTIFACT URL required with --url" >&2
    exit 1
  fi
  echo "Downloading from DEEKX_ENGINE_ARTIFACT → $DEST_DIR/$OUT_NAME"
  curl -fsSL "$url" -o "$DEST_DIR/$OUT_NAME"
  chmod +x "$DEST_DIR/$OUT_NAME" 2>/dev/null || true
  # Compatibility copy for legacy resolver
  if [[ "$OUT_NAME" == *.exe ]]; then
    cp -f "$DEST_DIR/$OUT_NAME" "$DEST_DIR/rustdesk.exe"
  else
    cp -f "$DEST_DIR/$OUT_NAME" "$DEST_DIR/rustdesk"
  fi
  echo "OK: $DEST_DIR/$OUT_NAME"
  exit 0
fi

if [[ -z "$RUN_ID" ]]; then
  echo "Missing --run-id <gha_run_id> (or use --url with DEEKX_ENGINE_ARTIFACT)." >&2
  echo "" >&2
  echo "Example:" >&2
  echo "  gh run list --workflow=engine-build.yml --limit 5" >&2
  echo "  ./scripts/fetch-engine-artifact.sh --run-id 1234567890" >&2
  echo "  ./scripts/fetch-engine-artifact.sh --run-id 1234567890 --name deekx-engine-macos" >&2
  exit 1
fi

if ! command -v gh >/dev/null 2>&1; then
  echo "gh (GitHub CLI) required for artifact download." >&2
  exit 1
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

echo "Downloading artifact '$ARTIFACT_NAME' from run $RUN_ID …"
gh run download "$RUN_ID" -n "$ARTIFACT_NAME" -D "$TMP"

# Prefer named binary inside the artifact dir
found=""
if [[ -f "$TMP/$OUT_NAME" ]]; then
  found="$TMP/$OUT_NAME"
elif [[ -f "$TMP/deekx-engine.exe" ]]; then
  found="$TMP/deekx-engine.exe"
  OUT_NAME="deekx-engine.exe"
elif [[ -f "$TMP/deekx-engine" ]]; then
  found="$TMP/deekx-engine"
  OUT_NAME="deekx-engine"
else
  # First executable-looking file under download
  found="$(find "$TMP" -type f \( -name 'deekx-engine*' -o -name '*.exe' \) | head -1 || true)"
  if [[ -z "$found" ]]; then
    echo "No deekx-engine binary in artifact. Contents:" >&2
    find "$TMP" -type f >&2
    echo "Placeholder artifacts only contain README.txt until engine CI builds real binaries." >&2
    exit 1
  fi
  base="$(basename "$found")"
  if [[ "$base" == *.exe ]]; then OUT_NAME="deekx-engine.exe"; else OUT_NAME="deekx-engine"; fi
fi

cp -f "$found" "$DEST_DIR/$OUT_NAME"
chmod +x "$DEST_DIR/$OUT_NAME" 2>/dev/null || true
if [[ "$OUT_NAME" == *.exe ]]; then
  cp -f "$DEST_DIR/$OUT_NAME" "$DEST_DIR/rustdesk.exe"
else
  cp -f "$DEST_DIR/$OUT_NAME" "$DEST_DIR/rustdesk"
fi

echo "OK: $DEST_DIR/$OUT_NAME"
echo "AGPL source: vendor/deekx-engine/ — see docs/DEEKX_ENGINE.md"
