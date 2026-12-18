import { useMemo, useState, type CSSProperties } from 'react';
import {
  APP_VERSION,
  RUSTDESK_DOWNLOAD_PAGE,
  RUSTDESK_ID_SERVER_DEFAULT,
  RUSTDESK_PUB_KEY_DEFAULT,
  getRustDeskServerConfig,
  hasRustDeskServerOverride,
  resetRustDeskServerOverride,
  rustdeskDeployString,
  rustdeskNetworkLines,
  rustdeskQrContent,
  setRustDeskServerOverride,
} from '../lib/config';
import { ensureRustDeskEngine, isMobileUa, rustdeskStoreUrl } from '../lib/rustdesk';

/** Mobil / PWA + masaüstü: self-host sunucu alanları, QR, deploy string. */
export function EngineSetupPanel({ onToast }: { onToast: (msg: string) => void }) {
  const [copied, setCopied] = useState<'deploy' | 'lines' | null>(null);
  const [saving, setSaving] = useState(false);
  const [tick, setTick] = useState(0);
  const mobile = isMobileUa();

  const cfg = useMemo(() => getRustDeskServerConfig(), [tick]);
  const [host, setHost] = useState(cfg.host);
  const [relay, setRelay] = useState(cfg.relay);
  const [key, setKey] = useState(cfg.key);
  const overridden = useMemo(() => hasRustDeskServerOverride(), [tick]);

  const deploy = useMemo(() => rustdeskDeployString(), [tick]);
  const lines = useMemo(() => rustdeskNetworkLines(), [tick]);
  const qrPayload = useMemo(() => rustdeskQrContent(), [tick]);
  const qrImg = useMemo(() => {
    const data = encodeURIComponent(qrPayload);
    return `https://api.qrserver.com/v1/create-qr-code/?size=180x180&margin=8&data=${data}`;
  }, [qrPayload]);

  const refreshFromStore = () => {
    const c = getRustDeskServerConfig();
    setHost(c.host);
    setRelay(c.relay);
    setKey(c.key);
    setTick((t) => t + 1);
  };

  const copy = async (text: string, kind: 'deploy' | 'lines') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      onToast('Kopyalandı');
      window.setTimeout(() => setCopied(null), 1500);
    } catch {
      onToast('Kopyalanamadı');
    }
  };

  const applyServer = async () => {
    const h = host.trim();
    if (!h) {
      onToast('ID sunucu gerekli');
      return;
    }
    setSaving(true);
    try {
      setRustDeskServerOverride({
        host: h,
        relay: relay.trim() || h,
        key: key.trim() || RUSTDESK_PUB_KEY_DEFAULT,
      });
      setTick((t) => t + 1);
      const r = await ensureRustDeskEngine();
      if (!r.ok) {
        onToast(r.error || 'Sunucu kaydedildi; motor prefs uygulanamadı');
      } else {
        onToast(`Sunucu uygulandı: ${h}`);
      }
    } finally {
      setSaving(false);
    }
  };

  const resetServer = async () => {
    setSaving(true);
    try {
      resetRustDeskServerOverride();
      refreshFromStore();
      setHost(RUSTDESK_ID_SERVER_DEFAULT);
      setRelay(RUSTDESK_ID_SERVER_DEFAULT);
      setKey(RUSTDESK_PUB_KEY_DEFAULT);
      const r = await ensureRustDeskEngine();
      onToast(
        r.ok
          ? `Varsayılan: ${RUSTDESK_ID_SERVER_DEFAULT}`
          : 'Varsayılan kaydedildi; motor prefs kontrol edin'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={root}>
      <div style={versionRow}>
        <h3 style={title}>Deekx motor — sunucu</h3>
        <span style={versionBadge}>v{APP_VERSION}</span>
      </div>
      <p style={hint}>
        Şimdilik doğrulama için ID sunucusunu buradan değiştirebilirsiniz. Uygula → motor
        prefs dosyasına yazılır (rs-ny yerine sizin host).
      </p>

      <label style={label}>
        ID sunucu
        <input
          style={input}
          value={host}
          onChange={(e) => setHost(e.target.value)}
          placeholder={RUSTDESK_ID_SERVER_DEFAULT}
          autoComplete="off"
          spellCheck={false}
        />
      </label>
      <label style={label}>
        Relay sunucu
        <input
          style={input}
          value={relay}
          onChange={(e) => setRelay(e.target.value)}
          placeholder="Boş = ID sunucu"
          autoComplete="off"
          spellCheck={false}
        />
      </label>
      <label style={label}>
        Public key
        <input
          style={input}
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder="hbbs key"
          autoComplete="off"
          spellCheck={false}
        />
      </label>

      <div style={rowBtns}>
        <button
          type="button"
          className="dx-conn-primary"
          onClick={() => void applyServer()}
          disabled={saving}
          style={primaryBtn}
        >
          {saving ? 'Uygulanıyor…' : 'Sunucuyu uygula'}
        </button>
        <button
          type="button"
          className="dx-conn-ghost"
          onClick={() => void resetServer()}
          disabled={saving}
          style={ghostBtn}
        >
          Varsayılana dön
        </button>
      </div>
      {overridden && (
        <p style={{ ...hint, marginTop: 6, color: 'var(--dx-accent-strong)' }}>
          Özel sunucu aktif (varsayılandan farklı)
        </p>
      )}

      <div style={qrWrap}>
        <img src={qrImg} alt="Deekx sunucu QR" width={180} height={180} style={qrImgStyle} />
        <p style={{ ...hint, margin: '10px 0 0', textAlign: 'center' }}>
          QR’ı motor uygulamasıyla tarayın
        </p>
      </div>

      <button
        type="button"
        className="dx-conn-ghost"
        onClick={() => void copy(deploy, 'deploy')}
        style={ghostBtnFull}
      >
        {copied === 'deploy' ? 'Deploy string kopyalandı' : 'Deploy string kopyala'}
      </button>
      <button
        type="button"
        className="dx-conn-ghost"
        onClick={() => void copy(lines, 'lines')}
        style={ghostBtnFull}
      >
        {copied === 'lines' ? 'Ağ satırları kopyalandı' : 'ID / Key satırlarını kopyala'}
      </button>

      <pre style={pre}>{lines}</pre>

      <a
        href={mobile ? rustdeskStoreUrl() : RUSTDESK_DOWNLOAD_PAGE}
        target="_blank"
        rel="noreferrer"
        style={storeLink}
      >
        Motor istemcisini indir
      </a>
      <p style={{ ...hint, marginTop: 8 }}>
        Android: deep link ile sunucu ayarı kapalı olabilir — Import / QR kullanın.
      </p>
    </div>
  );
}

const root: CSSProperties = {
  flex: 1,
  overflow: 'auto',
  padding: '16px',
  background: 'var(--dx-bg)',
};

const versionRow: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  marginBottom: 8,
};

