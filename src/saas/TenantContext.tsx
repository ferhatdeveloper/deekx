import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Tenant } from './types';
import {
  getCurrentTenant,
  listTenants,
  switchTenant as storeSwitch,
  upsertTenant,
} from './tenantStore';
import {
  getCrmTenants,
  getCurrentTenantId as getCrmTenantId,
  isCrmLoggedIn,
  setCurrentTenantId as setCrmTenantId,
  type CrmTenant,
} from '../lib/crmApi';

type TenantContextValue = {
  tenant: Tenant | null;
  tenants: Tenant[];
  switchTenant: (id: string) => void;
  updateBranding: (patch: Partial<Pick<Tenant, 'name' | 'logoUrl' | 'primaryColor' | 'accentColor'>>) => void;
  upsert: (tenant: Tenant) => void;
  refresh: () => void;
  /** CRM oturumu aktif ve tenant listesi CRM’den geliyor */
  fromCrm: boolean;
};

const TenantContext = createContext<TenantContextValue | null>(null);

const DEFAULT_FEATURES = {
  recording: true,
  unattended: true,
  branding: true,
  multiAgent: false,
} as const;

export function mapCrmTenantToSaas(t: CrmTenant): Tenant {
  return {
    id: t.id,
    slug: t.slug || t.id,
    name: t.name,
    primaryColor: t.primaryColor || '#0d9488',
    accentColor: t.primaryColor || '#0f766e',
    features: { ...DEFAULT_FEATURES },
    plan: 'enterprise',
  };
}

function resolveTenants(): { tenants: Tenant[]; tenant: Tenant | null; fromCrm: boolean } {
  if (isCrmLoggedIn()) {
    const crm = getCrmTenants();
    if (crm.length > 0) {
      const mapped = crm.map(mapCrmTenantToSaas);
      const tid = getCrmTenantId();
      const current =
        (tid ? mapped.find((t) => t.id === tid) : null) || mapped[0] || null;
      return { tenants: mapped, tenant: current, fromCrm: true };
    }
  }
  // Giriş yok / yerel: mock kiracı yok — sadece kullanıcı oluşturduğu varsa
  const local = listTenants();
  return {
    tenants: local,
    tenant: getCurrentTenant(),
    fromCrm: false,
  };
}

function applyAccent(tenant: Tenant | null) {
  const root = document.documentElement;
  const color = tenant?.primaryColor || tenant?.accentColor;
  if (color) {
    root.style.setProperty('--dx-accent', color);
    root.style.setProperty(
      '--dx-accent-soft',
      `color-mix(in srgb, ${color} 12%, transparent)`
    );
    root.style.setProperty(
      '--dx-accent-strong',
      tenant?.accentColor || color
    );
  } else {
    root.style.removeProperty('--dx-accent');
    root.style.removeProperty('--dx-accent-soft');
    root.style.removeProperty('--dx-accent-strong');
  }
}

export function TenantProvider({ children }: { children: ReactNode }) {
  const initial = resolveTenants();
  const [tenants, setTenants] = useState<Tenant[]>(() => initial.tenants);
  const [tenant, setTenant] = useState<Tenant | null>(() => initial.tenant);
  const [fromCrm, setFromCrm] = useState(() => initial.fromCrm);

  useEffect(() => {
    applyAccent(tenant);
  }, [tenant]);

  const refresh = useCallback(() => {
    const next = resolveTenants();
    setTenants(next.tenants);
    setTenant(next.tenant);
    setFromCrm(next.fromCrm);
  }, []);

  const switchTenant = useCallback((id: string) => {
    if (isCrmLoggedIn() && getCrmTenants().some((t) => t.id === id)) {
      setCrmTenantId(id);
      const next = resolveTenants();
      setTenants(next.tenants);
      setTenant(next.tenant);
      setFromCrm(next.fromCrm);
      return;
    }
    const found = storeSwitch(id);
    if (found) {
      setTenant(found);
      setTenants(listTenants());
      setFromCrm(false);
    }
  }, []);

  const upsert = useCallback((t: Tenant) => {
    upsertTenant(t);
    refresh();
  }, [refresh]);

  const updateBranding = useCallback(
    (patch: Partial<Pick<Tenant, 'name' | 'logoUrl' | 'primaryColor' | 'accentColor'>>) => {
      const current = resolveTenants().tenant;
      if (!current || resolveTenants().fromCrm) return;
      upsertTenant({ ...current, ...patch });
      refresh();
    },
    [refresh]
  );

  const value = useMemo(
    () => ({
      tenant,
      tenants,
      switchTenant,
      updateBranding,
      upsert,
      refresh,
      fromCrm,
    }),
    [tenant, tenants, switchTenant, updateBranding, upsert, refresh, fromCrm]
  );

  return <TenantContext.Provider value={value}>{children}</TenantContext.Provider>;
}

export function useTenant() {
  const ctx = useContext(TenantContext);
  if (!ctx) throw new Error('useTenant must be used within TenantProvider');
  return ctx;
}
