#!/usr/bin/env bash
# Deekx Windows paket notu + (varsa) Tauri bundle + RustDesk sidecar kopyası
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/release"
RES_RD="$ROOT/src-tauri/resources/rustdesk"
mkdir -p "$OUT" "$RES_RD"

ID_SERVER="${VITE_RUSTDESK_ID_SERVER:-id.exfinpdks.com}"
PUB_KEY="${VITE_RUSTDESK_PUB_KEY:-HROZ0LJA3iFUR7BfH3Yo5fDZWbJ0sUR4hjjVZT2GPW4=}"

cat > "$OUT/DEEKX-WINDOWS.txt" <<EOF
Deekx Windows — teknisyen kurulumu (hibrit RustDesk motor)
==========================================================

1) RustDesk sidecar (zorunlu tam özellik için):
   Resmi Windows binary’yi indirin: https://github.com/rustdesk/rustdesk/releases
   Kopyalayın:
     $RES_RD/rustdesk.exe

   Alternatif: PATH’te rustdesk veya DEEKX_RUSTDESK_PATH.

2) Build:
   cd $ROOT
   npm install
   npm run tauri:build

3) Çıktılar:
   src-tauri/target/release/bundle/msi/
   src-tauri/target/release/bundle/nsis/

4) Kullanım:
   - Deekx → Bağlan → oturum tipi (kontrol / izle / dosya / terminal / port / kamera / RDP)
   - Oturum penceresi RustDesk native (pano, ses, kayıt, privacy…)
   - Motor sekmesi: self-host QR / deploy string (mobil için)

5) Self-host Network (mevcut Dokploy — yeni sunucu yok):
   ID server: $ID_SERVER
   Key: $PUB_KEY
   CRM API: https://crm.exfinpdks.com/api

AGPL: RustDesk motoru AGPL-3.0 — docs/RUSTDESK_ENGINE.md
Tam cutover: docs/GO_LIVE.md

------------------------------------------------------------
Go-live smoke checklist (paket sonrası)
------------------------------------------------------------
[ ] Sidecar: $RES_RD/rustdesk.exe var (veya DEEKX_RUSTDESK_SRC ile kopyalandı)
[ ] Tauri: npm run tauri:build → MSI/NSIS $OUT altında
[ ] Dokploy hbbs: id.exfinpdks.com ayakta (hbbs/hbbr); pub key eşleşiyor
[ ] Firma login: Deekx → CRM → https://crm.exfinpdks.com/api ile giriş + firma seçimi
[ ] İki makine: A (hedef) + B (teknisyen) — aynı ID sunucusunda connect / kontrol
[ ] Mobil QR: Bağlantı → Motor → QR / deploy string → RustDesk Network import
EOF

# Opsiyonel: dışarıdan verilen binary
if [[ -n "${DEEKX_RUSTDESK_SRC:-}" && -f "${DEEKX_RUSTDESK_SRC}" ]]; then
  cp -f "$DEEKX_RUSTDESK_SRC" "$RES_RD/rustdesk.exe"
  echo "Sidecar kopyalandı: $RES_RD/rustdesk.exe"
fi

if [[ -f "$RES_RD/rustdesk.exe" ]]; then
  echo "Sidecar mevcut: $RES_RD/rustdesk.exe"
else
  echo "UYARI: $RES_RD/rustdesk.exe yok — Tauri build PATH/env ile çalışır; paket için binary ekleyin."
fi

BUNDLE="$ROOT/src-tauri/target/release/bundle"
if [[ -d "$BUNDLE" ]]; then
  find "$BUNDLE" -type f \( -name '*.msi' -o -name '*setup*.exe' -o -name '*.exe' \) \
    -exec cp -f {} "$OUT/" \; 2>/dev/null || true
  echo "Bundle dosyaları $OUT altına kopyalandı (varsa)."
else
  echo "Henüz Tauri build yok — önce: npm run tauri:build"
fi

cp -f "$ROOT/docs/RUSTDESK_ENGINE.md" "$OUT/RUSTDESK_ENGINE.md" 2>/dev/null || true

echo "Hazır: $OUT/DEEKX-WINDOWS.txt"
