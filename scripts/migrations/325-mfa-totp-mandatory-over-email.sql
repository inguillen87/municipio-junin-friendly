-- 325 · Doble factor: cuando la cuenta ya tiene authenticator (TOTP) activo, el primer paso es sí o sí el authenticator
-- y el código por correo deja de ofrecerse y de aceptarse. Las cuentas que todavía no activaron authenticator siguen
-- igual (pueden entrar con el código por correo) hasta que lo activen.
--
-- Cambian 3 funciones, por reemplazo exacto sobre el texto de producción (huellas de prosrc previas fijas):
--  1) tenant_identity_select_login_context_email_v1: 'emailMfaAvailable' pasa a ser verdadero sólo si hay factor de
--     correo vivo Y NO hay authenticator activo (deja de ofrecer el correo cuando hay authenticator).
--  2) tenant_identity_prepare_email_mfa: si la cuenta tiene authenticator activo, no se emite el código por correo.
--  3) tenant_identity_complete_email_mfa: si la cuenta tiene authenticator activo, no se acepta el código por correo.
-- Refuerzo por atrás (2 y 3): no alcanza con esconder el botón; el servidor rechaza el correo cuando hay authenticator.
-- No cambia nada para quien no tiene authenticator. No crea funciones, no concede permisos, no toca datos.
-- Ninguna de las 3 está fijada en el certificado. Con otro texto corta con M325_UNEXPECTED_BEFORE sin cambiar nada.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m325$
DECLARE
  f_select constant regprocedure := 'public.tenant_identity_select_login_context_email_v1(text,uuid,text,integer,jsonb)'::regprocedure;
  f_prepare constant regprocedure := 'public.tenant_identity_prepare_email_mfa(text,uuid,text,timestamp with time zone,integer,uuid)'::regprocedure;
  f_complete constant regprocedure := 'public.tenant_identity_complete_email_mfa(text,uuid,text,uuid,timestamp with time zone,text,text,integer,uuid,text)'::regprocedure;
  sha_select constant text := 'ddc48d408e6dc89a7965ad001a31c9dc427048dd279854fef05e80164b055147';
  sha_prepare constant text := '8ddac5a65fa45e1c7b2b6c1fd2473ccdea8a6e134fd613001e40fe4e278f6ffb';
  sha_complete constant text := '395ffc80238c152976deddf403fe3b5ea2552434c5d9463b4486509f4f467a4a';
  -- guarda común: si la cuenta tiene authenticator activo, bloquea el correo
  guard constant text := E'\n  IF EXISTS (SELECT 1 FROM tenant_identity_mfa_factor WHERE lower(user_email) = lower(auth_row.user_email) AND status = ''active'') THEN /* 325 */\n    RAISE EXCEPTION ''IDENTITY_EMAIL_MFA_BLOCKED_BY_TOTP'' USING ERRCODE = ''P0001'';\n  END IF;';
  sel_old constant text := $a$      'emailMfaAvailable', email_factor_live,$a$;
  sel_new constant text := $a$      'emailMfaAvailable', email_factor_live AND NOT totp_factor_active /* 325 */,$a$;
  prep_old constant text := $a$  IF NOT FOUND THEN
    RAISE EXCEPTION 'IDENTITY_EMAIL_MFA_FACTOR_REQUIRED' USING ERRCODE = 'P0001';
  END IF;$a$;
  comp_old constant text := $a$  IF NOT FOUND OR auth_row.purpose <> 'login_mfa' THEN
    RAISE EXCEPTION 'IDENTITY_EMAIL_MFA_FLOW_INVALID' USING ERRCODE = 'P0001';
  END IF;$a$;
  src text; n int;
BEGIN
  IF position('/* 325' IN (SELECT prosrc FROM pg_proc WHERE oid=f_select))>0 THEN RAISE EXCEPTION 'M325_ALREADY_INSTALLED'; END IF;
  IF (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc WHERE oid=f_select) IS DISTINCT FROM sha_select THEN RAISE EXCEPTION 'M325_UNEXPECTED_BEFORE select'; END IF;
  IF (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc WHERE oid=f_prepare) IS DISTINCT FROM sha_prepare THEN RAISE EXCEPTION 'M325_UNEXPECTED_BEFORE prepare'; END IF;
  IF (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc WHERE oid=f_complete) IS DISTINCT FROM sha_complete THEN RAISE EXCEPTION 'M325_UNEXPECTED_BEFORE complete'; END IF;

  -- 1) select_login_context_email_v1
  src := pg_get_functiondef(f_select);
  n := (length(src)-length(replace(src,sel_old,'')))/length(sel_old);
  IF n<>1 THEN RAISE EXCEPTION 'M325_NEEDLE select %',n; END IF;
  EXECUTE replace(src,sel_old,sel_new);
  IF position('AND NOT totp_factor_active /* 325 */' IN (SELECT prosrc FROM pg_proc WHERE oid=f_select))=0 THEN RAISE EXCEPTION 'M325_RESULT select'; END IF;

  -- 2) prepare_email_mfa
  src := pg_get_functiondef(f_prepare);
  n := (length(src)-length(replace(src,prep_old,'')))/length(prep_old);
  IF n<>1 THEN RAISE EXCEPTION 'M325_NEEDLE prepare %',n; END IF;
  EXECUTE replace(src,prep_old,prep_old||guard);
  IF position('IDENTITY_EMAIL_MFA_BLOCKED_BY_TOTP' IN (SELECT prosrc FROM pg_proc WHERE oid=f_prepare))=0 THEN RAISE EXCEPTION 'M325_RESULT prepare'; END IF;

  -- 3) complete_email_mfa
  src := pg_get_functiondef(f_complete);
  n := (length(src)-length(replace(src,comp_old,'')))/length(comp_old);
  IF n<>1 THEN RAISE EXCEPTION 'M325_NEEDLE complete %',n; END IF;
  EXECUTE replace(src,comp_old,comp_old||guard);
  IF position('IDENTITY_EMAIL_MFA_BLOCKED_BY_TOTP' IN (SELECT prosrc FROM pg_proc WHERE oid=f_complete))=0 THEN RAISE EXCEPTION 'M325_RESULT complete'; END IF;

  RAISE NOTICE 'M325: 3 funciones de doble factor; el correo deja de ofrecerse y aceptarse cuando hay authenticator activo';
END $m325$;
