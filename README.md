# Deekx

Alpemix benzeri **uzak destek istemcisi** — hibrit **RustDesk** motoru.

- **Listem** — gruplar, sağ tık menü, kullanıcı/grup CRUD
- **Mesajlar** — yazışma + Destek / İzleme + dosya / terminal / port / kamera / RDP
- **Talepler** — müşteri bağlantı talepleri; sürekli erişim parolası
- **Bağlantı ekranı** — Bekle|Kur, oturum tipi, Geçmiş, CRM, Motor (QR / deploy)
- **CRM** — giriş sonrası firma seçimi + uzak destek kaydı
- **Motor** — masaüstü sidecar CLI; mobil deep link + resmi RustDesk app

Detay: [`docs/RUSTDESK_ENGINE.md`](docs/RUSTDESK_ENGINE.md) · Üretim cutover: [`docs/GO_LIVE.md`](docs/GO_LIVE.md)

## Geliştirme (web UI)

```bash
cd /Users/ferhatnas/App/deekx
npm install
npm run dev
```

Tarayıcı: http://localhost:1420

## Masaüstü (Tauri + sidecar)

```bash
# Opsiyonel: resmi rustdesk.exe
cp /path/to/rustdesk.exe src-tauri/resources/rustdesk/rustdesk.exe

npm install
npm run tauri:dev
npm run tauri:build
```

Binary yoksa PATH’teki `rustdesk` veya `DEEKX_RUSTDESK_PATH` kullanılır; yoksa deep link’e düşülür.

## CI (GitHub Actions)

`main` push / PR / manuel: **Web**, **Windows** (NSIS+MSI), **Android** APK → Artifacts.

Repo: https://github.com/ferhatdeveloper/deekx

## Windows paket

```bash
DEEKX_RUSTDESK_SRC=/path/to/rustdesk.exe npm run package:windows
```

## Yapılandırma

| Değişken | Açıklama |
| --- | --- |
| `VITE_MERKEZ_API_BASE` | Merkez SaaS API (varsayılan `https://api.retailex.app/merkez`) |
| `VITE_CRM_API_BASE` | Opsiyonel CRM (`off` = kapalı) |
| `VITE_RUSTDESK_ID_SERVER` | hbbs host |
| `VITE_RUSTDESK_PUB_KEY` | hbbs public key |
| `DEEKX_RUSTDESK_PATH` | sidecar binary yolu (runtime) |

SaaS: [`docs/MERKEZ_SAAS.md`](docs/MERKEZ_SAAS.md) — CRM zorunlu değil.

## AGPL

RustDesk motoru AGPL-3.0. Sidecar dağıtımında kaynak bildirimi gerekir — `docs/RUSTDESK_ENGINE.md`.

## Marka

Ürün adı **Deekx**.
