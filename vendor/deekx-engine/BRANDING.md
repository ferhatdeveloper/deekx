# Deekx Engine — branding patch checklist

Upstream (rustdesk/rustdesk) vendored into `src/` olduktan sonra uygulanacak **kesin** markalama listesi.
Kullanıcıya görünen ad: **Deekx** only. UI / paket / splash’te RustDesk string’i kalmamalı.

## Hedef kimlik

| Alan | Değer |
|------|--------|
| App name (görünen) | `Deekx` |
| Bundle / application id | `com.deekx.engine` |
| Windows product name | `Deekx` |
| macOS CFBundleName / CFBundleDisplayName | `Deekx` |
| Linux desktop `Name=` | `Deekx` |
| Window titles | `Deekx` (suffix’ler: `Deekx - …`) |
| Protocol / deep link (opsiyonel Faz 2) | `deekx://` (mevcut hibrit `rustdesk://` ile çakışmayı dokümante et) |

## Patch checklist

Upstream tree `src/` altında varsayılır. Dosya yolları rustdesk tipik layout’una göredir; clone sonrası `rg -n 'RustDesk|rustdesk'` ile doğrula.

### 1. Uygulama adı / paket kimliği

- [ ] `src/Cargo.toml` — `name` / package metadata (crate adı teknik kalabilir; `description` / product display Deekx)
- [ ] `src/libs/hbb_common/Cargo.toml` — gerekirse display / description
- [ ] Flutter / desktop app id: `com.deekx.engine`
- [ ] Android `applicationId` / `namespace` → `com.deekx.engine` (mobil Faz 2)
- [ ] iOS / macOS bundle identifier → `com.deekx.engine`
- [ ] Windows installer product GUID / AppId display name → Deekx (GUID’i rastgele üret, upstream GUID kopyalama)

### 2. Pencere başlıkları

- [ ] Ana pencere title → `Deekx`
- [ ] Connection / file-transfer / terminal / camera pencereleri → `Deekx` veya `Deekx — <oturum>`
- [ ] Tray tooltip → `Deekx`
- [ ] About / splash title → `Deekx`

### 3. Kullanıcıya görünen string’ler

Aşağıdakileri **kullanıcı yüzüne çıkan** metinlerde değiştir (yorum / lisans dosyası / AGPL notice hariç — lisans metninde upstream adı korunabilir):

- [ ] `RustDesk` → `Deekx`
- [ ] `rustdesk` (UI label / toast / dialog) → `Deekx` veya `deekx` (bağlama göre)
- [ ] Store / website CTA metinleri
- [ ] Default server / help URL’leri Deekx dokümantasyonuna
- [ ] Icon / logo asset’leri → ana repo `public/brand/deekx-*` veya `branding/`

Örnek arama (clone sonrası):

```bash
cd src
rg -n --hidden -g '!target' -g '!.git' -i 'rustdesk' | head -200
```

### 4. Platform dosyaları (tipik)

| Platform | Dosyalar (yaklaşık) | Ne değişir |
|----------|---------------------|------------|
| Flutter | `flutter/pubspec.yaml`, `flutter/lib/**` l10n / const | app name, titles |
| Android | `flutter/android/**/AndroidManifest.xml`, `build.gradle*` | label, applicationId |
| iOS | `Info.plist`, Xcode project | CFBundle*, bundle id |
| macOS | `Info.plist`, `.entitlements` | CFBundle*, bundle id |
| Windows | `*.rc`, Inno/NSIS scripts, `wix` | ProductName, FileDescription |
| Linux | `*.desktop`, AppImage / deb metadata | Name=, Icon= |

### 5. İkonlar

- [ ] Kaynak ikonları Deekx mark ile değiştir (`../../public/brand/deekx-mark.svg`)
- [ ] Platform boyutlarını yeniden üret (ICO / ICNS / mipmap)
- [ ] Tray ve notification ikonları

### 6. Yapılandırma / self-host

- [ ] Default ID / relay sunucu host’ları Deekx / EXFIN self-host değerlerine
- [ ] Public key / deploy string dokümantasyonu ana `docs/` ile uyumlu
- [ ] `app.exfin_*` / env isimleri ile karıştırma; engine tarafında `deekx` tercih et

### 7. Doğrulama

- [ ] `rg -i 'rustdesk'` → yalnızca lisans, copyright, AGPL, protokol uyumluluk yorumları
- [ ] UI smoke: About, tray, ana pencere, bağlantı dialog — hepsi **Deekx**
- [ ] Paket adı: Windows exe → `Deekx.exe` (veya `deekx-engine.exe`); macOS `.app` → `Deekx.app`
- [ ] Artifact adları CI’da: `deekx-engine-windows` / `deekx-engine-macos`

## apply-branding.sh

```bash
bash scripts/apply-branding.sh
```

Script, `src/` yoksa uyarı verir; varsa patchlenecek dosya listesini basar (şimdilik stub — otomatik sed Faz 2).

## Yapılmayacaklar

- Binary / `target/` / Flutter build çıktısını git’e ekleme
- Upstream’in tamamını gereksiz history ile clone etme (tercihen `--depth 1`)
- Kullanıcı UI’sinde üçüncü taraf motor markası bırakma
