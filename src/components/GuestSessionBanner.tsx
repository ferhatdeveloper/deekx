import { useEffect, useState, type CSSProperties } from 'react';
import {
  formatGuestCountdown,
  getGuestRemainingSeconds,
  GUEST_MAX_SECONDS,
  subscribeGuestSession,
} from '../lib/guestSession';

export function GuestSessionBanner({
  onLoginClick,
}: {
  onLoginClick?: () => void;
}) {
  const [remaining, setRemaining] = useState<number | null>(() =>
    getGuestRemainingSeconds()
  );

  useEffect(() => subscribeGuestSession(setRemaining), []);

  if (remaining == null) return null;

  const urgent = remaining <= 30;
  const warn = remaining <= 60;

  return (
    <div
      role="status"
      style={{
        ...bar,
        background: urgent
          ? 'rgba(220,38,38,0.12)'
          : warn
            ? 'rgba(217,119,6,0.12)'
            : 'var(--dx-accent-soft)',
        borderColor: urgent
          ? 'rgba(220,38,38,0.35)'
          : warn
            ? 'rgba(217,119,6,0.35)'
            : 'rgba(13,148,136,0.25)',
        color: urgent
          ? 'var(--dx-danger)'
          : warn
            ? 'var(--dx-away)'
            : 'var(--dx-accent-strong)',
      }}
    >
      <span style={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums', fontSize: 14 }}>
        {formatGuestCountdown(remaining)}
      </span>
      <span style={{ flex: 1, fontSize: 12, fontWeight: 600 }}>
        Loginsiz kalan süre (max {Math.floor(GUEST_MAX_SECONDS / 60)} dk)
      </span>
      {onLoginClick && (
        <button type="button" onClick={onLoginClick} style={loginBtn}>
          Firma girişi
        </button>
      )}
    </div>
  );
}

const bar: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: '8px 12px',
  borderBottom: '1px solid',
  flexShrink: 0,
};

const loginBtn: CSSProperties = {
  height: 28,
  padding: '0 10px',
  borderRadius: 8,
  background: 'var(--dx-accent)',
  color: '#fff',
  fontWeight: 700,
  fontSize: 11,
  whiteSpace: 'nowrap',
};
