export type EngineCmPermissions = {
  keyboard: boolean;
  clipboard: boolean;
  audio: boolean;
  file: boolean;
  restart: boolean;
  recording: boolean;
  block_input: boolean;
  privacy_mode: boolean;
};

export type EngineCmStatus = {
  pending: boolean;
  authorized: boolean;
  peer_name: string;
  peer_id: string;
  title: string;
  permissions: EngineCmPermissions;
};

export const DEFAULT_CM_PERMISSIONS: EngineCmPermissions = {
  keyboard: true,
  clipboard: true,
  audio: true,
  file: true,
  restart: true,
  recording: true,
  block_input: true,
  privacy_mode: true,
};

function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function fetchEngineCmStatus(): Promise<EngineCmStatus | null> {
  if (!isTauri()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<EngineCmStatus>('engine_cm_status');
  } catch {
    return null;
  }
}

export async function acceptEngineCm(): Promise<{ ok: boolean; error?: string }> {
  if (!isTauri()) return { ok: false, error: 'Masaüstü gerekli' };
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('engine_cm_accept');
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Kabul edilemedi' };
  }
}

export async function rejectEngineCm(): Promise<{ ok: boolean; error?: string }> {
  if (!isTauri()) return { ok: false, error: 'Masaüstü gerekli' };
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('engine_cm_reject');
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Reddedilemedi' };
  }
}

export async function disconnectEngineCm(): Promise<{ ok: boolean; error?: string }> {
  if (!isTauri()) return { ok: false, error: 'Masaüstü gerekli' };
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('engine_cm_disconnect');
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Kesilemedi' };
  }
}

export async function toggleEngineCmPermission(
  name: keyof EngineCmPermissions
): Promise<{ ok: boolean; error?: string }> {
  if (!isTauri()) return { ok: false, error: 'Masaüstü gerekli' };
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('engine_cm_toggle_permission', { name });
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'İzin değişmedi' };
  }
}
