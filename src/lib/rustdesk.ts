import {
  RUSTDESK_ANDROID_STORE,
  RUSTDESK_DOWNLOAD_PAGE,
  RUSTDESK_IOS_STORE,
  getRustDeskIdServer,
  getRustDeskPubKey,
  getRustDeskRelayServer,
  rustdeskDeployString,
} from './config';
import {
  getOrCreateLocalPassword,
  setLocalId,
  setLocalPassword,
} from './localSession';

/** Deekx motor oturum tipleri (CLI + deep link). */
export type SessionMode =
  | 'control'
  | 'view'
  | 'file'
  | 'terminal'
  | 'portForward'
  | 'camera'
  | 'rdp';

export const SESSION_MODES: {
  id: SessionMode;
  label: string;
  short: string;
  cliFlag: string;
  uriAuthority: string;
}[] = [
  { id: 'control', label: 'Uzaktan kontrol', short: 'Kontrol', cliFlag: '--connect', uriAuthority: 'connect' },
  { id: 'view', label: 'Sadece izle', short: 'İzle', cliFlag: '--connect', uriAuthority: 'connect' },
  { id: 'file', label: 'Dosya transferi', short: 'Dosya', cliFlag: '--file-transfer', uriAuthority: 'file-transfer' },
  { id: 'terminal', label: 'Terminal', short: 'Terminal', cliFlag: '--terminal', uriAuthority: 'terminal' },
  { id: 'portForward', label: 'Port forward', short: 'Port', cliFlag: '--port-forward', uriAuthority: 'port-forward' },
  { id: 'camera', label: 'Kamera', short: 'Kamera', cliFlag: '--view-camera', uriAuthority: 'view-camera' },
  { id: 'rdp', label: 'RDP', short: 'RDP', cliFlag: '--rdp', uriAuthority: 'rdp' },
];

export function sessionModeMeta(mode: SessionMode) {
  return SESSION_MODES.find((m) => m.id === mode) || SESSION_MODES[0];
}

export type LaunchSpec = {
  mode: SessionMode;
  remoteId: string;
  password?: string;
  forceRelay?: boolean;
  /** CLI argümanları (sidecar) */
  cliArgs: string[];
  /** Deep link / URI fallback */
  uri: string;
};

function cleanId(remoteId: string): string {
  return remoteId.replace(/\s+/g, '').trim();
}

/**
 * rustdesk://connect/<id>/r@host?key=…&password=…
 * rustdesk://file-transfer/<id>@host?key=…
 */
export function buildRustDeskUri(input: {
  mode: SessionMode;
  remoteId: string;
  password?: string;
  forceRelay?: boolean;
}): string {
  const id = cleanId(input.remoteId);
  const meta = sessionModeMeta(input.mode);
  const forceRelay = input.forceRelay !== false;
  const idServer = getRustDeskIdServer();
  const hostPart = forceRelay ? `/r@${idServer}` : `@${idServer}`;
  const params = new URLSearchParams();
  params.set('key', getRustDeskPubKey());
  if (input.password) params.set('password', input.password);
  if (input.mode === 'view') params.set('view_only', 'true');
  return `rustdesk://${meta.uriAuthority}/${encodeURIComponent(id)}${hostPart}?${params.toString()}`;
}

/** Eski tek-ID deep link (geriye uyum). */
export function buildRustDeskUrl(remoteId: string, password?: string): string {
  return buildRustDeskUri({ mode: 'control', remoteId, password, forceRelay: true });
}

export function buildRustDeskCliArgs(input: {
  mode: SessionMode;
  remoteId: string;
  password?: string;
  forceRelay?: boolean;
}): string[] {
  const id = cleanId(input.remoteId);
  const meta = sessionModeMeta(input.mode);
  const args = [meta.cliFlag, id];
  const password = (input.password || '').trim();
  if (password) {
    args.push('--password', password);
  }
  if (input.forceRelay !== false) {
    args.push('--relay');
  }
  return args;
}

export function buildRustDeskLaunch(input: {
  mode: SessionMode;
  remoteId: string;
  password?: string;
  forceRelay?: boolean;
}): LaunchSpec {
  const mode = input.mode || 'control';
  const remoteId = cleanId(input.remoteId);
  return {
    mode,
    remoteId,
    password: input.password,
    forceRelay: input.forceRelay !== false,
    cliArgs: buildRustDeskCliArgs({ ...input, mode, remoteId }),
    uri: buildRustDeskUri({ ...input, mode, remoteId }),
  };
}

export function isMobileUa(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

export function rustdeskStoreUrl(): string {
  if (typeof navigator === 'undefined') return RUSTDESK_DOWNLOAD_PAGE;
  if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) return RUSTDESK_IOS_STORE;
  if (/Android/i.test(navigator.userAgent)) return RUSTDESK_ANDROID_STORE;
  return RUSTDESK_DOWNLOAD_PAGE;
}

function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/** Sunucuya kayıtlı peer ID — genelde ≥9 hane. */
export const MIN_DEEKX_PEER_ID_LEN = 9;

export function isRegisteredPeerId(id: string): boolean {
  const clean = id.replace(/\D/g, '');
  return clean.length >= MIN_DEEKX_PEER_ID_LEN && clean.length <= 12;
}

