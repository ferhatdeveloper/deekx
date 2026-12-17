import type { ContactGroup } from '../data/types';
import { getCurrentTenantId, tenantKey } from '../saas/tenantStore';

const GROUPS_SUFFIX = 'groups.v2';
/** Legacy keys — okunur ama yeni seed yazılmaz. */
const LEGACY_KEYS = ['deekx.groups.v1', 'groups.v1'] as const;

export function getStoragePrefix(): string {
  return getCurrentTenantId();
}

function groupsKey(tenantId?: string): string {
  const id = tenantId || getStoragePrefix();
  return tenantKey(id, GROUPS_SUFFIX);
}

export function loadGroups(): ContactGroup[] {
  const key = groupsKey();
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw) as ContactGroup[];
      if (Array.isArray(parsed)) return parsed;
    }
    // Eski tenant anahtarından taşı (mock seed değilse)
    for (const suffix of LEGACY_KEYS) {
      const legacyKey =
        suffix === 'deekx.groups.v1'
          ? 'deekx.groups.v1'
          : tenantKey(getStoragePrefix(), suffix);
      const legacy = localStorage.getItem(legacyKey);
      if (!legacy) continue;
      const parsed = JSON.parse(legacy) as ContactGroup[];
      if (!Array.isArray(parsed)) continue;
      // Eski demo seed (Ferhat/Dunya…) taşıma — boş başla
      if (looksLikeDemoSeed(parsed)) {
        localStorage.removeItem(legacyKey);
        continue;
      }
      localStorage.setItem(key, JSON.stringify(parsed));
      return parsed;
    }
  } catch {
    /* ignore */
  }
  return [];
}

function looksLikeDemoSeed(groups: ContactGroup[]): boolean {
  const names = new Set(
    groups.flatMap((g) => g.contacts.map((c) => c.name.toLowerCase()))
  );
  return names.has('ferhat') && names.has('dunya');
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
