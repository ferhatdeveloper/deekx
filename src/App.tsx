import { useCallback, useMemo, useState } from 'react';
import { ContactList } from './components/ContactList';
import { ChatWindow } from './components/ChatWindow';
import { OfferAcceptModal } from './components/OfferAcceptModal';
import { ConnectIdDialog } from './components/ConnectIdDialog';
import { Toast } from './components/Toast';
import { StatusDot } from './components/StatusDot';
import { SEED_GROUPS, SELF_USER } from './data/seed';
import type { ChatMessage, Contact, ContactGroup, OfferKind } from './data/types';
import { APP_NAME, APP_VERSION, ONLINE_LIMIT, RUSTDESK_ID_SERVER } from './lib/config';
import { openRustDeskConnection } from './lib/rustdesk';

type Tab = 'list' | 'messages';

function nowLabel() {
  const d = new Date();
  return d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
}

function countOnline(groups: ContactGroup[]) {
  return groups.reduce(
    (n, g) => n + g.contacts.filter((c) => c.presence !== 'offline').length,
    0
  );
}

export default function App() {
  const [tab, setTab] = useState<Tab>('list');
  const [groups, setGroups] = useState<ContactGroup[]>(SEED_GROUPS);
  const [active, setActive] = useState<Contact | null>(null);
  const [chats, setChats] = useState<Record<string, ChatMessage[]>>({});
  const [pendingOffer, setPendingOffer] = useState<{
    contact: Contact;
    kind: OfferKind;
  } | null>(null);
  const [connectDlg, setConnectDlg] = useState<{
    contact: Contact;
    kind: OfferKind | 'direct';
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const clearToast = useCallback(() => setToast(null), []);

  const onlineCount = useMemo(() => countOnline(groups), [groups]);

  const unreadInbox = useMemo(() => {
    return groups.flatMap((g) =>
      g.contacts.filter((c) => (c.unread || 0) > 0 || (chats[c.id]?.length ?? 0) > 0)
    );
  }, [groups, chats]);

  const pushMsg = (contactId: string, msg: Omit<ChatMessage, 'id'>) => {
    setChats((prev) => ({
      ...prev,
      [contactId]: [
        ...(prev[contactId] || []),
        { ...msg, id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}` },
      ],
    }));
  };

  const toggleGroup = (id: string) => {
    setGroups((gs) =>
      gs.map((g) => (g.id === id ? { ...g, expanded: !g.expanded } : g))
    );
  };

  const toggleFavorite = (contactId: string) => {
    setGroups((gs) =>
      gs.map((g) => ({
        ...g,
        contacts: g.contacts.map((c) =>
          c.id === contactId ? { ...c, favorite: !c.favorite } : c
        ),
      }))
    );
  };

  const openContact = (c: Contact) => {
    setActive(c);
    setGroups((gs) =>
      gs.map((g) => ({
        ...g,
        contacts: g.contacts.map((x) =>
          x.id === c.id ? { ...x, unread: 0 } : x
        ),
      }))
    );
    if (!chats[c.id]?.length) {
      pushMsg(c.id, {
        from: 'them',
        text: `Merhaba — ${c.name} Deekx üzerinden çevrimiçi.`,
        at: nowLabel(),
        kind: 'system',
      });
    }
  };

  const sendOffer = (kind: OfferKind) => {
    if (!active) return;
    const label =
      kind === 'support'
        ? 'Destek teklifi gönderildi'
        : kind === 'view'
          ? 'İzleme teklifi gönderildi'
          : 'Sürekli erişim';
    pushMsg(active.id, {
      from: 'me',
      text: `${label}. (Bekleniyor…)`,
      at: nowLabel(),
      kind: 'offer',
    });
    setToast(`${label} — karşı taraf simülasyonu…`);
    // Demo: kısa süre sonra kabul ekranı (karşı taraf)
    window.setTimeout(() => {
      setPendingOffer({ contact: active, kind });
    }, 900);
  };

  const acceptOffer = async () => {
    if (!pendingOffer) return;
    const { contact, kind } = pendingOffer;
    setPendingOffer(null);
    pushMsg(contact.id, {
      from: 'them',
      text:
        kind === 'view'
          ? 'İzleme teklifini kabul etti.'
          : 'Destek teklifini kabul etti.',
      at: nowLabel(),
      kind: 'system',
    });
    setConnectDlg({ contact, kind });
  };

  const doConnect = async (id: string, password: string) => {
    setConnectDlg(null);
    const result = await openRustDeskConnection(id, password || undefined);
    if (result.ok) {
      setToast(`RustDesk açılıyor → ${id} @ ${RUSTDESK_ID_SERVER}`);
    } else {
      setToast(result.error || 'Bağlantı açılamadı');
    }
  };

  return (
    <div
      style={{
        height: '100%',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'stretch',
        padding: '12px 10px',
      }}
    >
      <div
        style={{
          width: 'min(380px, 100%)',
          height: '100%',
          maxHeight: 760,
          margin: '0 auto',
          background: 'var(--dx-surface)',
          borderRadius: 20,
          boxShadow: 'var(--dx-shadow)',
          border: '1px solid var(--dx-border)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          animation: 'dx-fade-up 0.35s ease',
        }}
      >
        <div
          style={{
            padding: '14px 16px 0',
            background:
              'linear-gradient(160deg, #0f766e 0%, #0d9488 45%, #134e4a 100%)',
            color: '#fff',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
              marginBottom: 12,
            }}
          >
            <div>
              <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: '-0.03em' }}>
                {APP_NAME}
              </div>
              <div style={{ fontSize: 11, opacity: 0.75 }}>v{APP_VERSION} · RustDesk</div>
            </div>
            <div
              style={{
                fontSize: 11,
                fontWeight: 600,
                background: 'rgba(255,255,255,0.15)',
                padding: '4px 10px',
                borderRadius: 999,
              }}
            >
              {onlineCount} / limit: {ONLINE_LIMIT}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 6 }}>
            {(
              [
                ['list', 'Listem'],
                ['messages', 'Mesajlar'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                style={{
                  flex: 1,
                  height: 36,
                  borderRadius: '12px 12px 0 0',
                  fontWeight: 700,
                  fontSize: 13,
                  background: tab === id ? 'var(--dx-surface)' : 'rgba(255,255,255,0.12)',
                  color: tab === id ? 'var(--dx-accent-strong)' : 'rgba(255,255,255,0.85)',
                  transition: 'background 0.18s ease, color 0.18s ease',
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '10px 14px',
            borderBottom: '1px solid var(--dx-border)',
            background: 'var(--dx-surface)',
          }}
        >
          <StatusDot presence={SELF_USER.presence} pulse />
          <span style={{ fontWeight: 700, fontSize: 14 }}>{SELF_USER.name}</span>
          <span style={{ color: 'var(--dx-ink-faint)', fontSize: 12 }}>· online</span>
          <div style={{ flex: 1 }} />
          <button
            type="button"
            title="Hızlı bağlan (ID)"
            onClick={() =>
              setConnectDlg({
                contact: {
                  id: 'manual',
                  name: 'Manuel',
                  presence: 'online',
                  rustdeskId: '',
                },
                kind: 'direct',
              })
            }
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--dx-accent)',
              padding: '6px 10px',
              borderRadius: 8,
              background: 'var(--dx-accent-soft)',
            }}
          >
            ID ile bağlan
          </button>
        </div>

        {tab === 'list' ? (
          <ContactList
            groups={groups}
            onToggleGroup={toggleGroup}
            onOpenContact={openContact}
            onToggleFavorite={toggleFavorite}
          />
        ) : (
          <div style={{ flex: 1, overflow: 'auto', padding: 12 }}>
            {unreadInbox.length === 0 && (
              <p style={{ color: 'var(--dx-ink-faint)', fontSize: 13, textAlign: 'center', marginTop: 40 }}>
                Henüz mesaj yok. Listem’den bir kişiye çift tıklayın.
              </p>
            )}
            {unreadInbox.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setTab('list');
                  openContact(c);
                }}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '12px 12px',
                  borderRadius: 12,
                  marginBottom: 8,
                  background: 'var(--dx-surface-2)',
                  textAlign: 'left',
                  border: '1px solid var(--dx-border)',
                }}
              >
                <StatusDot presence={c.presence} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{c.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--dx-ink-muted)' }}>
                    {(chats[c.id] || []).slice(-1)[0]?.text || 'Yazışma aç'}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}

        <footer
          style={{
            padding: '8px 14px',
            fontSize: 10,
            color: 'var(--dx-ink-faint)',
            borderTop: '1px solid var(--dx-border)',
            textAlign: 'center',
          }}
        >
          ID sunucu · {RUSTDESK_ID_SERVER} · CRM bağımsız
        </footer>
      </div>

      {active && (
        <ChatWindow
          contact={active}
          messages={chats[active.id] || []}
          onClose={() => setActive(null)}
          onSend={(text) =>
            pushMsg(active.id, { from: 'me', text, at: nowLabel() })
          }
          onOffer={sendOffer}
          onConnectUnattended={() => {
            setConnectDlg({ contact: active, kind: 'unattended' });
          }}
        />
      )}

      {pendingOffer && (
        <OfferAcceptModal
          contact={pendingOffer.contact}
          kind={pendingOffer.kind}
          onAccept={acceptOffer}
          onReject={() => {
            pushMsg(pendingOffer.contact.id, {
              from: 'them',
              text: 'Teklif reddedildi.',
              at: nowLabel(),
              kind: 'system',
            });
            setPendingOffer(null);
            setToast('Teklif reddedildi');
          }}
        />
      )}

      {connectDlg && (
        <ConnectIdDialog
          title={
            connectDlg.kind === 'unattended'
              ? 'Sürekli erişim ile bağlan'
              : connectDlg.kind === 'direct'
                ? 'RustDesk ID ile bağlan'
                : 'Teklif kabul — Remote ID'
          }
          initialId={connectDlg.contact.rustdeskId || ''}
          initialPassword={connectDlg.contact.unattendedPassword || ''}
          onCancel={() => setConnectDlg(null)}
          onConnect={doConnect}
        />
      )}

      <Toast message={toast} onDone={clearToast} />
    </div>
  );
}
