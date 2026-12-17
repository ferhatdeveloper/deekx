import type { Contact, ContactGroup } from '../data/types';
import { Avatar } from './Avatar';
import { StatusDot } from './StatusDot';

function groupCounts(g: ContactGroup) {
  const total = g.contacts.length;
  const online = g.contacts.filter((c) => c.presence !== 'offline').length;
  return { total, online };
}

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
      style={{ flex: 1, overflow: 'auto', padding: '4px 0 16px' }}
      onContextMenu={(e) => {
        if ((e.target as HTMLElement).closest('[data-row], [data-group]')) return;
        e.preventDefault();
        onListContext(e.clientX, e.clientY);
      }}
    >
      {groups.map((g) => {
        const { total, online } = groupCounts(g);
        return (
          <section key={g.id} style={{ marginBottom: 4 }}>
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
                gap: 8,
                padding: '10px 14px',
                background: 'var(--dx-surface-2)',
                borderTop: '1px solid var(--dx-border)',
                borderBottom: '1px solid var(--dx-border)',
                color: 'var(--dx-ink)',
                textAlign: 'left',
                transition: 'background 0.15s ease',
              }}
            >
              <span
                style={{
                  fontSize: 11,
                  color: 'var(--dx-accent)',
                  transform: g.expanded ? 'rotate(90deg)' : 'none',
                  transition: 'transform 0.18s ease',
                  display: 'inline-block',
                }}
              >
                ▶
              </span>
              <span style={{ flex: 1, fontWeight: 600, fontSize: 13 }}>
                {g.name}{' '}
                <span style={{ color: 'var(--dx-ink-muted)', fontWeight: 500 }}>
                  ({total}) ({online})
                </span>
              </span>
              {g.kind === 'org' && (
                <span style={{ fontSize: 14, opacity: 0.55 }} title="Organizasyon">
                  ✈
                </span>
              )}
              <span
                role="presentation"
                onClick={(e) => {
                  e.stopPropagation();
                  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                  onGroupContext(g, r.left, r.bottom + 4);
                }}
                style={{ color: 'var(--dx-ink-muted)', fontSize: 14, padding: '0 2px' }}
              >
                ⋮
              </span>
            </button>

            {g.expanded && (
              <ul
                style={{
                  listStyle: 'none',
                  margin: 0,
                  padding: 0,
                  animation: 'dx-fade-up 0.2s ease',
                }}
              >
                {g.contacts.length === 0 && (
                  <li
                    style={{
                      padding: '14px 16px',
                      fontSize: 12,
                      color: 'var(--dx-ink-faint)',
                    }}
                  >
                    Bu grupta kimse yok — sağ tık ile kullanıcı ekleyin
                  </li>
                )}
                {g.contacts.map((c) => (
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
                        gap: 10,
                        padding: '9px 14px',
                        borderBottom: '1px solid var(--dx-border)',
                        cursor: 'pointer',
                        background: 'var(--dx-surface)',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = 'var(--dx-accent-soft)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = 'var(--dx-surface)';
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
                          color: c.favorite ? 'var(--dx-star)' : 'var(--dx-ink-faint)',
                          fontSize: 14,
                          padding: 0,
                          lineHeight: 1,
                        }}
                      >
                        ★
                      </button>
                      <Avatar name={c.name} size={26} />
                      <StatusDot presence={c.presence} pulse={c.presence === 'online'} />
                      <span
                        style={{
                          flex: 1,
                          fontSize: 13.5,
                          fontWeight: c.presence === 'offline' ? 500 : 600,
                          color:
                            c.presence === 'offline'
                              ? 'var(--dx-ink-faint)'
                              : 'var(--dx-ink)',
                          textDecoration: c.underlined ? 'underline' : 'none',
                          textUnderlineOffset: 3,
                        }}
                      >
                        {c.name}
                      </span>
                      {!!c.unread && (
                        <span
                          style={{
                            minWidth: 18,
                            height: 18,
                            borderRadius: 9,
                            background: 'var(--dx-accent)',
                            color: '#fff',
                            fontSize: 11,
                            fontWeight: 700,
                            display: 'grid',
                            placeItems: 'center',
                            padding: '0 5px',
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
                          onContactContext(c, g.id, r.left, r.bottom + 4);
                        }}
                        style={{
                          color: 'var(--dx-ink-muted)',
                          fontSize: 16,
                          padding: '0 2px',
                          letterSpacing: 1,
                        }}
                      >
                        ⋮
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
