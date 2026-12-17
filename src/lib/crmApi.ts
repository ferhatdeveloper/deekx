/** Opsiyonel EXFIN CRM API (PostgREST). Firma girişi + SaaS tenant bağlamı. */

import { apiFetch } from './apiFetch';
import type { ConnectionHistoryEntry } from './connectionHistory';
import type {
  ConnectionRequest,
  ConnectionRequestStatus,
} from '../data/requests';

export type CrmCustomer = {
  id: number;
  cust_isim: string;
  cust_kod?: string | null;
  cust_telefon?: string | null;
};

export type CrmUser = {
  id: number | string;
  kullanici_adi: string;
  ad_soyad?: string | null;
  email?: string | null;
  rol?: string | null;
};

export type CrmTenant = {
  id: string;
  name: string;
  slug?: string;
  customerId?: number;
  primaryColor?: string;
};

export type CrmSession = {
  access_token: string;
  user: CrmUser;
  tenants: CrmTenant[];
  currentTenantId: string | null;
};

const SESSION_KEY = 'deekx.crmSession';
const TENANT_ID_KEY = 'deekx.tenantId';
/** @deprecated legacy — migrate once into SESSION_KEY */
const TOKEN_KEY = 'deekx.crmToken';
const USER_KEY = 'deekx.crmUser';
/** Son başarılı giriş formu (şifre saklanmaz). */
const REMEMBER_USER_KEY = 'deekx.remember.user';
const REMEMBER_SLUG_KEY = 'deekx.remember.tenantSlug';
const REMEMBER_PREFER_CRM_KEY = 'deekx.remember.preferCrm';

const DEFAULT_BASE = 'https://crm.exfinpdks.com/api';

export function isCrmConfigured(): boolean {
  const base = import.meta.env.VITE_CRM_API_BASE as string | undefined;
  // Env boşsa varsayılan prod CRM; tamamen kapatmak için VITE_CRM_API_BASE=off
  if (base !== undefined && String(base).trim().toLowerCase() === 'off') return false;
  return true;
}

function crmBase(): string {
  const env = String(import.meta.env.VITE_CRM_API_BASE || '').trim();
  if (!env || env.toLowerCase() === 'off') return DEFAULT_BASE;
  return env.replace(/\/$/, '');
}

function notifyCrmSessionChanged() {
  try {
    window.dispatchEvent(new CustomEvent('deekx-crm-session'));
  } catch {
    /* ignore */
  }
}

/** Merkez / CRM ortak oturum yazımı */
export function writeSessionFromMerkez(session: CrmSession | null) {
  writeSession(session);
}

function writeSession(session: CrmSession | null) {
  try {
    if (session) {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      localStorage.setItem(TOKEN_KEY, session.access_token);
      localStorage.setItem(USER_KEY, JSON.stringify(session.user));
      if (session.currentTenantId) {
        localStorage.setItem(TENANT_ID_KEY, session.currentTenantId);
      }
    } else {
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      localStorage.removeItem(TENANT_ID_KEY);
    }
  } catch {
    /* ignore */
  }
  notifyCrmSessionChanged();
}

function readStoredSession(): CrmSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as CrmSession;
      if (parsed?.access_token && parsed?.user) {
        return {
          access_token: parsed.access_token,
          user: parsed.user,
          tenants: Array.isArray(parsed.tenants) ? parsed.tenants : [],
          currentTenantId: parsed.currentTenantId ?? localStorage.getItem(TENANT_ID_KEY),
        };
      }
    }
    // Legacy token + user
    const token =
      (import.meta.env.VITE_CRM_API_TOKEN as string | undefined)?.trim() ||
      localStorage.getItem(TOKEN_KEY) ||
      localStorage.getItem('access_token') ||
      '';
    if (!token) return null;
    const userRaw = localStorage.getItem(USER_KEY);
    const user: CrmUser = userRaw
      ? (JSON.parse(userRaw) as CrmUser)
      : { id: 0, kullanici_adi: 'CRM' };
    const session: CrmSession = {
      access_token: token,
      user,
      tenants: [],
      currentTenantId: localStorage.getItem(TENANT_ID_KEY),
    };
    writeSession(session);
    return session;
  } catch {
    return null;
  }
}

