import type { Contact, OfferKind } from '../data/types';

const TITLES: Partial<Record<OfferKind, string>> = {
  support: 'Destek teklifi',
  view: 'İzleme teklifi',
  unattended: 'Sürekli erişim',
  file: 'Dosya transferi',
  terminal: 'Terminal',
  portForward: 'Port forward',
  camera: 'Kamera',
  rdp: 'RDP',
};

export function OfferAcceptModal({
  contact,
  kind,
  onAccept,
  onReject,
}: {
  contact: Contact;
  kind: OfferKind;
  onAccept: () => void;
  onReject: () => void;
}) {
  const title = TITLES[kind] || 'Bağlantı teklifi';
  const detail =
    kind === 'view'
      ? 'ekran izleme'
      : kind === 'support' || kind === 'unattended'
        ? 'uzak destek'
        : title.toLowerCase();

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        display: 'grid',
        placeItems: 'center',
        background: 'rgba(15, 27, 45, 0.4)',
        backdropFilter: 'blur(8px)',
        padding: 16,
      }}
    >
      <div
        style={{
          width: 'min(360px, 100%)',
          background: 'var(--dx-surface)',
          borderRadius: 18,
          padding: 22,
          boxShadow: 'var(--dx-shadow)',
          border: '1px solid var(--dx-border)',
          animation: 'dx-fade-up 0.22s ease',
        }}
      >
        <div
          style={{
            fontSize: 12,
            fontWeight: 600,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            color: 'var(--dx-accent)',
            marginBottom: 8,
          }}
        >
          Deekx
        </div>
        <h2 style={{ margin: '0 0 8px', fontSize: 18, fontWeight: 700 }}>{title}</h2>
        <p style={{ margin: '0 0 18px', fontSize: 14, color: 'var(--dx-ink-muted)', lineHeight: 1.5 }}>
          <strong style={{ color: 'var(--dx-ink)' }}>{contact.name}</strong> size {detail}{' '}
          teklifi gönderdi. Kabul ederseniz RustDesk oturumu başlar.
        </p>
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            type="button"
            onClick={onReject}
            style={{
              flex: 1,
              height: 42,
              borderRadius: 11,
              border: '1px solid var(--dx-border)',
              fontWeight: 600,
              color: 'var(--dx-ink-muted)',
            }}
          >
            Reddet
          </button>
          <button
            type="button"
            onClick={onAccept}
            style={{
              flex: 1,
              height: 42,
              borderRadius: 11,
              background: 'var(--dx-accent)',
              color: '#fff',
              fontWeight: 700,
            }}
          >
            Kabul Et
          </button>
        </div>
      </div>
    </div>
  );
}
