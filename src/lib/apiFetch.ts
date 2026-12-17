/**
 * Tarayıcıda CORS (merkez yalnızca retailex.app origin) → Vite proxy.
 * Tauri’de webview CORS → Rust `http_request` (reqwest).
 */

import { invoke } from '@tauri-apps/api/core';

function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function rewriteForDevProxy(url: string): string {
  if (!import.meta.env.DEV) return url;
  try {
    const u = new URL(url, window.location.origin);
    if (
      u.hostname === 'api.retailex.app' &&
      (u.pathname.startsWith('/merkez') || u.pathname === '/merkez')
    ) {
      return `/merkez-api${u.pathname.replace(/^\/merkez/, '')}${u.search}`;
    }
    if (u.hostname === 'crm.exfinpdks.com' && u.pathname.startsWith('/api')) {
      return `/crm-api${u.pathname.replace(/^\/api/, '')}${u.search}`;
    }
  } catch {
    /* ignore */
  }
  return url;
}

type HttpResult = {
  status: number;
  ok: boolean;
  body: string;
  contentType: string;
};

export async function apiFetch(
  input: string,
  init?: RequestInit
): Promise<Response> {
  const method = (init?.method || 'GET').toUpperCase();
  const headers = new Headers(init?.headers || {});
  let bodyText: string | null = null;
  if (init?.body != null) {
    bodyText = typeof init.body === 'string' ? init.body : String(init.body);
  }

  if (isTauri()) {
    const hdrs: Record<string, string> = {};
    headers.forEach((v, k) => {
      hdrs[k] = v;
    });
    const result = await invoke<HttpResult>('http_request', {
      url: input,
      method,
      headers: hdrs,
      body: bodyText,
    });
    return new Response(result.body, {
      status: result.status,
      headers: {
        'Content-Type': result.contentType || 'application/json',
      },
    });
  }

  const url = rewriteForDevProxy(input);
  return fetch(url, init);
}
