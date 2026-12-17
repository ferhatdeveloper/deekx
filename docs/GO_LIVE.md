# Deekx — üretim go-live (kısa)

Yeni sunucu yok. Mevcut **Dokploy RustDesk** + **EXFIN CRM / PostgREST** ile cutover.

| Servis | Adres |
| --- | --- |
| ID / relay (hbbs/hbbr) | `id.exfinpdks.com` |
| CRM API | `https://crm.exfinpdks.com/api` |

Detaylı motor notları: [`RUSTDESK_ENGINE.md`](RUSTDESK_ENGINE.md).

## Cutover checklist

1. **Sidecar** — Windows `rustdesk.exe` → `src-tauri/resources/rustdesk/rustdesk.exe` (veya `DEEKX_RUSTDESK_SRC`).
2. **Build** — `npm run tauri:build` / `npm run package:windows`; MSI/NSIS dağıt.
3. **Env** — `VITE_RUSTDESK_ID_SERVER=id.exfinpdks.com`, doğru `VITE_RUSTDESK_PUB_KEY`; CRM varsayılan `https://crm.exfinpdks.com/api` (kapatmak için `VITE_CRM_API_BASE=off`).
4. **Dokploy** — hbbs/hbbr `id.exfinpdks.com` ayakta; pub key istemciyle aynı.
5. **CRM** — Deekx’te firma login + firma seçimi (`crm.exfinpdks.com/api`).
6. **Smoke** — iki makine connect; Bağlantı → Motor → mobil QR / deploy string.

## Ops yolu

Kod → `git push` → gerekirse Dokploy’da ilgili servis Redeploy. Hostinger SSH yok.
