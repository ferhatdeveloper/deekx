/** Deekx self-host uzak motor (CRM bağımsız). */

const LS_HOST = 'deekx.rd.idServer';
const LS_KEY = 'deekx.rd.pubKey';
const LS_RELAY = 'deekx.rd.relayServer';
const LS_API = 'deekx.rd.apiServer';

/** Derleme varsayılanları (env veya sabit). */
export const RUSTDESK_ID_SERVER_DEFAULT =
  import.meta.env.VITE_RUSTDESK_ID_SERVER || 'id.exfinpdks.com';

export const RUSTDESK_PUB_KEY_DEFAULT =
  import.meta.env.VITE_RUSTDESK_PUB_KEY ||
  'HROZ0LJA3iFUR7BfH3Yo5fDZWbJ0sUR4hjjVZT2GPW4=';

export const RUSTDESK_RELAY_SERVER_DEFAULT =
  (import.meta.env.VITE_RUSTDESK_RELAY_SERVER as string | undefined) ||
  'relay.exfinpdks.com';

export const RUSTDESK_API_SERVER_DEFAULT =
  (import.meta.env.VITE_RUSTDESK_API_SERVER as string | undefined) || '';

/** @deprecated kullan getRustDeskIdServer() — geriye uyum. */
export const RUSTDESK_ID_SERVER = RUSTDESK_ID_SERVER_DEFAULT;
/** @deprecated kullan getRustDeskPubKey() */
export const RUSTDESK_PUB_KEY = RUSTDESK_PUB_KEY_DEFAULT;
/** @deprecated */
export const RUSTDESK_RELAY_SERVER = RUSTDESK_RELAY_SERVER_DEFAULT;
/** @deprecated */
export const RUSTDESK_API_SERVER = RUSTDESK_API_SERVER_DEFAULT;

function lsGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function lsSet(key: string, value: string) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** WebView origin / URL ID sunucusu değildir — hbbs host olmalı. */
export function sanitizeIdServerHost(raw: string | null | undefined): string {
  let host = (raw || '').trim();
  host = host.replace(/^https?:\/\//i, '');
  host = host.split('/')[0] || '';
  host = host.replace(/:\d+$/, '');
  const lower = host.toLowerCase();
  if (
    !host ||
    lower.includes('tauri.localhost') ||
    lower === 'localhost' ||
    lower.startsWith('127.') ||
    lower === '::1' ||
    host.includes(' ')
  ) {
    return RUSTDESK_ID_SERVER_DEFAULT;
  }
  return host;
}

export function getRustDeskIdServer(): string {
  const stored = lsGet(LS_HOST);
  const host = sanitizeIdServerHost(stored || RUSTDESK_ID_SERVER_DEFAULT);
  if (stored && sanitizeIdServerHost(stored) !== stored.trim()) {
    lsSet(LS_HOST, host !== RUSTDESK_ID_SERVER_DEFAULT ? host : '');
  }
  return host;
}

export function getRustDeskPubKey(): string {
  return (lsGet(LS_KEY) || RUSTDESK_PUB_KEY_DEFAULT).trim() || RUSTDESK_PUB_KEY_DEFAULT;
}

export function getRustDeskRelayServer(): string {
  const raw = (lsGet(LS_RELAY) || RUSTDESK_RELAY_SERVER_DEFAULT).trim();
  if (!raw) return getRustDeskIdServer();
  const cleaned = raw.replace(/^https?:\/\//i, '').split('/')[0]?.replace(/:\d+$/, '') || '';
  const lower = cleaned.toLowerCase();
  if (
    !cleaned ||
    lower.includes('tauri.localhost') ||
    lower === 'localhost' ||
    lower.startsWith('127.')
  ) {
    return RUSTDESK_RELAY_SERVER_DEFAULT || getRustDeskIdServer();
  }
  return cleaned;
}

export function getRustDeskApiServer(): string {
  return (lsGet(LS_API) || RUSTDESK_API_SERVER_DEFAULT).trim();
}

export type RustDeskServerOverride = {
  host: string;
  key: string;
  relay: string;
  api: string;
};

/** Motor + UI için etkin sunucu ayarı (localStorage override varsa onu kullanır). */
export function getRustDeskServerConfig(): RustDeskServerOverride {
  return {
    host: getRustDeskIdServer(),
    key: getRustDeskPubKey(),
    relay: getRustDeskRelayServer(),
    api: getRustDeskApiServer(),
  };
}

/** Geçici doğrulama — sunucu alanlarını kaydet (boş = varsayılana dön). */
export function setRustDeskServerOverride( partial: {
  host?: string;
  key?: string;
  relay?: string;
  api?: string;
}): RustDeskServerOverride {
  if (partial.host !== undefined) {
    const h = sanitizeIdServerHost(partial.host);
    lsSet(LS_HOST, h && h !== RUSTDESK_ID_SERVER_DEFAULT ? h : '');
  }
  if (partial.key !== undefined) {
    const k = partial.key.trim();
    lsSet(LS_KEY, k && k !== RUSTDESK_PUB_KEY_DEFAULT ? k : '');
  }
  if (partial.relay !== undefined) {
    const r = partial.relay.trim();
    const defRelay = RUSTDESK_RELAY_SERVER_DEFAULT || RUSTDESK_ID_SERVER_DEFAULT;
    lsSet(LS_RELAY, r && r !== defRelay ? r : '');
  }
  if (partial.api !== undefined) {
    const a = partial.api.trim();
    lsSet(LS_API, a && a !== RUSTDESK_API_SERVER_DEFAULT ? a : '');
  }
  return getRustDeskServerConfig();
}

export function resetRustDeskServerOverride(): RustDeskServerOverride {
  lsSet(LS_HOST, '');
  lsSet(LS_KEY, '');
  lsSet(LS_RELAY, '');
  lsSet(LS_API, '');
  return getRustDeskServerConfig();
}

export function hasRustDeskServerOverride(): boolean {
  return Boolean(lsGet(LS_HOST) || lsGet(LS_KEY) || lsGet(LS_RELAY) || lsGet(LS_API));
}

export const APP_NAME = 'Deekx';
export const APP_VERSION = '0.1.10';
export const ONLINE_LIMIT = 1000;

export const RUSTDESK_ANDROID_STORE =
  'https://play.google.com/store/apps/details?id=com.carriez.flutter_hbb';
export const RUSTDESK_IOS_STORE =
  'https://apps.apple.com/app/rustdesk-remote-desktop/id1581223250';
export const RUSTDESK_DOWNLOAD_PAGE = 'https://rustdesk.com/download';

/** JSON payload for client Network import / QR. */
export function rustdeskConfigPayload(): {
  host: string;
  key: string;
  relay: string;
  api: string;
} {
  return getRustDeskServerConfig();
}

/**
 * Motor deploy string: reverse(base64(json)) without `=` padding.
 * Network → Import server config
 */
export function rustdeskDeployString(): string {
  const json = JSON.stringify(rustdeskConfigPayload());
  const b64 = btoa(unescape(encodeURIComponent(json)));
  return b64.replace(/=+$/, '').split('').reverse().join('');
}

/** Human-readable lines for Network import fields. */
export function rustdeskNetworkLines(): string {
  const p = rustdeskConfigPayload();
  return [
    `ID server: ${p.host}`,
    `Relay server: ${p.relay}`,
    p.api ? `API server: ${p.api}` : null,
    `Key: ${p.key}`,
  ]
    .filter(Boolean)
    .join('\n');
}

/** QR içeriği — birçok istemci `config={...}` veya ham deploy string kabul eder. */
export function rustdeskQrContent(): string {
  return `config=${JSON.stringify(rustdeskConfigPayload())}`;
}
