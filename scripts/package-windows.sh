#!/usr/bin/env bash
# Deekx Windows paket notu + (varsa) Tauri bundle + Deekx Engine sidecar kopyası
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/release"
RES_RD="$ROOT/src-tauri/resources/rustdesk"
mkdir -p "$OUT" "$RES_RD"

ID_SERVER="${VITE_RUSTDESK_ID_SERVER:-id.exfinpdks.com}"
PUB_KEY="${VITE_RUSTDESK_PUB_KEY:-HROZ0LJA3iFUR7BfH3Yo5fDZWbJ0sUR4hjjVZT2GPW4=}"

cat > "$OUT/DEEKX-WINDOWS.txt" <<EOF
Deekx Windows — teknisyen kurulumu (hibrit Deekx motor)
=======================================================

1) Deekx Engine sidecar (zorunlu tam özellik için):
   Markalı / upstream Windows binary’yi koyun:
     $RES_RD/deekx-engine.exe

   Alternatif: PATH’te deekx-engine veya DEEKX_ENGINE_PATH
   (geriye dönük: rustdesk.exe / DEEKX_RUSTDESK_PATH).

2) Build:
   cd $ROOT
   npm install
   npm run tauri:build

3) Çıktılar:
   src-tauri/target/release/bundle/msi/
   src-tauri/target/release/bundle/nsis/

4) Kullanım:
   - Deekx → Bağlan → oturum tipi (kontrol / izle / dosya / terminal / port / kamera / RDP)
   - Oturum penceresi uzak motor native (pano, ses, kayıt, privacy…)
   - Motor sekmesi: self-host QR / deploy string (mobil için)

5) Self-host Network (mevcut Dokploy — yeni sunucu yok):
   ID server: $ID_SERVER
   Key: $PUB_KEY
   CRM API: https://crm.exfinpdks.com/api

AGPL: uzak motor upstream AGPL-3.0 (RustDesk) — docs/DEEKX_ENGINE.md
Tam cutover: docs/GO_LIVE.md

------------------------------------------------------------
Go-live smoke checklist (paket sonrası)
------------------------------------------------------------
[ ] Sidecar: $RES_RD/deekx-engine.exe var (veya DEEKX_ENGINE_SRC ile kopyalandı)
[ ] Tauri: npm run tauri:build → MSI/NSIS $OUT altında
[ ] Dokploy hbbs: id.exfinpdks.com ayakta (hbbs/hbbr); pub key eşleşiyor
[ ] Firma login: Deekx → CRM → https://crm.exfinpdks.com/api ile giriş + firma seçimi
[ ] İki makine: A (hedef) + B (teknisyen) — aynı ID sunucusunda connect / kontrol
[ ] Mobil QR: Bağlantı → Motor → QR / deploy string → Network import
EOF

# Opsiyonel: dışarıdan verilen binary (yeni + geriye dönük env)
# DEEKX_ENGINE_SRC: dosya yolu VEYA engine-build artifact dizini
#   (içinde deekx-engine.exe / rustdesk.exe / Deekx.exe aranır)
ENGINE_SRC="${DEEKX_ENGINE_SRC:-${DEEKX_RUSTDESK_SRC:-}}"
resolve_engine_file() {
  local src="$1"
  if [[ -f "$src" ]]; then
    echo "$src"
    return 0
  fi
  if [[ -d "$src" ]]; then
    local cand
    for cand in deekx-engine.exe Deekx.exe rustdesk.exe; do
      if [[ -f "$src/$cand" ]]; then
        echo "$src/$cand"
        return 0
      fi
    done
  fi
  return 1
}

if [[ -n "$ENGINE_SRC" ]]; then
  ENGINE_FILE="$(resolve_engine_file "$ENGINE_SRC" || true)"
  if [[ -n "${ENGINE_FILE:-}" && -f "$ENGINE_FILE" ]]; then
    cp -f "$ENGINE_FILE" "$RES_RD/deekx-engine.exe"
    # Geriye dönük dosya adı — mevcut Tauri resolver rustdesk.exe arar
    cp -f "$ENGINE_FILE" "$RES_RD/rustdesk.exe"
    echo "Sidecar kopyalandı: $RES_RD/deekx-engine.exe (+ rustdesk.exe uyumluluk) ← $ENGINE_FILE"
  else
    echo "UYARI: DEEKX_ENGINE_SRC=$ENGINE_SRC — deekx-engine.exe bulunamadı"
  fi
fi

if [[ -f "$RES_RD/deekx-engine.exe" || -f "$RES_RD/rustdesk.exe" ]]; then
  echo "Sidecar mevcut: $RES_RD/deekx-engine.exe veya rustdesk.exe"
else
  echo "UYARI: deekx-engine.exe yok — CI artifact: Actions → Deekx Engine Build → deekx-engine-windows"
  echo "  DEEKX_ENGINE_SRC=/path/to/deekx-engine.exe npm run package:windows"
fi

BUNDLE="$ROOT/src-tauri/target/release/bundle"
if [[ -d "$BUNDLE" ]]; then
  find "$BUNDLE" -type f \( -name '*.msi' -o -name '*setup*.exe' -o -name '*.exe' \) \
    -exec cp -f {} "$OUT/" \; 2>/dev/null || true
  echo "Bundle dosyaları $OUT altına kopyalandı (varsa)."
else
  echo "Henüz Tauri build yok — önce: npm run tauri:build"
fi

cp -f "$ROOT/docs/DEEKX_ENGINE.md" "$OUT/DEEKX_ENGINE.md" 2>/dev/null || true
cp -f "$ROOT/docs/RUSTDESK_ENGINE.md" "$OUT/RUSTDESK_ENGINE.md" 2>/dev/null || true

echo "Hazır: $OUT/DEEKX-WINDOWS.txt"
