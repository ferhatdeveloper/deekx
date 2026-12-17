import { useMemo, type CSSProperties } from 'react';
import { formatSessionId } from '../lib/localSession';
import { APP_NAME } from '../lib/config';
import type { SessionMode } from '../lib/rustdesk';
import { sessionModeMeta } from '../lib/rustdesk';

type Props = {
  peerId: string;
  mode?: SessionMode;
  onClose?: () => void;
};

/** Ayrı Mac/Windows penceresinde açılan oturum yüzeyi. */
export function SessionWindow({ peerId, mode = 'control', onClose }: Props) {
  const label = useMemo(() => formatSessionId(peerId), [peerId]);
  const meta = sessionModeMeta(mode);

  const close = async () => {
    if (onClose) {
      onClose();
      return;
    }
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().close();
    } catch {
      window.close();
    }
  };

  return (
    <div style={root}>
      <header style={topBar}>
        <img src="/brand/deekx-logo-white.svg" alt={APP_NAME} style={{ height: 22 }} />
        <div style={titleBlock}>
          <span style={peer}>{label}</span>
          <span style={modeTag}>{meta.label}</span>
        </div>
        <div style={{ flex: 1 }} />
        <button type="button" onClick={() => void close()} style={closeBtn}>
          Kapat
        </button>
      </header>

      <div style={stage}>
        <div style={stageInner}>
          <div style={pulseRing} aria-hidden />
          <p style={stageTitle}>Oturum penceresi</p>
          <p style={stageHint}>
            Deekx ID <strong style={{ color: '#fff' }}>{label}</strong> için bağlantı yüzeyi.
            Karşı taraf kabul ettiğinde kontrol burada akar.
          </p>
        </div>
      </div>

      <footer style={footer}>
        <span>Deekx · {meta.short}</span>
        <span style={{ opacity: 0.7 }}>Ayrı pencere — ana uygulama açık kalır</span>
      </footer>
    </div>
  );
}

const root: CSSProperties = {
  height: '100%',
  display: 'flex',
  flexDirection: 'column',
  background: '#0b1220',
  color: '#e8eef7',
};

const topBar: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  padding: '10px 14px',
  background: 'linear-gradient(180deg, #0f766e 0%, #0d9488 55%, #134e4a 100%)',
  flexShrink: 0,
};

const titleBlock: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  minWidth: 0,
};

const peer: CSSProperties = {
  fontWeight: 800,
  fontSize: 14,
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  letterSpacing: '0.04em',
};

const modeTag: CSSProperties = {
  fontSize: 11,
  fontWeight: 700,
  padding: '3px 8px',
  borderRadius: 999,
  background: 'rgba(255,255,255,0.16)',
};

const closeBtn: CSSProperties = {
  height: 30,
  padding: '0 12px',
  borderRadius: 8,
  background: 'rgba(0,0,0,0.25)',
  color: '#fff',
  fontWeight: 700,
  fontSize: 12,
};

const stage: CSSProperties = {
  flex: 1,
  minHeight: 0,
  display: 'grid',
  placeItems: 'center',
  padding: 24,
  background:
    'radial-gradient(700px 400px at 50% 30%, rgba(13,148,136,0.22), transparent 60%), #0b1220',
};

const stageInner: CSSProperties = {
  textAlign: 'center',
  maxWidth: 420,
};

const pulseRing: CSSProperties = {
  width: 64,
  height: 64,
  margin: '0 auto 16px',
  borderRadius: '50%',
  border: '3px solid rgba(13,148,136,0.55)',
  boxShadow: '0 0 0 10px rgba(13,148,136,0.12)',
  animation: 'dx-pulse 1.6s ease infinite',
};

const stageTitle: CSSProperties = {
  margin: '0 0 8px',
  fontSize: 18,
  fontWeight: 800,
};

const stageHint: CSSProperties = {
  margin: 0,
  fontSize: 13,
  lineHeight: 1.5,
  color: 'rgba(232,238,247,0.72)',
};

const footer: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  gap: 12,
  padding: '8px 14px',
  fontSize: 11,
  fontWeight: 600,
  color: 'rgba(232,238,247,0.55)',
  borderTop: '1px solid rgba(255,255,255,0.06)',
  flexShrink: 0,
};
