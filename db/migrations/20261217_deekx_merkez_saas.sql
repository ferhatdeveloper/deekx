-- =============================================================================
-- Deekx SaaS — MERKEZ (central) PostgreSQL — standalone product schema
-- DB: merkez_db  (NOT finpos_crm)
-- =============================================================================
-- Apply:
--   psql -d merkez_db -v ON_ERROR_STOP=1 -f db/migrations/20261217_deekx_merkez_saas.sql
--   (veya RetailEX: database/scripts/merkez_deekx_saas.sql — aynı içerik)
-- PostgREST: dosya sonunda NOTIFY pgrst; yoksa merkez PostgREST Restart.
--
-- Deekx frontend:
--   VITE_MERKEZ_API_BASE=https://<merkez-postgrest>/   (örn. api.retailex.app veya merkez API)
--   Login: POST {VITE_MERKEZ_API_BASE}/rpc/deekx_auth_login
--          body: {"kullanici_adi_in":"admin","sifre_in":"admin123","tenant_slug_in":"demo"}
--   Sonraki çağrılar: Authorization: Bearer <access_token>
--     veya RPC parametresi p_token / token_in
-- CRM opsiyonel: tenant.crm_api_base + tenant.crm_linked (finpos_crm değil, harici bağ)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- PostgREST roller (yoksa oluştur)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- JWT helpers (CRM ile aynı imza; yoksa oluştur — app.jwt_secret / PGRST_JWT_SECRET)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION deekx_url_encode(data BYTEA)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT translate(encode(data, 'base64'), E'+/=\n', '-_');
$$;

