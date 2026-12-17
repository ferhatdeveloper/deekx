import type { ConnectionRequest } from '../data/requests';
import { Avatar } from './Avatar';

function timeLabel(iso: string) {
  try {
    return new Date(iso).toLocaleString('tr-TR', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function RequestsPanel({
  requests,
  onConnect,
  onClose,
  onOpenClientDemo,
}: {
  requests: ConnectionRequest[];
  onConnect: (req: ConnectionRequest) => void;
  onClose: (id: string) => void;
  onOpenClientDemo: () => void;
}) {
  const waiting = requests.filter((r) => r.status === 'waiting');
  const others = requests.filter((r) => r.status !== 'waiting');

  return (
    <div style={{ flex: 1, overflow: 'auto', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--dx-border)' }}>
        <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 4 }}>Bağlantı talep edenler</div>
        <p style={{ margin: 0, fontSize: 12, color: 'var(--dx-ink-muted)', lineHeight: 1.4 }}>
          Müşteri uygulamasından gelen talepler. Sürekli erişim parolası ile bağlanın.
        </p>
        <button
          type="button"
          onClick={onOpenClientDemo}
          style={{
            marginTop: 10,
            width: '100%',
            height: 36,
            borderRadius: 10,
            background: 'var(--dx-accent-soft)',
            color: 'var(--dx-accent-strong)',
            fontWeight: 700,
            fontSize: 12,
          }}
        >
          Müşteri talep ekranını aç (demo)
        </button>
      </div>

      <div style={{ padding: '8px 10px 16px', flex: 1 }}>
        {waiting.length === 0 && (
          <p style={{ textAlign: 'center', color: 'var(--dx-ink-faint)', fontSize: 13, marginTop: 36 }}>
            Bekleyen talep yok
          </p>
        )}

        {waiting.map((r) => (
          <RequestCard key={r.id} req={r} onConnect={() => onConnect(r)} onClose={() => onClose(r.id)} />
        ))}

        {others.length > 0 && (
          <>
            <div
              style={{
                margin: '16px 4px 8px',
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                color: 'var(--dx-ink-faint)',
              }}
            >
              Geçmiş
            </div>
            {others.map((r) => (
              <RequestCard
                key={r.id}
                req={r}
                muted
                onConnect={() => onConnect(r)}
                onClose={() => onClose(r.id)}
              />
            ))}
          </>
        )}
      </div>
    </div>
  );
}

function RequestCard({
  req,
  onConnect,
  onClose,
  muted,
}: {
  req: ConnectionRequest;
  onConnect: () => void;
  onClose: () => void;
  muted?: boolean;
}) {
  return (
    <div
      style={{
        border: '1px solid var(--dx-border)',
        borderRadius: 14,
        padding: 12,
        marginBottom: 8,
        background: muted ? 'var(--dx-surface-2)' : 'var(--dx-surface)',
        opacity: muted ? 0.75 : 1,
        animation: 'dx-fade-up 0.2s ease',
      }}
    >
      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
        <Avatar name={req.userName} size={36} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 14 }}>{req.userName}</div>
          <div style={{ fontSize: 12, color: 'var(--dx-ink-muted)' }}>{req.companyName}</div>
          <div style={{ fontSize: 11, color: 'var(--dx-ink-faint)', marginTop: 4 }}>
            ID {req.remoteId} · {timeLabel(req.createdAt)}
            {req.status !== 'waiting' ? ` · ${req.status}` : ''}
          </div>
          {req.note && (
            <div style={{ fontSize: 12, marginTop: 6, color: 'var(--dx-ink)' }}>{req.note}</div>
          )}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <button
          type="button"
          onClick={onConnect}
          style={{
            flex: 1,
            height: 36,
            borderRadius: 10,
            background: 'var(--dx-accent)',
            color: '#fff',
            fontWeight: 700,
            fontSize: 12,
          }}
        >
          Parola ile bağlan
        </button>
        <button
          type="button"
          onClick={onClose}
          style={{
            height: 36,
            padding: '0 12px',
            borderRadius: 10,
            border: '1px solid var(--dx-border)',
            fontWeight: 600,
            fontSize: 12,
            color: 'var(--dx-ink-muted)',
          }}
        >
          Kapat
        </button>
      </div>
    </div>
  );
}
