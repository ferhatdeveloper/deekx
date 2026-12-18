import type { SessionMode } from './rustdesk';

function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/**
 * Yer tutucu oturum penceresi açılmaz.
 * Uzak masaüstü motorun native Deekx penceresinde akar.
 */
export async function openSessionWindow(opts: {
  peerId: string;
  mode?: SessionMode;
  password?: string;
}): Promise<{ ok: boolean; via: 'window' | 'navigate'; error?: string }> {
  const id = opts.peerId.replace(/\s+/g, '');
  if (!id) return { ok: false, via: 'navigate', error: 'Deekx ID gerekli' };

  if (isTauri()) {
    try {
      const { getAllWebviewWindows } = await import(
        '@tauri-apps/api/webviewWindow'
      );
      for (const w of await getAllWebviewWindows()) {
        if (w.label.startsWith('session-')) {
          await w.close();
        }
      }
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('focus_engine_session');
      } catch {
        /* motor penceresi sonra öne gelir */
      }
      return { ok: true, via: 'window' };
    } catch (e) {
      return {
        ok: false,
        via: 'window',
        error: e instanceof Error ? e.message : 'Yer tutucu pencere kapatılamadı',
      };
    }
  }

  return { ok: true, via: 'navigate' };
}
