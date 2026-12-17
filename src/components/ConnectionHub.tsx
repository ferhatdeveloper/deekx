import { useEffect, useState, type CSSProperties } from 'react';
import {
  formatSessionId,
  newRequestId,
  publishIncoming,
  subscribeIncoming,
  type IncomingConnectMsg,
} from '../lib/localSession';
import { pushConnectionHistory } from '../lib/connectionHistory';
import { createCrmConnectionRecord, type CrmCustomer } from '../lib/crmApi';
import {
  fetchRustDeskId,
  setRustDeskPassword,
  type SessionMode,
} from '../lib/rustdesk';

type Props = {
  onDirectConnect: (id: string, password: string, mode: SessionMode) => void;
  onToast: (msg: string) => void;
  onIncomingRequest?: (msg: IncomingConnectMsg) => void;
  linkedCustomer?: CrmCustomer | null;
  prefillRemoteId?: string;
};

export function ConnectionHub({
  onDirectConnect,
  onToast,
  onIncomingRequest,
  linkedCustomer,
  prefillRemoteId,
}: Props) {
  const [myId, setMyId] = useState('');
  const [myPass, setMyPass] = useState('');
  const [idLoading, setIdLoading] = useState(true);
  const [idError, setIdError] = useState('');
  const [peerId, setPeerId] = useState(() => prefillRemoteId || '');
  const [peerPass, setPeerPass] = useState('');
  const [waitingAccept, setWaitingAccept] = useState<string | null>(null);
  const [wide, setWide] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 640px)').matches
  );

  useEffect(() => {
    if (prefillRemoteId) setPeerId(prefillRemoteId);
  }, [prefillRemoteId]);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 640px)');
    const fn = () => setWide(mq.matches);
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, []);

  /** RustDesk motorundan ID çek */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setIdLoading(true);
      const r = await fetchRustDeskId();
      if (cancelled) return;
      if (r.ok && r.id) {
        setMyId(r.id);
        setIdError('');
      } else {
        setIdError(r.error || 'RustDesk ID alınamadı');
      }
      setIdLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!myId) return;
    return subscribeIncoming((msg) => {
      if (msg.type === 'request' && msg.targetId === myId) {
        onIncomingRequest?.(msg);
      }
      if (
        waitingAccept &&
        msg.requestId === waitingAccept &&
        (msg.type === 'accepted' || msg.type === 'rejected')
      ) {
        if (msg.type === 'accepted') {
          onToast('Karşı taraf kabul etti — bağlanılıyor');
          finishConnect(peerId.replace(/\s+/g, ''), peerPass);
        } else {
          onToast('Bağlantı reddedildi');
        }
        setWaitingAccept(null);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myId, waitingAccept, peerId, peerPass]);

  const finishConnect = (id: string, pw: string) => {
    pushConnectionHistory({
      remoteId: id,
      mode: 'control',
      hadPassword: !!pw.trim(),
      customerId: linkedCustomer?.id,
      customerName: linkedCustomer?.cust_isim,
    });
    if (linkedCustomer?.id) {
      void createCrmConnectionRecord({
        customerId: linkedCustomer.id,
        remoteId: id,
        note: 'Deekx RustDesk bağlantısı',
      }).catch(() => {});
    }
    onDirectConnect(id, pw, 'control');
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast('Kopyalandı');
    } catch {
      onToast('Kopyalanamadı');
    }
  };

  const clearOrPasteId = async () => {
    if (peerId.trim()) {
      setPeerId('');
      return;
    }
    try {
      const t = await navigator.clipboard.readText();
      setPeerId(t.replace(/\s+/g, ' ').trim());
    } catch {
      onToast('Yapıştırılamadı');
    }
  };

  const refreshId = async () => {
    setIdLoading(true);
    const r = await fetchRustDeskId();
    setIdLoading(false);
    if (r.ok && r.id) {
      setMyId(r.id);
      setIdError('');
      onToast('RustDesk ID güncellendi');
    } else {
      setIdError(r.error || 'ID alınamadı');
      onToast(r.error || 'ID alınamadı');
    }
  };

  const savePass = async () => {
    const pw = myPass.trim();
    if (!pw) {
      onToast('RustDesk parolası boş olamaz');
      return;
    }
    const r = await setRustDeskPassword(pw);
    if (r.ok) onToast('RustDesk kalıcı parola kaydedildi');
    else onToast(r.error || 'Parola kaydedilemedi');
  };

  const establish = () => {
    const id = peerId.replace(/\s+/g, '');
    if (!id) {
      onToast('Önce karşı tarafın RustDesk ID’sini girin');
      return;
    }
    const pw = peerPass.trim();
    if (pw) {
      onToast('RustDesk — bağlanılıyor');
      finishConnect(id, pw);
      return;
    }
    const requestId = newRequestId();
    setWaitingAccept(requestId);
    const msg = {
      type: 'request' as const,
      targetId: id,
      fromLabel: 'Deekx yetkili',
      requestId,
    };
    publishIncoming(msg);
    if (myId && id === myId) onIncomingRequest?.(msg);
    onToast('Şifre yok — kabul bekleniyor…');
  };

  return (
    <div style={root}>
      {linkedCustomer && (
        <div style={crmChip}>
          <span style={crmDot} />
          {linkedCustomer.cust_isim}
          {linkedCustomer.cust_kod ? (
            <span style={{ opacity: 0.7, fontWeight: 600 }}> · {linkedCustomer.cust_kod}</span>
          ) : null}
        </div>
      )}

      <div
        style={{
          ...grid,
          gridTemplateColumns: wide ? '1.05fr 1fr' : '1fr',
        }}
      >
        <section style={colWait}>
          <div style={eyebrow}>
            <span style={liveDot} />
            Bağlantı bekle
          </div>
          <p style={colHint}>RustDesk’in ürettiği ID ve parolayı yetkiliye iletin.</p>

          <div style={idPanel}>
            <div style={idPanelTop}>
              <span style={flatLabel}>RustDesk ID</span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" onClick={() => void refreshId()} style={copyMini}>
                  Yenile
                </button>
                <button
                  type="button"
                  onClick={() => void copy(myId)}
                  disabled={!myId}
                  style={copyMini}
                >
                  Kopyala
                </button>
              </div>
            </div>
            <div style={flatId}>
              {idLoading ? '…' : myId ? formatSessionId(myId) : '—'}
            </div>
            {idError && !myId && (
              <div style={{ fontSize: 11, color: '#fca5a5', marginTop: 8, lineHeight: 1.35 }}>
                {idError}
              </div>
            )}
            <div style={idGlow} aria-hidden />
          </div>

          <div style={passRow}>
            <div style={passField}>
              <span style={flatLabel}>RustDesk parola</span>
              <input
                value={myPass}
                onChange={(e) => setMyPass(e.target.value)}
                placeholder="kalıcı parola"
                style={flatInputOnDark}
              />
            </div>
            <button type="button" onClick={() => void savePass()} className="dx-conn-ghost" style={saveBtn}>
              Kaydet
            </button>
          </div>
        </section>

        <section style={colConnect}>
          <div style={{ ...eyebrow, color: 'var(--dx-ink)' }}>
            <span style={{ ...liveDot, background: 'var(--dx-accent)', animation: 'none' }} />
            Bağlantı kur
          </div>
          <p style={{ ...colHint, color: 'var(--dx-ink-muted)' }}>
            Karşı tarafın RustDesk ID ve parolasını girin.
          </p>

          <label style={fieldLabel}>RustDesk ID</label>
          <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
            <input
              className="dx-conn-input"
              value={peerId}
              onChange={(e) => setPeerId(e.target.value)}
              placeholder="351 883 421"
              style={{ ...input, flex: 1 }}
              autoFocus
            />
            <button
              type="button"
              onClick={() => void clearOrPasteId()}
              title={peerId.trim() ? 'Sil' : 'Yapıştır'}
              className="dx-conn-ghost"
              style={sideBtn}
            >
              {peerId.trim() ? 'Sil' : 'Yapıştır'}
            </button>
          </div>

          <label style={fieldLabel}>RustDesk parola</label>
          <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
            <input
              className="dx-conn-input"
              value={peerPass}
              onChange={(e) => setPeerPass(e.target.value)}
              placeholder="Boş = kabul beklenir"
              style={{ ...input, flex: 1 }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') establish();
              }}
            />
          </div>

          <button
            type="button"
            disabled={waitingAccept !== null}
            onClick={() => establish()}
            className="dx-conn-primary"
            style={primaryBtn}
          >
            {waitingAccept ? 'Kabul bekleniyor…' : 'Bağlan'}
          </button>

          {waitingAccept && (
            <div style={waitBanner}>
              <div style={waitBar} />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--dx-accent-strong)' }}>
                  Onay bekleniyor
                </span>
                <button
                  type="button"
                  onClick={() => setWaitingAccept(null)}
                  style={{ fontSize: 12, fontWeight: 700, color: 'var(--dx-danger)' }}
                >
                  İptal
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

const root: CSSProperties = {
  flex: 1,
  display: 'flex',
  flexDirection: 'column',
  minHeight: 0,
  padding: '14px 16px 16px',
  gap: 12,
  background:
    'radial-gradient(700px 280px at 0% 0%, rgba(13,148,136,0.07), transparent 55%), var(--dx-bg)',
};

const crmChip: CSSProperties = {
  alignSelf: 'flex-start',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 8,
  fontSize: 12,
  fontWeight: 700,
  padding: '7px 12px',
  borderRadius: 999,
  background: 'var(--dx-surface)',
  color: 'var(--dx-accent-strong)',
  border: '1px solid rgba(13,148,136,0.22)',
  boxShadow: '0 1px 0 rgba(255,255,255,0.8)',
};

const crmDot: CSSProperties = {
  width: 7,
  height: 7,
  borderRadius: '50%',
  background: 'var(--dx-accent)',
  boxShadow: '0 0 0 3px var(--dx-accent-soft)',
};

const grid: CSSProperties = {
  flex: 1,
  display: 'grid',
  gap: 12,
  minHeight: 0,
};

const colWait: CSSProperties = {
  padding: '20px 18px',
  display: 'flex',
  flexDirection: 'column',
  minWidth: 0,
  borderRadius: 14,
  background: 'linear-gradient(165deg, #0f1b2d 0%, #132338 48%, #0d3d3a 100%)',
  color: '#fff',
  boxShadow: '0 14px 36px rgba(15,27,45,0.18)',
  position: 'relative',
  overflow: 'hidden',
};

const colConnect: CSSProperties = {
  padding: '20px 18px',
  display: 'flex',
  flexDirection: 'column',
  minWidth: 0,
  borderRadius: 14,
  background: 'var(--dx-surface)',
  border: '1px solid var(--dx-border)',
  boxShadow: '0 8px 24px rgba(15,27,45,0.04)',
};

const eyebrow: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 8,
  fontSize: 13,
  fontWeight: 800,
  letterSpacing: '-0.01em',
  color: '#fff',
};

