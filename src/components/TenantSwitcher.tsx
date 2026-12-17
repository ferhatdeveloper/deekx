import { useState } from 'react';
import { FormDialog } from './FormDialog';
import { useTenant } from '../saas/TenantContext';
import {
  createTenantId,
  slugify,
} from '../saas/tenantStore';
import type { Tenant } from '../saas/types';

const PRESET_COLORS = ['#0d9488', '#2563eb', '#7c3aed', '#dc2626', '#ea580c', '#0891b2'];

export function TenantSwitcher({
  variant = 'header',
}: {
  variant?: 'header' | 'footer';
}) {
  const { tenant, tenants, switchTenant, upsert, fromCrm } = useTenant();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const isFooter = variant === 'footer';

  if (!fromCrm && tenants.length === 0) {
    return null;
  }

  return (
    <>
      <div style={{ position: 'relative' }}>
        <button
          type="button"
          title="Kiracı değiştir"
          onClick={() => setOpen((v) => !v)}          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            maxWidth: isFooter ? 160 : 140,
            fontSize: 11,
            fontWeight: 700,
            color: isFooter ? 'var(--dx-ink-muted)' : '#fff',
            background: isFooter ? 'var(--dx-surface-2)' : 'rgba(255,255,255,0.15)',
            padding: '4px 10px',
            borderRadius: 999,
            border: isFooter
              ? '1px solid var(--dx-border)'
              : '1px solid rgba(255,255,255,0.2)',
          }}
        >
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: 4,
              background: tenant?.primaryColor || '#fff',
              flexShrink: 0,
            }}
          />
          <span
            style={{
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {tenant?.name || 'Kiracı'}
          </span>
          <span style={{ opacity: 0.7, fontSize: 9 }}>▾</span>
        </button>

        {open && (
          <>
            <div
              style={{ position: 'fixed', inset: 0, zIndex: 40 }}
              onClick={() => setOpen(false)}
            />
            <div
              style={{
                position: 'absolute',
                ...(isFooter
                  ? { bottom: 'calc(100% + 6px)', left: 0 }
                  : { top: 'calc(100% + 6px)', right: 0 }),
                zIndex: 50,
                minWidth: 200,
                background: 'var(--dx-surface)',
                borderRadius: 12,
                border: '1px solid var(--dx-border)',
                boxShadow: 'var(--dx-shadow)',
                padding: 6,
                color: 'var(--dx-ink)',
              }}
            >
              {tenants.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    switchTenant(t.id);
                    setOpen(false);
                    // Reload tenant-scoped groups/requests without full remount edge cases
                    window.location.reload();
                  }}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 10px',
                    borderRadius: 8,
                    fontSize: 12,
                    fontWeight: t.id === tenant?.id ? 800 : 600,
                    textAlign: 'left',
                    background:
                      t.id === tenant?.id ? 'var(--dx-accent-soft)' : 'transparent',
                    color:
                      t.id === tenant?.id ? 'var(--dx-accent-strong)' : 'var(--dx-ink)',
                  }}
                >
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 5,
                      background: t.primaryColor || 'var(--dx-accent)',
                      flexShrink: 0,
                    }}
                  />
                  <span style={{ flex: 1 }}>{t.name}</span>
                  <span style={{ fontSize: 10, color: 'var(--dx-ink-faint)' }}>
                    {t.slug}
                  </span>
                </button>
              ))}
              {!fromCrm && (
                <>
                  <div
                    style={{
                      height: 1,
                      background: 'var(--dx-border)',
                      margin: '4px 0',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      setCreating(true);
                    }}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 8,
                      fontSize: 12,
                      fontWeight: 700,
                      color: 'var(--dx-accent)',
                      textAlign: 'left',
                    }}
                  >
                    + Yeni kiracı
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>

      {creating && (
        <FormDialog
          title="Yeni kiracı"
          confirmLabel="Oluştur"
          fields={[
            { key: 'name', label: 'Firma adı', required: true, placeholder: 'örn. Contoso' },
            {
              key: 'slug',
              label: 'Slug (opsiyonel)',
              placeholder: 'otomatik üretilir',
            },
            {
              key: 'primaryColor',
              label: 'Ana renk',
              type: 'select',
              options: PRESET_COLORS.map((c) => ({ value: c, label: c })),
            },
          ]}
          initial={{ primaryColor: PRESET_COLORS[2] }}
          onCancel={() => setCreating(false)}
          onSubmit={(values) => {
            const name = values.name.trim();
            const slug = (values.slug.trim() || slugify(name)).toLowerCase();
            const color = values.primaryColor || PRESET_COLORS[0];
            const next: Tenant = {
              id: createTenantId(),
              slug,
              name,
              primaryColor: color,
              accentColor: color,
              features: {
                recording: true,
                unattended: true,
                branding: true,
                multiAgent: false,
              },
              plan: 'free',
            };
            upsert(next);
            switchTenant(next.id);
            setCreating(false);
            window.location.reload();
          }}
        />
      )}
    </>
  );
}