export function getCrmToken(): string {
  return getCrmSession()?.access_token || '';
}

export function getCrmSession(): CrmSession | null {
  return readStoredSession();
}

export function isCrmLoggedIn(): boolean {
  return !!getCrmToken();
}

export function getCrmTenants(): CrmTenant[] {
  return getCrmSession()?.tenants ?? [];
}

/** CRM SaaS tenant id (`deekx.tenantId`). */
export function getCurrentTenantId(): string | null {
  try {
    const fromSession = getCrmSession()?.currentTenantId;
    if (fromSession) return fromSession;
    return localStorage.getItem(TENANT_ID_KEY);
  } catch {
    return null;
  }
}

export function setCurrentTenantId(id: string | null) {
  const session = getCrmSession();
  try {
    if (id) localStorage.setItem(TENANT_ID_KEY, id);
    else localStorage.removeItem(TENANT_ID_KEY);
  } catch {
    /* ignore */
  }
  if (session) {
    writeSession({ ...session, currentTenantId: id });
  } else {
    notifyCrmSessionChanged();
  }
}

export function setCrmToken(token: string) {
  if (!token) {
    writeSession(null);
    return;
  }
  const prev = getCrmSession();
  writeSession({
    access_token: token,
    user: prev?.user ?? { id: 0, kullanici_adi: 'CRM' },
    tenants: prev?.tenants ?? [],
    currentTenantId: prev?.currentTenantId ?? getCurrentTenantId(),
  });
}

export function setCrmUser(user: CrmUser | null) {
  const prev = getCrmSession();
  if (!user) {
    if (prev) writeSession({ ...prev, user: { id: 0, kullanici_adi: 'CRM' } });
    return;
  }
  if (!prev?.access_token) return;
  writeSession({ ...prev, user });
}

export function crmLogout() {
  writeSession(null);
}

export type RememberedLogin = {
  kullaniciAdi: string;
  tenantSlug: string;
  preferCrm: boolean;
};

/** Form alanlarını hatırla (şifre yazılmaz). */
export function saveRememberedLogin(input: {
  kullaniciAdi: string;
  tenantSlug?: string;
  preferCrm?: boolean;
}) {
  try {
    const ka = input.kullaniciAdi.trim();
    if (ka) localStorage.setItem(REMEMBER_USER_KEY, ka);
    else localStorage.removeItem(REMEMBER_USER_KEY);
    const slug = (input.tenantSlug || '').trim().toLowerCase();
    if (slug) localStorage.setItem(REMEMBER_SLUG_KEY, slug);
    else localStorage.removeItem(REMEMBER_SLUG_KEY);
    localStorage.setItem(
      REMEMBER_PREFER_CRM_KEY,
      input.preferCrm ? '1' : '0'
    );
  } catch {
    /* ignore */
  }
}

export function loadRememberedLogin(): RememberedLogin {
  try {
    return {
      kullaniciAdi: localStorage.getItem(REMEMBER_USER_KEY) || '',
      tenantSlug: localStorage.getItem(REMEMBER_SLUG_KEY) || '',
      preferCrm: localStorage.getItem(REMEMBER_PREFER_CRM_KEY) === '1',
    };
  } catch {
    return { kullaniciAdi: '', tenantSlug: '', preferCrm: false };
  }
}

