import type { SessionMode } from './rustdesk';
import {
  fetchHistoryFromCrm,
  isCrmConfigured,
  isCrmLoggedIn,
  pushHistoryToCrm,
} from './crmApi';

export type ConnectionHistoryEntry = {
  id: string;
  remoteId: string;
  mode: SessionMode | 'direct';
  hadPassword: boolean;
  customerId?: number;
  customerName?: string;
  ticketId?: number;
  at: string;
};

const KEY = 'deekx.connectionHistory.v1';
const MAX = 80;

export function loadConnectionHistory(): ConnectionHistoryEntry[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ConnectionHistoryEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistLocal(rows: ConnectionHistoryEntry[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(rows.slice(0, MAX)));
  } catch {
    /* ignore */
  }
}

/**
 * Prefer CRM when logged in; cache into localStorage.
 * Falls back to local history on API failure / logged out.
 */
export async function loadConnectionHistoryPreferCrm(): Promise<
  ConnectionHistoryEntry[]
> {
  if (isCrmConfigured() && isCrmLoggedIn()) {
    try {
      const remote = await fetchHistoryFromCrm(MAX);
      if (remote.length > 0) {
        persistLocal(remote);
        return remote.slice(0, MAX);
      }
      // Empty remote → keep local (may not have synced yet)
      return loadConnectionHistory();
    } catch {
      /* fall through */
    }
  }
  return loadConnectionHistory();
}

export function pushConnectionHistory(
  entry: Omit<ConnectionHistoryEntry, 'id' | 'at'> & { at?: string }
) {
  const row: ConnectionHistoryEntry = {
    ...entry,
    id: `h_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    at: entry.at || new Date().toISOString(),
  };
  const prev = loadConnectionHistory();
  const next = [row, ...prev].slice(0, MAX);
  persistLocal(next);

  // Fire-and-forget CRM push when session exists
  if (isCrmConfigured() && isCrmLoggedIn()) {
    void pushHistoryToCrm(row).catch(() => {});
  }

  return row;
}

export function clearConnectionHistory() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
