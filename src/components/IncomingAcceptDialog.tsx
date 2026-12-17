import type { IncomingConnectMsg } from '../lib/localSession';
import { publishIncoming } from '../lib/localSession';

export function IncomingAcceptDialog({
  request,
  onDone,
}: {
  request: IncomingConnectMsg;
  onDone: () => void;
}) {
  const respond = (accepted: boolean) => {
    publishIncoming({
      ...request,
      type: accepted ? 'accepted' : 'rejected',
    });
    onDone();
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 70,
        display: 'grid',
        placeItems: 'center',
        background: 'rgba(15, 27, 45, 0.45)',
        backdropFilter: 'blur(8px)',
        padding: 16,
      }}
    >
      <div
        style={{
          width: 'min(360px, 100%)',
          background: 'var(--dx-surface)',
          borderRadius: 18,
          padding: 22,
          boxShadow: 'var(--dx-shadow)',
          border: '1px solid var(--dx-border)',
          animation: 'dx-fade-up 0.2s ease',
        }}
      >
        <div
          style={{
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            color: 'var(--dx-accent)',
            marginBottom: 8,
          }}
        >
          Gelen bağlantı
        </div>
        <h2 style={{ margin: '0 0 8px', fontSize: 18 }}>
          {request.fromLabel || 'Yetkili'} bağlanmak istiyor
        </h2>
        <p style={{ margin: '0 0 18px', fontSize: 13, color: 'var(--dx-ink-muted)', lineHeight: 1.5 }}>
          Şifre girilmediği için onayınız gerekiyor (AnyDesk interactive access). Kabul
          ederseniz uzak oturum başlar.
        </p>
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            onClick={() => respond(false)}
            style={{
              flex: 1,
              height: 44,
              borderRadius: 12,
              border: '1px solid var(--dx-border)',
              fontWeight: 700,
              color: 'var(--dx-ink-muted)',
            }}
          >
            Reddet
          </button>
          <button
            type="button"
            onClick={() => respond(true)}
            style={{
              flex: 1,
              height: 44,
              borderRadius: 12,
              background: 'var(--dx-accent)',
              color: '#fff',
              fontWeight: 800,
            }}
          >
            Kabul Et
          </button>
        </div>
      </div>
    </div>
  );
}
