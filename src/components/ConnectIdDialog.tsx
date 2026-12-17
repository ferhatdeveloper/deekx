import { useState } from 'react';

export function ConnectIdDialog({
  title,
  initialId,
  initialPassword,
  onCancel,
  onConnect,
}: {
  title: string;
  initialId?: string;
  initialPassword?: string;
  onCancel: () => void;
  onConnect: (id: string, password: string) => void;
}) {
  const [id, setId] = useState(initialId || '');
  const [password, setPassword] = useState(initialPassword || '');

  const can = id.trim().length > 0;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 55,
        display: 'grid',
        placeItems: 'center',
        background: 'rgba(15, 27, 45, 0.4)',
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
        }}
      >
        <h2 style={{ margin: '0 0 6px', fontSize: 17 }}>{title}</h2>
        <p style={{ margin: '0 0 14px', fontSize: 12, color: 'var(--dx-ink-muted)' }}>
          Self-host RustDesk ID sunucusu kullanılır (crossdesk.cn bulut ID’si değil).
        </p>
        <label style={{ display: 'block', fontSize: 12, marginBottom: 6, color: 'var(--dx-ink-muted)' }}>
          Remote ID
        </label>
        <input
          value={id}
          onChange={(e) => setId(e.target.value.replace(/\s+/g, ''))}
          autoFocus
          style={{
            width: '100%',
            height: 40,
            borderRadius: 10,
            border: '1px solid var(--dx-border)',
            padding: '0 12px',
            marginBottom: 12,
            fontFamily: 'ui-monospace, monospace',
          }}
        />
        <label style={{ display: 'block', fontSize: 12, marginBottom: 6, color: 'var(--dx-ink-muted)' }}>
          Parola (opsiyonel / sürekli erişim)
        </label>
        <input
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          style={{
            width: '100%',
            height: 40,
            borderRadius: 10,
            border: '1px solid var(--dx-border)',
            padding: '0 12px',
            marginBottom: 16,
            fontFamily: 'ui-monospace, monospace',
            letterSpacing: password ? 2 : 0,
          }}
        />
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            onClick={onCancel}
            style={{
              flex: 1,
              height: 42,
              borderRadius: 11,
              border: '1px solid var(--dx-border)',
              fontWeight: 600,
            }}
          >
            İptal
          </button>
          <button
            type="button"
            disabled={!can}
            onClick={() => onConnect(id.trim(), password)}
            style={{
              flex: 1,
              height: 42,
              borderRadius: 11,
              background: can ? 'var(--dx-accent)' : 'var(--dx-ink-faint)',
              color: '#fff',
              fontWeight: 700,
            }}
          >
            Bağlan
          </button>
        </div>
      </div>
    </div>
  );
}
