/** Deekx self-host RustDesk (CRM bağımsız). */
export const RUSTDESK_ID_SERVER =
  import.meta.env.VITE_RUSTDESK_ID_SERVER || 'id.exfinpdks.com';

export const RUSTDESK_PUB_KEY =
  import.meta.env.VITE_RUSTDESK_PUB_KEY ||
  'HROZ0LJA3iFUR7BfH3Yo5fDZWbJ0sUR4hjjVZT2GPW4=';

/** Opsiyonel ayrı relay; boşsa hbbs host varsayılır. */
export const RUSTDESK_RELAY_SERVER =
  (import.meta.env.VITE_RUSTDESK_RELAY_SERVER as string | undefined) || '';

export const RUSTDESK_API_SERVER =
  (import.meta.env.VITE_RUSTDESK_API_SERVER as string | undefined) || '';

export const APP_NAME = 'Deekx';
export const APP_VERSION = '0.1.0';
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
  return {
    host: RUSTDESK_ID_SERVER,
    key: RUSTDESK_PUB_KEY,
    relay: RUSTDESK_RELAY_SERVER || RUSTDESK_ID_SERVER,
    api: RUSTDESK_API_SERVER,
  };
}

/**
 * RustDesk deploy string: reverse(base64(json)) without `=` padding.
 * Settings → Network → Import server config
 */
export function rustdeskDeployString(): string {
  const json = JSON.stringify(rustdeskConfigPayload());
  const b64 = btoa(unescape(encodeURIComponent(json)));
  return b64.replace(/=+$/, '').split('').reverse().join('');
}

/** Human-readable lines for copy/paste into RustDesk Network fields. */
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
