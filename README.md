# Deekx

Alpemix benzeri **uzak destek istemcisi** — RustDesk motoru, CRM bağımsız.

- **Listem** — gruplar, online/away/offline, favori
- **Mesajlar** — yazışma + Destek / İzleme teklifi
- **Sürekli erişim** — parola ile unattended bağlan
- **Bağlantı** — `rustdesk://` → self-host `id.exfinpdks.com`

## Geliştirme (web UI)

```bash
cd /Users/ferhatnas/App/deekx
npm install
npm run dev
```

Tarayıcı: http://localhost:1420

## Masaüstü (Tauri)

Önkoşul: [Rust](https://rustup.rs), platform bağımlılıkları ([Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)).

```bash
npm install
npm run tauri:dev
# üretim:
npm run tauri:build
```

Windows MSI/NSIS çıktısı: `src-tauri/target/release/bundle/`

## Windows paket script

```bash
npm run package:windows
```

`release/` altına not + (Tauri build varsa) bundle kopyası yazar.

## Yapılandırma

`.env.example` → `.env`:

| Değişken | Açıklama |
| --- | --- |
| `VITE_RUSTDESK_ID_SERVER` | hbbs host (varsayılan `id.exfinpdks.com`) |
| `VITE_RUSTDESK_PUB_KEY` | hbbs public key |

Karşı tarafta RustDesk / uyumlu istemci aynı ID sunucusuna bağlı olmalı.

## Marka

Ürün adı **Deekx**. EXFIN CRM / ArzenGroup / CrossDesk bağlantısı yok.
