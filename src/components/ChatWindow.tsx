import { useEffect, useRef, useState } from 'react';
import type { ChatMessage, Contact, OfferKind } from '../data/types';
import type { SessionMode } from '../lib/rustdesk';
import { Avatar } from './Avatar';
import { StatusDot } from './StatusDot';

const OFFER_LABELS: Record<OfferKind, string> = {
  support: 'Destek Teklifi Gönder',
  view: 'İzleme Teklifi Gönder',
  unattended: 'Sürekli Erişim Parolası',
  file: 'Dosya transferi…',
  terminal: 'Terminal…',
  portForward: 'Port forward…',
  camera: 'Kamera…',
  rdp: 'RDP…',
};

const DIRECT_SESSION: Partial<Record<OfferKind, SessionMode>> = {
  file: 'file',
  terminal: 'terminal',
  portForward: 'portForward',
  camera: 'camera',
  rdp: 'rdp',
};

export function ChatWindow({
  contact,
  messages,
  onClose,
  onSend,
  onOffer,
  onConnectUnattended,
  onSessionConnect,
}: {
  contact: Contact;
  messages: ChatMessage[];
  onClose: () => void;
  onSend: (text: string) => void;
  onOffer: (kind: OfferKind) => void;
  onConnectUnattended: () => void;
  onSessionConnect?: (mode: SessionMode) => void;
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
                      if (kind === 'unattended') {
                        onConnectUnattended();
                        return;
                      }
                      const session = DIRECT_SESSION[kind];
                      if (session && onSessionConnect) {
                        onSessionConnect(session);
                        return;
                      }
                      onOffer(kind);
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
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            background: 'var(--dx-bg)',
          }}
        >
          {messages.map((m) => (
            <div
              key={m.id}
              style={{
                alignSelf: m.from === 'me' ? 'flex-end' : 'flex-start',
                maxWidth: '82%',
                padding: '8px 12px',
                borderRadius: 12,
                background:
                  m.kind === 'system'
                    ? 'transparent'
                    : m.from === 'me'
                      ? 'var(--dx-accent)'
                      : 'var(--dx-surface)',
                color:
                  m.kind === 'system'
                    ? 'var(--dx-ink-muted)'
                    : m.from === 'me'
                      ? '#fff'
                      : 'var(--dx-ink)',
                fontSize: m.kind === 'system' ? 12 : 13,
                border:
                  m.from === 'them' && m.kind !== 'system'
                    ? '1px solid var(--dx-border)'
                    : 'none',
              }}
            >
              {m.text}
              <div
                style={{
                  fontSize: 10,
                  opacity: 0.7,
                  marginTop: 4,
                  textAlign: m.from === 'me' ? 'right' : 'left',
                }}
              >
                {m.at}
              </div>
            </div>
          ))}
          <div ref={endRef} />
        </div>

        <div
          style={{
            display: 'flex',
            gap: 8,
            padding: 12,
            borderTop: '1px solid var(--dx-border)',
          }}
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit();
            }}
            placeholder="Mesaj yaz…"
            style={{
              flex: 1,
              height: 40,
              borderRadius: 10,
              border: '1px solid var(--dx-border)',
              padding: '0 12px',
            }}
          />
          <button
            type="button"
            onClick={submit}
            style={{
              height: 40,
              padding: '0 16px',
              borderRadius: 10,
              background: 'var(--dx-accent)',
              color: '#fff',
              fontWeight: 700,
            }}
          >
            Gönder
          </button>
        </div>
      </div>
    </div>
  );
}
