-- Deekx tenant kullanıcı yönetimi (login + rol)
-- Apply: psql -d merkez_db -v ON_ERROR_STOP=1 -f db/migrations/20261217_deekx_user_admin.sql

CREATE OR REPLACE FUNCTION deekx_list_users(
  p_tenant_id UUID,
  p_token TEXT DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rol TEXT;
  v_rows JSON;
BEGIN
  v_rol := deekx_caller_tenant_role(p_tenant_id, p_token);
  IF v_rol IS NULL OR v_rol NOT IN ('owner', 'admin', 'agent', 'viewer') THEN
    RAISE EXCEPTION 'Yetkisiz — tenant üyesi değilsiniz' USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(json_agg(row_to_json(x) ORDER BY x.kullanici_adi), '[]'::json)
  INTO v_rows
  FROM (
    SELECT
      u.id,
      u.tenant_id,
      u.kullanici_adi,
      u.ad_soyad,
      u.email,
      u.rol,
      u.aktif,
      u.created_at
    FROM deekx_user u
    WHERE u.tenant_id = p_tenant_id
    ORDER BY lower(u.kullanici_adi)
  ) x;

  RETURN json_build_object('ok', true, 'users', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION deekx_create_user(
  p_tenant_id UUID,
  p_kullanici_adi TEXT,
  p_sifre TEXT,
  p_ad_soyad TEXT DEFAULT NULL,
  p_email TEXT DEFAULT NULL,
  p_rol TEXT DEFAULT 'agent',
  p_token TEXT DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller deekx_user%ROWTYPE;
  v_rol TEXT;
  v_ka TEXT;
  v_sifre TEXT;
  v_new_rol TEXT;
  v_id UUID;
BEGIN
  v_caller := deekx_require_session(p_token);
  IF v_caller.tenant_id <> p_tenant_id THEN
    RAISE EXCEPTION 'Yetkisiz — farklı tenant' USING ERRCODE = '42501';
  END IF;

  v_rol := v_caller.rol;
  IF v_rol NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'Yetkisiz — kullanıcı oluşturmak için owner/admin gerekli'
      USING ERRCODE = '42501';
  END IF;

  v_ka := NULLIF(trim(coalesce(p_kullanici_adi, '')), '');
  v_sifre := NULLIF(p_sifre, '');
  IF v_ka IS NULL OR length(v_ka) < 2 THEN
    RAISE EXCEPTION 'Kullanıcı adı gerekli (min 2)' USING ERRCODE = '22023';
  END IF;
  IF v_sifre IS NULL OR length(v_sifre) < 4 THEN
    RAISE EXCEPTION 'Şifre gerekli (min 4)' USING ERRCODE = '22023';
  END IF;

  v_new_rol := lower(trim(coalesce(NULLIF(p_rol, ''), 'agent')));
  IF v_new_rol NOT IN ('owner', 'admin', 'agent', 'viewer') THEN
    RAISE EXCEPTION 'Geçersiz rol' USING ERRCODE = '22023';
  END IF;

  -- admin owner oluşturamaz; owner her rolü verebilir
  IF v_rol = 'admin' AND v_new_rol IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'Admin yalnızca agent/viewer oluşturabilir' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1 FROM deekx_user
    WHERE tenant_id = p_tenant_id
      AND lower(trim(kullanici_adi)) = lower(v_ka)
  ) THEN
    RAISE EXCEPTION 'Bu kullanıcı adı zaten var' USING ERRCODE = '23505';
  END IF;

  INSERT INTO deekx_user (
    tenant_id, kullanici_adi, sifre_plain, ad_soyad, email, rol, aktif
  )
  VALUES (
    p_tenant_id,
    v_ka,
    v_sifre,
    NULLIF(trim(coalesce(p_ad_soyad, '')), ''),
    NULLIF(trim(coalesce(p_email, '')), ''),
    v_new_rol,
    TRUE
  )
  RETURNING id INTO v_id;

  RETURN json_build_object(
    'ok', true,
    'user', json_build_object(
      'id', v_id,
      'tenant_id', p_tenant_id,
      'kullanici_adi', v_ka,
      'ad_soyad', NULLIF(trim(coalesce(p_ad_soyad, '')), ''),
      'email', NULLIF(trim(coalesce(p_email, '')), ''),
      'rol', v_new_rol,
      'aktif', true
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION deekx_update_user(
  p_user_id UUID,
  p_sifre TEXT DEFAULT NULL,
  p_ad_soyad TEXT DEFAULT NULL,
  p_email TEXT DEFAULT NULL,
  p_rol TEXT DEFAULT NULL,
  p_aktif BOOLEAN DEFAULT NULL,
  p_token TEXT DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller deekx_user%ROWTYPE;
  v_target deekx_user%ROWTYPE;
  v_new_rol TEXT;
BEGIN
  v_caller := deekx_require_session(p_token);

  SELECT * INTO v_target FROM deekx_user WHERE id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kullanıcı bulunamadı' USING ERRCODE = 'P0002';
  END IF;
  IF v_target.tenant_id <> v_caller.tenant_id THEN
    RAISE EXCEPTION 'Yetkisiz — farklı tenant' USING ERRCODE = '42501';
  END IF;
  IF v_caller.rol NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'Yetkisiz — owner/admin gerekli' USING ERRCODE = '42501';
  END IF;

  -- admin, owner/admin hedefi değiştiremez
  IF v_caller.rol = 'admin' AND v_target.rol IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'Admin bu kullanıcıyı düzenleyemez' USING ERRCODE = '42501';
  END IF;

  IF p_rol IS NOT NULL THEN
    v_new_rol := lower(trim(p_rol));
    IF v_new_rol NOT IN ('owner', 'admin', 'agent', 'viewer') THEN
      RAISE EXCEPTION 'Geçersiz rol' USING ERRCODE = '22023';
    END IF;
    IF v_caller.rol = 'admin' AND v_new_rol IN ('owner', 'admin') THEN
      RAISE EXCEPTION 'Admin yalnızca agent/viewer atayabilir' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF p_sifre IS NOT NULL AND length(p_sifre) > 0 AND length(p_sifre) < 4 THEN
    RAISE EXCEPTION 'Şifre min 4 karakter' USING ERRCODE = '22023';
  END IF;

  UPDATE deekx_user SET
    sifre_plain = CASE
      WHEN p_sifre IS NOT NULL AND length(p_sifre) >= 4 THEN p_sifre
      ELSE sifre_plain
    END,
    ad_soyad = CASE
      WHEN p_ad_soyad IS NOT NULL THEN NULLIF(trim(p_ad_soyad), '')
      ELSE ad_soyad
    END,
    email = CASE
      WHEN p_email IS NOT NULL THEN NULLIF(trim(p_email), '')
      ELSE email
    END,
    rol = COALESCE(v_new_rol, rol),
    aktif = COALESCE(p_aktif, aktif)
  WHERE id = p_user_id
  RETURNING * INTO v_target;

  RETURN json_build_object(
    'ok', true,
    'user', json_build_object(
      'id', v_target.id,
      'tenant_id', v_target.tenant_id,
      'kullanici_adi', v_target.kullanici_adi,
      'ad_soyad', v_target.ad_soyad,
      'email', v_target.email,
      'rol', v_target.rol,
      'aktif', v_target.aktif
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION deekx_list_users(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION deekx_create_user(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION deekx_update_user(UUID, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION deekx_list_users(UUID, TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION deekx_create_user(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT)
  TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION deekx_update_user(UUID, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT)
  TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
