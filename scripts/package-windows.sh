#!/usr/bin/env bash
# Deekx Windows paket notu + (varsa) Tauri bundle kopyası
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/release"
mkdir -p "$OUT"

ID_SERVER="${VITE_RUSTDESK_ID_SERVER:-id.exfinpdks.com}"
PUB_KEY="${VITE_RUSTDESK_PUB_KEY:-HROZ0LJA3iFUR7BfH3Yo5fDZWbJ0sUR4hjjVZT2GPW4=}"

cat > "$OUT/DEEKX-WINDOWS.txt" <<EOF
Deekx Windows — müşteri / teknisyen kurulumu
============================================

1) Bu makinede (Windows build host):
   cd $ROOT
   npm install
   npm run tauri:build

2) Çıktılar:
   src-tauri/target/release/bundle/msi/
   src-tauri/target/release/bundle/nsis/

3) Müşteri / teknisyen:
   - Deekx’i kurun ve açın
   - Listem → kişiye çift tık → Destek Teklifi
   - Veya «ID ile bağlan» → Remote ID + parola

4) RustDesk istemcisi (karşı taraf) Network ayarı:
   ID server: $ID_SERVER
   Key: $PUB_KEY

CRM gerekmez. Self-host hbbs/hbbr portları: 21115–21117.
EOF

# Tauri bundle varsa kopyala
BUNDLE="$ROOT/src-tauri/target/release/bundle"
if [[ -d "$BUNDLE" ]]; then
  rsync -a --include='*/' --include='*.msi' --include='*.exe' --exclude='*' \
    "$BUNDLE/" "$OUT/" 2>/dev/null || true
  find "$BUNDLE" -type f \( -name '*.msi' -o -name '*setup*.exe' \) -exec cp -f {} "$OUT/" \; 2>/dev/null || true
  echo "Bundle dosyaları $OUT altına kopyalandı (varsa)."
else
  echo "Henüz Tauri build yok — önce: npm run tauri:build"
fi

echo "Hazır: $OUT/DEEKX-WINDOWS.txt"
