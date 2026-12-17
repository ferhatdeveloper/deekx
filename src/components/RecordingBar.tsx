import { useEffect, useState, type CSSProperties } from 'react';
import {
  getAutoRecordPref,
  isRecording,
  recordingElapsedSec,
  recordingPeerLabel,
  setAutoRecordPref,
  stopSessionRecording,
} from '../lib/sessionRecorder';

function fmt(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Kullanıcı adının yanında inline otomatik kayıt + REC durumu */
export function RecordingBar({
  onToast,
}: {
  onToast: (msg: string) => void;
}) {
  const [auto, setAuto] = useState(() => getAutoRecordPref());
  const [rec, setRec] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [peer, setPeer] = useState('');

  useEffect(() => {
    const t = window.setInterval(() => {
      const on = isRecording();
      setRec(on);
      if (on) {
        setElapsed(recordingElapsedSec());
        setPeer(recordingPeerLabel());
      }
    }, 500);
    return () => clearInterval(t);
  }, []);

  const toggleAuto = () => {
    const next = !auto;
    setAuto(next);
    setAutoRecordPref(next);
    onToast(next ? 'Bağlantıda otomatik kayıt açık' : 'Otomatik kayıt kapalı');
  };

  const stop = async () => {
    const r = await stopSessionRecording();
    setRec(false);
    if (r.ok) {
      onToast(`Kayıt bilgisayara indirildi · ${r.fileName} (${r.durationSec}s)`);
    } else {
      onToast(r.error || 'Kayıt durdurulamadı');
    }
  };

  const btnBase: CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    height: 28,
    minWidth: 28,
    padding: '0 8px',
    borderRadius: 8,
    fontWeight: 700,
    fontSize: 12,
    lineHeight: 1,
  };

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
      <button
        type="button"
        onClick={toggleAuto}
        title={auto ? 'Otomatik kayıt açık' : 'Otomatik kayıt kapalı'}
        aria-label={auto ? 'Otomatik kayıt açık' : 'Otomatik kayıt kapalı'}
        aria-pressed={auto}
        style={{
          ...btnBase,
          background: auto ? 'var(--dx-accent-soft)' : 'var(--dx-surface-2)',
          color: auto ? 'var(--dx-accent-strong)' : 'var(--dx-ink-muted)',
          position: 'relative',
        }}
      >
        {/* Kamera / kayıt ikonu */}
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden>
          <rect
            x="3"
            y="6"
            width="13"
            height="12"
            rx="2.5"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="M16 10.5l5-3v9l-5-3v-3z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {auto && (
            <circle cx="9.5" cy="12" r="2.2" fill="currentColor" />
          )}
        </svg>
      </button>

      {rec && (
        <>
          <span
            style={{
              ...btnBase,
              gap: 5,
              color: 'var(--dx-danger)',
              background: 'rgba(220, 38, 38, 0.08)',
              fontVariantNumeric: 'tabular-nums',
              fontSize: 11,
              whiteSpace: 'nowrap',
            }}
            title={peer}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: 'var(--dx-danger)',
                animation: 'dx-pulse 1.2s ease infinite',
              }}
            />
            {fmt(elapsed)}
          </span>
          <button
            type="button"
            onClick={() => void stop()}
            title="Kaydı durdur ve kaydet"
            style={{
              ...btnBase,
              background: 'var(--dx-danger)',
              color: '#fff',
              fontSize: 11,
            }}
          >
            ■
          </button>
        </>
      )}
    </div>
  );
}
