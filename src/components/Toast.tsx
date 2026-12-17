import { useEffect } from 'react';

export function Toast({
  message,
  onDone,
}: {
  message: string | null;
  onDone: () => void;
}) {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onDone, 2800);
    return () => clearTimeout(t);
  }, [message, onDone]);

  if (!message) return null;

  return (
    <div
      role="status"
      style={{
        position: 'fixed',
        bottom: 20,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 100,
        padding: '10px 16px',
        borderRadius: 999,
        background: 'var(--dx-ink)',
        color: '#fff',
        fontSize: 13,
        fontWeight: 500,
        boxShadow: 'var(--dx-shadow)',
        animation: 'dx-fade-up 0.25s ease',
        maxWidth: '90vw',
      }}
    >
      {message}
    </div>
  );
}