CREATE OR REPLACE FUNCTION deekx_algorithm_sign(signables TEXT, secret TEXT, algorithm TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT deekx_url_encode(hmac(signables::bytea, secret::bytea,
    CASE WHEN algorithm = 'HS256' THEN 'sha256'
         WHEN algorithm = 'HS384' THEN 'sha384'
         WHEN algorithm = 'HS512' THEN 'sha512'
         ELSE 'sha256'
    END));
$$;

CREATE OR REPLACE FUNCTION deekx_jwt_sign(payload JSON, secret TEXT, algorithm TEXT DEFAULT 'HS256')
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  WITH header AS (
    SELECT deekx_url_encode(convert_to('{"alg":"' || algorithm || '","typ":"JWT"}', 'utf8')) AS data
  ),
  payload_encoded AS (
    SELECT deekx_url_encode(convert_to(payload::text, 'utf8')) AS data
  ),
  signables AS (
    SELECT header.data || '.' || payload_encoded.data AS data FROM header, payload_encoded
  )
  SELECT signables.data || '.' || deekx_algorithm_sign(signables.data, secret, algorithm)
  FROM signables;
$$;

-- Genel sign() varsa CRM ile paylaşılabilir; yoksa deekx_jwt_sign kullanılır.
DO $$
BEGIN
  IF to_regprocedure('public.sign(json,text,text)') IS NULL
     AND to_regprocedure('public.sign(json,text)') IS NULL THEN
    CREATE OR REPLACE FUNCTION public.sign(payload JSON, secret TEXT, algorithm TEXT DEFAULT 'HS256')
    RETURNS TEXT
    LANGUAGE sql
    IMMUTABLE
    AS $fn$
      SELECT deekx_jwt_sign(payload, secret, algorithm);
    $fn$;
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 1) Tables
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS deekx_tenant (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            TEXT NOT NULL,
  name            TEXT NOT NULL,
  accent_color    TEXT,
  logo_url        TEXT,
  id_server       TEXT NOT NULL DEFAULT 'id.exfinpdks.com',
  pub_key         TEXT,
  plan            TEXT NOT NULL DEFAULT 'free'
                    CHECK (plan IN ('free', 'pro', 'enterprise')),
  crm_api_base    TEXT,                              -- opsiyonel EXFIN CRM API (örn. https://crm.exfinpdks.com/api)
  crm_linked      BOOLEAN NOT NULL DEFAULT FALSE,
  aktif           BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT deekx_tenant_slug_format CHECK (
    slug ~ '^[a-z0-9]([a-z0-9-]{0,62}[a-z0-9])?$'
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_deekx_tenant_slug
  ON deekx_tenant (lower(slug));

COMMENT ON TABLE deekx_tenant IS
  'Deekx SaaS kiracı (merkez_db). CRM müşteri tablosu değil; white-label destek firması.';
COMMENT ON COLUMN deekx_tenant.crm_api_base IS
  'Opsiyonel CRM PostgREST tabanı; boş = CRM kapalı. Deekx VITE_CRM_API_BASE ile karıştırma — tenant bazlı.';
COMMENT ON COLUMN deekx_tenant.crm_linked IS
  'TRUE ise CRM entegrasyonu aktif (crm_api_base dolu olmalı).';
COMMENT ON COLUMN deekx_tenant.id_server IS
  'RustDesk ID sunucusu (varsayılan id.exfinpdks.com).';

-- Tek kullanıcı tablosu (tenant membership merged)
CREATE TABLE IF NOT EXISTS deekx_user (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL REFERENCES deekx_tenant(id) ON DELETE CASCADE,
  kullanici_adi   TEXT NOT NULL,
  sifre_plain     TEXT NOT NULL,                     -- MVP: CRM tbl_kullanici stili
  ad_soyad        TEXT,
  email           TEXT,
  rol             TEXT NOT NULL DEFAULT 'agent'
                    CHECK (rol IN ('owner', 'admin', 'agent', 'viewer')),
  aktif           BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT deekx_user_ka_nonempty CHECK (length(trim(kullanici_adi)) > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_deekx_user_tenant_ka
  ON deekx_user (tenant_id, lower(trim(kullanici_adi)));

CREATE INDEX IF NOT EXISTS idx_deekx_user_ka_lookup
  ON deekx_user (lower(trim(kullanici_adi)));

COMMENT ON TABLE deekx_user IS
  'Deekx tenant kullanıcısı (merkez). kullanici_adi tenant içinde unique.';

-- Oturum (opaque token; PostgREST JWT yoksa / merkez secret paylaşılmıyorsa)
CREATE TABLE IF NOT EXISTS deekx_session (
  token           TEXT PRIMARY KEY,
  user_id         UUID NOT NULL REFERENCES deekx_user(id) ON DELETE CASCADE,
  tenant_id       UUID NOT NULL REFERENCES deekx_tenant(id) ON DELETE CASCADE,
  exp             TIMESTAMPTZ NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_deekx_session_user
  ON deekx_session (user_id);

CREATE INDEX IF NOT EXISTS idx_deekx_session_exp
  ON deekx_session (exp);

COMMENT ON TABLE deekx_session IS
  'Deekx oturum token (opaque). deekx_auth_login yazar; deekx_auth_me / RPC auth okur.';

CREATE TABLE IF NOT EXISTS deekx_connection_history (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL REFERENCES deekx_tenant(id) ON DELETE CASCADE,
  user_sub        TEXT NOT NULL,                     -- kullanici_adi
  remote_id       TEXT NOT NULL,
  mode            TEXT NOT NULL DEFAULT 'direct',
  had_password    BOOLEAN NOT NULL DEFAULT FALSE,
  cust_id         INTEGER,                           -- CRM cust id (FK yok — merkez standalone)
  customer_name   TEXT,
  at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_deekx_history_tenant_at
  ON deekx_connection_history (tenant_id, at DESC);

CREATE INDEX IF NOT EXISTS idx_deekx_history_user_sub
  ON deekx_connection_history (tenant_id, lower(user_sub), at DESC);

COMMENT ON TABLE deekx_connection_history IS
  'Deekx uzak bağlantı geçmişi (tenant-scoped, merkez_db).';

CREATE TABLE IF NOT EXISTS deekx_connection_request (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id       UUID NOT NULL REFERENCES deekx_tenant(id) ON DELETE CASCADE,
  user_name       TEXT NOT NULL,
  company_name    TEXT NOT NULL DEFAULT '',
  remote_id       TEXT NOT NULL,
  access_password TEXT NOT NULL DEFAULT '',
  note            TEXT,
  status          TEXT NOT NULL DEFAULT 'waiting'
                    CHECK (status IN ('waiting', 'connected', 'closed')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_deekx_request_tenant_created
  ON deekx_connection_request (tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_deekx_request_tenant_status
  ON deekx_connection_request (tenant_id, status, created_at DESC);

COMMENT ON TABLE deekx_connection_request IS
  'İstemci bağlantı talepleri (tenant-scoped, merkez_db).';

-- ---------------------------------------------------------------------------
-- 2) RLS — tablolara doğrudan erişim yok; yalnızca SECURITY DEFINER RPC
-- ---------------------------------------------------------------------------

ALTER TABLE deekx_tenant ENABLE ROW LEVEL SECURITY;
ALTER TABLE deekx_user ENABLE ROW LEVEL SECURITY;
ALTER TABLE deekx_session ENABLE ROW LEVEL SECURITY;
ALTER TABLE deekx_connection_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE deekx_connection_request ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON deekx_tenant FROM PUBLIC, anon, authenticated;
REVOKE ALL ON deekx_user FROM PUBLIC, anon, authenticated;
REVOKE ALL ON deekx_session FROM PUBLIC, anon, authenticated;
REVOKE ALL ON deekx_connection_history FROM PUBLIC, anon, authenticated;
REVOKE ALL ON deekx_connection_request FROM PUBLIC, anon, authenticated;

GRANT ALL ON deekx_tenant TO service_role;
GRANT ALL ON deekx_user TO service_role;
GRANT ALL ON deekx_session TO service_role;
GRANT ALL ON deekx_connection_history TO service_role;
GRANT ALL ON deekx_connection_request TO service_role;

-- service_role bypass; authenticated için boş policy = tablo erişimi yok (RPC kullan)
DROP POLICY IF EXISTS deekx_tenant_deny ON deekx_tenant;
DROP POLICY IF EXISTS deekx_user_deny ON deekx_user;
DROP POLICY IF EXISTS deekx_session_deny ON deekx_session;
DROP POLICY IF EXISTS deekx_history_deny ON deekx_connection_history;
DROP POLICY IF EXISTS deekx_request_deny ON deekx_connection_request;

-- ---------------------------------------------------------------------------
-- 3) Auth helpers
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION deekx_jwt_secret()
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v TEXT;
BEGIN
  v := NULLIF(trim(coalesce(current_setting('app.jwt_secret', true), '')), '');
  IF v IS NULL THEN
    v := NULLIF(trim(coalesce(current_setting('app.deekx_jwt_secret', true), '')), '');
  END IF;
  IF v IS NULL OR length(v) < 16 THEN
    -- Merkez MVP fallback — prod'da ALTER DATABASE merkez_db SET app.jwt_secret = '...'
    v := 'deekx-merkez-mvp-secret-change-me-32b';
  END IF;
  RETURN v;
END;
$$;

CREATE OR REPLACE FUNCTION deekx_bearer_from_request()
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auth TEXT;
  v_claims JSON;
  v_sub TEXT;
BEGIN
  -- 1) Authorization: Bearer …
  BEGIN
    v_auth := coalesce(
      current_setting('request.headers', true)::json->>'authorization',
      current_setting('request.headers', true)::json->>'Authorization',
      ''
    );
  EXCEPTION WHEN OTHERS THEN
    v_auth := '';
  END;

  IF v_auth ~* '^\s*bearer\s+' THEN
    RETURN NULLIF(trim(regexp_replace(v_auth, '^\s*[Bb]earer\s+', '')), '');
  END IF;

  -- 2) PostgREST JWT claims (role switch sonrası)
  BEGIN
    v_claims := current_setting('request.jwt.claims', true)::json;
    v_sub := NULLIF(trim(coalesce(v_claims->>'sub', '')), '');
    IF v_sub IS NOT NULL AND coalesce(v_claims->>'deekx', '') = '1' THEN
      -- JWT kullanılıyor; token header'da yoksa claims yeterli — sentinel
      RETURN NULL;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION deekx_session_row(p_token TEXT DEFAULT NULL)
RETURNS TABLE (
  user_id UUID,
  tenant_id UUID,
  kullanici_adi TEXT,
  rol TEXT,
  ad_soyad TEXT,
  email TEXT,
  exp TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_token TEXT;
  v_claims JSON;
  v_sub TEXT;
  v_tid UUID;
  v_uid UUID;
BEGIN
  v_token := NULLIF(trim(coalesce(p_token, '')), '');
  IF v_token IS NULL THEN
    v_token := deekx_bearer_from_request();
  END IF;

  IF v_token IS NOT NULL THEN
    RETURN QUERY
    SELECT
      u.id,
      u.tenant_id,
      u.kullanici_adi,
      u.rol,
      u.ad_soyad,
      u.email,
      s.exp
    FROM deekx_session s
    JOIN deekx_user u ON u.id = s.user_id
    JOIN deekx_tenant t ON t.id = s.tenant_id
    WHERE s.token = v_token
      AND s.exp > NOW()
      AND u.aktif IS TRUE
      AND t.aktif IS TRUE
    LIMIT 1;

    IF FOUND THEN
      RETURN;
    END IF;

    -- JWT token (3 parçalı) — session satırı olmadan claims doğrula
    IF v_token ~ '^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$' THEN
      BEGIN
        -- payload decode (base64url)
        v_claims := convert_from(
          decode(
            translate(split_part(v_token, '.', 2), '-_', '+/')
            || repeat('=', (4 - length(translate(split_part(v_token, '.', 2), '-_', '+/')) % 4) % 4),
            'base64'
          ),
          'utf8'
        )::json;

        IF coalesce((v_claims->>'exp')::bigint, 0) < extract(epoch from now())::bigint THEN
          RETURN;
        END IF;
        IF coalesce(v_claims->>'deekx', '') <> '1' THEN
          RETURN;
        END IF;

        v_sub := NULLIF(trim(coalesce(v_claims->>'sub', '')), '');
        v_tid := NULLIF(trim(coalesce(v_claims->>'tenant_id', '')), '')::uuid;
        v_uid := NULLIF(trim(coalesce(v_claims->>'user_id', '')), '')::uuid;

        RETURN QUERY
        SELECT
          u.id,
          u.tenant_id,
          u.kullanici_adi,
          u.rol,
          u.ad_soyad,
          u.email,
          to_timestamp(coalesce((v_claims->>'exp')::bigint, 0))
        FROM deekx_user u
        JOIN deekx_tenant t ON t.id = u.tenant_id
        WHERE u.aktif IS TRUE
          AND t.aktif IS TRUE
          AND (v_uid IS NULL OR u.id = v_uid)
          AND (v_tid IS NULL OR u.tenant_id = v_tid)
          AND (v_sub IS NULL OR lower(trim(u.kullanici_adi)) = lower(v_sub))
        LIMIT 1;
        RETURN;
      EXCEPTION WHEN OTHERS THEN
        RETURN;
      END;
    END IF;

    RETURN;
  END IF;

  -- Header'da bearer yok; PostgREST JWT claims
  BEGIN
    v_claims := current_setting('request.jwt.claims', true)::json;
  EXCEPTION WHEN OTHERS THEN
    RETURN;
  END;

  IF v_claims IS NULL OR coalesce(v_claims->>'deekx', '') <> '1' THEN
    RETURN;
  END IF;

  IF coalesce((v_claims->>'exp')::bigint, 0) < extract(epoch from now())::bigint THEN
    RETURN;
  END IF;

  v_sub := NULLIF(trim(coalesce(v_claims->>'sub', '')), '');
  v_tid := NULLIF(trim(coalesce(v_claims->>'tenant_id', '')), '')::uuid;
  v_uid := NULLIF(trim(coalesce(v_claims->>'user_id', '')), '')::uuid;

  RETURN QUERY
  SELECT
    u.id,
    u.tenant_id,
    u.kullanici_adi,
    u.rol,
    u.ad_soyad,
    u.email,
    to_timestamp(coalesce((v_claims->>'exp')::bigint, 0))
  FROM deekx_user u
  JOIN deekx_tenant t ON t.id = u.tenant_id
  WHERE u.aktif IS TRUE
    AND t.aktif IS TRUE
    AND (v_uid IS NULL OR u.id = v_uid)
    AND (v_tid IS NULL OR u.tenant_id = v_tid)
    AND (v_sub IS NULL OR lower(trim(u.kullanici_adi)) = lower(v_sub))
  LIMIT 1;
END;
$$;

CREATE OR REPLACE FUNCTION deekx_require_session(p_token TEXT DEFAULT NULL)
RETURNS deekx_user
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v deekx_user%ROWTYPE;
  r RECORD;
BEGIN
  SELECT * INTO r FROM deekx_session_row(p_token) LIMIT 1;
  IF NOT FOUND OR r.user_id IS NULL THEN
    RAISE EXCEPTION 'Yetkisiz erişim — geçerli Deekx oturumu gerekli'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v FROM deekx_user WHERE id = r.user_id;
  IF NOT FOUND OR v.aktif IS NOT TRUE THEN
    RAISE EXCEPTION 'Yetkisiz erişim — kullanıcı pasif veya yok'
      USING ERRCODE = '42501';
  END IF;

  RETURN v;
END;
$$;

CREATE OR REPLACE FUNCTION deekx_caller_is_tenant_member(
  p_tenant_id UUID,
  p_token TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v deekx_user%ROWTYPE;
BEGIN
  v := deekx_require_session(p_token);
  RETURN v.tenant_id = p_tenant_id;
EXCEPTION WHEN insufficient_privilege THEN
  RETURN FALSE;
WHEN OTHERS THEN
  IF SQLSTATE = '42501' THEN
    RETURN FALSE;
  END IF;
  RAISE;
END;
$$;

CREATE OR REPLACE FUNCTION deekx_caller_tenant_role(
  p_tenant_id UUID,
  p_token TEXT DEFAULT NULL
)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v deekx_user%ROWTYPE;
BEGIN
  v := deekx_require_session(p_token);
  IF v.tenant_id <> p_tenant_id THEN
    RETURN NULL;
  END IF;
  RETURN v.rol;
EXCEPTION WHEN OTHERS THEN
  IF SQLSTATE = '42501' THEN
    RETURN NULL;
  END IF;
  RAISE;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4) Auth RPCs
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION deekx_auth_login(
  kullanici_adi_in TEXT,
  sifre_in TEXT,
  tenant_slug_in TEXT DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ka TEXT;
  v_slug TEXT;
  v_user deekx_user%ROWTYPE;
  v_tenant deekx_tenant%ROWTYPE;
  v_token TEXT;
  v_exp TIMESTAMPTZ;
  v_now INT;
  v_exp_epoch INT;
  v_secret TEXT;
  v_payload JSON;
  v_jwt TEXT;
  v_tenants JSON;
  v_use_jwt BOOLEAN := FALSE;
BEGIN
  v_ka := NULLIF(trim(coalesce(kullanici_adi_in, '')), '');
  v_slug := NULLIF(trim(lower(coalesce(tenant_slug_in, ''))), '');

  IF v_ka IS NULL OR sifre_in IS NULL THEN
    RAISE EXCEPTION 'Kullanıcı adı ve şifre gerekli' USING ERRCODE = '22023';
  END IF;

  IF v_slug IS NOT NULL THEN
    SELECT t.* INTO v_tenant
    FROM deekx_tenant t
    WHERE lower(t.slug) = v_slug AND t.aktif IS TRUE
    LIMIT 1;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Tenant bulunamadı' USING ERRCODE = '28000';
    END IF;

    SELECT u.* INTO v_user
    FROM deekx_user u
    WHERE u.tenant_id = v_tenant.id
      AND lower(trim(u.kullanici_adi)) = lower(v_ka)
      AND u.aktif IS TRUE
    LIMIT 1;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Kullanıcı bulunamadı' USING ERRCODE = '28000';
    END IF;
  ELSE
    -- slug yok: aynı kullanici_adi birden fazla tenant'ta ise slug zorunlu
    IF (
      SELECT count(*)
      FROM deekx_user u2
      JOIN deekx_tenant t2 ON t2.id = u2.tenant_id
      WHERE lower(trim(u2.kullanici_adi)) = lower(v_ka)
        AND u2.aktif IS TRUE
        AND t2.aktif IS TRUE
    ) > 1 THEN
      RAISE EXCEPTION 'Birden fazla tenant — tenant_slug_in gerekli' USING ERRCODE = '22023';
    END IF;

    SELECT u.* INTO v_user
    FROM deekx_user u
    JOIN deekx_tenant t ON t.id = u.tenant_id
    WHERE lower(trim(u.kullanici_adi)) = lower(v_ka)
      AND u.aktif IS TRUE
      AND t.aktif IS TRUE
    ORDER BY u.created_at
    LIMIT 1;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Kullanıcı bulunamadı' USING ERRCODE = '28000';
    END IF;

    SELECT * INTO v_tenant FROM deekx_tenant WHERE id = v_user.tenant_id;
  END IF;

  IF v_user.sifre_plain IS NULL OR v_user.sifre_plain <> sifre_in THEN
    RAISE EXCEPTION 'Şifre hatalı' USING ERRCODE = '28000';
  END IF;

  v_exp := NOW() + INTERVAL '30 days';
  v_now := extract(epoch from now())::integer;
  v_exp_epoch := extract(epoch from v_exp)::integer;
  v_secret := deekx_jwt_secret();

  -- JWT dene (PostgREST PGRST_JWT_SECRET = app.jwt_secret ise role switch çalışır)
  BEGIN
    v_payload := json_build_object(
      'role', 'authenticated',
      'deekx', '1',
      'sub', v_user.kullanici_adi,
      'user_id', v_user.id,
      'tenant_id', v_tenant.id,
      'tenant_slug', v_tenant.slug,
      'rol', v_user.rol,
      'email', coalesce(v_user.email, ''),
      'iat', v_now,
      'exp', v_exp_epoch
    );
    IF to_regprocedure('public.sign(json,text,text)') IS NOT NULL THEN
      v_jwt := public.sign(v_payload, v_secret, 'HS256');
    ELSE
      v_jwt := deekx_jwt_sign(v_payload, v_secret, 'HS256');
    END IF;
    v_use_jwt := (v_jwt IS NOT NULL AND length(v_jwt) > 20);
  EXCEPTION WHEN OTHERS THEN
    v_use_jwt := FALSE;
    v_jwt := NULL;
  END;

  IF v_use_jwt THEN
    v_token := v_jwt;
  ELSE
    v_token := encode(gen_random_bytes(32), 'hex');
  END IF;

  -- Her durumda session satırı (opaque veya JWT string pk)
  INSERT INTO deekx_session (token, user_id, tenant_id, exp)
  VALUES (v_token, v_user.id, v_tenant.id, v_exp)
  ON CONFLICT (token) DO UPDATE
    SET user_id = EXCLUDED.user_id,
        tenant_id = EXCLUDED.tenant_id,
        exp = EXCLUDED.exp;

  -- Eski oturumları temizle (aynı user, süresi dolmuş)
  DELETE FROM deekx_session
  WHERE user_id = v_user.id
    AND exp < NOW();

  SELECT coalesce(json_agg(row_to_json(x) ORDER BY x.name), '[]'::json)
  INTO v_tenants
  FROM (
    SELECT
      t.id,
      t.slug,
      t.name,
      t.accent_color,
      t.logo_url,
      t.id_server,
      t.pub_key,
      t.plan,
      t.crm_api_base,
      t.crm_linked,
      t.aktif,
      t.created_at,
      u.rol AS membership_role
    FROM deekx_user u
    JOIN deekx_tenant t ON t.id = u.tenant_id
    WHERE lower(trim(u.kullanici_adi)) = lower(v_user.kullanici_adi)
      AND u.aktif IS TRUE
      AND t.aktif IS TRUE
      AND u.sifre_plain = v_user.sifre_plain  -- aynı kimlik (MVP)
  ) x;

  -- En az aktif tenant
  IF v_tenants IS NULL OR v_tenants::text = '[]' THEN
    v_tenants := json_build_array(json_build_object(
      'id', v_tenant.id,
      'slug', v_tenant.slug,
      'name', v_tenant.name,
      'accent_color', v_tenant.accent_color,
      'logo_url', v_tenant.logo_url,
      'id_server', v_tenant.id_server,
      'pub_key', v_tenant.pub_key,
      'plan', v_tenant.plan,
      'crm_api_base', v_tenant.crm_api_base,
      'crm_linked', v_tenant.crm_linked,
      'aktif', v_tenant.aktif,
      'created_at', v_tenant.created_at,
      'membership_role', v_user.rol
    ));
  END IF;

  RETURN json_build_object(
    'access_token', v_token,
    'token_type', 'bearer',
    'expires_at', v_exp,
    'auth_mode', CASE WHEN v_use_jwt THEN 'jwt' ELSE 'session' END,
    'user', json_build_object(
      'id', v_user.id,
      'kullanici_adi', v_user.kullanici_adi,
      'ad_soyad', v_user.ad_soyad,
      'email', v_user.email,
      'rol', v_user.rol,
      'tenant_id', v_tenant.id,
      'tenant_slug', v_tenant.slug
    ),
    'tenants', v_tenants
  );
END;
$$;

CREATE OR REPLACE FUNCTION deekx_auth_me(token_in TEXT DEFAULT NULL)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v deekx_user%ROWTYPE;
  t deekx_tenant%ROWTYPE;
  r RECORD;
BEGIN
  SELECT * INTO r FROM deekx_session_row(token_in) LIMIT 1;
  IF NOT FOUND OR r.user_id IS NULL THEN
    RAISE EXCEPTION 'Geçersiz veya süresi dolmuş oturum' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v FROM deekx_user WHERE id = r.user_id;
  SELECT * INTO t FROM deekx_tenant WHERE id = r.tenant_id;

  RETURN json_build_object(
    'user', json_build_object(
      'id', v.id,
      'kullanici_adi', v.kullanici_adi,
      'ad_soyad', v.ad_soyad,
      'email', v.email,
      'rol', v.rol,
      'tenant_id', t.id,
      'tenant_slug', t.slug
    ),
    'tenant', json_build_object(
      'id', t.id,
      'slug', t.slug,
      'name', t.name,
      'accent_color', t.accent_color,
      'logo_url', t.logo_url,
      'id_server', t.id_server,
      'pub_key', t.pub_key,
      'plan', t.plan,
      'crm_api_base', t.crm_api_base,
      'crm_linked', t.crm_linked,
      'aktif', t.aktif
    ),
    'expires_at', r.exp
  );
END;
$$;

CREATE OR REPLACE FUNCTION deekx_auth_logout(token_in TEXT DEFAULT NULL)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_token TEXT;
BEGIN
  v_token := NULLIF(trim(coalesce(token_in, '')), '');
  IF v_token IS NULL THEN
    v_token := deekx_bearer_from_request();
  END IF;
  IF v_token IS NULL THEN
    RETURN json_build_object('ok', true, 'deleted', 0);
  END IF;
  DELETE FROM deekx_session WHERE token = v_token;
  RETURN json_build_object('ok', true, 'deleted', 1);
END;
$$;

CREATE OR REPLACE FUNCTION deekx_login_context(p_token TEXT DEFAULT NULL)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v deekx_user%ROWTYPE;
  v_tenants JSON;
BEGIN
  v := deekx_require_session(p_token);

  SELECT coalesce(json_agg(row_to_json(x) ORDER BY x.name), '[]'::json)
  INTO v_tenants
  FROM (
    SELECT
      t.id,
      t.slug,
      t.name,
      t.accent_color,
      t.logo_url,
      t.id_server,
      t.pub_key,
      t.plan,
      t.crm_api_base,
      t.crm_linked,
      t.aktif,
      t.created_at,
      u.rol AS membership_role
    FROM deekx_user u
    JOIN deekx_tenant t ON t.id = u.tenant_id
    WHERE lower(trim(u.kullanici_adi)) = lower(v.kullanici_adi)
      AND u.aktif IS TRUE
      AND t.aktif IS TRUE
  ) x;

  RETURN json_build_object(
    'sub', v.kullanici_adi,
    'user_id', v.id,
    'tenant_id', v.tenant_id,
    'rol', v.rol,
    'tenants', v_tenants
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 5) History / Request RPCs
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION deekx_list_history(
  p_tenant_id UUID,
  p_limit INTEGER DEFAULT 80,
  p_token TEXT DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit INTEGER;
  v_rows JSON;
BEGIN
  IF NOT deekx_caller_is_tenant_member(p_tenant_id, p_token) THEN
    RAISE EXCEPTION 'Bu tenant için yetkiniz yok' USING ERRCODE = '42501';
  END IF;

  v_limit := LEAST(GREATEST(COALESCE(p_limit, 80), 1), 200);

  SELECT coalesce(json_agg(row_to_json(h)), '[]'::json)
  INTO v_rows
  FROM (
    SELECT
      id, tenant_id, user_sub, remote_id, mode, had_password,
      cust_id, customer_name, at
    FROM deekx_connection_history
    WHERE tenant_id = p_tenant_id
    ORDER BY at DESC
    LIMIT v_limit
  ) h;

  RETURN v_rows;
END;
$$;

CREATE OR REPLACE FUNCTION deekx_push_history(
  p_tenant_id UUID,
  p_remote_id TEXT,
  p_mode TEXT DEFAULT 'direct',
  p_had_password BOOLEAN DEFAULT FALSE,
  p_cust_id INTEGER DEFAULT NULL,
  p_customer_name TEXT DEFAULT NULL,
  p_at TIMESTAMPTZ DEFAULT NULL,
  p_token TEXT DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v deekx_user%ROWTYPE;
  v_row deekx_connection_history%ROWTYPE;
BEGIN
  v := deekx_require_session(p_token);

  IF v.tenant_id <> p_tenant_id THEN
    RAISE EXCEPTION 'Bu tenant için yetkiniz yok' USING ERRCODE = '42501';
  END IF;

  IF p_remote_id IS NULL OR length(trim(p_remote_id)) = 0 THEN
    RAISE EXCEPTION 'remote_id gerekli' USING ERRCODE = '22023';
  END IF;

  INSERT INTO deekx_connection_history (
    tenant_id, user_sub, remote_id, mode, had_password, cust_id, customer_name, at
  )
  VALUES (
    p_tenant_id,
    v.kullanici_adi,
    trim(p_remote_id),
    COALESCE(NULLIF(trim(p_mode), ''), 'direct'),
    COALESCE(p_had_password, FALSE),
    p_cust_id,
    NULLIF(trim(p_customer_name), ''),
    COALESCE(p_at, NOW())
  )
  RETURNING * INTO v_row;

  RETURN row_to_json(v_row);
END;
$$;

CREATE OR REPLACE FUNCTION deekx_list_requests(
  p_tenant_id UUID,
  p_status TEXT DEFAULT NULL,
  p_limit INTEGER DEFAULT 100,
  p_token TEXT DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_limit INTEGER;
  v_status TEXT;
  v_rows JSON;
BEGIN
  IF NOT deekx_caller_is_tenant_member(p_tenant_id, p_token) THEN
    RAISE EXCEPTION 'Bu tenant için yetkiniz yok' USING ERRCODE = '42501';
  END IF;

  v_limit := LEAST(GREATEST(COALESCE(p_limit, 100), 1), 300);
  v_status := NULLIF(trim(lower(COALESCE(p_status, ''))), '');

  IF v_status IS NOT NULL AND v_status NOT IN ('waiting', 'connected', 'closed') THEN
    RAISE EXCEPTION 'Geçersiz status' USING ERRCODE = '22023';
  END IF;

  SELECT coalesce(json_agg(row_to_json(r)), '[]'::json)
  INTO v_rows
  FROM (
    SELECT
      id, tenant_id, user_name, company_name, remote_id,
      access_password, note, status, created_at
    FROM deekx_connection_request
    WHERE tenant_id = p_tenant_id
      AND (v_status IS NULL OR status = v_status)
    ORDER BY created_at DESC
    LIMIT v_limit
  ) r;

  RETURN v_rows;
END;
$$;

CREATE OR REPLACE FUNCTION deekx_create_request(
  p_tenant_id UUID,
  p_user_name TEXT,
  p_company_name TEXT DEFAULT '',
  p_remote_id TEXT DEFAULT '',
  p_access_password TEXT DEFAULT '',
  p_note TEXT DEFAULT NULL,
  p_token TEXT DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row deekx_connection_request%ROWTYPE;
BEGIN
  IF NOT deekx_caller_is_tenant_member(p_tenant_id, p_token) THEN
    RAISE EXCEPTION 'Bu tenant için yetkiniz yok' USING ERRCODE = '42501';
  END IF;

  IF p_user_name IS NULL OR length(trim(p_user_name)) = 0 THEN
    RAISE EXCEPTION 'user_name gerekli' USING ERRCODE = '22023';
  END IF;

  IF p_remote_id IS NULL OR length(trim(p_remote_id)) = 0 THEN
    RAISE EXCEPTION 'remote_id gerekli' USING ERRCODE = '22023';
  END IF;

  INSERT INTO deekx_connection_request (
    tenant_id, user_name, company_name, remote_id, access_password, note, status
  )
  VALUES (
    p_tenant_id,
    trim(p_user_name),
    COALESCE(NULLIF(trim(p_company_name), ''), ''),
    trim(p_remote_id),
    COALESCE(p_access_password, ''),
    NULLIF(trim(p_note), ''),
    'waiting'
  )
  RETURNING * INTO v_row;

  RETURN row_to_json(v_row);
END;
$$;

CREATE OR REPLACE FUNCTION deekx_update_request_status(
  p_request_id UUID,
  p_status TEXT,
  p_token TEXT DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row deekx_connection_request%ROWTYPE;
  v_status TEXT;
  v_rol TEXT;
BEGIN
  v_status := lower(trim(COALESCE(p_status, '')));
  IF v_status NOT IN ('waiting', 'connected', 'closed') THEN
    RAISE EXCEPTION 'Geçersiz status (waiting|connected|closed)' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_row
  FROM deekx_connection_request
  WHERE id = p_request_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Talep bulunamadı' USING ERRCODE = '22023';
  END IF;

  IF NOT deekx_caller_is_tenant_member(v_row.tenant_id, p_token) THEN
    RAISE EXCEPTION 'Bu tenant için yetkiniz yok' USING ERRCODE = '42501';
  END IF;

  v_rol := deekx_caller_tenant_role(v_row.tenant_id, p_token);
  IF v_rol IS NULL OR v_rol NOT IN ('owner', 'admin', 'agent') THEN
    RAISE EXCEPTION 'Durum güncelleme yetkisi yok' USING ERRCODE = '42501';
  END IF;

  UPDATE deekx_connection_request
  SET status = v_status
  WHERE id = p_request_id
  RETURNING * INTO v_row;

  RETURN row_to_json(v_row);
END;
$$;

-- ---------------------------------------------------------------------------
-- 6) GRANTs — anon: yalnız login; authenticated: me + iş RPC'leri
-- ---------------------------------------------------------------------------

REVOKE ALL ON FUNCTION deekx_auth_login(TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION deekx_auth_me(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION deekx_auth_logout(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION deekx_login_context(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION deekx_list_history(UUID, INTEGER, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION deekx_push_history(UUID, TEXT, TEXT, BOOLEAN, INTEGER, TEXT, TIMESTAMPTZ, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION deekx_list_requests(UUID, TEXT, INTEGER, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION deekx_create_request(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION deekx_update_request_status(UUID, TEXT, TEXT) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION deekx_auth_login(TEXT, TEXT, TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION deekx_auth_me(TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION deekx_auth_logout(TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION deekx_login_context(TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION deekx_list_history(UUID, INTEGER, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION deekx_push_history(UUID, TEXT, TEXT, BOOLEAN, INTEGER, TEXT, TIMESTAMPTZ, TEXT)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION deekx_list_requests(UUID, TEXT, INTEGER, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION deekx_create_request(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION deekx_update_request_status(UUID, TEXT, TEXT) TO authenticated, service_role;

-- Session-token MVP: anon Bearer ile de me/context çağırabilsin (JWT role switch yoksa)
GRANT EXECUTE ON FUNCTION deekx_login_context(TEXT) TO anon;
GRANT EXECUTE ON FUNCTION deekx_list_history(UUID, INTEGER, TEXT) TO anon;
GRANT EXECUTE ON FUNCTION deekx_push_history(UUID, TEXT, TEXT, BOOLEAN, INTEGER, TEXT, TIMESTAMPTZ, TEXT) TO anon;
GRANT EXECUTE ON FUNCTION deekx_list_requests(UUID, TEXT, INTEGER, TEXT) TO anon;
GRANT EXECUTE ON FUNCTION deekx_create_request(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon;
GRANT EXECUTE ON FUNCTION deekx_update_request_status(UUID, TEXT, TEXT) TO anon;

COMMENT ON FUNCTION deekx_auth_login(TEXT, TEXT, TEXT) IS
  'Deekx login (merkez). Returns access_token + user + tenants. anon OK.';
COMMENT ON FUNCTION deekx_auth_me(TEXT) IS
  'Oturum doğrula. token_in veya Authorization Bearer.';

-- ---------------------------------------------------------------------------
-- 7) Seed — demo / admin / admin123
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  v_tenant_id UUID;
  v_user_id UUID;
BEGIN
  SELECT id INTO v_tenant_id FROM deekx_tenant WHERE lower(slug) = 'demo' LIMIT 1;

  IF v_tenant_id IS NULL THEN
    INSERT INTO deekx_tenant (
      slug, name, accent_color, id_server, plan, crm_api_base, crm_linked, aktif
    )
    VALUES (
      'demo',
      'Demo Firma',
      '#0d9488',
      'id.exfinpdks.com',
      'pro',
      NULL,
      FALSE,
      TRUE
    )
    RETURNING id INTO v_tenant_id;
  ELSE
    UPDATE deekx_tenant
    SET name = COALESCE(NULLIF(name, ''), 'Demo Firma'),
        id_server = COALESCE(NULLIF(id_server, ''), 'id.exfinpdks.com'),
        aktif = TRUE
    WHERE id = v_tenant_id;
  END IF;

  SELECT id INTO v_user_id
  FROM deekx_user
  WHERE tenant_id = v_tenant_id
    AND lower(trim(kullanici_adi)) = 'admin'
  LIMIT 1;

  IF v_user_id IS NULL THEN
    INSERT INTO deekx_user (
      tenant_id, kullanici_adi, sifre_plain, ad_soyad, email, rol, aktif
    )
    VALUES (
      v_tenant_id, 'admin', 'admin123', 'Demo Admin', 'admin@demo.deekx', 'owner', TRUE
    );
  ELSE
    UPDATE deekx_user
    SET sifre_plain = 'admin123',
        rol = CASE WHEN rol IN ('owner', 'admin') THEN rol ELSE 'owner' END,
        aktif = TRUE,
        ad_soyad = COALESCE(ad_soyad, 'Demo Admin')
    WHERE id = v_user_id;
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';
