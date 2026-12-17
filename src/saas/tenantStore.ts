import type { Tenant } from './types';

const TENANTS_KEY = 'deekx.saas.tenants';
const CURRENT_KEY = 'deekx.saas.currentTenantId';
/** Giriş yokken yerel depolama kovası (mock kiracı değil). */
export const LOCAL_TENANT_ID = 'local';

const DEMO_TENANT_IDS = new Set(['tenant_acme', 'tenant_demo']);

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

/** Bir kez: eski Acme/Demo mock kiracıları temizle. */
function purgeDemoTenants(): Tenant[] {
  const existing = readJson<Tenant[] | null>(TENANTS_KEY, null);
  if (!Array.isArray(existing)) {
    writeJson(TENANTS_KEY, []);
    return [];
  }
  const cleaned = existing.filter((t) => !DEMO_TENANT_IDS.has(t.id));
  if (cleaned.length !== existing.length) {
    writeJson(TENANTS_KEY, cleaned);
    const cur = localStorage.getItem(CURRENT_KEY);
    if (cur && DEMO_TENANT_IDS.has(cur)) {
      localStorage.setItem(CURRENT_KEY, cleaned[0]?.id || LOCAL_TENANT_ID);
    }
  }
  return cleaned;
}

/** Per-tenant localStorage key: deekx.saas.t.{tenantId}.{key} */
export function tenantKey(tenantId: string, key: string): string {
  return `deekx.saas.t.${tenantId}.${key}`;
}

/** Current tenant id — login yoksa `local` (mock yok). */
export function getCurrentTenantId(): string {
  purgeDemoTenants();
  const id = localStorage.getItem(CURRENT_KEY);
  if (id && !DEMO_TENANT_IDS.has(id)) return id;
  const tenants = listTenants();
  if (tenants[0]?.id) {
    localStorage.setItem(CURRENT_KEY, tenants[0].id);
    return tenants[0].id;
  }
  localStorage.setItem(CURRENT_KEY, LOCAL_TENANT_ID);
  return LOCAL_TENANT_ID;
}

export function listTenants(): Tenant[] {
  return purgeDemoTenants();
}

export function getCurrentTenant(): Tenant | null {
  const id = getCurrentTenantId();
  if (id === LOCAL_TENANT_ID) return null;
  return listTenants().find((t) => t.id === id) ?? null;
}

export function switchTenant(id: string): Tenant | null {
  const tenants = listTenants();
  const found = tenants.find((t) => t.id === id);
  if (!found) return null;
  localStorage.setItem(CURRENT_KEY, id);
  return found;
}

export function upsertTenant(tenant: Tenant): Tenant {
  const tenants = listTenants();
  const idx = tenants.findIndex((t) => t.id === tenant.id);
  const next =
    idx >= 0
      ? tenants.map((t, i) => (i === idx ? tenant : t))
      : [...tenants, tenant];
  writeJson(TENANTS_KEY, next);
  localStorage.setItem(CURRENT_KEY, tenant.id);
  return tenant;
}

export function createTenantId() {
  return `tenant_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32) || 'tenant'
  );
}
