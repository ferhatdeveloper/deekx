import { useState, type CSSProperties } from 'react';
import { APP_NAME } from '../lib/config';
import type { ConnectionRequest } from '../data/requests';
import { newRequestId } from '../data/requests';

export function ClientRequestPage({
  onSubmit,
  onBackToTech,
}: {
  onSubmit: (req: ConnectionRequest) => void;
  onBackToTech?: () => void;
}) {
  const [userName, setUserName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [remoteId, setRemoteId] = useState('');
  const [accessPassword, setAccessPassword] = useState('');
  const [note, setNote] = useState('');
  const [sent, setSent] = useState(false);

  const can =
    userName.trim().length > 0 &&
    companyName.trim().length > 0 &&
    remoteId.trim().length > 0 &&
    accessPassword.trim().length > 0;

  const send = () => {
    if (!can) return;
    onSubmit({
      id: newRequestId(),
      userName: userName.trim(),
      companyName: companyName.trim(),
      remoteId: remoteId.trim().replace(/\s+/g, ''),
      accessPassword: accessPassword.trim(),
      note: note.trim() || undefined,
      status: 'waiting',
      createdAt: new Date().toISOString(),
    });
    setSent(true);
  };

  if (sent) {
    return (
      <div style={shell}>
        <div style={card}>
          <div style={brand}>{APP_NAME}</div>
          <h1 style={{ margin: '8px 0 10px', fontSize: 22 }}>Talebiniz alındı</h1>
          <p style={{ margin: 0, color: 'var(--dx-ink-muted)', fontSize: 14, lineHeight: 1.5 }}>
            Yetkililer <strong>Bağlantı talep edenler</strong> listesinde sizi görecek. Sürekli
            erişim parolanız ile bağlanabilirler — bu pencereyi açık tutabilirsiniz.
          </p>
          <button
            type="button"
            onClick={() => {
              setSent(false);
              setNote('');
            }}
            style={{ ...primaryBtn, marginTop: 18 }}
          >
            Yeni talep
          </button>
          {onBackToTech && (
            <button type="button" onClick={onBackToTech} style={{ ...ghostBtn, marginTop: 10 }}>
              Yetkili ekranına dön
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div style={shell}>
      <div style={card}>
        <div style={brand}>{APP_NAME} · Müşteri</div>
        <h1 style={{ margin: '8px 0 6px', fontSize: 22 }}>Bağlantı talebi</h1>
        <p style={{ margin: '0 0 16px', color: 'var(--dx-ink-muted)', fontSize: 13, lineHeight: 1.45 }}>
          Adınızı ve firma adınızı yazın. Yetkili, verdiğiniz sürekli erişim parolası ile
          bilgisayarınıza bağlanır.
        </p>

        <Field label="Kullanıcı adı *" value={userName} onChange={setUserName} placeholder="Ad Soyad" autoFocus />
        <Field label="Firma adı *" value={companyName} onChange={setCompanyName} placeholder="Firma / şube" />
        <Field
          label="Uzak ID *"
          value={remoteId}
          onChange={(v) => setRemoteId(v.replace(/\s+/g, ''))}
          placeholder="Ekranınızdaki ID"
          mono
        />
        <Field
          label="Sürekli erişim parolası *"
          value={accessPassword}
          onChange={setAccessPassword}
          placeholder="Yetkilinin kullanacağı parola"
          type="password"
        />
        <Field label="Not (opsiyonel)" value={note} onChange={setNote} placeholder="örn. Yazıcı sorunu" />

        <button type="button" disabled={!can} onClick={send} style={{ ...primaryBtn, opacity: can ? 1 : 0.45 }}>
          Destek talep et
        </button>
        {onBackToTech && (
          <button type="button" onClick={onBackToTech} style={{ ...ghostBtn, marginTop: 10 }}>
            Yetkili ekranı
          </button>
        )}
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  mono,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  mono?: boolean;
  autoFocus?: boolean;
}) {
  return (
    <label style={{ display: 'block', marginBottom: 12 }}>
      <span style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--dx-ink-muted)', marginBottom: 5 }}>
        {label}
      </span>
      <input
        type={type}
        value={value}
        autoFocus={autoFocus}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        style={{
          width: '100%',
          height: 42,
          borderRadius: 11,
          border: '1px solid var(--dx-border)',
          padding: '0 12px',
          background: 'var(--dx-bg)',
          fontFamily: mono ? 'ui-monospace, monospace' : 'inherit',
        }}
      />
    </label>
  );
}

const shell: CSSProperties = {
  minHeight: '100%',
  display: 'grid',
  placeItems: 'center',
  padding: 16,
};

const card: CSSProperties = {
  width: 'min(400px, 100%)',
  background: 'var(--dx-surface)',
  borderRadius: 20,
  padding: 24,
  boxShadow: 'var(--dx-shadow)',
  border: '1px solid var(--dx-border)',
  animation: 'dx-fade-up 0.3s ease',
};

const brand: CSSProperties = {
  fontSize: 12,
  fontWeight: 700,
  letterSpacing: '0.08em',
  textTransform: 'uppercase',
  color: 'var(--dx-accent)',
};

const primaryBtn: CSSProperties = {
  width: '100%',
  height: 44,
  borderRadius: 12,
  background: 'var(--dx-accent)',
  color: '#fff',
  fontWeight: 700,
  fontSize: 14,
};

const ghostBtn: CSSProperties = {
  width: '100%',
  height: 40,
  borderRadius: 12,
  border: '1px solid var(--dx-border)',
  fontWeight: 600,
  color: 'var(--dx-ink-muted)',
  fontSize: 13,
};
