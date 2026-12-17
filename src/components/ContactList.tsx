import type { Contact, ContactGroup, Presence } from '../data/types';
import { StatusDot } from './StatusDot';

function groupCounts(g: ContactGroup) {
  const total = g.contacts.length;
  const online = g.contacts.filter((c) => c.presence === 'online').length;
  return { total, online };
}

function presenceLabel(p: Presence): string {
  if (p === 'online') return 'Online';
  if (p === 'away') return 'Away';
  return 'Offline';
}

function presenceColor(p: Presence): string {
  if (p === 'online') return '#059669';
  if (p === 'away') return '#d97706';
  return '#94a3b8';
}

/** Rol metni yerine ikon (admin/owner/agent/viewer). */
function RoleIcon({ rol }: { rol?: string }) {
  if (!rol) return null;
  const r = rol.toLowerCase();
  let title = rol;
  let glyph = '•';
  let color = '#64748b';
  if (r === 'owner') {
    title = 'Owner';
    glyph = '◆';
    color = '#0f766e';
  } else if (r === 'admin') {
    title = 'Admin';
    glyph = '★';
    color = '#b45309';
  } else if (r === 'agent') {
    title = 'Agent';
    glyph = '●';
    color = '#0369a1';
  } else if (r === 'viewer') {
    title = 'Viewer';
    glyph = '○';
    color = '#64748b';
  }
  return (
    <span
      title={title}
      aria-label={title}
      style={{
        flexShrink: 0,
        width: 16,
        height: 16,
        display: 'inline-grid',
        placeItems: 'center',
        fontSize: r === 'admin' || r === 'owner' ? 12 : 10,
        fontWeight: 800,
        color,
        lineHeight: 1,
      }}
    >
      {glyph}
    </span>
  );
}

/** Alpemix tarzı düz liste — kart/kutu yok. */
export function ContactList({
  groups,
  onToggleGroup,
  onOpenContact,
  onToggleFavorite,
  onContactContext,
  onGroupContext,
  onListContext,
}: {
  groups: ContactGroup[];
  onToggleGroup: (id: string) => void;
  onOpenContact: (c: Contact) => void;
  onToggleFavorite: (contactId: string) => void;
  onContactContext: (c: Contact, groupId: string, x: number, y: number) => void;
  onGroupContext: (g: ContactGroup, x: number, y: number) => void;
  onListContext: (x: number, y: number) => void;
}) {
  return (
    <div
      style={{ flex: 1, overflow: 'auto', background: '#fff', minHeight: 0 }}
      onContextMenu={(e) => {
        if ((e.target as HTMLElement).closest('[data-row], [data-group]')) return;
        e.preventDefault();
        onListContext(e.clientX, e.clientY);
      }}
    >
      {groups.length === 0 && (
        <p
          style={{
            margin: '36px 16px',
            textAlign: 'center',
            fontSize: 12,
            color: '#94a3b8',
            lineHeight: 1.45,
          }}
        >
          Liste boş. + veya Grup ile ekleyin · sağ tık
        </p>
      )}
      {groups.map((g) => {
        const { total, online } = groupCounts(g);
        return (
          <section key={g.id}>
            <button
              type="button"
              data-group
              onClick={() => onToggleGroup(g.id)}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onGroupContext(g, e.clientX, e.clientY);
              }}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 8px',
                background: '#e8f5f3',
                color: '#0f766e',
                textAlign: 'left',
                borderTop: '1px solid #d5ebe7',
                borderBottom: '1px solid #d5ebe7',
              }}
            >
              <span
                style={{
                  fontSize: 10,
                  transform: g.expanded ? 'rotate(90deg)' : 'none',
                  display: 'inline-block',
                  transition: 'transform 0.12s ease',
                }}
              >
                ▶
              </span>
              <span style={{ flex: 1, fontWeight: 700, fontSize: 12 }}>
                {g.name}{' '}
                <span style={{ fontWeight: 500, opacity: 0.75 }}>
                  ({online}/{total} online)
                </span>
              </span>
              <span
                role="presentation"
                onClick={(e) => {
                  e.stopPropagation();
                  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                  onGroupContext(g, r.left, r.bottom + 2);
                }}
                style={{ fontSize: 14, opacity: 0.55, padding: '0 2px' }}
              >
                ⋮
              </span>
            </button>

            {g.expanded && (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {g.contacts.length === 0 && (
                  <li
                    style={{
                      padding: '10px 12px',
                      fontSize: 11,
                      color: '#94a3b8',
                    }}
                  >
                    Bu grupta kimse yok
                  </li>
                )}
                {g.contacts.map((c) => {
                  const online = c.presence === 'online';
                  const away = c.presence === 'away';
                  return (
                    <li key={c.id}>
                      <div
                        data-row
                        role="button"
                        tabIndex={0}
                        onDoubleClick={() => onOpenContact(c)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onContactContext(c, g.id, e.clientX, e.clientY);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') onOpenContact(c);
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '6px 8px',
                          borderBottom: '1px solid #f1f5f9',
                          cursor: 'pointer',
                          background: online ? '#f0fdfa' : '#fff',
                          opacity: c.presence === 'offline' ? 0.78 : 1,
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = online ? '#ccfbf1' : '#f8fafc';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = online ? '#f0fdfa' : '#fff';
                        }}
                      >
                        <button
                          type="button"
                          title="Favori"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleFavorite(c.id);
                          }}
                          style={{
                            color: c.favorite ? '#f59e0b' : '#cbd5e1',
                            fontSize: 12,
                            padding: 0,
                            lineHeight: 1,
                            width: 14,
                          }}
                        >
                          ★
                        </button>
                        <StatusDot presence={c.presence} pulse={online} />
                        <span
                          style={{
                            flex: 1,
                            fontSize: 13,
                            fontWeight: online || away ? 650 : 500,
                            color: c.presence === 'offline' ? '#94a3b8' : '#0f1b2d',
                            textDecoration: c.underlined ? 'underline' : 'none',
                            textUnderlineOffset: 2,
                            minWidth: 0,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {c.name}
                        </span>
                        <RoleIcon rol={c.rol} />
                        <span
                          title={presenceLabel(c.presence)}
                          style={{
                            flexShrink: 0,
                            fontSize: 10,
                            fontWeight: 800,
                            letterSpacing: '0.02em',
                            color: presenceColor(c.presence),
                            minWidth: 44,
                            textAlign: 'right',
                          }}
                        >
                          {presenceLabel(c.presence)}
                        </span>
                        {!!c.unread && (
                          <span
                            style={{
                              minWidth: 16,
                              height: 16,
                              borderRadius: 8,
                              background: '#0d9488',
                              color: '#fff',
                              fontSize: 10,
                              fontWeight: 700,
                              display: 'grid',
                              placeItems: 'center',
                              padding: '0 4px',
                            }}
                          >
                            {c.unread}
                          </span>
                        )}
                        <button
                          type="button"
                          title="Menü"
                          onClick={(e) => {
                            e.stopPropagation();
                            const r = e.currentTarget.getBoundingClientRect();
                            onContactContext(c, g.id, r.left, r.bottom + 2);
                          }}
                          style={{
                            color: '#94a3b8',
                            fontSize: 14,
                            padding: '0 2px',
                          }}
                        >
                          ⋮
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
