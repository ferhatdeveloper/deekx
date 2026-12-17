/**
 * Deekx birincil API — MERKEZ PostgREST (CRM bağımsız).
 * Varsayılan: https://api.retailex.app/merkez
 * CRM eklenti: crmApi.ts (opsiyonel)
 */

import {
  crmLogin,
  getCrmSession,
  isCrmConfigured,
  writeSessionFromMerkez,
  crmLogout as clearSession,
  type CrmSession,
  type CrmTenant,
  type CrmUser,
} from './crmApi';

const DEFAULT_MERKEZ = 'https://api.retailex.app/merkez';

export function isMerkezConfigured(): boolean {
  const v = import.meta.env.VITE_MERKEZ_API_BASE as string | undefined;
  if (v !== undefined && String(v).trim().toLowerCase() === 'off') return false;
  return true;
}

export function merkezBase(): string {
  const env = String(import.meta.env.VITE_MERKEZ_API_BASE || '').trim();
  if (!env || env.toLowerCase() === 'off') return DEFAULT_MERKEZ;
  return env.replace(/\/$/, '');
}

function merkezHeaders(withAuth = true): HeadersInit {
  const token = withAuth ? getCrmSession()?.access_token || '' : '';
  return {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function unwrap(parsed: unknown): unknown {
  let cur: unknown = parsed;
  if (typeof cur === 'string') {
    try {
      cur = JSON.parse(cur);
    } catch {
      return cur;
    }
  }
  if (
    cur &&
    typeof cur === 'object' &&
    !Array.isArray(cur) &&
    'data' in (cur as object) &&
    !('access_token' in (cur as object))
  ) {
    cur = (cur as { data: unknown }).data;
  }
  return Array.isArray(cur) ? cur[0] : cur;
}

/** Merkez Deekx login — CRM gerekmez. */
export async function merkezLogin(
  kullaniciAdi: string,
  sifre: string,
  tenantSlug?: string
): Promise<CrmSession> {
  if (!isMerkezConfigured()) throw new Error('Merkez API kapalı');
  const body: Record<string, string> = {
    kullanici_adi_in: kullaniciAdi.trim(),
    sifre_in: sifre,
  };
  if (tenantSlug?.trim()) body.tenant_slug_in = tenantSlug.trim();

  const res = await fetch(`${merkezBase()}/rpc/deekx_auth_login`, {
    method: 'POST',
    headers: merkezHeaders(false),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    if (res.status === 401 || res.status === 403) {
      throw new Error('Kullanıcı adı veya şifre hatalı');
    }
    throw new Error(`Merkez giriş ${res.status}${t ? `: ${t.slice(0, 80)}` : ''}`);
  }
  const data = unwrap(await res.json()) as {
    access_token?: string;
    user?: CrmUser;
    tenants?: CrmTenant[];
    current_tenant_id?: string;
  };
  if (!data?.access_token || !data?.user) {
    throw new Error('Geçersiz kimlik bilgileri');
  }
  const tenants = Array.isArray(data.tenants) ? data.tenants : [];
  const session: CrmSession = {
    access_token: data.access_token,
    user: data.user,
    tenants,
    currentTenantId:
      data.current_tenant_id ||
      (tenants.length === 1 ? String(tenants[0].id) : null),
  };
  writeSessionFromMerkez(session);
  return session;
}

/**
 * Firma girişi: önce merkez; RPC yoksa / preferCrm ise CRM.
 */
export async function deekxFirmaLogin(
  kullaniciAdi: string,
  sifre: string,
  opts?: { tenantSlug?: string; preferCrm?: boolean }
): Promise<CrmSession & { authSource: 'merkez' | 'crm' }> {
  if (opts?.preferCrm) {
    if (!isCrmConfigured()) throw new Error('CRM yapılandırılmamış');
    const s = await crmLogin(kullaniciAdi, sifre);
    return { ...s, authSource: 'crm' };
  }
  try {
    const s = await merkezLogin(kullaniciAdi, sifre, opts?.tenantSlug);
    return { ...s, authSource: 'merkez' };
  } catch (e) {
    const msg = e instanceof Error ? e.message : '';
    if (
      msg.includes('404') ||
      msg.includes('Merkez API kapalı') ||
      msg.includes('Failed to fetch') ||
      msg.includes('NetworkError')
    ) {
      if (!isCrmConfigured()) throw e;
      const s = await crmLogin(kullaniciAdi, sifre);
      return { ...s, authSource: 'crm' };
    }
    throw e;
  }
}

export function deekxLogout() {
  clearSession();
}
