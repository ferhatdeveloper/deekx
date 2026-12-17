# Deekx × RustDesk motor (hibrit)

Deekx, Alpemix-benzeri UI’dır. Uzak oturum motoru **RustDesk**’tir.

## Mimari

| Platform | Nasıl |
| --- | --- |
| Masaüstü (Tauri) | Sidecar: sistemdeki / paketlenmiş `rustdesk` binary + CLI |
| Web / mobil PWA | `rustdesk://…` deep link → yüklü RustDesk uygulaması |
| Markalı Deekx mobil | Faz 2 (Flutter fork) — henüz yok |

Self-host: `id.exfinpdks.com` (hbbs/hbbr) + public key (`VITE_RUSTDESK_*`).

## Oturum tipleri (CLI / URI)

| Deekx | CLI | Deep link authority |
| --- | --- | --- |
| Kontrol | `--connect <id>` | `connect` |
| İzle | `--connect <id>` (+ `view_only`) | `connect` |
| Dosya | `--file-transfer <id>` | `file-transfer` |
| Terminal | `--terminal <id>` | `terminal` |
| Port | `--port-forward <id>` | `port-forward` |
| Kamera | `--view-camera <id>` | `view-camera` |
| RDP | `--rdp <id>` | `rdp` |

Parola: `--password` / `?password=`. Relay: `--relay` / `/r@host`.

Oturum içi araçlar (pano, ses, kayıt, privacy mode…) RustDesk native penceresinden gelir.

## Sidecar çözümleme sırası

1. `DEEKX_RUSTDESK_PATH`
2. Bundle `resources/rustdesk/rustdesk[.exe]`
3. Exe yanı / `PATH` üzerindeki `rustdesk`

Tauri komutları: `launch_rustdesk`, `rustdesk_engine_status`.

İlk spawn’da bir kez `--config <deploy-string>` uygulanır (self-host).

## Mobil kurulum

1. Bağlantı ekranı → **Motor** sekmesi
2. QR tarat veya deploy string / ID+Key kopyala
3. RustDesk → Network → Import (Android 1.4.9+: config deep link varsayılan kapalı)
4. Store’dan RustDesk indir CTA

## Windows paket

```bash
# Resmi RustDesk Windows binary’yi indirip koyun:
cp /path/to/rustdesk.exe src-tauri/resources/rustdesk/rustdesk.exe
npm run tauri:build
# veya
npm run package:windows
```

Binary’yi git’e commit etmeyin (AGPL + boyut).

## AGPL

RustDesk AGPL-3.0. Sidecar olarak dağıtırken:

- Kaynak / upstream bildirimi (bu dosya + README)
- Kullanıcıya motorun RustDesk olduğu açık olsun
- Değiştirilmiş RustDesk dağıtıyorsanız AGPL kaynak yükümlülüğü sizin

Deekx UI kodu ayrı; motor binary’si upstream’den alınır.

## Go-live smoke checklist

Yeni sunucu kurulmaz. Mevcut Dokploy RustDesk (`id.exfinpdks.com`) + EXFIN CRM (`https://crm.exfinpdks.com/api`) kullanılır. Tam cutover: [`GO_LIVE.md`](GO_LIVE.md).

| # | Adım | Beklenen |
| --- | --- | --- |
| 1 | **Sidecar** — resmi `rustdesk.exe` → `src-tauri/resources/rustdesk/rustdesk.exe` (veya `DEEKX_RUSTDESK_SRC` / `DEEKX_RUSTDESK_PATH`) | `rustdesk_engine_status` / paket scripti “Sidecar mevcut” |
| 2 | **Tauri build** — `npm run tauri:build` veya `npm run package:windows` | MSI/NSIS `release/` veya `bundle/` altında |
| 3 | **Dokploy hbbs** — `id.exfinpdks.com` (hbbs/hbbr) | ID sunucusu yanıt verir; `VITE_RUSTDESK_PUB_KEY` canlı key ile aynı |
| 4 | **Firma login** — Deekx CRM → `https://crm.exfinpdks.com/api` | Giriş + firma seçimi + uzak destek kaydı |
| 5 | **İki makine connect** — hedef + teknisyen aynı self-host Network | Kontrol / izle oturumu açılır (native RustDesk penceresi) |
| 6 | **Mobil QR** — Bağlantı → Motor → QR veya deploy string | Telefonda RustDesk Network import; aynı `id.exfinpdks.com` |

## Fork yolu (Faz 2)

White-label Flutter istemci → tek Deekx mobil/masaüstü. Sidecar CLI yüzeyi aynı kalır; spawn yerine gömülü API’ye geçilir.
