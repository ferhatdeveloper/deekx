import { useCallback, useEffect, useMemo, useState } from 'react';
import { ContactList } from './components/ContactList';
import { ChatWindow } from './components/ChatWindow';
import { OfferAcceptModal } from './components/OfferAcceptModal';
import { ConnectIdDialog } from './components/ConnectIdDialog';
import { ContextMenu, type MenuItem } from './components/ContextMenu';
import { FormDialog, type Field } from './components/FormDialog';
import { Toast } from './components/Toast';
import { StatusDot } from './components/StatusDot';
import { RequestsPanel } from './components/RequestsPanel';
import { ClientRequestPage } from './components/ClientRequestPage';
import { RecordingBar } from './components/RecordingBar';
import { TenantSwitcher } from './components/TenantSwitcher';
import { ConnectionScreen } from './components/ConnectionScreen';
import { IncomingAcceptDialog } from './components/IncomingAcceptDialog';
import { SELF_USER } from './data/seed';
import type { ChatMessage, Contact, ContactGroup, OfferKind, Presence } from './data/types';
import {
  createRequest,
  loadRequests,
  loadRequestsPreferCrm,
  saveRequests,
  updateRequestStatus,
  type ConnectionRequest,
} from './data/requests';
import { APP_NAME, APP_VERSION, ONLINE_LIMIT } from './lib/config';
import { openRustDeskConnection, type SessionMode } from './lib/rustdesk';
import {
  getAutoRecordPref,
  startSessionRecording,
  stopSessionRecording,
} from './lib/sessionRecorder';
import { isCrmLoggedIn } from './lib/crmApi';
import { startGuestSession, stopGuestSession } from './lib/guestSession';
import { GuestSessionBanner } from './components/GuestSessionBanner';
import { loadGroups, saveGroups, uid } from './lib/storage';
import type { IncomingConnectMsg } from './lib/localSession';
import {
  getOrCreateLocalId,
  getLocalPassword,
  subscribeIncoming,
} from './lib/localSession';
import { useTenant } from './saas/TenantContext';

type Tab = 'list' | 'messages' | 'requests';
type AppMode = 'tech' | 'client';

type Ctx =
  | { kind: 'contact'; contact: Contact; groupId: string; x: number; y: number }
  | { kind: 'group'; group: ContactGroup; x: number; y: number }
  | { kind: 'list'; x: number; y: number };

type FormMode =
  | { type: 'addUser'; groupId: string }
  | { type: 'editUser'; contact: Contact; groupId: string }
  | { type: 'addGroup' }
  | { type: 'renameGroup'; group: ContactGroup }
  | { type: 'moveUser'; contact: Contact; fromGroupId: string }
  | { type: 'setPassword'; contact: Contact; groupId: string };

function offerToSession(kind: OfferKind | 'direct'): SessionMode {
  switch (kind) {
    case 'view':
      return 'view';
    case 'file':
      return 'file';
    case 'terminal':
      return 'terminal';
    case 'portForward':
      return 'portForward';
    case 'camera':
      return 'camera';
    case 'rdp':
      return 'rdp';
    default:
      return 'control';
  }
}

function nowLabel() {
  return new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
}

function countOnline(groups: ContactGroup[]) {
  return groups.reduce(
    (n, g) => n + g.contacts.filter((c) => c.presence !== 'offline').length,
    0
  );
}

function initialMode(): AppMode {
  try {
    return new URLSearchParams(window.location.search).get('mode') === 'client'
      ? 'client'
      : 'tech';
  } catch {
    return 'tech';
  }
}

