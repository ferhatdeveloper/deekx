#!/usr/bin/env bash
# Deekx Engine — user-facing branding (RustDesk → Deekx)
# AGPL / copyright satırlarına dokunmaz; UI ve paket metadata hedeflenir.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC="${ROOT}/src"

if [[ ! -f "${SRC}/Cargo.toml" ]]; then
  echo "ERR: upstream yok: ${SRC}/Cargo.toml"
  exit 1
fi

echo "==> Branding → Deekx / com.deekx.engine"

# Metadata (display)
perl -i -pe 's/^description = "RustDesk Remote Desktop"/description = "Deekx Remote Engine"/' "${SRC}/Cargo.toml" || true
perl -i -pe 's/ProductName = "RustDesk"/ProductName = "Deekx"/g' "${SRC}/Cargo.toml" || true
perl -i -pe 's/FileDescription = "RustDesk Remote Desktop"/FileDescription = "Deekx Remote Engine"/g' "${SRC}/Cargo.toml" || true
perl -i -pe 's/^name = "RustDesk"/name = "Deekx"/' "${SRC}/Cargo.toml" || true

if [[ -f "${SRC}/libs/portable/Cargo.toml" ]]; then
  perl -i -pe 's/RustDesk Remote Desktop/Deekx Remote Engine/g; s/ProductName = "RustDesk"/ProductName = "Deekx"/g; s/FileDescription = "RustDesk Remote Desktop"/FileDescription = "Deekx Remote Engine"/g' \
    "${SRC}/libs/portable/Cargo.toml"
fi

# Windows RC
if [[ -f "${SRC}/flutter/windows/runner/Runner.rc" ]]; then
  perl -i -pe 's/RustDesk Remote Desktop/Deekx Remote Engine/g; s/"ProductName", "RustDesk"/"ProductName", "Deekx"/g' \
    "${SRC}/flutter/windows/runner/Runner.rc"
fi

# Windows runner fallback display name (before get_rustdesk_app_name)
if [[ -f "${SRC}/flutter/windows/runner/main.cpp" ]]; then
  perl -i -pe 's/app_name = L"RustDesk"/app_name = L"Deekx"/g' \
    "${SRC}/flutter/windows/runner/main.cpp"
fi

# Android / iOS labels
if [[ -f "${SRC}/flutter/android/app/src/main/res/values/strings.xml" ]]; then
  perl -i -pe 's/>RustDesk</>Deekx</g; s/RustDesk /Deekx /g' \
    "${SRC}/flutter/android/app/src/main/res/values/strings.xml"
fi
if [[ -f "${SRC}/flutter/android/app/src/main/AndroidManifest.xml" ]]; then
  perl -i -pe 's/android:label="RustDesk"/android:label="Deekx"/g; s/android:label="RustDesk Input"/android:label="Deekx Input"/g' \
    "${SRC}/flutter/android/app/src/main/AndroidManifest.xml"
fi
if [[ -f "${SRC}/flutter/ios/Runner/Info.plist" ]]; then
  perl -i -pe 's/<string>RustDesk<\/string>/<string>Deekx<\/string>/g' \
    "${SRC}/flutter/ios/Runner/Info.plist"
fi

# macOS Info.plist — CFBundleDisplayName / Name if present
if [[ -f "${SRC}/flutter/macos/Runner/Info.plist" ]]; then
  perl -i -pe 's/<string>RustDesk<\/string>/<string>Deekx<\/string>/g' \
    "${SRC}/flutter/macos/Runner/Info.plist"
fi

# Flutter app title constants (common patterns)
if [[ -d "${SRC}/flutter/lib" ]]; then
  # Only replace in dart string literals that look user-facing; keep package URLs
  find "${SRC}/flutter/lib" -name '*.dart' -print0 | xargs -0 perl -i -pe '
    s/"RustDesk"/"Deekx"/g;
    s/\x27RustDesk\x27/\x27Deekx\x27/g;
    s/RustDesk Remote Desktop/Deekx/g;
  '
  # CM onay penceresi — kullanıcıya Deekx metni
  if [[ -f "${SRC}/flutter/lib/desktop/pages/server_page.dart" ]]; then
    perl -i -pe 's/\$\{translate\("Request access to your device"\)\}/Deekx — cihazınıza erişim isteniyor/g' \
      "${SRC}/flutter/lib/desktop/pages/server_page.dart" || true
    perl -i -pe "s/translate\(\"Permissions\"\)/\"İzinler\"/g" \
      "${SRC}/flutter/lib/desktop/pages/server_page.dart" || true
    perl -i -pe "s/text: 'Accept'/text: 'Kabul Et'/g; s/text: 'Cancel'/text: 'Reddet'/g" \
      "${SRC}/flutter/lib/desktop/pages/server_page.dart" || true
  fi
  if [[ -f "${SRC}/flutter/lib/common.dart" ]]; then
    perl -i -pe "s/final name = bind\\.mainGetAppNameSync\\(\\);/final name = 'Deekx';/" \
      "${SRC}/flutter/lib/common.dart" || true
  fi
fi

# Desktop entry
find "${SRC}" -name '*.desktop' -print0 2>/dev/null | while IFS= read -r -d '' f; do
  perl -i -pe 's/^Name=RustDesk/Name=Deekx/; s/^Name\[.*?\]=RustDesk/Name=Deekx/' "$f" || true
done

# Default self-host hint file for Deekx (optional override)
mkdir -p "${ROOT}/branding"
cat > "${ROOT}/branding/DEFAULT_SERVER.txt" <<'EOF'
host=id.exfinpdks.com
key=HROZ0LJA3iFUR7BfH3Yo5fDZWbJ0sUR4hjjVZT2GPW4=
EOF

echo "==> Branding uygulandı."
echo "    Doğrulama: rg -n '\"RustDesk\"' ${SRC}/flutter/lib | head"
echo "    AGPL dosyaları / github.com/rustdesk URL’leri bilinçli bırakılabilir."
