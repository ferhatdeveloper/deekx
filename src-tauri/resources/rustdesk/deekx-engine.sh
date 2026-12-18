#!/bin/bash
# Headless Deekx Engine launcher — no home UI. Deekx host must always pass CLI args.
set -euo pipefail
DEFAULT_APP="${HOME}/Library/Application Support/com.deekx.desktop/engine/DeekxEngine.app"
APP="${DEEKX_ENGINE_APP:-$DEFAULT_APP}"
BIN="$APP/Contents/MacOS/deekx-engine"
[[ -x "$BIN" ]] || BIN="$APP/Contents/MacOS/Deekx"
[[ -x "$BIN" ]] || BIN="$APP/Contents/MacOS/RustDesk"
if [[ ! -x "$BIN" ]]; then
  echo "Deekx Engine bulunamadı: $APP" >&2
  exit 1
fi
if [[ $# -eq 0 ]]; then
  echo "Deekx Engine boş başlatılmaz (ana pencere kapalı). CLI argüman gerekli." >&2
  exit 2
fi
# Prefer CLI-only; suppress Flutter window chrome when possible
export RUSTDESK_HEADLESS="${RUSTDESK_HEADLESS:-1}"
exec "$BIN" "$@"