export default function App() {
  const { tenant } = useTenant();
  const [mode, setMode] = useState<AppMode>(() => initialMode());
  const [tab, setTab] = useState<Tab>('list');
  const [groups, setGroups] = useState<ContactGroup[]>(() => loadGroups());
  const [requests, setRequests] = useState<ConnectionRequest[]>(() => loadRequests());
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
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [form, setForm] = useState<FormMode | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [incoming, setIncoming] = useState<IncomingConnectMsg | null>(null);
  const [connectScreen, setConnectScreen] = useState(false);
  const clearToast = useCallback(() => setToast(null), []);
  const mySessionId = useMemo(() => getOrCreateLocalId(), []);

  useEffect(() => {
    saveGroups(groups);
  }, [groups]);

  useEffect(() => {
    saveRequests(requests);
  }, [requests]);

  // CRM logged-in → prefer remote request list; else tenant localStorage
  useEffect(() => {
    let cancelled = false;
    void loadRequestsPreferCrm().then((rows) => {
      if (!cancelled) setRequests(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [tenant?.id]);

  useEffect(() => {
    return subscribeIncoming((msg) => {
      if (msg.type === 'request' && msg.targetId === mySessionId) {
        setIncoming(msg);
      }
    });
  }, [mySessionId]);

  const waitingCount = useMemo(
    () => requests.filter((r) => r.status === 'waiting').length,
    [requests]
  );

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

  const updateGroups = (fn: (gs: ContactGroup[]) => ContactGroup[]) => {
    setGroups((gs) => fn(gs));
  };

  const toggleGroup = (id: string) => {
    updateGroups((gs) => gs.map((g) => (g.id === id ? { ...g, expanded: !g.expanded } : g)));
  };

  const toggleFavorite = (contactId: string) => {
    updateGroups((gs) =>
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
    updateGroups((gs) =>
      gs.map((g) => ({
        ...g,
        contacts: g.contacts.map((x) => (x.id === c.id ? { ...x, unread: 0 } : x)),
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

  const sendOffer = (kind: OfferKind, contact?: Contact) => {
    const target = contact || active;
    if (!target) return;
    if (!active || active.id !== target.id) setActive(target);
    const label =
      kind === 'support'
        ? 'Destek teklifi gönderildi'
        : kind === 'view'
          ? 'İzleme teklifi gönderildi'
          : 'Sürekli erişim';
    pushMsg(target.id, {
      from: 'me',
      text: `${label}. (Bekleniyor…)`,
      at: nowLabel(),
      kind: 'offer',
    });
    setToast(`${label} — karşı taraf…`);
    window.setTimeout(() => setPendingOffer({ contact: target, kind }), 900);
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

  const doConnect = async (
    id: string,
    password: string,
    mode: import('./lib/rustdesk').SessionMode = 'control'
  ) => {
    setConnectDlg(null);

    // Hedef bu cihaz + şifre girilmişse yerel parola ile doğrula
    const localPw = getLocalPassword();
    if (password && id === mySessionId && localPw && password !== localPw) {
      setToast('Parola hatalı');
      return;
    }

    const result = await openRustDeskConnection(id, password || undefined, mode);
    if (!result.ok) {
      setToast(result.error || 'Bağlantı açılamadı');
      return;
    }

    const guest = !isCrmLoggedIn();
    if (guest) {
      startGuestSession(() => {
        void stopSessionRecording();
        setToast('Loginsiz süre doldu (3 dk) — bağlantı sonlandı. Firma girişi ile sınırsız.');
        setConnectScreen(true);
      });
      setToast(`Bağlanılıyor → ${id} · loginsiz 3 dk`);
    } else {
      stopGuestSession(false);
      setToast(password ? `${mode} → ${id}` : `Bağlantı açılıyor (${mode}) → ${id}`);
    }

    if (getAutoRecordPref()) {
      window.setTimeout(async () => {
        const rec = await startSessionRecording(id);
        if (rec.ok) {
          setToast(guest ? 'Ekran kaydı · loginsiz 3 dk' : 'Ekran kaydı başladı');
        } else {
          setToast(rec.error || 'Ekran kaydı başlatılamadı');
        }
      }, 600);
    }
  };

  const deleteContact = (contactId: string, groupId: string) => {
    updateGroups((gs) =>
      gs.map((g) =>
        g.id === groupId
          ? { ...g, contacts: g.contacts.filter((c) => c.id !== contactId) }
          : g
      )
    );
    if (active?.id === contactId) setActive(null);
    setToast('Kullanıcı silindi');
  };

  const deleteGroup = (groupId: string) => {
    updateGroups((gs) => gs.filter((g) => g.id !== groupId));
    setToast('Grup silindi');
  };

  const setPresence = (contactId: string, presence: Presence) => {
    updateGroups((gs) =>
      gs.map((g) => ({
        ...g,
        contacts: g.contacts.map((c) =>
          c.id === contactId ? { ...c, presence } : c
        ),
      }))
    );
  };

  const menuItems = (): MenuItem[] => {
    if (!ctx) return [];

    if (ctx.kind === 'list') {
      return [
        { type: 'item', label: 'Kullanıcı ekle…', onClick: () => setForm({ type: 'addUser', groupId: groups[0]?.id || '' }) },
        { type: 'item', label: 'Grup oluştur…', onClick: () => setForm({ type: 'addGroup' }) },
        { type: 'sep' },
        {
          type: 'item',
          label: 'Tüm grupları aç',
          onClick: () => updateGroups((gs) => gs.map((g) => ({ ...g, expanded: true }))),
        },
        {
          type: 'item',
          label: 'Tüm grupları kapat',
          onClick: () => updateGroups((gs) => gs.map((g) => ({ ...g, expanded: false }))),
        },
        { type: 'sep' },
        {
          type: 'item',
          label: 'ID ile bağlan…',
          onClick: () =>
            setConnectDlg({
              contact: { id: 'manual', name: 'Manuel', presence: 'online' },
              kind: 'direct',
            }),
        },
      ];
    }

    if (ctx.kind === 'group') {
      const g = ctx.group;
      return [
        { type: 'label', label: g.name },
        {
          type: 'item',
          label: 'Bu gruba kullanıcı ekle…',
          onClick: () => setForm({ type: 'addUser', groupId: g.id }),
        },
        {
          type: 'item',
          label: 'Grubu yeniden adlandır…',
          onClick: () => setForm({ type: 'renameGroup', group: g }),
        },
        {
          type: 'item',
          label: g.expanded ? 'Grubu daralt' : 'Grubu genişlet',
          onClick: () => toggleGroup(g.id),
        },
        { type: 'sep' },
        {
          type: 'item',
          label: 'Yeni grup oluştur…',
          onClick: () => setForm({ type: 'addGroup' }),
        },
        { type: 'sep' },
        {
          type: 'item',
          label: 'Grubu sil',
          danger: true,
          disabled: g.contacts.length > 0,
          onClick: () => {
            if (g.contacts.length) {
              setToast('Önce gruptaki kullanıcıları silin veya taşıyın');
              return;
            }
            deleteGroup(g.id);
          },
        },
        {
          type: 'item',
          label: 'Grubu ve kullanıcıları sil',
          danger: true,
          onClick: () => {
            if (window.confirm(`“${g.name}” grubu ve ${g.contacts.length} kullanıcı silinsin mi?`)) {
              deleteGroup(g.id);
            }
          },
        },
      ];
    }

    const c = ctx.contact;
    const gid = ctx.groupId;
    return [
      { type: 'label', label: c.name },
      { type: 'item', label: 'Yazışma aç', onClick: () => openContact(c) },
      { type: 'item', label: 'Destek teklifi gönder', onClick: () => sendOffer('support', c) },
      { type: 'item', label: 'İzleme teklifi gönder', onClick: () => sendOffer('view', c) },
      {
        type: 'item',
        label: 'Bağlan (Uzak ID)…',
        onClick: () => setConnectDlg({ contact: c, kind: 'direct' }),
      },
      {
        type: 'item',
        label: 'Sürekli erişim parolası…',
        onClick: () => setForm({ type: 'setPassword', contact: c, groupId: gid }),
      },
      { type: 'sep' },
      {
        type: 'item',
        label: c.favorite ? 'Favoriden çıkar' : 'Favoriye ekle',
        onClick: () => toggleFavorite(c.id),
      },
      {
        type: 'item',
        label: 'Online yap',
        onClick: () => setPresence(c.id, 'online'),
      },
      {
        type: 'item',
        label: 'Meşgul / Away',
        onClick: () => setPresence(c.id, 'away'),
      },
      {
        type: 'item',
        label: 'Offline yap',
        onClick: () => setPresence(c.id, 'offline'),
      },
      { type: 'sep' },
      {
        type: 'item',
        label: 'Düzenle…',
        onClick: () => setForm({ type: 'editUser', contact: c, groupId: gid }),
      },
      {
        type: 'item',
        label: 'Gruba taşı…',
        onClick: () => setForm({ type: 'moveUser', contact: c, fromGroupId: gid }),
      },
      { type: 'sep' },
      {
        type: 'item',
        label: 'Kullanıcıyı sil',
        danger: true,
        onClick: () => {
          if (window.confirm(`“${c.name}” silinsin mi?`)) deleteContact(c.id, gid);
        },
      },
    ];
  };

  const submitForm = (values: Record<string, string>) => {
    if (!form) return;

    if (form.type === 'addUser') {
      const contact: Contact = {
        id: uid('u'),
        name: values.name.trim(),
        presence: (values.presence as Presence) || 'offline',
        rustdeskId: values.remoteId?.trim() || undefined,
        unattendedPassword: values.password?.trim() || undefined,
        favorite: false,
      };
      const targetGroup = values.groupId || form.groupId;
      updateGroups((gs) =>
        gs.map((g) =>
          g.id === targetGroup
            ? { ...g, expanded: true, contacts: [...g.contacts, contact] }
            : g
        )
      );
      setToast(`${contact.name} eklendi`);
    }

    if (form.type === 'editUser') {
      updateGroups((gs) =>
        gs.map((g) => ({
          ...g,
          contacts: g.contacts.map((c) =>
            c.id === form.contact.id
              ? {
                  ...c,
                  name: values.name.trim() || c.name,
                  rustdeskId: values.remoteId?.trim() || undefined,
                  presence: (values.presence as Presence) || c.presence,
                }
              : c
          ),
        }))
      );
      setToast('Kullanıcı güncellendi');
    }

    if (form.type === 'addGroup') {
      const kind = (values.kind as ContactGroup['kind']) || 'org';
      const g: ContactGroup = {
        id: uid('g'),
        name: values.name.trim(),
        kind,
        expanded: true,
        contacts: [],
      };
      updateGroups((gs) => [...gs, g]);
      setToast(`Grup “${g.name}” oluşturuldu`);
    }

    if (form.type === 'renameGroup') {
      updateGroups((gs) =>
        gs.map((g) =>
          g.id === form.group.id ? { ...g, name: values.name.trim() || g.name } : g
        )
      );
      setToast('Grup adı güncellendi');
    }

    if (form.type === 'moveUser') {
      const toId = values.groupId;
      if (!toId || toId === form.fromGroupId) {
        setForm(null);
        return;
      }
      updateGroups((gs) => {
        let moved: Contact | null = null;
        const without = gs.map((g) => {
          if (g.id !== form.fromGroupId) return g;
          const found = g.contacts.find((c) => c.id === form.contact.id);
          if (found) moved = found;
          return { ...g, contacts: g.contacts.filter((c) => c.id !== form.contact.id) };
        });
        if (!moved) return gs;
        return without.map((g) =>
          g.id === toId
            ? { ...g, expanded: true, contacts: [...g.contacts, moved!] }
            : g
        );
      });
      setToast('Kullanıcı taşındı');
    }

    if (form.type === 'setPassword') {
      updateGroups((gs) =>
        gs.map((g) => ({
          ...g,
          contacts: g.contacts.map((c) =>
            c.id === form.contact.id
              ? { ...c, unattendedPassword: values.password || undefined }
              : c
          ),
        }))
      );
      setToast('Sürekli erişim parolası kaydedildi');
    }

    setForm(null);
  };

  const formFields = (): {
    title: string;
    fields: Field[];
    initial?: Record<string, string>;
  } => {
    if (!form) return { title: '', fields: [] };

    if (form.type === 'addUser') {
      return {
        title: 'Kullanıcı ekle',
        fields: [
          { key: 'name', label: 'Ad', required: true, placeholder: 'örn. Ahmet' },
          {
            key: 'groupId',
            label: 'Grup',
            type: 'select' as const,
            options: groups.map((g) => ({ value: g.id, label: g.name })),
          },
          { key: 'remoteId', label: 'Uzak ID', placeholder: 'opsiyonel' },
          {
            key: 'presence',
            label: 'Durum',
            type: 'select' as const,
            options: [
              { value: 'online', label: 'Online' },
              { value: 'away', label: 'Away' },
              { value: 'offline', label: 'Offline' },
            ],
          },
          { key: 'password', label: 'Sürekli erişim parolası', type: 'password' as const },
        ],
        initial: {
          groupId: form.groupId || groups[0]?.id || '',
          presence: 'offline',
        },
      };
    }

    if (form.type === 'editUser') {
      return {
        title: 'Kullanıcıyı düzenle',
        fields: [
          { key: 'name', label: 'Ad', required: true },
          { key: 'remoteId', label: 'Uzak ID' },
          {
            key: 'presence',
            label: 'Durum',
            type: 'select' as const,
            options: [
              { value: 'online', label: 'Online' },
              { value: 'away', label: 'Away' },
              { value: 'offline', label: 'Offline' },
            ],
          },
        ],
        initial: {
          name: form.contact.name,
          remoteId: form.contact.rustdeskId || '',
          presence: form.contact.presence,
        },
      };
    }

    if (form.type === 'addGroup') {
      return {
        title: 'Grup oluştur',
        fields: [
          { key: 'name', label: 'Grup adı', required: true, placeholder: 'örn. Şube-Ankara' },
          {
            key: 'kind',
            label: 'Tür',
            type: 'select' as const,
            options: [
              { value: 'org', label: 'Organizasyon' },
              { value: 'customers', label: 'Müşteriler' },
              { value: 'staff', label: 'Yetkililer' },
              { value: 'colleagues', label: 'Çalışma arkadaşları' },
            ],
          },
        ],
        initial: { kind: 'org' },
      };
    }

    if (form.type === 'renameGroup') {
      return {
        title: 'Grubu yeniden adlandır',
        fields: [{ key: 'name', label: 'Grup adı', required: true }],
        initial: { name: form.group.name },
      };
    }

    if (form.type === 'moveUser') {
      return {
        title: `${form.contact.name} — gruba taşı`,
        fields: [
          {
            key: 'groupId',
            label: 'Hedef grup',
            type: 'select' as const,
            required: true,
            options: groups
              .filter((g) => g.id !== form.fromGroupId)
              .map((g) => ({ value: g.id, label: g.name })),
          },
        ],
        initial: { groupId: groups.find((g) => g.id !== form.fromGroupId)?.id || '' },
      };
    }

    return {
      title: 'Sürekli erişim parolası',
      fields: [
        {
          key: 'password',
          label: 'Parola',
          type: 'password' as const,
          placeholder: 'Boş bırakırsanız silinir',
        },
      ],
      initial: { password: form.contact.unattendedPassword || '' },
    };
  };

  const fd = formFields();

  if (mode === 'client') {
    return (
      <>
        <ClientRequestPage
          onSubmit={(req) => {
            setRequests((prev) => [req, ...prev.filter((r) => r.id !== req.id)]);
            void createRequest(req);
            setToast('Talep gönderildi');
          }}
          onBackToTech={() => {
            setMode('tech');
            setTab('requests');
            try {
              const u = new URL(window.location.href);
              u.searchParams.delete('mode');
              window.history.replaceState({}, '', u.toString());
            } catch {
              /* ignore */
            }
          }}
        />
        <Toast message={toast} onDone={clearToast} />
      </>
    );
  }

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
          position: 'relative',
        }}
      >
        <div
          style={{
            padding: '14px 16px 0',
            background: tenant?.primaryColor
              ? `linear-gradient(160deg, ${tenant.accentColor || tenant.primaryColor} 0%, ${tenant.primaryColor} 45%, #134e4a 100%)`
              : 'linear-gradient(160deg, #0f766e 0%, #0d9488 45%, #134e4a 100%)',
            color: '#fff',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 12,
              gap: 8,
            }}
          >
            <img
              src={tenant?.logoUrl || '/brand/deekx-logo-white.svg'}
              alt={APP_NAME}
              style={{ height: 28, width: 'auto', display: 'block' }}
            />
            <div
              style={{
                fontSize: 11,
                fontWeight: 600,
                background: 'rgba(255,255,255,0.15)',
                padding: '4px 10px',
                borderRadius: 999,
                whiteSpace: 'nowrap',
              }}
            >
              {onlineCount} / limit: {ONLINE_LIMIT}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 4 }}>
            {(
              [
                ['list', 'Listem'],
                ['messages', 'Mesajlar'],
                ['requests', 'Talepler'],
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
                  fontSize: 12,
                  background: tab === id ? 'var(--dx-surface)' : 'rgba(255,255,255,0.12)',
                  color: tab === id ? 'var(--dx-accent-strong)' : 'rgba(255,255,255,0.85)',
                  transition: 'background 0.18s ease, color 0.18s ease',
                  position: 'relative',
                }}
              >
                {label}
                {id === 'requests' && waitingCount > 0 && (
                  <span
                    style={{
                      position: 'absolute',
                      top: 4,
                      right: 6,
                      minWidth: 16,
                      height: 16,
                      borderRadius: 8,
                      background: '#ef4444',
                      color: '#fff',
                      fontSize: 10,
                      fontWeight: 800,
                      display: 'inline-grid',
                      placeItems: 'center',
                      padding: '0 4px',
                    }}
                  >
                    {waitingCount}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '10px 12px',
            borderBottom: '1px solid var(--dx-border)',
            background: 'var(--dx-surface)',
          }}
        >
          <StatusDot presence={SELF_USER.presence} pulse />
          <span style={{ fontWeight: 700, fontSize: 14 }}>{SELF_USER.name}</span>
          <button
            type="button"
            title="Bağlantı ekranı — loginsiz max 3 dk"
            onClick={() => setConnectScreen(true)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 5,
              height: 28,
              padding: '0 10px',
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 700,
              color: '#fff',
              background: 'var(--dx-accent)',
            }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path
                d="M8 12h8M12 8v8"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
            </svg>
            Bağlan
          </button>
          <RecordingBar onToast={setToast} />
          <div style={{ flex: 1 }} />
          <button
            type="button"
            title="Kullanıcı ekle"
            onClick={() => setForm({ type: 'addUser', groupId: groups[0]?.id || '' })}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              height: 28,
              padding: '0 8px',
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 700,
              color: 'var(--dx-accent)',
              background: 'var(--dx-accent-soft)',
            }}
          >
            + Kullanıcı
          </button>
          <button
            type="button"
            title="Grup oluştur"
            onClick={() => setForm({ type: 'addGroup' })}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              height: 28,
              padding: '0 8px',
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 700,
              color: 'var(--dx-ink)',
              background: 'var(--dx-surface-2)',
            }}
          >
            + Grup
          </button>
        </div>

        {tab === 'list' && (
          <ContactList
            groups={groups}
            onToggleGroup={toggleGroup}
            onOpenContact={openContact}
            onToggleFavorite={toggleFavorite}
            onContactContext={(c, groupId, x, y) =>
              setCtx({ kind: 'contact', contact: c, groupId, x, y })
            }
            onGroupContext={(g, x, y) => setCtx({ kind: 'group', group: g, x, y })}
            onListContext={(x, y) => setCtx({ kind: 'list', x, y })}
          />
        )}

        {tab === 'messages' && (
          <div style={{ flex: 1, overflow: 'auto', padding: 12 }}>
            {unreadInbox.length === 0 && (
              <p
                style={{
                  color: 'var(--dx-ink-faint)',
                  fontSize: 13,
                  textAlign: 'center',
                  marginTop: 40,
                }}
              >
                Henüz mesaj yok. Listem’den sağ tık veya çift tık kullanın.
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

        {tab === 'requests' && (
          <RequestsPanel
            requests={requests}
            onOpenClientDemo={() => {
              setMode('client');
              try {
                const u = new URL(window.location.href);
                u.searchParams.set('mode', 'client');
                window.history.replaceState({}, '', u.toString());
              } catch {
                /* ignore */
              }
            }}
            onConnect={(req) => {
              setRequests((prev) =>
                prev.map((r) =>
                  r.id === req.id ? { ...r, status: 'connected' } : r
                )
              );
              void updateRequestStatus(req.id, 'connected');
              setConnectDlg({
                contact: {
                  id: req.id,
                  name: req.userName,
                  presence: 'online',
                  rustdeskId: req.remoteId,
                  unattendedPassword: req.accessPassword,
                },
                kind: 'unattended',
              });
            }}
            onClose={(id) => {
              setRequests((prev) =>
                prev.map((r) => (r.id === id ? { ...r, status: 'closed' } : r))
              );
              void updateRequestStatus(id, 'closed');
            }}
          />
        )}

        <footer
          style={{
            padding: '8px 12px',
            borderTop: '1px solid var(--dx-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              minWidth: 0,
            }}
          >
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: 'var(--dx-ink-faint)',
                letterSpacing: '0.04em',
              }}
            >
              Deekx
            </span>
            <span style={{ fontSize: 10, color: 'var(--dx-ink-faint)' }}>
              v{APP_VERSION}
            </span>
          </div>
          <TenantSwitcher variant="footer" />
        </footer>

        <GuestSessionBanner onLoginClick={() => setConnectScreen(true)} />

        {connectScreen && (
          <ConnectionScreen
            onBack={() => setConnectScreen(false)}
            onDirectConnect={doConnect}
            onToast={setToast}
            onIncomingRequest={(msg) => setIncoming(msg)}
          />
        )}
      </div>

      {active && (
        <ChatWindow
          contact={active}
          messages={chats[active.id] || []}
          onClose={() => setActive(null)}
          onSend={(text) => pushMsg(active.id, { from: 'me', text, at: nowLabel() })}
          onOffer={(kind) => sendOffer(kind)}
          onConnectUnattended={() =>
            setConnectDlg({ contact: active, kind: 'unattended' })
          }
          onSessionConnect={(mode) => {
            setConnectDlg({
              contact: active,
              kind:
                mode === 'file'
                  ? 'file'
                  : mode === 'terminal'
                    ? 'terminal'
                    : mode === 'portForward'
                      ? 'portForward'
                      : mode === 'camera'
                        ? 'camera'
                        : mode === 'rdp'
                          ? 'rdp'
                          : mode === 'view'
                            ? 'view'
                            : 'direct',
            });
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

      {incoming && (
        <IncomingAcceptDialog
          request={incoming}
          onDone={() => setIncoming(null)}
        />
      )}

      {connectDlg && (
        <ConnectIdDialog
          title={
            connectDlg.kind === 'unattended'
              ? 'Sürekli erişim ile bağlan'
              : connectDlg.kind === 'direct'
                ? 'Uzak ID ile bağlan'
                : 'Teklif kabul — Uzak ID'
          }
          initialId={connectDlg.contact.rustdeskId || ''}
          initialPassword={connectDlg.contact.unattendedPassword || ''}
          initialMode={offerToSession(connectDlg.kind)}
          onCancel={() => setConnectDlg(null)}
          onConnect={doConnect}
        />
      )}

      {form && (
        <FormDialog
          title={fd.title}
          fields={fd.fields}
          initial={'initial' in fd ? fd.initial : undefined}
          onCancel={() => setForm(null)}
          onSubmit={submitForm}
        />
      )}

      {ctx && (
        <ContextMenu x={ctx.x} y={ctx.y} items={menuItems()} onClose={() => setCtx(null)} />
      )}

      <Toast message={toast} onDone={clearToast} />
    </div>
  );
}
