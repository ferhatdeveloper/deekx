/**
 * Deekx birincil API — MERKEZ PostgREST (CRM bağımsız).
 * Varsayılan: https://api.retailex.app/merkez
 * CRM eklenti: crmApi.ts (opsiyonel)
 */

import { apiFetch } from './apiFetch';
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

  let res: Response;
  try {
    res = await apiFetch(`${merkezBase()}/rpc/deekx_auth_login`, {
      method: 'POST',
      headers: merkezHeaders(false),
      body: JSON.stringify(body),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(
      `Merkez’e ulaşılamadı (ağ/CORS). ${msg.slice(0, 120)}`
    );
  }
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    if (res.status === 401 || res.status === 403) {
      throw new Error('Kullanıcı adı veya şifre hatalı');
    }
    throw new Error(`Merkez giriş ${res.status}${t ? `: ${t.slice(0, 80)}` : ''}`);
  }
  const data = unwrap(await res.json()) as {
    access_token?: string;
    user?: CrmUser & { tenant_id?: string; tenant_slug?: string };
    tenants?: Array<CrmTenant & { accent_color?: string; name?: string }>;
    current_tenant_id?: string;
  };
  if (!data?.access_token || !data?.user) {
    throw new Error('Geçersiz kimlik bilgileri');
  }
  const tenants: CrmTenant[] = (Array.isArray(data.tenants) ? data.tenants : []).map(
    (t) => ({
      id: String(t.id),
      name: t.name || t.slug || String(t.id),
      slug: t.slug,
      primaryColor: t.primaryColor || t.accent_color || undefined,
    })
  );
  const user: CrmUser = {
    id: data.user.id as CrmUser['id'],
    kullanici_adi: data.user.kullanici_adi,
    ad_soyad: data.user.ad_soyad,
    email: data.user.email,
    rol: data.user.rol,
  };
  const session: CrmSession = {
    access_token: data.access_token,
    user,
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
    // Yalnızca gerçekten merkez RPC yoksa CRM’e düş — yanlış şifreyi CRM’de deneme
    if (
      msg.includes('404') ||
      msg.includes('Merkez API kapalı') ||
      msg.includes('PGRST202')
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

export type DeekxUserRole = 'owner' | 'admin' | 'agent' | 'viewer';

export type DeekxManagedUser = {
  id: string;
  tenant_id: string;
  kullanici_adi: string;
  ad_soyad?: string | null;
  email?: string | null;
  rol: DeekxUserRole | string;
  aktif: boolean;
};

function authToken(): string {
  const t = getCrmSession()?.access_token || '';
  if (!t) throw new Error('Oturum gerekli');
  return t;
}

function tenantIdOrThrow(): string {
  const id = getCrmSession()?.currentTenantId;
  if (!id) throw new Error('Tenant seçili değil');
  return id;
}

/**
 * Oturumlu RPC — Authorization gönderilmez (merkez PGRST JWT secret yok;
 * kimlik p_token ile SECURITY DEFINER içinde doğrulanır).
 */
async function rpcJson(path: string, body: Record<string, unknown>): Promise<unknown> {
  const res = await apiFetch(`${merkezBase()}${path}`, {
    method: 'POST',
    headers: merkezHeaders(false),
    body: JSON.stringify({
      ...body,
      p_token: body.p_token ?? authToken(),
    }),
  });
  const text = await res.text().catch(() => '');
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }
  if (!res.ok) {
    const msg =
      typeof parsed === 'object' && parsed && 'message' in parsed
        ? String((parsed as { message: string }).message)
        : text.slice(0, 160) || `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return unwrap(parsed);
}

/** Tenant kullanıcılarını listele. */
export async function deekxListUsers(): Promise<DeekxManagedUser[]> {
  const data = (await rpcJson('/rpc/deekx_list_users', {
    p_tenant_id: tenantIdOrThrow(),
    p_token: authToken(),
  })) as { users?: DeekxManagedUser[] };
  return Array.isArray(data?.users) ? data.users : [];
}

/** Yeni login kullanıcısı (owner/admin). */
export async function deekxCreateUser(input: {
  kullaniciAdi: string;
  sifre: string;
  adSoyad?: string;
  email?: string;
  rol?: DeekxUserRole | string;
}): Promise<DeekxManagedUser> {
  const data = (await rpcJson('/rpc/deekx_create_user', {
    p_tenant_id: tenantIdOrThrow(),
    p_kullanici_adi: input.kullaniciAdi.trim(),
    p_sifre: input.sifre,
    p_ad_soyad: input.adSoyad?.trim() || null,
    p_email: input.email?.trim() || null,
    p_rol: input.rol || 'agent',
    p_token: authToken(),
  })) as { user?: DeekxManagedUser };
  if (!data?.user?.id) throw new Error('Kullanıcı oluşturulamadı');
  return data.user;
}

export async function deekxUpdateUser(input: {
  userId: string;
  sifre?: string;
  adSoyad?: string;
  email?: string;
  rol?: DeekxUserRole | string;
  aktif?: boolean;
}): Promise<DeekxManagedUser> {
  const data = (await rpcJson('/rpc/deekx_update_user', {
    p_user_id: input.userId,
    p_sifre: input.sifre ?? null,
    p_ad_soyad: input.adSoyad ?? null,
    p_email: input.email ?? null,
    p_rol: input.rol ?? null,
    p_aktif: input.aktif ?? null,
    p_token: authToken(),
  })) as { user?: DeekxManagedUser };
  if (!data?.user?.id) throw new Error('Kullanıcı güncellenemedi');
  return data.user;
}

/** Mevcut oturum owner/admin mi? */
export function canManageDeekxUsers(): boolean {
  const rol = getCrmSession()?.user?.rol;
  return rol === 'owner' || rol === 'admin';
}