/** Deekx motor peer ID (`--get-id` / prefs). Kısa/sahte ID reddedilir. */
export async function fetchRustDeskId(): Promise<{
  ok: boolean;
  id?: string;
  error?: string;
}> {
  if (!isTauri()) {
    return { ok: false, error: 'Motor ID yalnızca masaüstü uygulamasından okunur' };
  }
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const id = await invoke<string>('rustdesk_get_id');
    const clean = String(id || '').replace(/\D/g, '');
    if (!isRegisteredPeerId(clean)) {
      return {
        ok: false,
        error:
          'Motor henüz sunucuya kayıtlı değil (9+ haneli ID yok). Yenile’ye basın.',
      };
    }
    return { ok: true, id: clean };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : 'Motor ID alınamadı',
    };
  }
}

/** Self-host config uygula — ana pencere açılmaz. */
export async function ensureRustDeskEngine(): Promise<{ ok: boolean; error?: string }> {
  if (!isTauri()) return { ok: false, error: 'Masaüstü gerekli' };
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('rustdesk_apply_config', {
      configString: rustdeskDeployString(),
      host: getRustDeskIdServer(),
      key: getRustDeskPubKey(),
      relay: getRustDeskRelayServer(),
    });
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : 'Motor yapılandırılamadı',
    };
  }
}

/**
 * Motoru hbbs’te çevrimiçi tut (--server). Ana RustDesk GUI açılmaz.
 * Karşı tarafın “ID bulunamadı” görmemesi için Deekx açıkken gerekli.
 */
export async function ensureEngineOnline(): Promise<{ ok: boolean; error?: string }> {
  if (!isTauri()) return { ok: false, error: 'Masaüstü gerekli' };
  try {
    await ensureRustDeskEngine();
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('launch_rustdesk', {
      args: ['--server'],
      applyConfig: true,
      // prefs dosyasına yazılır; --config CLI ana pencere riski — gönderme
      configString: '',
      host: getRustDeskIdServer(),
      key: getRustDeskPubKey(),
      relay: getRustDeskRelayServer(),
    });
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : 'Motor --server başlatılamadı',
    };
  }
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Deekx ID = sunucuya kayıtlı motor peer ID (≥9 hane).
 * Kısa/sahte ID gösterilmez. Parolayı motora yazar.
 */
export async function syncIdFromRustDeskEngine(): Promise<{
  ok: boolean;
  id?: string;
  error?: string;
}> {
  if (!isTauri()) {
    return { ok: false, error: 'Motor yalnızca masaüstünde' };
  }
  await ensureRustDeskEngine();
  // Önce --get-id ile tam motor toml (enc_id/key_pair) oluşsun; parola sonra yazılır.
  let got = await fetchRustDeskId();
  const pwEarly = getOrCreateLocalPassword();
  setLocalPassword(pwEarly);
  await setRustDeskPassword(pwEarly);
  const online = await ensureEngineOnline();

  if (!got.ok || !got.id) {
    got = await fetchRustDeskId();
  }
  // hbbs kaydı / prefs yazımı için birkaç deneme
  for (let i = 0; i < 6 && (!got.ok || !got.id); i++) {
    await sleep(600);
    got = await fetchRustDeskId();
  }

  if (!got.ok || !got.id || !isRegisteredPeerId(got.id)) {
    return {
      ok: false,
      error:
        got.error ||
        'Motor kayıtlı değil — 9+ haneli ID yok. deekx-engine ve sunucu ayarını kontrol edin.',
    };
  }
  const id = setLocalId(got.id);
  const pw = getOrCreateLocalPassword();
  setLocalPassword(pw);
  const setPw = await setRustDeskPassword(pw);
  if (!setPw.ok) {
    return { ok: true, id, error: setPw.error || online.error };
  }
  if (!online.ok) {
    return { ok: true, id, error: online.error };
  }
  return { ok: true, id };
}

/** Kalıcı motor parolası (`--password`). */
export async function setRustDeskPassword(
  password: string
): Promise<{ ok: boolean; error?: string }> {
  if (!isTauri()) {
    return { ok: false, error: 'Parola yalnızca masaüstü motorunda ayarlanır' };
  }
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('rustdesk_set_password', { password });
    return { ok: true };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : 'Parola ayarlanamadı',
    };
  }
}

/**
 * Opsiyonel motor: sidecar / deep link.
 * Motor yoksa Deekx oturumu yine başarılı sayılır (ID/parola Deekx’e aittir).
 */
export async function openRustDeskConnection(
  remoteId: string,
  password?: string,
  mode: SessionMode = 'control'
): Promise<{ ok: boolean; error?: string; via?: 'sidecar' | 'uri' | 'deekx' }> {
  const id = cleanId(remoteId);
  if (!id) return { ok: false, error: 'Deekx ID gerekli' };

  const launch = buildRustDeskLaunch({ mode, remoteId: id, password });

  // Yalnızca Deekx sidecar CLI — rustdesk:// / sistem motoru ana ekran açar, kullanma.
  if (isTauri()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('prepare_outgoing_session', {
        peerId: id,
        viewOnly: mode === 'view',
      });
      await invoke('launch_rustdesk', {
        args: launch.cliArgs,
        applyConfig: true,
        configString: '',
        host: getRustDeskIdServer(),
        key: getRustDeskPubKey(),
        relay: getRustDeskRelayServer(),
      });
      try {
        await invoke('focus_engine_session');
      } catch {
        /* oturum penceresi birkaç yüz ms sonra doğar; raise döngüsü arkada sürer */
      }
      return { ok: true, via: 'sidecar' };
    } catch (e) {
      return {
        ok: false,
        error:
          e instanceof Error
            ? e.message
            : 'Deekx motor başlatılamadı (sidecar). Ana ekran kasıtlı kapalı.',
      };
    }
  }

  return {
    ok: false,
    error: 'Uzak oturum yalnızca Deekx masaüstü uygulamasından (sidecar) açılır.',
  };
}
