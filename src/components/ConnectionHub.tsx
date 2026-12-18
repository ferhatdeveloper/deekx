import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  formatSessionId,
  getOrCreateLocalPassword,
  newRequestId,
  publishIncoming,
  regenerateLocalPassword,
  setLocalPassword,
  subscribeIncoming,
  type IncomingConnectMsg,
} from '../lib/localSession';
import {
  isSelfDeekxId,
  startLanDiscovery,
  stopLanDiscovery,
  subscribeLanPeers,
  type LanPeer,
} from '../lib/lanDiscovery';
import { formatDeekxCreds, parseDeekxCreds } from '../lib/deekxClipboard';
import { pushConnectionHistory } from '../lib/connectionHistory';
import { createCrmConnectionRecord, type CrmCustomer } from '../lib/crmApi';
import {
  syncIdFromRustDeskEngine,
  setRustDeskPassword,
  type SessionMode,
} from '../lib/rustdesk';

type Props = {
  onDirectConnect: (id: string, password: string, mode: SessionMode) => void;
  onToast: (msg: string) => void;
  onIncomingRequest?: (msg: IncomingConnectMsg) => void;
  linkedCustomer?: CrmCustomer | null;
  prefillRemoteId?: string;
  displayName?: string;
};

export function ConnectionHub({
  onDirectConnect,
  onToast,
  onIncomingRequest,
  linkedCustomer,
  prefillRemoteId,
  displayName,
}: Props) {
  const [myId, setMyId] = useState('');
  const [myPass, setMyPass] = useState(() => getOrCreateLocalPassword());
  const [peerId, setPeerId] = useState(() => prefillRemoteId || '');
  const [peerPass, setPeerPass] = useState('');
  const [waitingAccept, setWaitingAccept] = useState<string | null>(null);
  const [lanPeers, setLanPeers] = useState<LanPeer[]>([]);
  const [lanStatus, setLanStatus] = useState<'off' | 'on' | 'err'>('off');
  const [engineSyncing, setEngineSyncing] = useState(false);
  const peerPassRef = useRef<HTMLInputElement | null>(null);
  const [wide, setWide] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 720px)').matches
  );

  /** Deekx ID = sunucuya kayıtlı motor peer ID (≥9 hane). Kısa/sahte gösterme. */
  const syncEngineId = async (silent = false) => {
    setEngineSyncing(true);
    try {
      const r = await syncIdFromRustDeskEngine();
      const clean = (r.id || '').replace(/\D/g, '');
      if (r.ok && clean.length >= 9) {
        setMyId(clean);
        setMyPass(getOrCreateLocalPassword());
        if (!silent) {
          onToast(
            r.error
              ? `ID senkron · uyarı: ${r.error}`
              : 'Deekx ID motor ile senkron (sunucuda çevrimiçi)'
          );
        }
        return;
      }
      // Sahte / kısa ID GÖSTERME — hbbs’te yok
      setMyId('');
      setMyPass(getOrCreateLocalPassword());
      if (!silent) {
        onToast(
          r.error ||
            'Motor kayıtlı değil. deekx-engine kurulu olmalı; Yenile ile tekrar deneyin.'
        );
      }
    } finally {
      setEngineSyncing(false);
    }
  };

  useEffect(() => {
    setMyPass(getOrCreateLocalPassword());
    let cancelled = false;
    void (async () => {
      await syncEngineId(true);
      if (cancelled) return;
      await new Promise((r) => setTimeout(r, 1800));
      if (!cancelled) await syncEngineId(true);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (prefillRemoteId) setPeerId(prefillRemoteId);
  }, [prefillRemoteId]);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 720px)');
    const fn = () => setWide(mq.matches);
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, []);

  /** Ağdaki Deekx’leri dinle (Tauri). */
  useEffect(() => {
    if (!myId) return;
    let unsub: (() => void) | undefined;
    let cancelled = false;
    void (async () => {
      const start = await startLanDiscovery(myId, displayName);
      if (cancelled) return;
      if (!start.ok) {
        setLanStatus('err');
        return;
      }
      setLanStatus('on');
      unsub = await subscribeLanPeers((peers) => {
        setLanPeers(peers.filter((p) => !isSelfDeekxId(p.id, myId)));
      });
    })();
    return () => {
      cancelled = true;
      unsub?.();
      void stopLanDiscovery();
    };
  }, [myId, displayName]);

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
    if (isSelfDeekxId(id, myId)) {
      onToast('Kendi cihazınıza bağlanamazsınız');
      return;
    }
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
        note: 'Deekx bağlantısı',
      }).catch(() => {});
    }
    onDirectConnect(id, pw, 'control');
  };

  const copy = async (text: string, okMsg = 'Kopyalandı') => {
    try {
      await navigator.clipboard.writeText(text);
      onToast(okMsg);
    } catch {
      onToast('Kopyalanamadı');
    }
  };

  const copyIdAndPass = () => {
    const payload = formatDeekxCreds(myId, myPass);
    if (!payload) {
      onToast('Önce ID gerekli');
      return;
    }
    void copy(payload, 'ID + parola kopyalandı');
  };

  const applyPasteToConnect = (raw: string) => {
    const { id, password } = parseDeekxCreds(raw);
    if (!id && !password) {
      onToast('Panoda geçerli Deekx bilgisi yok');
      return;
    }
    if (id) setPeerId(id);
    if (password) setPeerPass(password);
    onToast(password ? 'ID ve parola yapıştırıldı' : 'ID yapıştırıldı');
  };

  const clearOrPasteId = async () => {
    if (peerId.trim()) {
      setPeerId('');
      setPeerPass('');
      return;
    }
    try {
      const t = await navigator.clipboard.readText();
      applyPasteToConnect(t);
    } catch {
      onToast('Yapıştırılamadı');
    }
  };

  const refreshId = () => {
    void syncEngineId(false);
  };

  const refreshPass = () => {
    const pw = regenerateLocalPassword();
    setMyPass(pw);
    void setRustDeskPassword(pw).then((r) => {
      onToast(
        r.ok
          ? 'Yeni parola oluşturuldu (motora yazıldı)'
          : `Parola kaydedildi · motor: ${r.error || 'yazılamadı'}`
      );
    });
  };

  const savePass = () => {
    const pw = myPass.trim();
    if (!pw) {
      onToast('Parola boş olamaz');
      return;
    }
    setLocalPassword(pw);
    setMyPass(pw);
    void setRustDeskPassword(pw).then((r) => {
      onToast(
        r.ok ? 'Parola kaydedildi (motor)' : `Parola kaydedildi · motor: ${r.error || 'yazılamadı'}`
      );
    });
  };

  const establish = () => {
    const id = peerId.replace(/\s+/g, '');
    if (!id) {
      onToast('Önce karşı tarafın Deekx ID’sini girin');
      return;
    }
    if (!/^\d{9,}$/.test(id)) {
      onToast('Geçersiz ID — sunucuya kayıtlı 9+ haneli motor ID girin (placeholder değil)');
      return;
    }
    if (isSelfDeekxId(id, myId)) {
      onToast('Kendi cihazınıza bağlanamazsınız');
      return;
    }
    const pw = peerPass.trim();
    if (pw) {
      onToast('Bağlanılıyor…');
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
    onToast('Şifre yok — kabul bekleniyor…');
  };

  const pickLanPeer = (p: LanPeer) => {
    if (isSelfDeekxId(p.id, myId)) {
      onToast('Kendi cihazınıza bağlanamazsınız');
      return;
    }
    setPeerId(p.id);
    onToast(`${p.name || p.host} seçildi`);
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
            <span style={myId ? liveDot : liveDotWarn} />
            {myId ? 'Bağlantı bekle' : engineSyncing ? 'Motor kaydı…' : 'Motor kayıtlı değil'}
          </div>
          <p style={colHint}>
            {myId
              ? 'ID sunucuya kayıtlı motordan gelir. Karşı tarafa ID + parolayı iletin (birlikte kopyalayabilirsiniz).'
              : '9+ haneli Deekx ID henüz yok. Motor (--server) sunucuya kayıt olmalı — Yenile’ye basın. Ayrı RustDesk penceresi açılmamalı.'}
          </p>

          <div style={idPanel}>
            <div style={idPanelTop}>
              <span style={flatLabel}>Deekx ID</span>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  onClick={refreshId}
                  disabled={engineSyncing}
                  style={copyMini}
                >
                  {engineSyncing ? 'Senkron…' : 'Yenile'}
                </button>
                <button
                  type="button"
                  onClick={() => void copyIdAndPass()}
                  disabled={!myId}
                  style={copyMini}
                  title="ID ve parolayı birlikte kopyala"
                >
                  Kopyala
                </button>
              </div>
            </div>
            <div style={flatId}>
              {myId ? formatSessionId(myId) : engineSyncing ? '…' : '—'}
            </div>
            <div style={idGlow} aria-hidden />
          </div>

          <div style={passRow}>
            <div style={passField}>
              <div style={idPanelTop}>
                <span style={flatLabel}>Deekx parola</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button type="button" onClick={refreshPass} style={copyMini}>
                    Yenile
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyIdAndPass()}
                    disabled={!myId || !myPass}
                    style={copyMini}
                    title="ID ve parolayı birlikte kopyala"
                  >
                    Kopyala
                  </button>
                </div>
              </div>
              <input
                value={myPass}
                onChange={(e) => setMyPass(e.target.value.replace(/\D/g, '').slice(0, 12))}
                onBlur={savePass}
                placeholder="123456"
                inputMode="numeric"
                style={{ ...flatInputOnDark, letterSpacing: '0.18em' }}
                spellCheck={false}
                autoComplete="off"
              />
            </div>
          </div>
        </section>

        <section style={colConnect}>
          <div style={{ ...eyebrow, color: 'var(--dx-ink)' }}>
            <span style={{ ...liveDot, background: 'var(--dx-accent)', animation: 'none' }} />
            Bağlantı kur
          </div>
          <p style={{ ...colHint, color: 'var(--dx-ink-muted)' }}>
            ID + parolaayı yapıştırın veya girin. Enter: ID → parola → Bağlan.
          </p>

          <label style={fieldLabel}>Deekx ID</label>
          <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
            <input
              className="dx-conn-input"
              value={peerId}
              onChange={(e) => setPeerId(e.target.value)}
              onPaste={(e) => {
                const t = e.clipboardData.getData('text');
                if (t.includes(':') || t.includes('/') || t.includes('\n')) {
                  e.preventDefault();
                  applyPasteToConnect(t);
                  window.setTimeout(() => peerPassRef.current?.focus(), 0);
                }
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                if (!peerId.replace(/\s+/g, '')) {
                  onToast('Önce Deekx ID girin');
                  return;
                }
                peerPassRef.current?.focus();
              }}
              placeholder="Örn. 1935410842"
              style={{ ...input, flex: 1 }}
              autoFocus
            />
            <button
              type="button"
              onClick={() => void clearOrPasteId()}
              title={peerId.trim() ? 'Sil' : 'ID + parola yapıştır'}
              className="dx-conn-ghost"
              style={sideBtn}
            >
              {peerId.trim() ? 'Sil' : 'Yapıştır'}
            </button>
          </div>

          <label style={fieldLabel}>Deekx parola</label>
          <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
            <input
              ref={peerPassRef}
              className="dx-conn-input"
              value={peerPass}
              onChange={(e) => setPeerPass(e.target.value)}
              placeholder="Boş = kabul beklenir"
              style={{ ...input, flex: 1 }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  establish();
                }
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

          <div style={lanBlock}>
            <div style={lanHead}>
              <span style={fieldLabel}>Ağdaki Deekx’ler</span>
              <span style={lanHint}>
                {lanStatus === 'on'
                  ? lanPeers.length
                    ? `${lanPeers.length} cihaz`
                    : 'taranıyor…'
                  : lanStatus === 'err'
                    ? 'masaüstü gerekli'
                    : '—'}
              </span>
            </div>
            {lanPeers.length === 0 ? (
              <div style={lanEmpty}>
                Aynı ağda açık Deekx bulunamadı
              </div>
            ) : (
              <ul style={lanList}>
                {lanPeers.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => pickLanPeer(p)}
                      style={lanItem}
                      title={`${p.ip} · ${p.host}`}
                    >
                      <span style={lanName}>{p.name || p.host || 'Deekx'}</span>
                      <span style={lanId}>{formatSessionId(p.id)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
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
  height: '100%',
  padding: '16px 18px 18px',
  gap: 14,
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
  gap: 14,
  minHeight: 0,
  alignItems: 'stretch',
};

const colWait: CSSProperties = {
  padding: '22px 20px',
  display: 'flex',
  flexDirection: 'column',
  minWidth: 0,
  minHeight: 0,
  height: '100%',
  borderRadius: 14,
  background: 'linear-gradient(165deg, #0f1b2d 0%, #132338 48%, #0d3d3a 100%)',
  color: '#fff',
  boxShadow: '0 14px 36px rgba(15,27,45,0.18)',
  position: 'relative',
  overflow: 'hidden',
};

const colConnect: CSSProperties = {
  padding: '22px 20px',
  display: 'flex',
  flexDirection: 'column',
  minWidth: 0,
  minHeight: 0,
  height: '100%',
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

const liveDotWarn: CSSProperties = {
  ...liveDot,
  background: '#fbbf24',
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

const lanBlock: CSSProperties = {
  marginTop: 14,
  paddingTop: 12,
  borderTop: '1px solid var(--dx-border)',
};

const lanHead: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'baseline',
  marginBottom: 8,
};

const lanHint: CSSProperties = {
  fontSize: 11,
  fontWeight: 600,
  color: 'var(--dx-ink-muted)',
};

const lanEmpty: CSSProperties = {
  fontSize: 12,
  color: 'var(--dx-ink-muted)',
  padding: '10px 0 2px',
};

const lanList: CSSProperties = {
  listStyle: 'none',
  margin: 0,
  padding: 0,
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  maxHeight: 160,
  overflowY: 'auto',
};

const lanItem: CSSProperties = {
  width: '100%',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: 10,
  padding: '10px 12px',
  borderRadius: 10,
  border: '1px solid var(--dx-border)',
  background: 'var(--dx-bg)',
  textAlign: 'left',
  cursor: 'pointer',
};

const lanName: CSSProperties = {
  fontSize: 13,
  fontWeight: 700,
  color: 'var(--dx-ink)',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};

const lanId: CSSProperties = {
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 12,
  fontWeight: 700,
  letterSpacing: '0.04em',
  color: 'var(--dx-accent-strong)',
  flexShrink: 0,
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
