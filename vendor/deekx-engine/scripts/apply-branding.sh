#!/usr/bin/env bash
# Deekx Engine — branding apply stub
# Upstream rustdesk tree must live under vendor/deekx-engine/src/
# This script lists patch targets; automated sed/replace comes after real vendor.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC="${ROOT}/src"

echo "==> Deekx Engine branding"
echo "    root: ${ROOT}"
echo "    src:  ${SRC}"
echo

# Treat empty / scaffold-only src (e.g. only .gitkeep) as not vendored.
has_upstream=0
if [[ -d "${SRC}" ]]; then
  while IFS= read -r -d '' entry; do
    base="$(basename "${entry}")"
    if [[ "${base}" != ".gitkeep" && "${base}" != ".DS_Store" ]]; then
      has_upstream=1
      break
    fi
  done < <(find "${SRC}" -mindepth 1 -maxdepth 1 -print0 2>/dev/null)
fi

if [[ "${has_upstream}" -eq 0 ]]; then
  echo "WARN: upstream henüz vendored değil (src/ boş / yalnızca scaffold)."
  echo "      Clone örneği:"
  echo "      git clone --depth 1 --branch master https://github.com/rustdesk/rustdesk.git \"${SRC}\""
  echo
  echo "Patch checklist için: ${ROOT}/BRANDING.md"
  exit 0
fi

echo "Upstream bulundu. Patchlenecek aday dosyalar (varsa):"
echo

# Tipik rustdesk / Flutter desktop layout — clone sonrası doğrula.
CANDIDATES=(
  "Cargo.toml"
  "libs/hbb_common/Cargo.toml"
  "flutter/pubspec.yaml"
  "flutter/lib/main.dart"
  "flutter/lib/desktop/pages/desktop_home_page.dart"
  "flutter/lib/common.dart"
  "flutter/android/app/build.gradle"
  "flutter/android/app/src/main/AndroidManifest.xml"
  "flutter/ios/Runner/Info.plist"
  "flutter/macos/Runner/Info.plist"
  "flutter/macos/Runner.xcodeproj/project.pbxproj"
  "flutter/windows/runner/Runner.rc"
  "flutter/windows/runner/main.cpp"
  "flutter/linux/my_application.cc"
  "res/*.desktop"
  "res/vcpkg"
)

found=0
missing=0
for rel in "${CANDIDATES[@]}"; do
  # glob support for res/*.desktop
  matches=( "${SRC}/"${rel} )
  for path in "${matches[@]}"; do
    if [[ -e "${path}" ]]; then
      echo "  [ ] ${path#${SRC}/}"
      found=$((found + 1))
    else
      # only report concrete (non-glob) misses once pattern has no match
      if [[ "${rel}" != *'*'* ]]; then
        echo "  [-] missing: ${rel}"
        missing=$((missing + 1))
      fi
    fi
  done
done

echo
echo "Özet: ${found} aday bulundu, ${missing} kesin path eksik."
echo
echo "Hedef kimlik:"
echo "  app name:  Deekx"
echo "  bundle id: com.deekx.engine"
echo
echo "Sonraki adımlar:"
echo "  1. rg -n -i 'rustdesk' \"${SRC}\" | head -200"
echo "  2. BRANDING.md checklist’i uygula (UI string + titles + bundle id)"
echo "  3. İkonları ../../public/brand/deekx-mark.svg ile değiştir"
echo "  4. Otomatik sed bu stub’a eklenecek (Faz 2)"
echo
echo "NOT: AGPL / LICENSE / copyright satırlarında upstream adı kalabilir."
echo "     Kullanıcıya görünen UI’de RustDesk olmamalı."
