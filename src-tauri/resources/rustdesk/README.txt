Deekx Engine sidecar
====================

Kullanıcıya görünen UI yalnızca Deekx host’tur. Motor ana ekranı AÇILMAZ.

macOS:
  ~/Library/Application Support/com.deekx.desktop/engine/DeekxEngine.app
  (LSUIElement — Dock’ta görünmez; yalnızca CLI: --get-id / --password / --config / --connect …)

  resources/rustdesk/deekx-engine → sarmalayıcı script (boş argüman = exit 2)

Windows:
  deekx-engine.exe (Flutter runner + DLL’ler aynı klasörde)

Asla sistem RustDesk.app / rustdesk.exe’ye düşmeyin — ayrı “Sizin Masaüstünüz” penceresi açar.
