/** Yerel oturum kimliği + opsiyonel sürekli erişim parolası (AnyDesk unattended). */

const ID_KEY = 'deekx.localSessionId';
const PASS_KEY = 'deekx.localSessionPassword';
const CHANNEL = 'deekx.incoming-connect';

export function getOrCreateLocalId(): string {
  try {
    let id = localStorage.getItem(ID_KEY);
    if (id && /^\d{6,12}$/.test(id)) return id;
    // 9 haneli görsel ID (Alpemix tarzı boşluksuz saklanır)
    id = String(100_000_000 + Math.floor(Math.random() * 800_000_000));
    localStorage.setItem(ID_KEY, id);
    return id;
  } catch {
    return String(100_000_000 + Math.floor(Math.random() * 800_000_000));
  }
}

export function formatSessionId(id: string): string {
  const d = id.replace(/\D/g, '');
  return d.replace(/(\d{3})(?=\d)/g, '$1 ').trim();
}

export function getLocalPassword(): string {
  try {
    return localStorage.getItem(PASS_KEY) || '';
  } catch {
    return '';
  }
}

export function setLocalPassword(pw: string) {
  try {
    if (pw) localStorage.setItem(PASS_KEY, pw);
    else localStorage.removeItem(PASS_KEY);
  } catch {
    /* ignore */
  }
}

export type IncomingConnectMsg = {
  type: 'request' | 'accepted' | 'rejected';
  targetId: string;
  fromLabel?: string;
  requestId: string;
  password?: string;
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
