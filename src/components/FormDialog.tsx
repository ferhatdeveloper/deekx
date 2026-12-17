import { useState } from 'react';

export type Field = {
  key: string;
  label: string;
  placeholder?: string;
  type?: 'text' | 'password' | 'select';
  options?: { value: string; label: string }[];
  required?: boolean;
};

export function FormDialog({
  title,
  fields,
  initial,
  confirmLabel = 'Kaydet',
  onCancel,
  onSubmit,
}: {
  title: string;
  fields: Field[];
  initial?: Record<string, string>;
  confirmLabel?: string;
  onCancel: () => void;
  onSubmit: (values: Record<string, string>) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(() => {
    const v: Record<string, string> = {};
    for (const f of fields) v[f.key] = initial?.[f.key] ?? '';
    return v;
  });

  const ok = fields.every((f) => !f.required || (values[f.key] || '').trim());

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        display: 'grid',
        placeItems: 'center',
        background: 'rgba(15, 27, 45, 0.4)',
        backdropFilter: 'blur(8px)',
        padding: 16,
      }}
      onClick={onCancel}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(380px, 100%)',
          background: 'var(--dx-surface)',
          borderRadius: 18,
          padding: 22,
          boxShadow: 'var(--dx-shadow)',
          border: '1px solid var(--dx-border)',
          animation: 'dx-fade-up 0.2s ease',
        }}
      >
        <h2 style={{ margin: '0 0 14px', fontSize: 17, fontWeight: 700 }}>{title}</h2>
        {fields.map((f) => (
          <div key={f.key} style={{ marginBottom: 12 }}>
            <label
              style={{
                display: 'block',
                fontSize: 12,
                marginBottom: 5,
                color: 'var(--dx-ink-muted)',
                fontWeight: 600,
              }}
            >
              {f.label}
              {f.required ? ' *' : ''}
            </label>
            {f.type === 'select' ? (
              <select
                value={values[f.key]}
                onChange={(e) => setValues((s) => ({ ...s, [f.key]: e.target.value }))}
                style={{
                  width: '100%',
                  height: 40,
                  borderRadius: 10,
                  border: '1px solid var(--dx-border)',
                  padding: '0 10px',
                  background: 'var(--dx-bg)',
                }}
              >
                {(f.options || []).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type={f.type || 'text'}
                value={values[f.key]}
                placeholder={f.placeholder}
                autoFocus={f === fields[0]}
                onChange={(e) => setValues((s) => ({ ...s, [f.key]: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && ok) onSubmit(values);
                }}
                style={{
                  width: '100%',
                  height: 40,
                  borderRadius: 10,
                  border: '1px solid var(--dx-border)',
                  padding: '0 12px',
                  background: 'var(--dx-bg)',
                }}
              />
            )}
          </div>
        ))}
        <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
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
            disabled={!ok}
            onClick={() => onSubmit(values)}
            style={{
              flex: 1,
              height: 42,
              borderRadius: 11,
              background: ok ? 'var(--dx-accent)' : 'var(--dx-ink-faint)',
              color: '#fff',
              fontWeight: 700,
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
