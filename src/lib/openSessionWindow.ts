import { formatSessionId } from './localSession';
import type { SessionMode } from './rustdesk';

function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/**
 * Mac/Windows: oturum için ayrı native pencere.
 * Tarayıcı: aynı sekmede session shell’e düşer.
 */
export async function openSessionWindow(opts: {
  peerId: string;
  mode?: SessionMode;
  password?: string;
}): Promise<{ ok: boolean; via: 'window' | 'navigate'; error?: string }> {
  const id = opts.peerId.replace(/\s+/g, '');
  if (!id) return { ok: false, via: 'navigate', error: 'Deekx ID gerekli' };

  const mode = opts.mode || 'control';
  const qs = new URLSearchParams({
    shell: 'session',
    peer: id,
    mode,
  });
  if (opts.password) qs.set('pw', '1'); // parola URL’ye yazılmaz

  if (isTauri()) {
    try {
      const { WebviewWindow, getAllWebviewWindows } = await import(
        '@tauri-apps/api/webviewWindow'
      );
      const label = `session-${id}`;
      const existing = (await getAllWebviewWindows()).find((w) => w.label === label);
      if (existing) {
        await existing.setFocus();
        return { ok: true, via: 'window' };
      }
      const win = new WebviewWindow(label, {
        title: `Deekx — ${formatSessionId(id)}`,
        url: `index.html?${qs.toString()}`,
        width: 1100,
        height: 720,
        minWidth: 720,
        minHeight: 480,
        center: true,
        focus: true,
        decorations: true,
        resizable: true,
      });
      await new Promise<void>((resolve, reject) => {
        win.once('tauri://created', () => resolve());
        win.once('tauri://error', (e) =>
          reject(new Error(String((e as { payload?: unknown }).payload || 'Pencere açılamadı')))
        );
      });
      return { ok: true, via: 'window' };
    } catch (e) {
      return {
        ok: false,
        via: 'window',
        error: e instanceof Error ? e.message : 'Oturum penceresi açılamadı',
      };
    }
  }

  try {
    const u = new URL(window.location.href);
    u.search = qs.toString();
    window.location.assign(u.toString());
    return { ok: true, via: 'navigate' };
  } catch (e) {
    return {
      ok: false,
      via: 'navigate',
      error: e instanceof Error ? e.message : 'Yönlendirme başarısız',
    };
  }
}
