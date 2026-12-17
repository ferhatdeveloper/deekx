import { useMemo, useState, type CSSProperties } from 'react';
import {
  RUSTDESK_DOWNLOAD_PAGE,
  rustdeskDeployString,
  rustdeskNetworkLines,
  rustdeskQrContent,
} from '../lib/config';
import { isMobileUa, rustdeskStoreUrl } from '../lib/rustdesk';

/** Mobil / PWA: self-host QR + deploy string + RustDesk indir. */
export function EngineSetupPanel({ onToast }: { onToast: (msg: string) => void }) {
  const [copied, setCopied] = useState<'deploy' | 'lines' | null>(null);
  const mobile = isMobileUa();
  const deploy = useMemo(() => rustdeskDeployString(), []);
  const lines = useMemo(() => rustdeskNetworkLines(), []);
  const qrPayload = useMemo(() => rustdeskQrContent(), []);
  const qrImg = useMemo(() => {
    const data = encodeURIComponent(qrPayload);
    return `https://api.qrserver.com/v1/create-qr-code/?size=180x180&margin=8&data=${data}`;
  }, [qrPayload]);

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

  return (
    <div style={root}>
      <h3 style={title}>RustDesk sunucu kurulumu</h3>
      <p style={hint}>
        Mobilde Deekx oturumu resmi RustDesk uygulamasında açılır. Önce aynı ID sunucusunu
        ayarlayın (Network → Import), sonra Bağlan.
      </p>

      <div style={qrWrap}>
        <img src={qrImg} alt="RustDesk sunucu QR" width={180} height={180} style={qrImgStyle} />
        <p style={{ ...hint, margin: '10px 0 0', textAlign: 'center' }}>
          QR’ı RustDesk uygulamasıyla tarayın
        </p>
      </div>

      <button
        type="button"
        className="dx-conn-ghost"
        onClick={() => void copy(deploy, 'deploy')}
        style={btn}
      >
        {copied === 'deploy' ? 'Deploy string kopyalandı' : 'Deploy string kopyala'}
      </button>
      <button
        type="button"
        className="dx-conn-ghost"
        onClick={() => void copy(lines, 'lines')}
        style={btn}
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
        RustDesk indir
      </a>
      <p style={{ ...hint, marginTop: 8 }}>
        Android 1.4.9+: deep link ile sunucu ayarı kapalı olabilir — Import / QR kullanın.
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

const title: CSSProperties = {
  margin: '0 0 8px',
  fontSize: 15,
  fontWeight: 800,
};

const hint: CSSProperties = {
  margin: '0 0 14px',
  fontSize: 12,
  color: 'var(--dx-ink-muted)',
  lineHeight: 1.45,
};

const qrWrap: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  marginBottom: 14,
  padding: 14,
  borderRadius: 14,
  background: 'var(--dx-surface)',
  border: '1px solid var(--dx-border)',
};

const qrImgStyle: CSSProperties = {
  borderRadius: 8,
  background: '#fff',
};

const btn: CSSProperties = {
  width: '100%',
  height: 40,
  marginBottom: 8,
  borderRadius: 10,
  border: '1px solid var(--dx-border)',
  background: 'var(--dx-surface)',
  fontWeight: 700,
  fontSize: 12,
  color: 'var(--dx-ink)',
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
