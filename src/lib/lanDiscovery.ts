/** Yerel ağdaki Deekx cihazları (Tauri UDP broadcast). */

export type LanPeer = {
  id: string;
  name: string;
  host: string;
  ip: string;
  lastSeenMs: number;
};

function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function startLanDiscovery(
  myId: string,
  displayName?: string
): Promise<{ ok: boolean; error?: string; port?: number; host?: string }> {
  if (!isTauri()) {
    return { ok: false, error: 'Ağ keşfi yalnızca masaüstü uygulamasında' };
  }
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const res = await invoke<{ ok: boolean; port?: number; host?: string }>(
      'lan_discovery_start',
      {
        myId,
        displayName: displayName || null,
      }
    );
    return { ok: true, port: res.port, host: res.host };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : 'Ağ keşfi başlatılamadı',
    };
  }
}

export async function stopLanDiscovery(): Promise<void> {
  if (!isTauri()) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('lan_discovery_stop');
  } catch {
    /* ignore */
  }
}

export async function listLanPeers(): Promise<LanPeer[]> {
  if (!isTauri()) return [];
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<LanPeer[]>('lan_discovery_peers');
  } catch {
    return [];
  }
}

/** Canlı peer listesi; unsubscribe döner. */
export async function subscribeLanPeers(
  onPeers: (peers: LanPeer[]) => void
): Promise<() => void> {
  if (!isTauri()) {
    onPeers([]);
    return () => {};
  }
  try {
    const { listen } = await import('@tauri-apps/api/event');
    const un = await listen<LanPeer[]>('deekx-lan-peers', (ev) => {
      onPeers(Array.isArray(ev.payload) ? ev.payload : []);
    });
    // İlk snapshot
    void listLanPeers().then(onPeers);
    return () => {
      try {
        un();
      } catch {
        /* ignore */
      }
    };
  } catch {
    onPeers([]);
    return () => {};
  }
}

export function isSelfDeekxId(remoteId: string, myId: string): boolean {
  const a = remoteId.replace(/\D/g, '');
  const b = myId.replace(/\D/g, '');
  return !!a && !!b && a === b;
}
