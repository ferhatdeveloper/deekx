import { useCallback, useEffect, useMemo, useState } from 'react';
import { ContactList } from './components/ContactList';
import { ChatWindow } from './components/ChatWindow';
import { OfferAcceptModal } from './components/OfferAcceptModal';
import { ConnectIdDialog } from './components/ConnectIdDialog';
import { ContextMenu, type MenuItem } from './components/ContextMenu';
import { ConfirmDialog } from './components/ConfirmDialog';
import { FormDialog, type Field } from './components/FormDialog';
import { Toast } from './components/Toast';
import { StatusDot } from './components/StatusDot';
import { RequestsPanel } from './components/RequestsPanel';
import { ClientRequestPage } from './components/ClientRequestPage';
import { RecordingBar } from './components/RecordingBar';
import { TenantSwitcher } from './components/TenantSwitcher';
import { ConnectionScreen } from './components/ConnectionScreen';
import { IncomingAcceptDialog } from './components/IncomingAcceptDialog';
import type { ChatMessage, Contact, ContactGroup, OfferKind, Presence } from './data/types';
import {
  createRequest,
  loadRequests,
  loadRequestsPreferCrm,
  saveRequests,
  updateRequestStatus,
  type ConnectionRequest,
} from './data/requests';
import { APP_NAME, APP_VERSION } from './lib/config';
import { openRustDeskConnection, type SessionMode } from './lib/rustdesk';
import {
  getAutoRecordPref,
  startSessionRecording,
  stopSessionRecording,
} from './lib/sessionRecorder';
import { crmLogout, getCrmSession, isCrmLoggedIn } from './lib/crmApi';
import {
  canManageDeekxUsers,
  deekxCreateUser,
  deekxUpdateUser,
} from './lib/merkezApi';
import { startGuestSession, stopGuestSession } from './lib/guestSession';
import { GuestSessionBanner } from './components/GuestSessionBanner';
import { loadGroups, saveGroups, uid } from './lib/storage';
import type { IncomingConnectMsg } from './lib/localSession';
import {
  getOrCreateLocalId,
  getOrCreateLocalPassword,
  subscribeIncoming,
} from './lib/localSession';
import { fetchEngineCmStatus } from './lib/engineCm';
import { useTenant } from './saas/TenantContext';

type Tab = 'list' | 'messages' | 'requests';
type AppMode = 'tech' | 'client';
/** Bağlantı kabuğu / Listem / ayrı oturum penceresi. */
type ShellView = 'connect' | 'app' | 'session';

function isTauriDesktop(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/** Eski yer tutucu oturum pencerelerini kapat; uzak masaüstü motor penceresindedir. */
async function closePlaceholderSessionWindows(): Promise<void> {
  if (!isTauriDesktop()) return;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    const { getAllWebviewWindows } = await import('@tauri-apps/api/webviewWindow');
    const current = getCurrentWindow();
    const params = new URLSearchParams(window.location.search);
    const leftover =
      current.label.startsWith('session-') || params.get('shell') === 'session';
    if (leftover) {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('focus_engine_session');
      } catch {
        /* motor penceresi henüz doğmamış olabilir */
      }
      await current.close();
      return;
    }
    for (const w of await getAllWebviewWindows()) {
      if (w.label.startsWith('session-')) {
        await w.close();
      }
    }
  } catch {
    /* kapatılamazsa ana pencere açık kalır */
  }
}

