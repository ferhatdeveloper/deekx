/** Yerel oturum kimliği + otomatik Deekx parolası. */

const ID_KEY = 'deekx.localSessionId';
const PASS_KEY = 'deekx.localSessionPassword';
const CHANNEL = 'deekx.incoming-connect';

function generateId(): string {
  // 9 haneli görsel ID (Alpemix tarzı, boşluksuz saklanır)
  return String(100_000_000 + Math.floor(Math.random() * 800_000_000));
}

/** Sadece rakam parola (Alpemix tarzı). */
function generatePassword(len = 6): string {
  const bytes = new Uint8Array(len);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < len; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  for (let i = 0; i < len; i++) {
    out += String(bytes[i]! % 10);
  }
  // Baştaki sıfırları koru; tamamen sıfır olmasın
  if (/^0+$/.test(out)) out = `1${out.slice(1)}`;
  return out;
}

export function getOrCreateLocalId(): string {
  try {
    let id = localStorage.getItem(ID_KEY);
    if (id && /^\d{6,12}$/.test(id)) return id;
    id = generateId();
    localStorage.setItem(ID_KEY, id);
    return id;
  } catch {
    return generateId();
  }
}

/** Motor / elle ID yaz (boşluksuz rakam). Kısa/sahte ID kaydedilmez. */
export function setLocalId(id: string): string {
  const clean = id.replace(/\D/g, '');
  if (clean.length < 9) return '';
  try {
    localStorage.setItem(ID_KEY, clean);
  } catch {
    /* ignore */
  }
  return clean;
}

/**
 * Yerel rastgele ID — yalnızca motor yokken.
 * Gerçek bağlantı için motor ID kullanın (`syncIdFromRustDeskEngine`).
 */
export function regenerateLocalId(): string {
  return setLocalId(generateId());
}

export function formatSessionId(id: string): string {
  const d = id.replace(/\D/g, '');
  return d.replace(/(\d{3})(?=\d)/g, '$1 ').trim();
}

/**
 * Varsa olduğu gibi bırak (kullanıcı değiştirmeden yenilenmez).
 * Yoksa bir kez sayısal parola üretir.
 */
export function getOrCreateLocalPassword(): string {
  try {
    const existing = localStorage.getItem(PASS_KEY)?.trim() || '';
    if (existing.length >= 4) return existing;
    const pw = generatePassword(6);
    localStorage.setItem(PASS_KEY, pw);
    return pw;
  } catch {
    return generatePassword(6);
  }
}

/** Geriye uyum — boşsa otomatik üretir. */
export function getLocalPassword(): string {
  return getOrCreateLocalPassword();
}

export function setLocalPassword(pw: string) {
  try {
    if (pw) localStorage.setItem(PASS_KEY, pw);
    else localStorage.removeItem(PASS_KEY);
  } catch {
    /* ignore */
  }
}

/** Yeni otomatik parola üret ve kaydet. */
export function regenerateLocalPassword(): string {
  const pw = generatePassword(6);
  setLocalPassword(pw);
  return pw;
}

export type IncomingConnectMsg = {
  type: 'request' | 'accepted' | 'rejected';
  targetId: string;
  fromLabel?: string;
  requestId: string;
  password?: string;
  /** Motor CM üzerinden gelen gerçek uzak istek. */
  engine?: boolean;
  peerId?: string;
  authorized?: boolean;
  permissions?: import('./engineCm').EngineCmPermissions;
};

export function publishIncoming(msg: IncomingConnectMsg) {
  try {
    const ch = new BroadcastChannel(CHANNEL);
    ch.postMessage(msg);
    ch.close();
  } catch {
    /* ignore */
  }
  try {
    localStorage.setItem(
      `${CHANNEL}.${msg.requestId}`,
      JSON.stringify({ ...msg, at: Date.now() })
    );
  } catch {
    /* ignore */
  }
  // Aynı sekmede BroadcastChannel gönderene gitmez — yerel event
  try {
    window.dispatchEvent(new CustomEvent(CHANNEL, { detail: msg }));
  } catch {
    /* ignore */
  }
}

export function subscribeIncoming(
  onMsg: (msg: IncomingConnectMsg) => void
): () => void {
  let ch: BroadcastChannel | null = null;
  try {
    ch = new BroadcastChannel(CHANNEL);
    ch.onmessage = (e) => {
      if (e.data && typeof e.data === 'object') onMsg(e.data as IncomingConnectMsg);
    };
  } catch {
    /* ignore */
  }
  const onStorage = (e: StorageEvent) => {
    if (!e.key?.startsWith(CHANNEL) || !e.newValue) return;
    try {
      onMsg(JSON.parse(e.newValue) as IncomingConnectMsg);
    } catch {
      /* ignore */
    }
  };
  const onLocal = (e: Event) => {
    const detail = (e as CustomEvent).detail;
    if (detail && typeof detail === 'object') onMsg(detail as IncomingConnectMsg);
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener(CHANNEL, onLocal as EventListener);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(CHANNEL, onLocal as EventListener);
    try {
      ch?.close();
    } catch {
      /* ignore */
    }
  };
}

export function newRequestId() {
  return `ic_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}
