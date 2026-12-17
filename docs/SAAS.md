# Deekx SaaS — multi-tenant foundation

Local-first white-label layer for hosting the same Deekx desktop client for many companies (tenants). CRM is out of scope.

## Isolation

- Each tenant has an `id` + `slug` (`acme`, `demo`, …).
- Contact groups and connection requests are stored under tenant-scoped keys:

  `deekx.saas.t.{tenantId}.groups.v1`  
  `deekx.saas.t.{tenantId}.connectionRequests.v1`

- Registry + selection live in:

  `deekx.saas.tenants`  
  `deekx.saas.currentTenantId`

- Helper: `tenantKey(tenantId, key)` in `src/saas/tenantStore.ts`. Non-React modules read the current tenant via `getCurrentTenantId()` (localStorage) to avoid circular imports with React context.

## White-label

- `Tenant.primaryColor` / `accentColor` → CSS `--dx-accent`, `--dx-accent-soft`, `--dx-accent-strong` (applied by `TenantProvider`).
- Optional `logoUrl` for future header branding.
- Optional `idServer` / `pubKey` for per-tenant remote ID / relay endpoints later.

## Demo tenants

Seeded on first load:

| Name         | Slug  | Accent   | Plan |
|--------------|-------|----------|------|
| Acme Destek  | acme  | teal     | pro  |
| Demo Firma   | demo  | blue     | free |

Switch from the header **TenantSwitcher**. Creating a tenant (“Yeni kiracı”) adds a bucket and reloads so groups/requests bind to the new id.

## Future API (outline)

When a control plane exists, the client can hydrate branding without shipping secrets in the binary:

```http
GET /tenants/:slug/config
```

Example JSON:

```json
{
  "id": "tenant_acme",
  "slug": "acme",
  "name": "Acme Destek",
  "logoUrl": "https://cdn.example/acme/logo.svg",
  "primaryColor": "#0d9488",
  "accentColor": "#0f766e",
  "idServer": "id.acme.example",
  "pubKey": "…",
  "features": {
    "recording": true,
    "unattended": true,
    "branding": true,
    "multiAgent": true
  },
  "plan": "pro"
}
```

Auth / membership (`TenantUser`: owner | admin | agent | viewer) and server-side data isolation come after this local foundation.
