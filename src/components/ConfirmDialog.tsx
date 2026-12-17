import type { CSSProperties } from 'react';

export function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Sil',
  cancelLabel = 'İptal',
  danger = true,
  onConfirm,
  onCancel,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div style={overlay} onClick={onCancel}>
      <div
        role="dialog"
        aria-label={title}
        style={card}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 800 }}>{title}</h2>
        <p style={{ margin: '0 0 18px', fontSize: 13, color: 'var(--dx-ink-muted)', lineHeight: 1.45 }}>
          {message}
        </p>
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" onClick={onCancel} style={btnGhost}>
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            style={{
              ...btnPrimary,
              background: danger ? '#dc2626' : 'var(--dx-accent)',
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

const overlay: CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 90,
  display: 'grid',
  placeItems: 'center',
  background: 'rgba(15, 27, 45, 0.45)',
  backdropFilter: 'blur(6px)',
  padding: 16,
};

const card: CSSProperties = {
  width: 'min(360px, 100%)',
  background: 'var(--dx-surface)',
  borderRadius: 16,
  padding: 20,
  border: '1px solid var(--dx-border)',
  boxShadow: 'var(--dx-shadow)',
};

const btnGhost: CSSProperties = {
  flex: 1,
  height: 42,
  borderRadius: 11,
  border: '1px solid var(--dx-border)',
  fontWeight: 700,
  background: 'var(--dx-bg)',
};

const btnPrimary: CSSProperties = {
  flex: 1,
  height: 42,
  borderRadius: 11,
  border: 'none',
  fontWeight: 800,
  color: '#fff',
};
