#!/usr/bin/env bash
# Generate Tauri desktop icons from public/brand/deekx-mark.svg
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MARK="$ROOT/public/brand/deekx-mark.svg"
OUT="$ROOT/src-tauri/icons"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

if [[ ! -f "$MARK" ]]; then
  echo "Missing mark: $MARK" >&2
  exit 1
fi

mkdir -p "$OUT"

render() {
  local size="$1" dest="$2"
  if command -v rsvg-convert >/dev/null 2>&1; then
    rsvg-convert -w "$size" -h "$size" "$MARK" -o "$dest"
  elif command -v magick >/dev/null 2>&1; then
    magick -background none "$MARK" -resize "${size}x${size}" "$dest"
  else
    python3 - "$MARK" "$size" "$dest" <<'PY'
import sys
from pathlib import Path

svg_path, size_s, dest = sys.argv[1], int(sys.argv[2]), sys.argv[3]
try:
    import cairosvg
    cairosvg.svg2png(url=svg_path, write_to=dest, output_width=size_s, output_height=size_s)
except Exception:
    # Fallback: solid teal tile (should not happen if rsvg/magick present)
    from PIL import Image, ImageDraw
    img = Image.new("RGBA", (size_s, size_s), (13, 148, 136, 255))
    ImageDraw.Draw(img).rounded_rectangle(
        (0, 0, size_s - 1, size_s - 1), radius=max(2, size_s // 5), fill=(13, 148, 136, 255)
    )
    img.save(dest)
    print("warn: rendered placeholder; install librsvg or ImageMagick for SVG fidelity", file=sys.stderr)
PY
  fi
}

# Core PNGs required by tauri.conf.json
render 32  "$OUT/32x32.png"
render 128 "$OUT/128x128.png"
render 256 "$OUT/128x128@2x.png"
render 512 "$OUT/icon.png"

# Windows ICO (multi-size)
render 16  "$TMP/16.png"
render 24  "$TMP/24.png"
render 32  "$TMP/32.png"
render 48  "$TMP/48.png"
render 64  "$TMP/64.png"
render 128 "$TMP/128.png"
render 256 "$TMP/256.png"

if command -v magick >/dev/null 2>&1; then
  magick \
    "$TMP/16.png" "$TMP/24.png" "$TMP/32.png" "$TMP/48.png" \
    "$TMP/64.png" "$TMP/128.png" "$TMP/256.png" \
    "$OUT/icon.ico"
elif command -v convert >/dev/null 2>&1; then
  convert \
    "$TMP/16.png" "$TMP/24.png" "$TMP/32.png" "$TMP/48.png" \
    "$TMP/64.png" "$TMP/128.png" "$TMP/256.png" \
    "$OUT/icon.ico"
else
  python3 - "$TMP" "$OUT/icon.ico" <<'PY'
from pathlib import Path
import sys
from PIL import Image
tmp, dest = Path(sys.argv[1]), Path(sys.argv[2])
sizes = [16, 24, 32, 48, 64, 128, 256]
imgs = [Image.open(tmp / f"{s}.png").convert("RGBA") for s in sizes]
imgs[0].save(dest, format="ICO", sizes=[(s, s) for s in sizes], append_images=imgs[1:])
PY
fi

# macOS ICNS — prefer iconutil (ImageMagick .icns is often invalid)
if command -v iconutil >/dev/null 2>&1; then
  ICONSET="$TMP/Deekx.iconset"
  mkdir -p "$ICONSET"
  render 16   "$ICONSET/icon_16x16.png"
  render 32   "$ICONSET/icon_16x16@2x.png"
  render 32   "$ICONSET/icon_32x32.png"
  render 64   "$ICONSET/icon_32x32@2x.png"
  render 128  "$ICONSET/icon_128x128.png"
  render 256  "$ICONSET/icon_128x128@2x.png"
  render 256  "$ICONSET/icon_256x256.png"
  render 512  "$ICONSET/icon_256x256@2x.png"
  render 512  "$ICONSET/icon_512x512.png"
  render 1024 "$ICONSET/icon_512x512@2x.png"
  iconutil -c icns "$ICONSET" -o "$OUT/icon.icns"
elif command -v magick >/dev/null 2>&1; then
  echo "warn: iconutil missing; trying magick for icon.icns" >&2
  for s in 16 32 64 128 256 512 1024; do
    render "$s" "$TMP/icon_${s}x${s}.png"
  done
  magick \
    "$TMP/icon_16x16.png" \
    "$TMP/icon_32x32.png" \
    "$TMP/icon_64x64.png" \
    "$TMP/icon_128x128.png" \
    "$TMP/icon_256x256.png" \
    "$TMP/icon_512x512.png" \
    "$TMP/icon_1024x1024.png" \
    "$OUT/icon.icns"
else
  echo "warn: skipping icon.icns (need iconutil or magick)" >&2
fi

echo "Icons written to $OUT"
ls -la "$OUT"