function crmHeaders(withAuth = true): HeadersInit {
  const token = withAuth ? getCrmToken() : '';
  return {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

function unwrapJson(parsed: unknown): unknown {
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
    !('access_token' in (cur as object)) &&
    !('tenants' in (cur as object))
  ) {
    cur = (cur as { data: unknown }).data;
  }
  return Array.isArray(cur) ? cur[0] : cur;
}

function normalizeTenant(row: unknown): CrmTenant | null {
  if (!row || typeof row !== 'object') return null;
  const o = row as Record<string, unknown>;
  const id = String(o.id ?? o.tenant_id ?? o.firma_id ?? '').trim();
  const name = String(
    o.name ?? o.firma_adi ?? o.tenant_name ?? o.cust_isim ?? ''
  ).trim();
  if (!id || !name) return null;
  return {
    id,
    name,
    slug: o.slug != null ? String(o.slug) : undefined,
    customerId:
      typeof o.customer_id === 'number'
        ? o.customer_id
        : typeof o.cust_id === 'number'
          ? o.cust_id
          : undefined,
    primaryColor:
      typeof o.primary_color === 'string'
        ? o.primary_color
        : typeof o.primaryColor === 'string'
          ? o.primaryColor
          : undefined,
  };
}

/**
 * Giriş sonrası SaaS tenant listesi. RPC yoksa (404) sessizce boş döner.
 */
export async function fetchDeekxLoginContext(): Promise<{
  tenants: CrmTenant[];
  currentTenantId: string | null;
}> {
  if (!isCrmConfigured() || !getCrmToken()) {
    return { tenants: [], currentTenantId: null };
  }
  const base = crmBase();
  try {
    const res = await apiFetch(`${base}/rpc/deekx_login_context`, {
      method: 'POST',
      headers: crmHeaders(),
      body: JSON.stringify({}),
    });
    if (res.status === 404 || res.status === 400) {
      return { tenants: [], currentTenantId: getCurrentTenantId() };
    }
    if (res.status === 401 || res.status === 403) {
      crmLogout();
      throw new Error('CRM oturumu sona erdi — tekrar giriş yapın');
    }
    if (!res.ok) {
      return { tenants: [], currentTenantId: getCurrentTenantId() };
    }
    const raw = unwrapJson(await res.json());
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<
      string,
      unknown
    >;
    const listRaw = Array.isArray(obj.tenants)
      ? obj.tenants
      : Array.isArray(obj.firmalar)
        ? obj.firmalar
        : Array.isArray(raw)
          ? raw
          : [];
    const tenants = listRaw
      .map(normalizeTenant)
      .filter((t): t is CrmTenant => !!t);
    const currentTenantId =
      (obj.current_tenant_id != null
        ? String(obj.current_tenant_id)
        : obj.currentTenantId != null
          ? String(obj.currentTenantId)
          : null) ||
      (tenants.length === 1 ? tenants[0].id : getCurrentTenantId());
    return { tenants, currentTenantId };
  } catch (e) {
    if (e instanceof Error && e.message.includes('oturum')) throw e;
    return { tenants: [], currentTenantId: getCurrentTenantId() };
  }
}

async function applyLoginContext(session: CrmSession): Promise<CrmSession> {
  try {
    const ctx = await fetchDeekxLoginContext();
    const next: CrmSession = {
      ...session,
      tenants: ctx.tenants,
      currentTenantId:
        ctx.currentTenantId ||
        (ctx.tenants.length === 1 ? ctx.tenants[0].id : session.currentTenantId),
    };
    writeSession(next);
    return next;
  } catch (e) {
    if (e instanceof Error && e.message.includes('oturum')) throw e;
    return session;
  }
}

/** EXFIN CRM `auth_login` RPC + opsiyonel `deekx_login_context`. */
export async function crmLogin(
  kullaniciAdi: string,
  sifre: string
): Promise<CrmSession> {
  if (!isCrmConfigured()) throw new Error('CRM yapılandırılmamış');
  const base = crmBase();
  const res = await apiFetch(`${base}/rpc/auth_login`, {
    method: 'POST',
    headers: crmHeaders(false),
    body: JSON.stringify({
      kullanici_adi_in: kullaniciAdi.trim(),
      sifre_in: sifre,
    }),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    if (res.status === 401 || res.status === 403) {
      throw new Error('Kullanıcı adı veya şifre hatalı');
    }
    throw new Error(`CRM giriş ${res.status}${t ? `: ${t.slice(0, 80)}` : ''}`);
  }
  const data = unwrapJson(await res.json()) as
    | {
        access_token?: string;
        user?: CrmUser;
      }
    | undefined;
  if (!data?.access_token || !data?.user) {
    throw new Error('Geçersiz kimlik bilgileri');
  }
  const baseSession: CrmSession = {
    access_token: data.access_token,
    user: data.user,
    tenants: [],
    currentTenantId: null,
  };
  writeSession(baseSession);
  return applyLoginContext(baseSession);
}

/**
 * Bağlantı geçmişi — soft wrapper: CRM yoksa / hata olursa `null`
 * (çağıran localStorage’a düşer). Asıl iş: `fetchHistoryFromCrm`.
 */
export async function fetchCrmConnectionHistory(): Promise<
  ConnectionHistoryEntry[] | null
> {
  if (!isCrmConfigured() || !getCrmToken()) return null;
  try {
    return await fetchHistoryFromCrm(80);
  } catch (e) {
    if (e instanceof Error && e.message.includes('oturum')) throw e;
    return null;
  }
}

export async function fetchCrmCustomers(q = ''): Promise<CrmCustomer[]> {
  if (!isCrmConfigured()) return [];
  if (!getCrmToken()) throw new Error('CRM girişi gerekli');
  const base = crmBase();
  const filter = q.trim()
    ? `&or=(cust_isim.ilike.*${encodeURIComponent(q.trim())}*,cust_kod.ilike.*${encodeURIComponent(q.trim())}*)`
    : '';
  const url = `${base}/tbl_cust?select=id,cust_isim,cust_kod,cust_telefon&aktif=eq.true&order=cust_isim.asc&limit=80${filter}`;
  const res = await apiFetch(url, { headers: crmHeaders() });
  if (res.status === 401 || res.status === 403) {
    crmLogout();
    throw new Error('CRM oturumu sona erdi — tekrar giriş yapın');
  }
  if (!res.ok) throw new Error(`CRM müşteri ${res.status}`);
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

/** CRM aktivite / kayıt aç (uzak destek notu). */
export async function createCrmConnectionRecord(input: {
  customerId: number;
  remoteId: string;
  note?: string;
}): Promise<{ id?: number }> {
  if (!isCrmConfigured()) throw new Error('CRM yapılandırılmamış');
  if (!getCrmToken()) throw new Error('CRM girişi gerekli');
  const base = crmBase();
  const session = getCrmSession();
  const body = {
    cust_id: input.customerId,
    aktivite_tipi: 'uzak_destek',
    konu: `Deekx bağlantı · ID ${input.remoteId}`,
    aciklama:
      input.note ||
      `Deekx üzerinden uzak bağlantı başlatıldı. Remote ID: ${input.remoteId}`,
    durum: 'tamamlandi',
    baslangic_tarihi: new Date().toISOString(),
    sorumlu_personel:
      session?.user.ad_soyad || session?.user.kullanici_adi || null,
  };
  const res = await apiFetch(`${base}/tbl_aktivite`, {
    method: 'POST',
    headers: {
      ...crmHeaders(),
      Prefer: 'return=representation',
    },
    body: JSON.stringify(body),
  });
  if (res.status === 401 || res.status === 403) {
    crmLogout();
    throw new Error('CRM oturumu sona erdi — tekrar giriş yapın');
  }
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`CRM kayıt ${res.status}: ${t.slice(0, 120)}`);
  }
  const data = await res.json();
  const row = Array.isArray(data) ? data[0] : data;
  return { id: row?.id };
}

/* ── Deekx connection history / requests (PostgREST RPC + table fallback) ── */

function assertCrmReady() {
  if (!isCrmConfigured()) throw new Error('CRM yapılandırılmamış');
  if (!getCrmToken()) throw new Error('CRM girişi gerekli');
}

async function crmFetch(
  path: string,
  init: RequestInit & { auth?: boolean } = {}
): Promise<Response> {
  const { auth = true, ...rest } = init;
  const base = crmBase();
  const res = await apiFetch(`${base}${path}`, {
    ...rest,
    headers: {
      ...crmHeaders(auth),
      ...(rest.headers || {}),
    },
  });
  if (auth && (res.status === 401 || res.status === 403)) {
    crmLogout();
    throw new Error('CRM oturumu sona erdi — tekrar giriş yapın');
  }
  return res;
}

function unwrapJsonArray(data: unknown): unknown[] {
  let cur: unknown = data;
  if (typeof cur === 'string') {
    try {
      cur = JSON.parse(cur);
    } catch {
      return [];
    }
  }
  cur = unwrapJson(cur);
  if (Array.isArray(cur)) return cur;
  if (
    cur &&
    typeof cur === 'object' &&
    Array.isArray((cur as { items?: unknown }).items)
  ) {
    return (cur as { items: unknown[] }).items;
  }
  return [];
}

function mapHistoryRow(raw: Record<string, unknown>): ConnectionHistoryEntry | null {
  const remoteId = String(raw.remote_id ?? raw.remoteId ?? '').trim();
  if (!remoteId) return null;
  return {
    id: String(
      raw.id ?? raw.entry_id ?? `crm_${remoteId}_${raw.at ?? Date.now()}`
    ),
    remoteId,
    mode:
      (String(raw.mode ?? 'direct') as ConnectionHistoryEntry['mode']) ||
      'direct',
    hadPassword: Boolean(raw.had_password ?? raw.hadPassword ?? false),
    customerId:
      typeof raw.customer_id === 'number'
        ? raw.customer_id
        : typeof raw.customerId === 'number'
          ? raw.customerId
          : undefined,
    customerName:
      raw.customer_name != null
        ? String(raw.customer_name)
        : raw.customerName != null
          ? String(raw.customerName)
          : undefined,
    ticketId:
      typeof raw.ticket_id === 'number'
        ? raw.ticket_id
        : typeof raw.ticketId === 'number'
          ? raw.ticketId
          : undefined,
    at: String(raw.at ?? raw.created_at ?? new Date().toISOString()),
  };
}

function mapRequestRow(raw: Record<string, unknown>): ConnectionRequest | null {
  const id = String(raw.id ?? '');
  const remoteId = String(raw.remote_id ?? raw.remoteId ?? '');
  if (!id || !remoteId) return null;
  const status = String(raw.status ?? 'waiting') as ConnectionRequestStatus;
  return {
    id,
    userName: String(raw.user_name ?? raw.userName ?? ''),
    companyName: String(raw.company_name ?? raw.companyName ?? ''),
    remoteId,
    accessPassword: String(raw.access_password ?? raw.accessPassword ?? ''),
    note: (raw.note as string | undefined) || undefined,
    status:
      status === 'connected' || status === 'closed' || status === 'waiting'
        ? status
        : 'waiting',
    createdAt: String(raw.created_at ?? raw.createdAt ?? new Date().toISOString()),
  };
}

/** Push one history entry — RPC `deekx_push_history`, fallback table insert. */
export async function pushHistoryToCrm(
  entry: ConnectionHistoryEntry
): Promise<void> {
  assertCrmReady();
  const tenantId = getCurrentTenantId();
  const body = {
    id: entry.id,
    remote_id: entry.remoteId,
    mode: entry.mode,
    had_password: entry.hadPassword,
    customer_id: entry.customerId ?? null,
    customer_name: entry.customerName ?? null,
    ticket_id: entry.ticketId ?? null,
    at: entry.at,
    tenant_id: tenantId || null,
    tenant_id_in: tenantId || null,
  };
  let res = await crmFetch('/rpc/deekx_push_history', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  if (res.status === 404) {
    res = await crmFetch('/deekx_connection_history', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(body),
    });
  }
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`CRM history push ${res.status}: ${t.slice(0, 100)}`);
  }
}

