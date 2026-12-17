# Deekx — Merkez SaaS (CRM isteğe bağlı)

Deekx **bağımsız ürün** olabilir. Birincil veri ve login: **merkez_db** (`https://api.retailex.app/merkez`).

CRM kullanmayan müşteriler yalnızca merkez hesabı ile giriş yapar. CRM isteyenler “CRM ile giriş” veya tenant `crm_api_base` ile bağlanır.

## Mimari

| Katman | Yer |
| --- | --- |
| Tenant / kullanıcı / geçmiş / talep | merkez `deekx_*` |
| Login | `POST /rpc/deekx_auth_login` |
| CRM müşteri + aktivite | opsiyonel `VITE_CRM_API_BASE` + `auth_login` |
| RustDesk ID sunucu | Dokploy `id.exfinpdks.com` (değişmez) |

## Migration

```bash
psql -d merkez_db -f db/migrations/20261217_deekx_merkez_saas.sql
# veya RetailEX:
# psql -d merkez_db -f database/scripts/merkez_deekx_saas.sql
```

PostgREST schema reload (`NOTIFY pgrst` dosyada var).

Seed: tenant `demo` / kullanıcı `admin` / şifre `admin123`.

## Deekx env

```
VITE_MERKEZ_API_BASE=https://api.retailex.app/merkez
# CRM yoksa:
VITE_CRM_API_BASE=off
```

## finpos_crm migration

`docker/migrations/20261217_deekx_saas.sql` (EXFIN CRM) artık **zorunlu değil**; yalnızca CRM-içi Deekx eklentisi için opsiyonel kalır.