const liveDot: CSSProperties = {
  width: 8,
  height: 8,
  borderRadius: '50%',
  background: '#34d399',
  animation: 'dx-soft-pulse 1.8s ease infinite',
};

const colHint: CSSProperties = {
  margin: '8px 0 16px',
  fontSize: 12,
  color: 'rgba(255,255,255,0.62)',
  lineHeight: 1.45,
};

const idPanel: CSSProperties = {
  position: 'relative',
  borderRadius: 12,
  padding: '14px 14px 16px',
  background: 'rgba(255,255,255,0.06)',
  border: '1px solid rgba(255,255,255,0.1)',
  overflow: 'hidden',
};

const idPanelTop: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  marginBottom: 8,
};

const idGlow: CSSProperties = {
  position: 'absolute',
  right: -40,
  bottom: -50,
  width: 140,
  height: 140,
  borderRadius: '50%',
  background: 'radial-gradient(circle, rgba(13,148,136,0.35), transparent 70%)',
  pointerEvents: 'none',
};

const flatLabel: CSSProperties = {
  display: 'block',
  fontSize: 10,
  fontWeight: 700,
  letterSpacing: '0.08em',
  textTransform: 'uppercase',
  opacity: 0.55,
};

const flatId: CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 28,
  fontWeight: 800,
  letterSpacing: '0.12em',
  position: 'relative',
  zIndex: 1,
};