function shellFromUrl(): ShellView {
  try {
    const p = new URLSearchParams(window.location.search);
    if (p.get('shell') === 'session') return 'session';
  } catch {
    /* ignore */
  }
  // Oturum açıksa Listem; değilse bağlantı ekranı
  if (isCrmLoggedIn()) return 'app';
  return 'connect';
}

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
  const { tenant, refresh: refreshTenant } = useTenant();
  const [mode, setMode] = useState<AppMode>(() => initialMode());
  const [shell, setShell] = useState<ShellView>(() => shellFromUrl());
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
  const [confirm, setConfirm] = useState<{
    title: string;
    message: string;
    confirmLabel?: string;
    onYes: () => void;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [incoming, setIncoming] = useState<IncomingConnectMsg | null>(null);
  const [authTick, setAuthTick] = useState(0);
  const clearToast = useCallback(() => setToast(null), []);
  const mySessionId = useMemo(() => {
    getOrCreateLocalPassword();
    return getOrCreateLocalId();
  }, []);
  const session = useMemo(() => getCrmSession(), [authTick, shell]);
  const selfName =
    session?.user.ad_soyad?.trim() ||
    session?.user.kullanici_adi?.trim() ||
    '';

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

  // Motor CM (gelen onay) → Deekx markalı pencere. Native RustDesk CM kullanıcıya gösterilmez.
  useEffect(() => {
    let stop = false;
    const tick = async () => {
      const snap = await fetchEngineCmStatus();
      if (stop || !snap) return;
      if (snap.pending || snap.authorized) {
        setIncoming({
          type: 'request',
          targetId: snap.peer_id || 'engine',
          fromLabel: snap.peer_name || 'Deekx yetkili',
          requestId: `engine-cm-${snap.peer_id || 'pending'}`,
          engine: true,
          peerId: snap.peer_id,
          authorized: snap.authorized,
          permissions: snap.permissions,
        });
      } else {
        setIncoming((cur) => (cur?.engine ? null : cur));
      }
    };
    void tick();
    const id = window.setInterval(() => void tick(), 500);
    return () => {
      stop = true;
      window.clearInterval(id);
    };
  }, []);

  useEffect(() => {
    const sync = () => {
      setAuthTick((n) => n + 1);
      refreshTenant();
      if (!isCrmLoggedIn()) {
        setShell('connect');
        setGroups(loadGroups());
      } else {
        setGroups(loadGroups());
      }
    };
    window.addEventListener('deekx-crm-session', sync);
    return () => window.removeEventListener('deekx-crm-session', sync);
  }, [refreshTenant]);

  useEffect(() => {
    void closePlaceholderSessionWindows();
  }, [shell]);

  // Firma girişi yoksa Listem’e izin yok
  useEffect(() => {
    if (shell === 'app' && !isCrmLoggedIn()) {
      setShell('connect');
    }
  }, [shell, authTick]);

  /** Listem = Alpemix dar pencere; Bağlan = geniş hub. */
  useEffect(() => {
    if (shell === 'session') return;
    if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return;
    let cancelled = false;
    void (async () => {
      try {
        const { getCurrentWindow } = await import('@tauri-apps/api/window');
        const { LogicalSize } = await import('@tauri-apps/api/dpi');
        if (cancelled) return;
        const win = getCurrentWindow();
        if (shell === 'app') {
          await win.setSize(new LogicalSize(380, 720));
          await win.setMinSize(new LogicalSize(340, 560));
        } else {
          await win.setSize(new LogicalSize(880, 640));
          await win.setMinSize(new LogicalSize(720, 520));
        }
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [shell]);

  const waitingCount = useMemo(
    () => requests.filter((r) => r.status === 'waiting').length,
    [requests]
  );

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

    const clean = id.replace(/\s+/g, '');
    if (clean && mySessionId && clean === mySessionId) {
      setToast('Kendi cihazınıza bağlanamazsınız');
      return;
    }

    // Tam özellikli uzak masaüstü = motorun native oturum penceresi
    // (sağ tık, klavye/fare, pano, dosya, ses, tam ekran, çoklu monitör).
    // Deekx yer tutucu penceresi fareyi yutuyordu.
    const launched = await openRustDeskConnection(
      id,
      password.trim() || undefined,
      mode
    );
    if (!launched.ok) {
      setToast(launched.error || 'Uzak masaüstü açılamadı');
      return;
    }
    await closePlaceholderSessionWindows();
    let controlHint = '';
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      controlHint = await invoke<string>('macos_control_permission_hint');
    } catch {
      /* izin ipucu yoksa oturum yine açılır */
    }

    const guest = !isCrmLoggedIn();
    if (guest) {
      startGuestSession(() => {
        void stopSessionRecording();
        setToast('Loginsiz süre doldu (3 dk) — bağlantı sonlandı. Firma girişi ile sınırsız.');
        setShell('connect');
      });
      setToast(controlHint || `Oturum açıldı → ${id} · loginsiz 3 dk`);
    } else {
      stopGuestSession(false);
      setToast(controlHint || (password ? `${mode} → ${id}` : `Oturum açıldı (${mode}) → ${id}`));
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

  const removeContactLocal = (contactId: string, groupId: string) => {
    updateGroups((gs) =>
      gs.map((g) =>
        g.id === groupId
          ? { ...g, contacts: g.contacts.filter((c) => c.id !== contactId) }
          : g
      )
    );
    if (active?.id === contactId) setActive(null);
  };

  const deleteContact = (contact: Contact, groupId: string) => {
    void (async () => {
      if (contact.deekxUserId && canManageDeekxUsers()) {
        try {
          await deekxUpdateUser({ userId: contact.deekxUserId, aktif: false });
        } catch (e) {
          setToast(e instanceof Error ? e.message : 'Merkez silme başarısız');
          return;
        }
      }
      removeContactLocal(contact.id, groupId);
      setToast(
        contact.loginUsername
          ? `${contact.name} silindi (login kapatıldı)`
          : 'Kullanıcı silindi'
      );
    })();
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
            setConfirm({
              title: 'Grubu sil',
              message: `“${g.name}” grubu ve ${g.contacts.length} kullanıcı silinsin mi?`,
              confirmLabel: 'Sil',
              onYes: () => deleteGroup(g.id),
            });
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
          setConfirm({
            title: 'Kullanıcıyı sil',
            message: c.loginUsername
              ? `“${c.name}” (${c.loginUsername}) listeden ve login’den kaldırılsın mı?`
              : `“${c.name}” silinsin mi?`,
            confirmLabel: 'Sil',
            onYes: () => deleteContact(c, gid),
          });
        },
      },
    ];
  };

  const submitForm = (values: Record<string, string>) => {
    if (!form) return;

    if (form.type === 'addUser') {
      void (async () => {
        const name = values.name.trim();
        const login = (values.loginUsername || '').trim().toLowerCase();
        const loginPass = (values.loginPassword || '').trim();
        const rol = (values.rol || 'agent').trim();
        let deekxUserId: string | undefined;
        let loginUsername: string | undefined;

        if (login) {
          if (!canManageDeekxUsers()) {
            setToast('Login kullanıcısı oluşturmak için owner/admin gerekli');
            return;
          }
          if (!loginPass || loginPass.length < 4) {
            setToast('Login şifresi en az 4 karakter olmalı');
            return;
          }
          try {
            const created = await deekxCreateUser({
              kullaniciAdi: login,
              sifre: loginPass,
              adSoyad: name,
              rol,
            });
            deekxUserId = created.id;
            loginUsername = created.kullanici_adi;
          } catch (e) {
            setToast(e instanceof Error ? e.message : 'Kullanıcı oluşturulamadı');
            return;
          }
        }

        const contact: Contact = {
          id: deekxUserId || uid('u'),
          name,
          presence: (values.presence as Presence) || 'offline',
          rustdeskId: values.remoteId?.trim() || undefined,
          unattendedPassword: values.accessPassword?.trim() || undefined,
          favorite: false,
          loginUsername,
          deekxUserId,
          rol: loginUsername ? rol : undefined,
        };
        const targetGroup = values.groupId || form.groupId;
        updateGroups((gs) =>
          gs.map((g) =>
            g.id === targetGroup
              ? { ...g, expanded: true, contacts: [...g.contacts, contact] }
              : g
          )
        );
        setToast(
          loginUsername
            ? `${contact.name} eklendi · login: ${loginUsername} (${rol})`
            : `${contact.name} eklendi (yalnızca liste)`
        );
        setForm(null);
      })();
      return;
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
      const canManage = canManageDeekxUsers();
      const myRol = session?.user?.rol || '';
      const rolOptions =
        myRol === 'owner'
          ? [
              { value: 'admin', label: 'Admin' },
              { value: 'agent', label: 'Agent (teknisyen)' },
              { value: 'viewer', label: 'Viewer (yalnızca izle)' },
              { value: 'owner', label: 'Owner' },
            ]
          : [
              { value: 'agent', label: 'Agent (teknisyen)' },
              { value: 'viewer', label: 'Viewer (yalnızca izle)' },
            ];
      return {
        title: 'Kullanıcı ekle',
        fields: [
          { key: 'name', label: 'Ad soyad', required: true, placeholder: 'örn. Ahmet Yılmaz' },
          {
            key: 'loginUsername',
            label: canManage ? 'Login kullanıcı adı' : 'Login (owner/admin gerekli)',
            required: canManage,
            placeholder: 'örn. ahmet',
          },
          {
            key: 'loginPassword',
            label: 'Login şifresi',
            type: 'password' as const,
            required: canManage,
            placeholder: 'min 4 karakter',
          },
          ...(canManage
            ? [
                {
                  key: 'rol',
                  label: 'Yetki (rol)',
                  type: 'select' as const,
                  options: rolOptions,
                },
              ]
            : []),
          {
            key: 'groupId',
            label: 'Grup',
            type: 'select' as const,
            options: groups.map((g) => ({ value: g.id, label: g.name })),
          },
          { key: 'remoteId', label: 'Uzak Deekx ID', placeholder: 'opsiyonel' },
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
          {
            key: 'accessPassword',
            label: 'Uzak erişim parolası',
            type: 'password' as const,
            placeholder: 'opsiyonel',
          },
        ],
        initial: {
          groupId: form.groupId || groups[0]?.id || '',
          presence: 'offline',
          rol: 'agent',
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

  if (shell === 'session') {
    return null;
  }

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
            setShell('connect');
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

  if (shell === 'connect') {
    const goList = () => {
      if (!isCrmLoggedIn()) {
        setToast('Liste için önce firma girişi yapın');
        return;
      }
      setShell('app');
      setGroups(loadGroups());
      setAuthTick((n) => n + 1);
    };
    return (
      <>
        <ConnectionScreen
          standalone
          onEnterApp={goList}
          onBack={isCrmLoggedIn() ? goList : undefined}
          onDirectConnect={doConnect}
          onToast={setToast}
          onIncomingRequest={(msg) => setIncoming(msg)}
        />
        {incoming && (
          <IncomingAcceptDialog request={incoming} onDone={() => setIncoming(null)} />
        )}
        <Toast message={toast} onDone={clearToast} />
      </>
    );
  }

  const headerBg = tenant?.primaryColor || '#0d9488';

  return (
    <>
    <div
      className="dx-list-shell"
      style={{
        height: '100%',
        width: '100%',
        margin: 0,
        background: '#fff',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        position: 'relative',
      }}
    >
        <div
          style={{
            padding: '8px 10px 0',
            background: headerBg,
            color: '#fff',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 8,
              gap: 8,
            }}
          >
            <img
              src={tenant?.logoUrl || '/brand/deekx-logo-white.svg'}
              alt={APP_NAME}
              style={{ height: 22, width: 'auto', display: 'block' }}
            />
            <button
              type="button"
              title="Çıkış yap"
              onClick={() => {
                crmLogout();
                setShell('connect');
                setAuthTick((n) => n + 1);
                setToast('Oturum kapatıldı');
              }}
              style={{
                height: 26,
                padding: '0 10px',
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: '0.02em',
                color: '#fff',
                background: 'rgba(0,0,0,0.22)',
                border: '1px solid rgba(255,255,255,0.35)',
                borderRadius: 6,
                flexShrink: 0,
              }}
            >
              Logout
            </button>
          </div>

          <div style={{ display: 'flex', gap: 0 }}>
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
                  height: 32,
                  borderRadius: 0,
                  fontWeight: 700,
                  fontSize: 12,
                  background: tab === id ? '#fff' : 'transparent',
                  color: tab === id ? headerBg : 'rgba(255,255,255,0.92)',
                  borderBottom: tab === id ? 'none' : '1px solid rgba(255,255,255,0.15)',
                  position: 'relative',
                }}
              >
                {label}
                {id === 'requests' && waitingCount > 0 && (
                  <span
                    style={{
                      position: 'absolute',
                      top: 4,
                      right: 8,
                      minWidth: 15,
                      height: 15,
                      borderRadius: 8,
                      background: '#ef4444',
                      color: '#fff',
                      fontSize: 10,
                      fontWeight: 800,
                      display: 'inline-grid',
                      placeItems: 'center',
                      padding: '0 3px',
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
            gap: 6,
            padding: '6px 8px',
            borderBottom: '1px solid #e5e7eb',
            background: '#fff',
            flexShrink: 0,
          }}
        >
          <StatusDot presence="online" pulse />
          <span
            style={{
              fontWeight: 700,
              fontSize: 13,
              flex: 1,
              minWidth: 0,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {selfName || 'Oturum'}
          </span>
          <button
            type="button"
            title="Bağlantı ekranı"
            onClick={() => setShell('connect')}
            style={{
              height: 24,
              padding: '0 8px',
              fontSize: 11,
              fontWeight: 700,
              color: headerBg,
              border: `1px solid ${headerBg}`,
              background: 'transparent',
              flexShrink: 0,
            }}
          >
            Bağlan
          </button>
          <RecordingBar onToast={setToast} />
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 0,
            borderBottom: '1px solid #e5e7eb',
            background: '#f8fafc',
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            title="Kullanıcı ekle"
            onClick={() =>
              setForm({
                type: 'addUser',
                groupId: groups[0]?.id || '',
              })
            }
            style={{
              height: 32,
              width: '100%',
              fontSize: 12,
              fontWeight: 700,
              color: headerBg,
              background: '#fff',
              borderRight: '1px solid #e5e7eb',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
            }}
          >
            <span style={{ fontSize: 15, lineHeight: 1 }}>+</span>
            Kullanıcı
          </button>
          <button
            type="button"
            title="Grup oluştur"
            onClick={() => setForm({ type: 'addGroup' })}
            style={{
              height: 32,
              width: '100%',
              fontSize: 12,
              fontWeight: 700,
              color: '#334155',
              background: '#fff',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
            }}
          >
            <span style={{ fontSize: 15, lineHeight: 1 }}>+</span>
            Grup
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
          <div style={{ flex: 1, overflow: 'auto', background: '#fff' }}>
            {unreadInbox.length === 0 && (
              <p
                style={{
                  color: '#94a3b8',
                  fontSize: 12,
                  textAlign: 'center',
                  marginTop: 40,
                }}
              >
                Henüz mesaj yok.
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
                  gap: 8,
                  padding: '8px 10px',
                  textAlign: 'left',
                  borderBottom: '1px solid #f1f5f9',
                  background: '#fff',
                }}
              >
                <StatusDot presence={c.presence} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>{c.name}</div>
                  <div
                    style={{
                      fontSize: 11,
                      color: '#94a3b8',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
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
            padding: '6px 8px',
            borderTop: '1px solid #e5e7eb',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            background: '#fff',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              minWidth: 0,
            }}
          >
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                color: '#94a3b8',
                letterSpacing: '0.04em',
              }}
            >
              Deekx
            </span>
            <span style={{ fontSize: 10, color: '#94a3b8' }}>v{APP_VERSION}</span>
          </div>
          <TenantSwitcher variant="footer" />
        </footer>

        <GuestSessionBanner onLoginClick={() => setShell('connect')} />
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

      {confirm && (
        <ConfirmDialog
          title={confirm.title}
          message={confirm.message}
          confirmLabel={confirm.confirmLabel}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            const fn = confirm.onYes;
            setConfirm(null);
            fn();
          }}
        />
      )}

      <Toast message={toast} onDone={clearToast} />
    </>
  );
}
