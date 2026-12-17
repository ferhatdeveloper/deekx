import type { Presence } from '../data/types';

const COLORS: Record<Presence, string> = {
  online: 'var(--dx-online)',
  away: 'var(--dx-away)',
  offline: 'var(--dx-offline)',
};

const LABELS: Record<Presence, string> = {
  online: 'Online',
  away: 'Away',
  offline: 'Offline',
};

export function StatusDot({
  presence,
  pulse,
}: {
  presence: Presence;
  pulse?: boolean;
}) {
  return (
    <span
      title={LABELS[presence]}
      aria-label={LABELS[presence]}
      style={{
        width: 10,
        height: 10,
        borderRadius: '50%',
        background: COLORS[presence],
        display: 'inline-block',
        flexShrink: 0,
        boxShadow:
          presence === 'online'
            ? '0 0 0 2px rgba(5,150,105,0.22)'
            : presence === 'offline'
              ? '0 0 0 1px rgba(148,163,184,0.35)'
              : undefined,
        animation: pulse && presence === 'online' ? 'dx-pulse 2.4s ease infinite' : undefined,
      }}
    />
  );
}
