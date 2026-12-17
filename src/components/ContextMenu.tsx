import { useEffect, useRef } from 'react';

export type MenuItem =
  | { type: 'item'; label: string; danger?: boolean; disabled?: boolean; onClick: () => void }
  | { type: 'sep' }
  | { type: 'label'; label: string };

export function ContextMenu({
  x,
  y,
  items,
  onClose,
}: {
  x: number;
  y: number;
  items: MenuItem[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const openedAt = useRef(Date.now());

  useEffect(() => {
    openedAt.current = Date.now();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    // click (mousedown değil): menü öğesine basılmadan kapanmayı önler
    const onDocClick = (e: MouseEvent) => {
      if (Date.now() - openedAt.current < 180) return;
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('click', onDocClick, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('click', onDocClick, true);
    };
  }, [onClose]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    let left = x;
    let top = y;
    if (left + rect.width > window.innerWidth - 8) left = window.innerWidth - rect.width - 8;
    if (top + rect.height > window.innerHeight - 8) top = window.innerHeight - rect.height - 8;
    el.style.left = `${Math.max(8, left)}px`;
    el.style.top = `${Math.max(8, top)}px`;
  }, [x, y, items]);

  return (
    <div
      ref={ref}
      role="menu"
      onMouseDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        position: 'fixed',
        left: x,
        top: y,
        zIndex: 80,
        minWidth: 200,
        maxWidth: 280,
        background: '#fff',
        borderRadius: 12,
        boxShadow: '0 16px 48px rgba(15,27,45,0.18)',
        border: '1px solid var(--dx-border)',
        padding: 6,
        animation: 'dx-fade-up 0.12s ease',
      }}
    >
      {items.map((it, i) => {
        if (it.type === 'sep') {
          return (
            <div
              key={`s-${i}`}
              style={{ height: 1, background: 'var(--dx-border)', margin: '5px 4px' }}
            />
          );
        }
        if (it.type === 'label') {
          return (
            <div
              key={`l-${i}`}
              style={{
                padding: '6px 10px 4px',
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                color: 'var(--dx-ink-faint)',
              }}
            >
              {it.label}
            </div>
          );
        }
        return (
          <button
            key={`i-${i}`}
            type="button"
            role="menuitem"
            disabled={it.disabled}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (it.disabled) return;
              const action = it.onClick;
              onClose();
              // Menü kapandıktan sonra çalıştır (Tauri focus / confirm çakışmasın)
              window.setTimeout(() => action(), 0);
            }}
            style={{
              display: 'block',
              width: '100%',
              textAlign: 'left',
              padding: '9px 12px',
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 500,
              color: it.danger ? 'var(--dx-danger)' : 'var(--dx-ink)',
              opacity: it.disabled ? 0.4 : 1,
              cursor: it.disabled ? 'not-allowed' : 'pointer',
            }}
            onMouseEnter={(e) => {
              if (!it.disabled)
                e.currentTarget.style.background = it.danger
                  ? 'rgba(220,38,38,0.08)'
                  : 'var(--dx-accent-soft)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'transparent';
            }}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}
