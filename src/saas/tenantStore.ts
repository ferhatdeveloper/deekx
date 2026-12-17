import type { Tenant } from './types';

const TENANTS_KEY = 'deekx.saas.tenants';
const CURRENT_KEY = 'deekx.saas.currentTenantId';

const DEFAULT_FEATURES = {
  recording: true,
  unattended: true,
  branding: true,
  multiAgent: false,
} as const;

const DEMO_TENANTS: Tenant[] = [
  {
    id: 'tenant_acme',
    slug: 'acme',
    name: 'Acme Destek',
    primaryColor: '#0d9488',
    accentColor: '#0f766e',
    features: { ...DEFAULT_FEATURES, multiAgent: true },
    plan: 'pro',
  },
  {
    id: 'tenant_demo',
    slug: 'demo',
    name: 'Demo Firma',
    primaryColor: '#2563eb',
    accentColor: '#1d4ed8',
    features: { ...DEFAULT_FEATURES },
    plan: 'free',
  },
];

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

function ensureSeeded(): Tenant[] {
  const existing = readJson<Tenant[] | null>(TENANTS_KEY, null);
  if (Array.isArray(existing) && existing.length > 0) return existing;

  writeJson(TENANTS_KEY, DEMO_TENANTS);
  if (!localStorage.getItem(CURRENT_KEY)) {
    localStorage.setItem(CURRENT_KEY, DEMO_TENANTS[0].id);
  }
  return DEMO_TENANTS;
}

/** Per-tenant localStorage key: deekx.saas.t.{tenantId}.{key} */
export function tenantKey(tenantId: string, key: string): string {
  return `deekx.saas.t.${tenantId}.${key}`;
}

/** Current tenant id from localStorage (safe for non-React modules). */
export function getCurrentTenantId(): string {
  ensureSeeded();
  const id = localStorage.getItem(CURRENT_KEY);
  if (id) return id;
  const tenants = listTenants();
  const fallback = tenants[0]?.id || DEMO_TENANTS[0].id;
  localStorage.setItem(CURRENT_KEY, fallback);
  return fallback;
}

export function listTenants(): Tenant[] {
  return ensureSeeded();
}

export function getCurrentTenant(): Tenant | null {
  const id = getCurrentTenantId();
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
  return tenant;
}

export function createTenantId() {
  return `tenant_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32) || 'tenant';
}
