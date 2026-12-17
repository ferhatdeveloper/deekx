import { getCurrentTenantId, tenantKey } from '../saas/tenantStore';
import {
  createConnectionRequestInCrm,
  isCrmConfigured,
  isCrmLoggedIn,
  listConnectionRequestsFromCrm,
  updateConnectionRequestInCrm,
} from '../lib/crmApi';

export type ConnectionRequestStatus = 'waiting' | 'connected' | 'closed';

/** Client uygulamasından gelen bağlantı talebi */
export type ConnectionRequest = {
  id: string;
  userName: string;
  companyName: string;
  remoteId: string;
  /** Sürekli erişim parolası — teknisyen bununla bağlanır */
  accessPassword: string;
  note?: string;
  status: ConnectionRequestStatus;
  createdAt: string;
};

const REQUESTS_SUFFIX = 'connectionRequests.v1';
/** Legacy single-tenant key — migrated once into the first tenant bucket. */
const LEGACY_KEY = 'deekx.connectionRequests.v1';

function getStoragePrefix(): string {
  return getCurrentTenantId();
}

function requestsKey(tenantId?: string): string {
  const id = tenantId || getStoragePrefix();
  return tenantKey(id, REQUESTS_SUFFIX);
}

function migrateLegacyIfNeeded(key: string) {
  try {
    if (localStorage.getItem(key)) return;
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (!legacy) return;
    localStorage.setItem(key, legacy);
  } catch {
    /* ignore */
  }
}

function saveRequestsLocal(rows: ConnectionRequest[]) {
  try {
    localStorage.setItem(requestsKey(), JSON.stringify(rows));
  } catch {
    /* ignore */
  }
}

/** Sync localStorage load (tenant-scoped). */
export function loadRequests(): ConnectionRequest[] {
  const key = requestsKey();
  migrateLegacyIfNeeded(key);
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ConnectionRequest[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Prefer CRM API when logged in; cache into tenant-scoped localStorage.
 * Falls back to local keys on failure / logged out.
 */
export async function loadRequestsPreferCrm(): Promise<ConnectionRequest[]> {
  if (isCrmConfigured() && isCrmLoggedIn()) {
    try {
      const remote = await listConnectionRequestsFromCrm();
      saveRequestsLocal(remote);
      return remote;
    } catch {
      /* fall through */
    }
  }
  return loadRequests();
}

/** Mirror list to tenant-scoped localStorage (no CRM bulk upsert). */
export function saveRequests(rows: ConnectionRequest[]) {
  saveRequestsLocal(rows);
}

/** Create one request: local + CRM when logged in. */
export async function createRequest(
  req: ConnectionRequest
): Promise<ConnectionRequest> {
  const next = [req, ...loadRequests().filter((r) => r.id !== req.id)];
  saveRequestsLocal(next);
  if (isCrmConfigured() && isCrmLoggedIn()) {
    try {
      return await createConnectionRequestInCrm(req);
    } catch {
      /* local already saved */
    }
  }
  return req;
}

/** Update status: local + CRM when logged in. */
export async function updateRequestStatus(
  id: string,
  status: ConnectionRequestStatus
): Promise<void> {
  const next = loadRequests().map((r) =>
    r.id === id ? { ...r, status } : r
  );
  saveRequestsLocal(next);
  if (isCrmConfigured() && isCrmLoggedIn()) {
    try {
      await updateConnectionRequestInCrm(id, { status });
    } catch {
      /* local already saved */
    }
  }
}

export function newRequestId() {
  return `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
