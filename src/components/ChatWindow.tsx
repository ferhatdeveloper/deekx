import { useEffect, useRef, useState } from 'react';
import type { ChatMessage, Contact, OfferKind } from '../data/types';
import { Avatar } from './Avatar';
import { StatusDot } from './StatusDot';

const OFFER_LABELS: Record<OfferKind, string> = {
  support: 'Destek Teklifi Gönder',
  view: 'İzleme Teklifi Gönder',
  unattended: 'Sürekli Erişim Parolası',
};

export function ChatWindow({
  contact,
  messages,
  onClose,
  onSend,
  onOffer,
  onConnectUnattended,
}: {
  contact: Contact;
  messages: ChatMessage[];
  onClose: () => void;
  onSend: (text: string) => void;
  onOffer: (kind: OfferKind) => void;
  onConnectUnattended: () => void;
}) {
  const [text, setText] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const submit = () => {
    const t = text.trim();
    if (!t) return;
    onSend(t);
    setText('');
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 40,
        display: 'grid',
        placeItems: 'center',
        background: 'rgba(15, 27, 45, 0.28)',
        backdropFilter: 'blur(6px)',
        animation: 'dx-fade-up 0.2s ease',
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label={`${contact.name} yazışma`}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(420px, 100%)',
          height: 'min(560px, 90vh)',
          background: 'var(--dx-surface)',
          borderRadius: 18,
          boxShadow: 'var(--dx-shadow)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          border: '1px solid var(--dx-border)',
          animation: 'dx-slide-in 0.22s ease',
        }}
      >
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '12px 14px',
            borderBottom: '1px solid var(--dx-border)',
            background: 'linear-gradient(180deg, #fff, var(--dx-surface-2))',
          }}
        >
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                background: 'var(--dx-accent)',
                color: '#fff',
                fontWeight: 700,
                fontSize: 16,
              }}
              title="Teklif menüsü"
            >
              ⋮
            </button>
            {menuOpen && (
              <div
                style={{
                  position: 'absolute',
                  top: 42,
                  left: 0,
                  minWidth: 220,
                  background: '#fff',
                  borderRadius: 12,
                  boxShadow: 'var(--dx-shadow)',
                  border: '1px solid var(--dx-border)',
                  padding: 6,
                  zIndex: 5,
                  animation: 'dx-fade-up 0.15s ease',
                }}
              >
                {(Object.keys(OFFER_LABELS) as OfferKind[]).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      if (kind === 'unattended') onConnectUnattended();
                      else onOffer(kind);
                    }}
                    style={{
                      display: 'block',
                      width: '100%',
                      textAlign: 'left',
                      padding: '10px 12px',
                      borderRadius: 8,
                      fontSize: 13,
                      fontWeight: 500,
                      color: 'var(--dx-ink)',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'var(--dx-accent-soft)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent';
                    }}
                  >
                    {OFFER_LABELS[kind]}
                  </button>
                ))}
              </div>
            )}
          </div>
          <Avatar name={contact.name} size={32} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 15 }}>{contact.name}</div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 11,
                color: 'var(--dx-ink-muted)',
              }}
            >
              <StatusDot presence={contact.presence} />
              {contact.presence}
              {contact.rustdeskId ? ` · ID ${contact.rustdeskId}` : ''}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              width: 32,
              height: 32,
              borderRadius: 8,
              color: 'var(--dx-ink-muted)',
              fontSize: 18,
            }}
          >
            ×
          </button>
        </header>

        <div
          style={{
            flex: 1,
            overflow: 'auto',
            padding: 14,
            background:
              'linear-gradient(180deg, rgba(13,148,136,0.04), transparent 120px), var(--dx-bg)',
          }}
        >
          {messages.map((m) => (
            <div
              key={m.id}
              style={{
                display: 'flex',
                justifyContent: m.from === 'me' ? 'flex-end' : 'flex-start',
                marginBottom: 10,
              }}
            >
              <div
                style={{
                  maxWidth: '80%',
                  padding: '9px 12px',
                  borderRadius: m.from === 'me' ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
                  background:
                    m.kind === 'offer'
                      ? 'var(--dx-accent-soft)'
                      : m.from === 'me'
                        ? 'var(--dx-accent)'
                        : 'var(--dx-surface)',
                  color:
                    m.from === 'me' && m.kind !== 'offer' ? '#fff' : 'var(--dx-ink)',
                  fontSize: 13,
                  lineHeight: 1.4,
                  border: m.from === 'them' || m.kind === 'offer' ? '1px solid var(--dx-border)' : 'none',
                  boxShadow: '0 2px 8px rgba(15,27,45,0.04)',
                }}
              >
                {m.text}
                <div
                  style={{
                    marginTop: 4,
                    fontSize: 10,
                    opacity: 0.65,
                    textAlign: 'right',
                  }}
                >
                  {m.at}
                </div>
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </div>

        <footer
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '10px 12px',
            borderTop: '1px solid var(--dx-border)',
            background: 'var(--dx-surface)',
          }}
        >
          <StatusDot presence={contact.presence} />
          <span style={{ fontSize: 11, color: 'var(--dx-ink-muted)', marginRight: 4 }}>
            [{contact.presence === 'online' ? 'Online' : contact.presence}]
          </span>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit();
            }}
            placeholder="Mesaj yaz…"
            style={{
              flex: 1,
              height: 38,
              borderRadius: 10,
              border: '1px solid var(--dx-border)',
              padding: '0 12px',
              background: 'var(--dx-bg)',
              outline: 'none',
            }}
          />
          <button
            type="button"
            onClick={submit}
            title="Gönder"
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              background: 'var(--dx-accent)',
              color: '#fff',
              fontSize: 16,
            }}
          >
            ✈
          </button>
        </footer>
      </div>
    </div>
  );
}