const title: CSSProperties = {
  margin: 0,
  fontSize: 15,
  fontWeight: 800,
  flex: 1,
};

const versionBadge: CSSProperties = {
  fontSize: 11,
  fontWeight: 800,
  letterSpacing: '0.04em',
  padding: '4px 8px',
  borderRadius: 8,
  background: 'var(--dx-surface-2)',
  color: 'var(--dx-ink-muted)',
  border: '1px solid var(--dx-border)',
};

const hint: CSSProperties = {
  margin: '0 0 14px',
  fontSize: 12,
  color: 'var(--dx-ink-muted)',
  lineHeight: 1.45,
};

const label: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  marginBottom: 10,
  fontSize: 11,
  fontWeight: 700,
  color: 'var(--dx-ink-muted)',
  letterSpacing: '0.03em',
};

const input: CSSProperties = {
  height: 40,
  padding: '0 12px',
  borderRadius: 10,
  border: '1px solid var(--dx-border)',
  background: 'var(--dx-surface)',
  color: 'var(--dx-ink)',
  fontSize: 13,
  fontWeight: 600,
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
};

const rowBtns: CSSProperties = {
  display: 'flex',
  gap: 8,
  marginBottom: 8,
};

const primaryBtn: CSSProperties = {
  flex: 1,
  height: 42,
  borderRadius: 10,
  border: 'none',
  background: 'linear-gradient(135deg, #0d9488, #0f766e)',
  color: '#fff',
  fontWeight: 800,
  fontSize: 13,
  cursor: 'pointer',
};

const ghostBtn: CSSProperties = {
  height: 42,
  padding: '0 12px',
  borderRadius: 10,
  border: '1px solid var(--dx-border)',
  background: 'var(--dx-surface)',
  fontWeight: 700,
  fontSize: 12,
  color: 'var(--dx-ink)',
  cursor: 'pointer',
};

const ghostBtnFull: CSSProperties = {
  ...ghostBtn,
  width: '100%',
  marginBottom: 8,
};

const qrWrap: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  margin: '14px 0',
  padding: 14,
  borderRadius: 14,
  background: 'var(--dx-surface)',
  border: '1px solid var(--dx-border)',
};

const qrImgStyle: CSSProperties = {
  borderRadius: 8,
  background: '#fff',
};

const pre: CSSProperties = {
  margin: '8px 0 14px',
  padding: 12,
  borderRadius: 10,
  background: 'var(--dx-surface)',
  border: '1px solid var(--dx-border)',
  fontSize: 11,
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-all',
  color: 'var(--dx-ink-muted)',
};

const storeLink: CSSProperties = {
  display: 'block',
  textAlign: 'center',
  height: 42,
  lineHeight: '42px',
  borderRadius: 10,
  background: 'linear-gradient(135deg, #0d9488, #0f766e)',
  color: '#fff',
  fontWeight: 800,
  fontSize: 13,
  textDecoration: 'none',
};
