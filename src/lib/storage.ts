import type { ContactGroup } from '../data/types';
import { SEED_GROUPS } from '../data/seed';
import { getCurrentTenantId, tenantKey } from '../saas/tenantStore';

const GROUPS_SUFFIX = 'groups.v1';
/** Legacy single-tenant key — migrated once into the first tenant bucket. */
const LEGACY_KEY = 'deekx.groups.v1';

export function getStoragePrefix(): string {
  return getCurrentTenantId();
}

function groupsKey(tenantId?: string): string {
  const id = tenantId || getStoragePrefix();
  return tenantKey(id, GROUPS_SUFFIX);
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

export function loadGroups(): ContactGroup[] {
  const key = groupsKey();
  migrateLegacyIfNeeded(key);
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return structuredClone(SEED_GROUPS);
    const parsed = JSON.parse(raw) as ContactGroup[];
    if (!Array.isArray(parsed) || parsed.length === 0) return structuredClone(SEED_GROUPS);
    return parsed;
  } catch {
    return structuredClone(SEED_GROUPS);
  }
}

export function saveGroups(groups: ContactGroup[]) {
  try {
    localStorage.setItem(groupsKey(), JSON.stringify(groups));
  } catch {
    /* ignore */
  }
}

export function uid(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
