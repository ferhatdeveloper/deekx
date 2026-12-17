import type { Presence } from '../data/types';

const COLORS: Record<Presence, string> = {
  online: 'var(--dx-online)',
  away: 'var(--dx-away)',
  offline: 'var(--dx-offline)',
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
      title={presence}
      style={{
        width: 9,
        height: 9,
        borderRadius: '50%',
        background: COLORS[presence],
        display: 'inline-block',
        flexShrink: 0,
        animation: pulse && presence === 'online' ? 'dx-pulse 2.4s ease infinite' : undefined,
      }}
    />
  );
}