/**
 * List history — RPC `deekx_list_history`, then legacy
 * `deekx_list_connection_history`, then table `deekx_connection_history`.
 */
export async function fetchHistoryFromCrm(
  limit = 80
): Promise<ConnectionHistoryEntry[]> {
  assertCrmReady();
  const tenantId = getCurrentTenantId();
  const listBody = {
    limit_in: limit,
    tenant_id_in: tenantId || null,
  };
  let res = await crmFetch('/rpc/deekx_list_history', {
    method: 'POST',
    body: JSON.stringify(listBody),
  });
  if (res.status === 404) {
    res = await crmFetch('/rpc/deekx_list_connection_history', {
      method: 'POST',
      body: JSON.stringify(listBody),
    });
  }
  if (res.status === 404) {
    const q = tenantId
      ? `&tenant_id=eq.${encodeURIComponent(tenantId)}`
      : '';
    res = await crmFetch(
      `/deekx_connection_history?select=*&order=at.desc&limit=${limit}${q}`,
      { method: 'GET' }
    );
  }
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`CRM history list ${res.status}: ${t.slice(0, 100)}`);
  }
  const rows = unwrapJsonArray(await res.json());
  return rows
    .map((r) =>
      r && typeof r === 'object'
        ? mapHistoryRow(r as Record<string, unknown>)
        : null
    )
    .filter((x): x is ConnectionHistoryEntry => !!x);
}

