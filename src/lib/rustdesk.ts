import { RUSTDESK_ID_SERVER, RUSTDESK_PUB_KEY } from './config';

/**
 * rustdesk://<id>/r@<server>?key=...  (force relay + custom ID sunucusu)
 */
export function buildRustDeskUrl(remoteId: string, password?: string): string {
  const id = remoteId.trim();
  const base = `rustdesk://${encodeURIComponent(id)}/r@${RUSTDESK_ID_SERVER}?key=${encodeURIComponent(RUSTDESK_PUB_KEY)}`;
  return password ? `${base}&password=${encodeURIComponent(password)}` : base;
}

export async function openRustDeskConnection(
  remoteId: string,
  password?: string
): Promise<{ ok: boolean; error?: string }> {
  const id = (remoteId || '').trim();
  if (!id) return { ok: false, error: 'Remote ID gerekli' };

  const url = buildRustDeskUrl(id, password);

  try {
    // Tauri shell plugin (desktop)
    const { open } = await import('@tauri-apps/plugin-shell');
    await open(url);
    return { ok: true };
  } catch {
    // Browser / dev fallback
    try {
      window.location.href = url;
      return { ok: true };
    } catch (e) {
      return {
        ok: false,
        error: e instanceof Error ? e.message : 'RustDesk açılamadı',
      };
    }
  }
}