const copyMini: CSSProperties = {
  fontSize: 11,
  fontWeight: 700,
  color: '#5eead4',
  padding: '4px 8px',
  borderRadius: 6,
  background: 'rgba(94,234,212,0.12)',
};

const passRow: CSSProperties = {
  display: 'flex',
  gap: 8,
  marginTop: 12,
  alignItems: 'stretch',
};

const passField: CSSProperties = {
  flex: 1,
  borderRadius: 10,
  padding: '10px 12px',
  background: 'rgba(255,255,255,0.06)',
  border: '1px solid rgba(255,255,255,0.1)',
};

const flatInputOnDark: CSSProperties = {
  width: '100%',
  border: 'none',
  outline: 'none',
  background: 'transparent',
  color: '#fff',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 16,
  fontWeight: 700,
  padding: '4px 0 0',
};

const saveBtn: CSSProperties = {
  minWidth: 72,
  borderRadius: 10,
  border: '1px solid rgba(255,255,255,0.14)',
  background: 'rgba(255,255,255,0.08)',
  color: '#fff',
  fontWeight: 700,
  fontSize: 12,
  padding: '0 12px',
};

const fieldLabel: CSSProperties = {
  fontSize: 11,
  fontWeight: 700,
  color: 'var(--dx-ink-muted)',
  marginBottom: 7,
  letterSpacing: '0.02em',
};

