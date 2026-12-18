# Deekx

Alpemix benzeri **uzak destek istemcisi** — hibrit **Deekx motor** (uzak motor).

- **Listem** — gruplar, sağ tık menü, kullanıcı/grup CRUD
- **Mesajlar** — yazışma + Destek / İzleme + dosya / terminal / port / kamera / RDP
- **Talepler** — müşteri bağlantı talepleri; sürekli erişim parolası
- **Bağlantı ekranı** — Bekle|Kur, oturum tipi, Geçmiş, CRM, Motor (QR / deploy)
- **CRM** — giriş sonrası firma seçimi + uzak destek kaydı
- **Motor** — Deekx Engine sidecar (`vendor/deekx-engine`, AGPL); mobil deep link + uzak motor uygulaması. UI’da yalnızca **Deekx**; binary → `src-tauri/resources/rustdesk/deekx-engine[.exe]` (`scripts/fetch-engine-artifact.sh`)

Detay: [`docs/DEEKX_ENGINE.md`](docs/DEEKX_ENGINE.md) · Üretim cutover: [`docs/GO_LIVE.md`](docs/GO_LIVE.md)

## Geliştirme (web UI)

```bash
cd /Users/ferhatnas/App/deekx
npm install
npm run dev
```

Tarayıcı: http://localhost:1420

## Masaüstü (Tauri + sidecar)

```bash
# Opsiyonel: Deekx Engine binary
cp /path/to/deekx-engine.exe src-tauri/resources/rustdesk/deekx-engine.exe

npm install
npm run tauri:dev
npm run tauri:build
```

Binary yoksa PATH’teki `deekx-engine` / `rustdesk` veya `DEEKX_ENGINE_PATH` / `DEEKX_RUSTDESK_PATH` kullanılır; yoksa deep link’e düşülür.

## CI (GitHub Actions)

`main` push / PR / manuel: **Web**, **Windows** (NSIS+MSI), **Android** APK → Artifacts.

Opsiyonel: `DEEKX_ENGINE_ARTIFACT` ile Windows job’a `deekx-engine.exe` indirilebilir (varsayılan kapalı; build motorsuz da çalışır).

Repo: https://github.com/ferhatdeveloper/deekx

## Windows paket

```bash
DEEKX_ENGINE_SRC=/path/to/deekx-engine.exe npm run package:windows
```

NSIS kurulum (`Deekx_*_x64-setup.exe`) kullanıcı klasörüne (`%LOCALAPPDATA%\Deekx`) yazar. Kurulum ve kaldırma öncesi `deekx.exe` ile `deekx-engine.exe` kapatılır; kilitli motor DLL’lerinde yeniden deneme vardır. Eski 0.1.10 kurulumunda “Error opening file for writing” görürseniz Deekx’i kapatıp Görev Yöneticisi’nde bu iki süreci sonlandırın, **Yoksay** kullanmayın.

## Yapılandırma

| Değişken | Açıklama |
| --- | --- |
| `VITE_MERKEZ_API_BASE` | Merkez SaaS API (varsayılan `https://api.retailex.app/merkez`) |
| `VITE_CRM_API_BASE` | Opsiyonel CRM (`off` = kapalı) |
| `VITE_RUSTDESK_ID_SERVER` | hbbs host |
| `VITE_RUSTDESK_PUB_KEY` | hbbs public key |
| `DEEKX_ENGINE_PATH` | sidecar binary yolu (runtime; `DEEKX_RUSTDESK_PATH` de kabul) |

SaaS: [`docs/MERKEZ_SAAS.md`](docs/MERKEZ_SAAS.md) — CRM zorunlu değil.

## AGPL

Uzak motor upstream’i AGPL-3.0 (RustDesk). Sidecar dağıtımında kaynak erişimi: `vendor/deekx-engine/` + [`LICENSE`](vendor/deekx-engine/LICENSE) — özet: `docs/DEEKX_ENGINE.md`.

## Marka

Ürün adı **Deekx**.
