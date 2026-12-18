import { useCallback, useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { ConnectionHub } from './ConnectionHub';
import type { IncomingConnectMsg } from '../lib/localSession';
import { APP_NAME, APP_VERSION } from '../lib/config';
import {
  clearConnectionHistory,
  loadConnectionHistory,
  loadConnectionHistoryPreferCrm,
  type ConnectionHistoryEntry,
} from '../lib/connectionHistory';
import {
  createCrmConnectionRecord,
  crmLogout,
  fetchCrmCustomers,
  getCrmSession,
  getCrmTenants,
  getCurrentTenantId,
  isCrmConfigured,
  isCrmLoggedIn,
  loadRememberedLogin,
  saveRememberedLogin,
  setCurrentTenantId,
  type CrmCustomer,
  type CrmSession,
  type CrmTenant,
} from '../lib/crmApi';
import { deekxFirmaLogin } from '../lib/merkezApi';
import { useTenant } from '../saas/TenantContext';
import { EngineSetupPanel } from './EngineSetupPanel';
import { GuestSessionBanner } from './GuestSessionBanner';
import { stopGuestSession } from '../lib/guestSession';

type ConnTab = 'connect' | 'history' | 'crm' | 'engine';

export function ConnectionScreen({
  standalone = false,
  onEnterApp,
  onBack,
  onDirectConnect,
  onToast,
  onIncomingRequest,
}: {
  /** Ana kabuk: Listem’den ayrı tam ekran (overlay değil). */
  standalone?: boolean;
  /** Firma girişi sonrası Listem’e geç. */
  onEnterApp?: () => void;
  onBack?: () => void;
  onDirectConnect: (
    id: string,
    password: string,
    mode?: import('../lib/rustdesk').SessionMode
  ) => void;
  onToast: (msg: string) => void;
  onIncomingRequest?: (msg: IncomingConnectMsg) => void;
}) {
  const crmOn = isCrmConfigured();
  const { refresh: refreshTenantCtx } = useTenant();
  const [tab, setTab] = useState<ConnTab>('connect');
  const [history, setHistory] = useState<ConnectionHistoryEntry[]>(() =>
    loadConnectionHistory()
  );
  const [historySource, setHistorySource] = useState<'crm' | 'local'>('local');
  const [session, setSession] = useState<CrmSession | null>(() =>
    isCrmLoggedIn() ? getCrmSession() : null
  );
  const [tenants, setTenants] = useState<CrmTenant[]>(() => getCrmTenants());
  const [tenantId, setTenantId] = useState<string | null>(() => getCurrentTenantId());
  const [customers, setCustomers] = useState<CrmCustomer[]>([]);
  const [crmQ, setCrmQ] = useState('');
  const [crmLoading, setCrmLoading] = useState(false);
  const [linked, setLinked] = useState<CrmCustomer | null>(null);
  const [creatingId, setCreatingId] = useState<number | null>(null);
  const [prefillId, setPrefillId] = useState('');
  const remembered = loadRememberedLogin();
  const [loginUser, setLoginUser] = useState(() => remembered.kullaniciAdi);
  const [loginPass, setLoginPass] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginErr, setLoginErr] = useState('');
  const [preferCrm, setPreferCrm] = useState(() => remembered.preferCrm);
  const [tenantSlug, setTenantSlug] = useState(
    () => remembered.tenantSlug || 'arzeniq'
  );

  const loggedIn = !!session?.access_token;
  const currentTenant =
    tenants.find((t) => t.id === tenantId) ||
    (tenants.length === 1 ? tenants[0] : null);
  const needsTenantPick =
    loggedIn && tenants.length > 1 && !tenantId;
  /** Misafir bağlanabilir; firma girişi isteğe bağlı (sınırsız süre). */
  const [showFirmaLogin, setShowFirmaLogin] = useState(false);
  const gateLogin = !loggedIn && showFirmaLogin;

  const syncFromStorage = useCallback(() => {
    const s = getCrmSession();
    setSession(s);
    setTenants(getCrmTenants());
    setTenantId(getCurrentTenantId());
  }, []);

  const refreshHistory = useCallback(async () => {
    const wasCrm = crmOn && isCrmLoggedIn();
    try {
      const rows = await loadConnectionHistoryPreferCrm();
      setHistory(rows);
      setHistorySource(wasCrm ? 'crm' : 'local');
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      if (msg.includes('oturum') || msg.includes('giriş')) {
        setSession(null);
        onToast(msg);
      }
      setHistory(loadConnectionHistory());
      setHistorySource('local');
    }
  }, [crmOn, onToast]);

  useEffect(() => {
    if (tab === 'history' && !needsTenantPick) {
      void refreshHistory();
    }
  }, [tab, refreshHistory, needsTenantPick]);

  useEffect(() => {
    if (!crmOn || tab !== 'crm' || !loggedIn || needsTenantPick) return;
    let cancelled = false;
    (async () => {
      setCrmLoading(true);
      try {
        const rows = await fetchCrmCustomers(crmQ);
        if (!cancelled) setCustomers(rows);
      } catch (e) {
        if (!cancelled) {
          const msg = e instanceof Error ? e.message : 'CRM yüklenemedi';
          onToast(msg);
          if (msg.includes('oturum') || msg.includes('giriş')) {
            setSession(null);
          }
        }
      } finally {
        if (!cancelled) setCrmLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [crmOn, tab, crmQ, onToast, loggedIn, needsTenantPick]);

  const doLogin = async (e?: FormEvent) => {
    e?.preventDefault();
    setLoginErr('');
    if (!loginUser.trim() || !loginPass) {
      setLoginErr('Kullanıcı adı ve şifre gerekli');
      return;
    }
    setLoginBusy(true);
    try {
      const s = await deekxFirmaLogin(loginUser, loginPass, {
        preferCrm,
        tenantSlug: tenantSlug || undefined,
      });
      setSession(s);
      setTenants(s.tenants);
      setTenantId(s.currentTenantId);
      setLoginPass('');
      refreshTenantCtx();
      stopGuestSession(false);
      setShowFirmaLogin(false);
      saveRememberedLogin({
        kullaniciAdi: loginUser,
        tenantSlug,
        preferCrm,
      });
      const label = s.user.ad_soyad || s.user.kullanici_adi;
      onToast(
        `Firma girişi · ${label} · ${s.authSource === 'merkez' ? 'Merkez' : 'CRM'} · süre limiti kalktı`
      );
      if (s.tenants.length === 1 && s.tenants[0]) {
        setCurrentTenantId(s.tenants[0].id);
        setTenantId(s.tenants[0].id);
        refreshTenantCtx();
      }
      // Login sonrası Listem
      onEnterApp?.();
    } catch (err) {
      setLoginErr(err instanceof Error ? err.message : 'Giriş başarısız');
      setSession(null);
    } finally {
      setLoginBusy(false);
    }
  };

  const pickTenant = (t: CrmTenant) => {
    setCurrentTenantId(t.id);
    setTenantId(t.id);
    syncFromStorage();
    refreshTenantCtx();
    onToast(`${t.name} seçildi`);
  };

  const doLogout = () => {
    crmLogout();
    setSession(null);
    setTenants([]);
    setTenantId(null);
    setCustomers([]);
    setLinked(null);
    refreshTenantCtx();
    onToast('Firma oturumu kapatıldı');
  };

  const tabs: { id: ConnTab; label: string; hide?: boolean }[] = [
    { id: 'connect', label: 'Bağlan' },
    { id: 'history', label: 'Geçmiş' },
    { id: 'crm', label: 'CRM', hide: !crmOn },
    { id: 'engine', label: 'Motor' },
  ];

  const visibleTabs = tabs.filter((t) => !t.hide);
  const displayName =
    currentTenant?.name ||
    session?.user.ad_soyad ||
    session?.user.kullanici_adi ||
    '';

  const shellStyle: CSSProperties = standalone
    ? { ...dialog, ...dialogStandalone }
    : dialog;

  return (
    <div
      style={standalone ? overlayStandalone : overlay}
      onClick={standalone ? undefined : onBack}
    >
      <div
        role="dialog"
        aria-label="Bağlantı ekranı"
        className="dx-conn-dialog"
        onClick={(e) => e.stopPropagation()}
        style={shellStyle}
      >
        <header style={header}>
          {onBack && (
            <button type="button" onClick={onBack} style={backBtn} aria-label="Listeye dön">
              ←
            </button>
          )}
          <img
            src="/brand/deekx-logo.svg"
            alt={APP_NAME}
            style={{ height: 26, width: 'auto' }}
          />
          <span
            style={{
              marginLeft: 8,
              fontSize: 11,
              fontWeight: 800,
              color: 'var(--dx-ink-muted)',
              letterSpacing: '0.04em',
            }}
            title={`Deekx ${APP_VERSION}`}
          >
            v{APP_VERSION}
          </span>
          <div style={{ flex: 1 }} />
          {linked && loggedIn && (
            <div style={headerChip}>
              <span style={headerChipDot} />
              <span style={chipText}>{linked.cust_isim}</span>
            </div>
          )}
          {!linked && loggedIn && displayName && (
            <div
              style={{
                ...headerChip,
                background: 'var(--dx-surface-2)',
                color: 'var(--dx-ink-muted)',
              }}
            >
              <span style={{ ...headerChipDot, background: 'var(--dx-online)' }} />
              <span style={chipText}>{displayName}</span>
            </div>
          )}
          {loggedIn && onEnterApp && (
            <button
              type="button"
              onClick={onEnterApp}
              style={{
                ...headerLogout,
                color: 'var(--dx-accent-strong)',
                fontWeight: 800,
              }}
            >
              Liste
            </button>
          )}
          {!loggedIn && (
            <button
              type="button"
              onClick={() => setShowFirmaLogin(true)}
              style={{ ...headerLogout, color: 'var(--dx-accent-strong)', fontWeight: 800 }}
            >
              Firma girişi
            </button>
          )}
          {loggedIn && (
            <button
              type="button"
              onClick={() => {
                doLogout();
              }}
              style={headerLogout}
            >
              Çıkış
            </button>
          )}
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              title="Kapat — Listeye dön"
              aria-label="Kapat"
              style={{
                ...headerLogout,
                fontSize: 18,
                lineHeight: 1,
                padding: '0 8px',
                fontWeight: 700,
              }}
            >
              ×
            </button>
          )}
        </header>

        {!loggedIn && (
          <GuestSessionBanner onLoginClick={() => setShowFirmaLogin(true)} />
        )}
        {!loggedIn && !gateLogin && (
          <div
            style={{
              padding: '8px 14px',
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--dx-ink-muted)',
              background: 'var(--dx-bg)',
              borderBottom: '1px solid var(--dx-border)',
            }}
          >
            Loginsiz bağlantı max 3 dk (geri sayım). Firma girişi ile sınırsız.
          </div>
        )}

        {gateLogin && (
          <div style={firmaGate}>
            <div style={firmaCard}>
              <p style={firmaEyebrow}>Deekx kurumsal</p>
              <h2 style={loginTitle}>Firma girişi</h2>
              <p style={loginHint}>
                Merkez hesabı ile giriş (CRM zorunlu değil). İsterseniz CRM ile bağlanın.
                Giriş sonrası 3 dk süresi kalkar.
              </p>
              <form
                onSubmit={(e) => void doLogin(e)}
                style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
              >
                <label style={fieldLabel}>
                  Kullanıcı adı
                  <input
                    className="dx-conn-input"
                    value={loginUser}
                    onChange={(e) => setLoginUser(e.target.value)}
                    autoComplete="username"
                    style={searchInput}
                    autoFocus
                  />
                </label>
                <label style={fieldLabel}>
                  Şifre
                  <input
                    className="dx-conn-input"
                    type="password"
                    value={loginPass}
                    onChange={(e) => setLoginPass(e.target.value)}
                    autoComplete="current-password"
                    style={searchInput}
                  />
                </label>
                <label style={fieldLabel}>
                  Firma kodu (opsiyonel)
                  <input
                    className="dx-conn-input"
                    value={tenantSlug}
                    onChange={(e) => setTenantSlug(e.target.value)}
                    placeholder="örn. arzeniq"
                    style={searchInput}
                  />
                </label>
                {crmOn && (
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: 12,
                      fontWeight: 600,
                      color: 'var(--dx-ink-muted)',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={preferCrm}
                      onChange={(e) => setPreferCrm(e.target.checked)}
                    />
                    CRM hesabı ile giriş (EXFIN CRM)
                  </label>
                )}
                {loginErr && <div style={errBox}>{loginErr}</div>}
                <button
                  type="submit"
                  disabled={loginBusy}
                  className="dx-conn-primary"
                  style={primaryBtn}
                >
                  {loginBusy ? 'Giriş…' : preferCrm ? 'CRM ile giriş' : 'Firma girişi'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowFirmaLogin(false)}
                  style={{
                    marginTop: 4,
                    fontSize: 12,
                    fontWeight: 700,
                    color: 'var(--dx-ink-muted)',
                  }}
                >
                  Misafir devam (3 dk)
                </button>
              </form>
            </div>
          </div>
        )}

        {needsTenantPick && (
          <div style={firmaGate}>
            <div style={{ ...firmaCard, width: 'min(420px, 100%)' }}>
              <p style={firmaEyebrow}>Kiracı seçimi</p>
              <h2 style={loginTitle}>Firma seçin</h2>
              <p style={loginHint}>
                Hesabınıza bağlı birden fazla firma var. Devam etmek için birini seçin.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {tenants.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className="dx-conn-row"
                    onClick={() => pickTenant(t)}
                    style={tenantPickRow}
                  >
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: 5,
                        background: t.primaryColor || 'var(--dx-accent)',
                        flexShrink: 0,
                      }}
                    />
                    <span style={{ flex: 1, textAlign: 'left', fontWeight: 700, fontSize: 13 }}>
                      {t.name}
                    </span>
                    {t.slug && (
                      <span style={{ fontSize: 11, color: 'var(--dx-ink-faint)' }}>{t.slug}</span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {!gateLogin && !needsTenantPick && (
          <>
            <nav style={tabNav}>
              <div style={tabTrack}>
                {visibleTabs.map((t) => {
                  const active = tab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      className="dx-conn-tab"
                      onClick={() => {
                        if (t.id === 'crm' && !loggedIn) {
                          setShowFirmaLogin(true);
                          return;
                        }
                        setTab(t.id);
                      }}
                      style={{
                        ...tabBtn,
                        ...(active ? tabBtnActive : null),
                      }}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            </nav>

            {tab === 'connect' && (
              <ConnectionHub
                onDirectConnect={(id, pw, mode) => {
                  onDirectConnect(id, pw, mode);
                  void refreshHistory();
                }}
                onToast={onToast}
                onIncomingRequest={onIncomingRequest}
                linkedCustomer={linked}
                prefillRemoteId={prefillId}
                displayName={displayName}
              />
            )}

            {tab === 'history' && (
              <div style={pane}>
                <div style={paneHead}>
                  <span style={paneTitle}>
                    Önceki bağlantılar
                    {historySource === 'crm' ? ' · CRM' : ' · yerel'}
                  </span>
                  {history.length > 0 && historySource === 'local' && (
                    <button
                      type="button"
                      onClick={() => {
                        clearConnectionHistory();
                        void refreshHistory();
                      }}
                      style={dangerLink}
                    >
                      Temizle
                    </button>
                  )}
                </div>
                {history.length === 0 && (
                  <div style={emptyState}>
                    <div style={emptyIcon}>◷</div>
                    <p style={{ margin: 0, fontSize: 13, color: 'var(--dx-ink-faint)' }}>
                      Henüz bağlantı kaydı yok
                    </p>
                  </div>
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {history.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      className="dx-conn-row"
                      onClick={() => {
                        setPrefillId(h.remoteId);
                        if (h.customerId && h.customerName) {
                          setLinked({ id: h.customerId, cust_isim: h.customerName });
                        }
                        setTab('connect');
                        onToast(`ID ${h.remoteId} forma yazıldı`);
                      }}
                      style={histRow}
                    >
                      <div style={histId}>{h.remoteId}</div>
                      <div style={histMeta}>
                        {new Date(h.at).toLocaleString('tr-TR')}
                        {h.hadPassword ? ' · parola' : ' · onay'}
                        {h.customerName ? ` · ${h.customerName}` : ''}
                        {` · ${h.mode}`}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {tab === 'engine' && <EngineSetupPanel onToast={onToast} />}

            {tab === 'crm' && crmOn && (
              <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
                <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--dx-border)' }}>
                  <div style={sessionBar}>
                    <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--dx-ink-muted)' }}>
                      {displayName}
                      {session?.user.rol ? ` · ${session.user.rol}` : ''}
                    </span>
                    {tenants.length > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          setCurrentTenantId(null);
                          setTenantId(null);
                          refreshTenantCtx();
                        }}
                        style={{ ...dangerLink, color: 'var(--dx-accent-strong)' }}
                      >
                        Firma değiştir
                      </button>
                    )}
                  </div>
                  <input
                    className="dx-conn-input"
                    value={crmQ}
                    onChange={(e) => setCrmQ(e.target.value)}
                    placeholder="Firma / müşteri ara…"
                    style={{ ...searchInput, marginTop: 10 }}
                  />
                  {linked && (
                    <div style={linkedRow}>
                      Seçili firma:{' '}
                      <strong style={{ color: 'var(--dx-ink)' }}>{linked.cust_isim}</strong>
                      <button type="button" onClick={() => setLinked(null)} style={dangerLink}>
                        Kaldır
                      </button>
                      <button
                        type="button"
                        onClick={() => setTab('connect')}
                        style={{
                          marginLeft: 'auto',
                          fontSize: 11,
                          fontWeight: 700,
                          color: 'var(--dx-accent-strong)',
                        }}
                      >
                        Bağlan →
                      </button>
                    </div>
                  )}
                </div>
                <div
                  style={{
                    flex: 1,
                    overflow: 'auto',
                    padding: '10px 12px 14px',
                    background: 'var(--dx-bg)',
                  }}
                >
                  {crmLoading && (
                    <p style={{ textAlign: 'center', color: 'var(--dx-ink-faint)', fontSize: 13 }}>
                      Firmalar yükleniyor…
                    </p>
                  )}
                  {!crmLoading && customers.length === 0 && (
                    <div style={emptyState}>
                      <p style={{ margin: 0, fontSize: 13, color: 'var(--dx-ink-faint)' }}>
                        Firma bulunamadı
                      </p>
                    </div>
                  )}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {!crmLoading &&
                      customers.map((c) => {
                        const selected = linked?.id === c.id;
                        return (
                          <div
                            key={c.id}
                            className="dx-conn-row"
                            style={{
                              ...crmRow,
                              ...(selected
                                ? {
                                    borderColor: 'rgba(13,148,136,0.35)',
                                    background:
                                      'linear-gradient(90deg, rgba(13,148,136,0.08), transparent)',
                                  }
                                : null),
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setLinked(c);
                                onToast(`${c.cust_isim} seçildi`);
                              }}
                              style={{ flex: 1, textAlign: 'left', minWidth: 0 }}
                            >
                              <div style={{ fontWeight: 700, fontSize: 13 }}>{c.cust_isim}</div>
                              <div
                                style={{
                                  fontSize: 11,
                                  color: 'var(--dx-ink-muted)',
                                  marginTop: 2,
                                }}
                              >
                                {c.cust_kod || `#${c.id}`}
                                {c.cust_telefon ? ` · ${c.cust_telefon}` : ''}
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setLinked(c);
                                setTab('connect');
                                onToast(`${c.cust_isim} — bağlantıya geçildi`);
                              }}
                              className="dx-conn-ghost"
                              style={ghostAction}
                            >
                              Seç
                            </button>
                            <button
                              type="button"
                              disabled={creatingId === c.id}
                              className="dx-conn-primary"
                              onClick={async () => {
                                setCreatingId(c.id);
                                try {
                                  const r = await createCrmConnectionRecord({
                                    customerId: c.id,
                                    remoteId: prefillId || '—',
                                    note: 'Deekx bağlantı ekranından CRM kayıt',
                                  });
                                  onToast(`CRM kayıt açıldı${r.id ? ` #${r.id}` : ''}`);
                                  setLinked(c);
                                } catch (err) {
                                  const msg =
                                    err instanceof Error ? err.message : 'Kayıt açılamadı';
                                  onToast(msg);
                                  if (msg.includes('oturum') || msg.includes('giriş')) {
                                    setSession(null);
                                  }
                                } finally {
                                  setCreatingId(null);
                                }
                              }}
                              style={crmAction}
                            >
                              {creatingId === c.id ? '…' : 'Kayıt aç'}
                            </button>
                          </div>
                        );
                      })}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

const overlay: CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 45,
  display: 'grid',
  placeItems: 'center',
  padding: 16,
  background:
    'radial-gradient(900px 500px at 50% 20%, rgba(13,148,136,0.18), transparent 55%), rgba(15, 27, 45, 0.52)',
  backdropFilter: 'blur(8px)',
  WebkitBackdropFilter: 'blur(8px)',
};

const overlayStandalone: CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 1,
  display: 'flex',
  flexDirection: 'column',
  padding: 0,
  background: 'var(--dx-bg)',
};

const dialog: CSSProperties = {
  width: 'min(820px, 100%)',
  height: 'min(580px, calc(100dvh - 32px))',
  display: 'flex',
  flexDirection: 'column',
  background: 'var(--dx-surface)',
  borderRadius: 18,
  overflow: 'hidden',
  boxShadow: '0 28px 80px rgba(15,27,45,0.28), 0 0 0 1px rgba(255,255,255,0.08) inset',
  border: '1px solid rgba(15,27,45,0.08)',
};

/** Ana pencereyi tamamen doldur — içte yüzen kart yok. */
const dialogStandalone: CSSProperties = {
  width: '100%',
  height: '100%',
  maxWidth: 'none',
  maxHeight: 'none',
  borderRadius: 0,
  boxShadow: 'none',
  border: 'none',
};

const header: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  padding: '12px 14px',
  borderBottom: '1px solid var(--dx-border)',
  background: 'linear-gradient(180deg, #fff 0%, #f8fafb 100%)',
  flexShrink: 0,
};

const backBtn: CSSProperties = {
  width: 34,
  height: 34,
  borderRadius: 10,
  border: '1px solid var(--dx-border)',
  fontWeight: 700,
  fontSize: 16,
  color: 'var(--dx-ink)',
  background: 'var(--dx-surface)',
};

const headerChip: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 7,
  maxWidth: 200,
  fontSize: 11,
  fontWeight: 700,
  padding: '6px 10px',
  borderRadius: 999,
  background: 'var(--dx-accent-soft)',
  color: 'var(--dx-accent-strong)',
};

const headerChipDot: CSSProperties = {
  width: 6,
  height: 6,
  borderRadius: '50%',
  background: 'var(--dx-accent)',
  flexShrink: 0,
};

const chipText: CSSProperties = {
  maxWidth: 160,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
};

const headerLogout: CSSProperties = {
  fontSize: 11,
  fontWeight: 700,
  color: 'var(--dx-danger)',
  padding: '4px 8px',
};

const tabNav: CSSProperties = {
  padding: '10px 14px 0',
  background: 'var(--dx-bg)',
  flexShrink: 0,
};

const tabTrack: CSSProperties = {
  display: 'flex',
  gap: 4,
  padding: 4,
  borderRadius: 12,
  background: 'rgba(15,27,45,0.05)',
  border: '1px solid var(--dx-border)',
};

const tabBtn: CSSProperties = {
  flex: 1,
  height: 34,
  borderRadius: 9,
  fontWeight: 700,
  fontSize: 12.5,
  color: 'var(--dx-ink-muted)',
  transition: 'color 0.15s, background 0.15s, box-shadow 0.15s',
};

const tabBtnActive: CSSProperties = {
  color: 'var(--dx-accent-strong)',
  background: 'var(--dx-surface)',
  boxShadow: '0 1px 3px rgba(15,27,45,0.08)',
};

const pane: CSSProperties = {
  flex: 1,
  overflow: 'auto',
  padding: '14px 16px 16px',
  background: 'var(--dx-bg)',
};

const paneHead: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  marginBottom: 12,
};

const paneTitle: CSSProperties = {
  fontSize: 12,
  color: 'var(--dx-ink-muted)',
  fontWeight: 700,
  letterSpacing: '0.02em',
};

const dangerLink: CSSProperties = {
  fontSize: 11,
  fontWeight: 700,
  color: 'var(--dx-danger)',
};

const emptyState: CSSProperties = {
  textAlign: 'center',
  padding: '48px 16px',
};

const emptyIcon: CSSProperties = {
  fontSize: 28,
  color: 'var(--dx-ink-faint)',
  marginBottom: 8,
  opacity: 0.5,
};

const histRow: CSSProperties = {
  width: '100%',
  textAlign: 'left',
  padding: '13px 14px',
  borderRadius: 12,
  border: '1px solid var(--dx-border)',
  background: 'var(--dx-surface)',
  transition: 'border-color 0.15s, background 0.15s',
};

const histId: CSSProperties = {
  fontWeight: 800,
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontSize: 14,
  letterSpacing: '0.04em',
};

const histMeta: CSSProperties = {
  fontSize: 11,
  color: 'var(--dx-ink-muted)',
  marginTop: 4,
  lineHeight: 1.4,
};

const searchInput: CSSProperties = {
  width: '100%',
  height: 42,
  borderRadius: 10,
  border: '1px solid var(--dx-border)',
  padding: '0 14px',
  fontSize: 13,
  background: 'var(--dx-bg)',
  outline: 'none',
  transition: 'border-color 0.15s, box-shadow 0.15s',
  marginTop: 6,
};

const fieldLabel: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  fontSize: 11,
  fontWeight: 700,
  color: 'var(--dx-ink-muted)',
};

const firmaGate: CSSProperties = {
  flex: 1,
  display: 'grid',
  placeItems: 'center',
  padding: 24,
  background:
    'radial-gradient(560px 280px at 50% 0%, rgba(13,148,136,0.12), transparent 55%), linear-gradient(180deg, #f0fdfa 0%, var(--dx-bg) 55%)',
};

const firmaCard: CSSProperties = {
  width: 'min(380px, 100%)',
  padding: '26px 22px',
  borderRadius: 16,
  background: 'var(--dx-surface)',
  border: '1px solid var(--dx-border)',
  boxShadow: '0 16px 40px rgba(15,27,45,0.08)',
};

const firmaEyebrow: CSSProperties = {
  margin: 0,
  fontSize: 11,
  fontWeight: 800,
  letterSpacing: '0.08em',
  textTransform: 'uppercase',
  color: 'var(--dx-accent-strong)',
};

const loginTitle: CSSProperties = {
  margin: '6px 0 0',
  fontSize: 20,
  fontWeight: 800,
  letterSpacing: '-0.03em',
};

const loginHint: CSSProperties = {
  margin: '8px 0 18px',
  fontSize: 12,
  color: 'var(--dx-ink-muted)',
  lineHeight: 1.45,
};

const errBox: CSSProperties = {
  fontSize: 12,
  fontWeight: 600,
  color: 'var(--dx-danger)',
  background: 'rgba(220,38,38,0.08)',
  padding: '8px 10px',
  borderRadius: 8,
};

const primaryBtn: CSSProperties = {
  height: 44,
  borderRadius: 10,
  background: 'linear-gradient(135deg, #0d9488, #0f766e)',
  color: '#fff',
  fontWeight: 800,
  fontSize: 14,
  boxShadow: '0 8px 20px rgba(13,148,136,0.28)',
  transition: 'transform 0.12s, filter 0.12s',
};

const tenantPickRow: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  width: '100%',
  padding: '12px 14px',
  borderRadius: 12,
  border: '1px solid var(--dx-border)',
  background: 'var(--dx-bg)',
};

const sessionBar: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
};

const linkedRow: CSSProperties = {
  marginTop: 10,
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  fontSize: 12,
  fontWeight: 600,
  color: 'var(--dx-ink-muted)',
  flexWrap: 'wrap',
};

const crmRow: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '11px 12px',
  borderRadius: 12,
  border: '1px solid var(--dx-border)',
  background: 'var(--dx-surface)',
  transition: 'border-color 0.15s, background 0.15s',
};

const ghostAction: CSSProperties = {
  height: 34,
  padding: '0 10px',
  borderRadius: 8,
  border: '1px solid var(--dx-border)',
  background: 'transparent',
  color: 'var(--dx-ink-muted)',
  fontWeight: 700,
  fontSize: 11,
  whiteSpace: 'nowrap',
};

const crmAction: CSSProperties = {
  height: 34,
  padding: '0 12px',
  borderRadius: 8,
  background: 'linear-gradient(135deg, #0d9488, #0f766e)',
  color: '#fff',
  fontWeight: 700,
  fontSize: 11,
  whiteSpace: 'nowrap',
  boxShadow: '0 4px 12px rgba(13,148,136,0.22)',
  transition: 'transform 0.12s, filter 0.12s',
};
