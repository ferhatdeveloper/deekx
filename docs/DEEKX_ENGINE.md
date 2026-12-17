# Deekx Engine (uzak motor)

Deekx, Alpemix-benzeri UI’dır. Uzak oturum motoru **Deekx Engine**’dir (kullanıcıya gösterilen ad).

| | |
| --- | --- |
| **Upstream** | [rustdesk/rustdesk](https://github.com/rustdesk/rustdesk) — **AGPL-3.0** |
| **Fork path** | [`vendor/deekx-engine`](../vendor/deekx-engine/) (markalı fork scaffold; kaynak `src/` altında) |
| **User-facing name** | **Deekx** — UI, pencere başlığı, paket ve splash’te RustDesk markası yok |
| **License notice** | [`vendor/deekx-engine/LICENSE`](../vendor/deekx-engine/LICENSE) |

Teknik olarak motor RustDesk AGPL-3.0 upstream’ine dayanır; dağıtımda kaynak bildirimi ve AGPL yükümlülükleri geçerlidir. Ürün adı **Deekx** — kullanıcıya “RustDesk” markası gösterilmez.

## Source access (dağıtılan binary’ler)

AGPL-3.0 gereği, Deekx Engine binary’si dağıtıldığında karşılık gelen kaynak erişimi sağlanmalıdır:

1. Bu depodaki fork yolu: **`vendor/deekx-engine/`** (branding patch’ler + LICENSE)
2. Upstream kaynak: https://github.com/rustdesk/rustdesk (AGPL-3.0)
3. Lisans metni / kısa notice: [`vendor/deekx-engine/LICENSE`](../vendor/deekx-engine/LICENSE)
4. Tam AGPL metni: https://www.gnu.org/licenses/agpl-3.0.html

Binary’yi git’e commit etmeyin. Sidecar yerleştirme: `src-tauri/resources/rustdesk/deekx-engine[.exe]` — bkz. [`scripts/fetch-engine-artifact.sh`](../scripts/fetch-engine-artifact.sh).

## Mimari

| Platform | Nasıl |
| --- | --- |
| Masaüstü (Tauri) | Sidecar: paketlenmiş / sistemdeki `deekx-engine` binary + CLI |
| Web / mobil PWA | Deep link → yüklü uzak motor uygulaması |
| Markalı Deekx mobil | Faz 2 (Flutter fork) — henüz yok |

Self-host: `id.exfinpdks.com` (hbbs/hbbr) + public key (`VITE_RUSTDESK_*` — env anahtar adları teknik; sunucu aynı).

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

Oturum içi araçlar (pano, ses, kayıt, privacy mode…) native motor penceresinden gelir.

## Sidecar çözümleme sırası

1. `DEEKX_ENGINE_PATH` veya `DEEKX_RUSTDESK_PATH` (geriye dönük)
2. Bundle `resources/rustdesk/deekx-engine[.exe]` (tercih)
3. Bundle `resources/rustdesk/rustdesk[.exe]` (geriye dönük dosya adı)
4. Exe yanı / `PATH` üzerindeki `deekx-engine` / `rustdesk`

Tauri komutları: `launch_rustdesk`, `rustdesk_engine_status` (API adları teknik).

İlk spawn’da bir kez `--config <deploy-string>` uygulanır (self-host).

## Mobil kurulum

1. Bağlantı ekranı → **Motor** sekmesi
2. QR tarat veya deploy string / ID+Key kopyala
3. Motor uygulaması → Network → Import (Android 1.4.9+: config deep link varsayılan kapalı)
4. Store / kurulum CTA (Deekx / uzak motor)

## Windows paket

```bash
# Deekx Engine Windows binary’yi koyun:
cp /path/to/deekx-engine.exe src-tauri/resources/rustdesk/deekx-engine.exe
npm run tauri:build
# veya
DEEKX_ENGINE_SRC=/path/to/deekx-engine.exe npm run package:windows
# veya GHA artifact:
./scripts/fetch-engine-artifact.sh --run-id <id>
```

Binary’yi git’e commit etmeyin (AGPL + boyut). CI’da opsiyonel artifact: `DEEKX_ENGINE_ARTIFACT` (bkz. `.github/workflows/build.yml`).

## AGPL (teknik atıf)

Upstream motor **RustDesk** AGPL-3.0. Sidecar olarak dağıtırken:

- Kaynak / upstream bildirimi (bu dosya + `vendor/deekx-engine/LICENSE` + README)
- Kullanıcıya ürün adı Deekx; teknik dokümanda AGPL upstream açık olsun
- Değiştirilmiş motor dağıtıyorsanız AGPL kaynak yükümlülüğü sizin (`vendor/deekx-engine` + bu repo)

Deekx UI kodu ayrı; motor binary’si upstream’den (veya markalı fork’tan) alınır.

## Changelog — branding patches

Upstream vendored olduktan sonra uygulanan markalama değişiklikleri burada özetlenir. Detaylı checklist: [`vendor/deekx-engine/BRANDING.md`](../vendor/deekx-engine/BRANDING.md). Script: `vendor/deekx-engine/scripts/apply-branding.sh`.

| Tarih | Not |
| --- | --- |
| (scaffold) | Fork path `vendor/deekx-engine` oluşturuldu; `src/` henüz clone edilmedi |
| (plan) | UI / paket / splash: RustDesk → **Deekx**; bundle id `com.deekx.engine` |
| (plan) | AGPL LICENSE notice + kaynak erişim yolu bu dokümanda sabitlendi |
| (plan) | Sidecar artifact adı: `deekx-engine` / `deekx-engine.exe` |

Patch uygulandıkça bu tabloya satır ekleyin (tarih + kısa özet). AGPL / copyright satırlarında upstream adı korunabilir.

## Go-live smoke checklist

Yeni sunucu kurulmaz. Mevcut Dokploy hbbs/hbbr (`id.exfinpdks.com`) + EXFIN CRM (`https://crm.exfinpdks.com/api`) kullanılır. Tam cutover: [`GO_LIVE.md`](GO_LIVE.md).

| # | Adım | Beklenen |
| --- | --- | --- |
| 1 | **Sidecar** — `deekx-engine.exe` → `src-tauri/resources/rustdesk/` (veya `DEEKX_ENGINE_SRC` / `DEEKX_ENGINE_PATH`) | Motor durumu / paket scripti “Sidecar mevcut” |
| 2 | **Tauri build** — `npm run tauri:build` veya `npm run package:windows` | MSI/NSIS `release/` veya `bundle/` altında |
| 3 | **Dokploy hbbs** — `id.exfinpdks.com` (hbbs/hbbr) | ID sunucusu yanıt verir; `VITE_RUSTDESK_PUB_KEY` canlı key ile aynı |
| 4 | **Firma login** — Deekx CRM → `https://crm.exfinpdks.com/api` | Giriş + firma seçimi + uzak destek kaydı |
| 5 | **İki makine connect** — hedef + teknisyen aynı self-host Network | Kontrol / izle oturumu açılır (native motor penceresi) |
| 6 | **Mobil QR** — Bağlantı → Motor → QR veya deploy string | Telefonda Network import; aynı `id.exfinpdks.com` |

## Fork yolu (Faz 2)

White-label Flutter istemci → tek Deekx mobil/masaüstü. Sidecar CLI yüzeyi aynı kalır; spawn yerine gömülü API’ye geçilir. Kaynak: `vendor/deekx-engine/src` (upstream clone + branding).
