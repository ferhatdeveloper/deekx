import { useMemo, useState } from 'react';
import type { IncomingConnectMsg } from '../lib/localSession';
import { publishIncoming } from '../lib/localSession';
import {
  DEFAULT_CM_PERMISSIONS,
  acceptEngineCm,
  disconnectEngineCm,
  rejectEngineCm,
  toggleEngineCmPermission,
  type EngineCmPermissions,
} from '../lib/engineCm';

const PERM_ITEMS: {
  key: keyof EngineCmPermissions;
  label: string;
  hint: string;
}[] = [
  { key: 'keyboard', label: 'Klavye', hint: 'Klavye ve fare' },
  { key: 'file', label: 'Dosya', hint: 'Dosya kopyala / yapıştır' },
  { key: 'audio', label: 'Ses', hint: 'Ses aktarımı' },
  { key: 'clipboard', label: 'Pano', hint: 'Pano paylaşımı' },
  { key: 'restart', label: 'Yeniden başlat', hint: 'Uzaktan yeniden başlatma' },
  { key: 'recording', label: 'Kayıt', hint: 'Oturum kaydı' },
  { key: 'privacy_mode', label: 'Gizlilik', hint: 'Gizlilik modu' },
  { key: 'block_input', label: 'Kilitle', hint: 'Yerel girişi engelle' },
];

export function IncomingAcceptDialog({
  request,
  onDone,
}: {
  request: IncomingConnectMsg;
  onDone: () => void;
}) {
  const engine = !!request.engine;
  const authorized = !!request.authorized;
  const [perms, setPerms] = useState<EngineCmPermissions>(
    request.permissions || DEFAULT_CM_PERMISSIONS
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const peerName = request.fromLabel || 'Deekx yetkili';
  const peerId = request.peerId || '';
  const initial = (peerName.trim()[0] || 'D').toUpperCase();

  const subtitle = useMemo(() => {
    if (authorized) return 'Uzak oturum bağlı. İzinleri Deekx üzerinden yönetebilirsiniz.';
    return 'Cihazınıza erişim isteniyor. Kabul ederseniz uzak oturum başlar.';
  }, [authorized]);

  const respondLocal = (accepted: boolean) => {
    publishIncoming({
      ...request,
      type: accepted ? 'accepted' : 'rejected',
    });
    onDone();
  };

  const respondEngine = async (accepted: boolean) => {
    setBusy(true);
    setErr('');
    const r = accepted ? await acceptEngineCm() : await rejectEngineCm();
    setBusy(false);
    if (!r.ok) {
      setErr(r.error || 'İşlem tamamlanamadı');
      return;
    }
    onDone();
  };

  const onToggle = async (key: keyof EngineCmPermissions) => {
    const next = !perms[key];
    setPerms((p) => ({ ...p, [key]: next }));
    if (engine) {
      await toggleEngineCmPermission(key);
    }
  };

  const onDisconnect = async () => {
    setBusy(true);
    const r = await disconnectEngineCm();
    setBusy(false);
    if (!r.ok) {
      setErr(r.error || 'Oturum kesilemedi');
      return;
    }
    onDone();
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 80,
        display: 'grid',
        placeItems: 'center',
        background: 'rgba(15, 27, 45, 0.45)',
        backdropFilter: 'blur(8px)',
        padding: 16,
      }}
    >
      <div
        style={{
          width: 'min(380px, 100%)',
          background: 'var(--dx-surface)',
          borderRadius: 18,
          overflow: 'hidden',
          boxShadow: 'var(--dx-shadow)',
          border: '1px solid var(--dx-border)',
          animation: 'dx-fade-up 0.2s ease',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '12px 16px',
            borderBottom: '1px solid var(--dx-border)',
            background: 'linear-gradient(180deg, #f0fdfa, #fff)',
          }}
        >
          <img src="/brand/deekx-mark.svg" alt="Deekx" width={28} height={28} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 800, fontSize: 14, color: 'var(--dx-ink)' }}>Deekx</div>
            <div
              style={{
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                color: 'var(--dx-accent)',
              }}
            >
              {authorized ? 'Bağlı oturum' : 'Gelen bağlantı'}
            </div>
          </div>
        </div>

        <div style={{ padding: 18 }}>
          <div
            style={{
              display: 'flex',
              gap: 12,
              alignItems: 'center',
              padding: 12,
              borderRadius: 14,
              background: 'linear-gradient(135deg, #0d9488, #0f766e)',
              color: '#fff',
              marginBottom: 14,
            }}
          >
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: 12,
                background: 'rgba(255,255,255,0.18)',
                display: 'grid',
                placeItems: 'center',
                fontWeight: 800,
                fontSize: 26,
              }}
            >
              {initial}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 800, fontSize: 16 }}>{peerName}</div>
              {peerId ? (
                <div style={{ fontSize: 12, opacity: 0.9, fontFamily: 'ui-monospace, Menlo, monospace' }}>
                  {peerId}
                </div>
              ) : null}
              <div style={{ fontSize: 12, marginTop: 4, opacity: 0.95 }}>{subtitle}</div>
            </div>
          </div>

          <div
            style={{
              fontSize: 13,
              fontWeight: 800,
              textAlign: 'center',
              marginBottom: 10,
              color: 'var(--dx-ink)',
            }}
          >
            İzinler
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4, 1fr)',
              gap: 8,
              marginBottom: 16,
            }}
          >
            {PERM_ITEMS.map((item) => {
              const on = perms[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  title={item.hint}
                  onClick={() => void onToggle(item.key)}
                  style={{
                    border: 'none',
                    borderRadius: 12,
                    padding: '10px 4px 8px',
                    background: on ? 'var(--dx-accent)' : '#64748b',
                    color: '#fff',
                    cursor: 'pointer',
                    minHeight: 64,
                  }}
                >
                  <div style={{ fontSize: 11, fontWeight: 800 }}>{item.label}</div>
                  <div style={{ fontSize: 10, opacity: 0.85, marginTop: 2 }}>{on ? 'Açık' : 'Kapalı'}</div>
                </button>
              );
            })}
          </div>

          {err ? (
            <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--dx-danger)' }}>{err}</p>
          ) : null}

          {authorized ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void onDisconnect()}
              style={{
                width: '100%',
                height: 44,
                borderRadius: 12,
                border: 'none',
                background: 'var(--dx-danger)',
                color: '#fff',
                fontWeight: 800,
              }}
            >
              Bağlantıyı kes
            </button>
          ) : (
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="button"
                disabled={busy}
                onClick={() => (engine ? void respondEngine(false) : respondLocal(false))}
                style={{
                  flex: 1,
                  height: 44,
                  borderRadius: 12,
                  border: '1px solid var(--dx-border)',
                  fontWeight: 700,
                  color: 'var(--dx-ink-muted)',
                  background: '#fff',
                }}
              >
                Reddet
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => (engine ? void respondEngine(true) : respondLocal(true))}
                style={{
                  flex: 1,
                  height: 44,
                  borderRadius: 12,
                  border: 'none',
                  background: 'var(--dx-accent)',
                  color: '#fff',
                  fontWeight: 800,
                }}
              >
                Kabul Et
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