const input: CSSProperties = {
  height: 46,
  borderRadius: 10,
  border: '1px solid var(--dx-border)',
  padding: '0 14px',
  background: 'var(--dx-bg)',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 15,
  fontWeight: 700,
  letterSpacing: '0.05em',
  color: 'var(--dx-ink)',
  outline: 'none',
  transition: 'border-color 0.15s, box-shadow 0.15s',
};

const sideBtn: CSSProperties = {
  height: 46,
  padding: '0 14px',
  borderRadius: 10,
  border: '1px solid var(--dx-border)',
  background: 'var(--dx-surface)',
  color: 'var(--dx-ink)',
  fontWeight: 700,
  fontSize: 12,
  whiteSpace: 'nowrap',
  transition: 'background 0.15s, color 0.15s',
};

const primaryBtn: CSSProperties = {
  height: 46,
  borderRadius: 10,
  background: 'linear-gradient(135deg, #0d9488, #0f766e)',
  color: '#fff',
  fontWeight: 800,
  fontSize: 14,
  letterSpacing: '-0.01em',
  boxShadow: '0 8px 20px rgba(13,148,136,0.28)',
  transition: 'transform 0.12s, filter 0.12s',
  marginBottom: 8,
};

const waitBanner: CSSProperties = {
  marginTop: 12,
  padding: '10px 12px',
  borderRadius: 10,
  background: 'var(--dx-accent-soft)',
  border: '1px solid rgba(13,148,136,0.18)',
};

const waitBar: CSSProperties = {
  height: 3,
  borderRadius: 99,
  marginBottom: 10,
  background: 'linear-gradient(90deg, transparent, var(--dx-accent), transparent)',
  backgroundSize: '200% 100%',
  animation: 'dx-wait-bar 1.2s linear infinite',
};