/** List connection requests — RPC `deekx_list_requests`, fallback table. */
export async function listConnectionRequestsFromCrm(): Promise<
  ConnectionRequest[]
> {
  assertCrmReady();
  const tenantId = getCurrentTenantId();
  let res = await crmFetch('/rpc/deekx_list_requests', {
    method: 'POST',
    body: JSON.stringify({ tenant_id_in: tenantId || null }),
  });
  if (res.status === 404) {
    const q = tenantId
      ? `&tenant_id=eq.${encodeURIComponent(tenantId)}`
      : '';
    res = await crmFetch(
      `/deekx_connection_request?select=*&order=created_at.desc&limit=200${q}`,
      { method: 'GET' }
    );
  }
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`CRM requests list ${res.status}: ${t.slice(0, 100)}`);
  }
  const rows = unwrapJsonArray(await res.json());
  return rows
    .map((r) =>
      r && typeof r === 'object'
        ? mapRequestRow(r as Record<string, unknown>)
        : null
    )
    .filter((x): x is ConnectionRequest => !!x);
}

/** Create request — RPC `deekx_create_request`, fallback table insert. */
export async function createConnectionRequestInCrm(
  req: ConnectionRequest
): Promise<ConnectionRequest> {
  assertCrmReady();
  const tenantId = getCurrentTenantId();
  const body = {
    id: req.id,
    user_name: req.userName,
    company_name: req.companyName,
    remote_id: req.remoteId,
    access_password: req.accessPassword,
    note: req.note ?? null,
    status: req.status,
    created_at: req.createdAt,
    tenant_id: tenantId || null,
    tenant_id_in: tenantId || null,
  };
  let res = await crmFetch('/rpc/deekx_create_request', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(body),
  });
  if (res.status === 404) {
    res = await crmFetch('/deekx_connection_request', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(body),
    });
  }
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`CRM request create ${res.status}: ${t.slice(0, 100)}`);
  }
  const data = await res.json();
  const row = Array.isArray(data) ? data[0] : unwrapJson(data);
  if (row && typeof row === 'object') {
    const mapped = mapRequestRow(row as Record<string, unknown>);
    if (mapped) return mapped;
  }
  return req;
}

