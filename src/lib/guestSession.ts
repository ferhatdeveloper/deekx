/** Loginsiz (misafir) bağlantı süresi — max 3 dakika. */

export const GUEST_MAX_SECONDS = 3 * 60;

type Listener = (remainingSec: number | null) => void;

let endsAt: number | null = null;
let tickTimer: ReturnType<typeof setInterval> | null = null;
let expireCb: (() => void) | null = null;
const listeners = new Set<Listener>();

function notify() {
  const rem = getGuestRemainingSeconds();
  listeners.forEach((fn) => fn(rem));
}

export function isGuestSessionActive(): boolean {
  return endsAt != null && Date.now() < endsAt;
}

export function getGuestRemainingSeconds(): number | null {
  if (endsAt == null) return null;
  const rem = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
  return rem;
}

export function formatGuestCountdown(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function startGuestSession(onExpire: () => void): void {
  stopGuestSession(false);
  endsAt = Date.now() + GUEST_MAX_SECONDS * 1000;
  expireCb = onExpire;
  tickTimer = setInterval(() => {
    const rem = getGuestRemainingSeconds();
    notify();
    if (rem != null && rem <= 0) {
      const cb = expireCb;
      stopGuestSession(false);
      cb?.();
    }
  }, 250);
  notify();
}

/** clearCallback=false: expire sırasında cb’yi çağıran taraf temizler */
export function stopGuestSession(runExpire = false): void {
  if (tickTimer) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
  const cb = expireCb;
  endsAt = null;
  expireCb = null;
  notify();
  if (runExpire) cb?.();
}

export function subscribeGuestSession(fn: Listener): () => void {
  listeners.add(fn);
  fn(getGuestRemainingSeconds());
  return () => {
    listeners.delete(fn);
  };
}