/** Update request status/fields — RPC `deekx_update_request`, fallback PATCH. */
export async function updateConnectionRequestInCrm(
  id: string,
  patch: Partial<Pick<ConnectionRequest, 'status' | 'note' | 'accessPassword'>>
): Promise<void> {
  assertCrmReady();
  const body: Record<string, unknown> = {
    id,
    id_in: id,
    tenant_id_in: getCurrentTenantId() || null,
  };
  if (patch.status != null) body.status = patch.status;
  if (patch.note !== undefined) body.note = patch.note;
  if (patch.accessPassword !== undefined) {
    body.access_password = patch.accessPassword;
  }
  let res = await crmFetch('/rpc/deekx_update_request', {
    method: 'POST',
    body: JSON.stringify(body),
  });
  if (res.status === 404) {
    const tablePatch: Record<string, unknown> = {};
    if (patch.status != null) tablePatch.status = patch.status;
    if (patch.note !== undefined) tablePatch.note = patch.note;
    if (patch.accessPassword !== undefined) {
      tablePatch.access_password = patch.accessPassword;
    }
    res = await crmFetch(
      `/deekx_connection_request?id=eq.${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify(tablePatch),
      }
    );
  }
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(`CRM request update ${res.status}: ${t.slice(0, 100)}`);
  }
}
