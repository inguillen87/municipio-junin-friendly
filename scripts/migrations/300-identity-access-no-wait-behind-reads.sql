-- 300 · Verificar el acceso ya no espera a que termine una lectura larga del mismo usuario.
-- Cada lectura de nómina propia (recibos, cierres, F.931, reportes, Cajas) valida la sesión con
-- action_center_assert_tenant_read_session_v2, que toma la fila de tenant_identity_session «FOR SHARE NOWAIT» y la
-- conserva hasta el final de su transacción: minutos en un mes grande. tenant_identity_resolve_access, que corre al
-- principio de CADA pedido del mismo usuario, la pedía «FOR UPDATE»: esperaba a que terminara la lectura. Medido en
-- producción (02/12): una revisión de recibos de todos los legajos tuvo la sesión tomada más de 10 minutos y cualquier
-- otra pantalla del mismo usuario quedó esperando hasta cortar con 504.
-- Ahora: la sesión se lee «FOR KEY SHARE» (compatible con las lecturas, que la toman FOR SHARE; incompatible con
-- borrarla o cambiar su id, lo único que FOR KEY SHARE impide). Lo que se valida es lo mismo: mismo usuario, versión,
-- estado activo, vencimiento, último uso y usuario activo. La marca de «último uso» (cada 5 minutos) se escribe sólo si
-- la fila no está tomada en ese momento (SKIP LOCKED): si una lectura la tiene, se marca en el próximo pedido. La
-- revocación por contexto inválido sigue igual (espera, como antes). Cada lectura vuelve a validar la sesión dentro de su
-- propia transacción, así que una sesión revocada mientras tanto se rechaza igual.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m300$
DECLARE
 fn constant text := 'public.tenant_identity_resolve_access(text,uuid,integer,integer,text[],text)';
 pairs text[][] := ARRAY[
  [E'  FOR UPDATE OF session;\n  IF NOT FOUND THEN RETURN NULL; END IF;',
   E'  -- 300: FOR KEY SHARE no espera a las lecturas largas del mismo usuario (que toman la sesión FOR SHARE).\n  FOR KEY SHARE OF session;\n  IF NOT FOUND THEN RETURN NULL; END IF;'],
  [E'    UPDATE tenant_identity_session SET last_seen_at = now() WHERE id = session_row.id;\n  END IF;',
   E'    -- 300: si una lectura tiene la sesión tomada, el último uso se marca en el próximo pedido (sin esperar).\n    UPDATE tenant_identity_session SET last_seen_at = now()\n    WHERE id = (SELECT locked.id FROM tenant_identity_session locked WHERE locked.id = session_row.id FOR NO KEY UPDATE SKIP LOCKED);\n  END IF;']];
 def text; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; i int;
BEGIN
 IF to_regprocedure(fn) IS NULL THEN RAISE EXCEPTION 'M300_RESOLVE_ACCESS_MISSING';END IF;
 SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 IF position('-- 300:' IN def)>0 THEN RAISE EXCEPTION 'M300_ALREADY_INSTALLED';END IF;
 FOR i IN 1..array_length(pairs,1) LOOP
  cnt:=(length(def)-length(replace(def,pairs[i][1],'')))/length(pairs[i][1]);
  IF cnt<>1 THEN RAISE EXCEPTION 'M300_NEEDLE %: % veces',i,cnt;END IF;
  def:=replace(def,pairs[i][1],pairs[i][2]);
 END LOOP;
 EXECUTE def;
 SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 changed:=changed||jsonb_build_object(before,after);
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M300_PIN_CHAIN_TOO_LONG';END IF;
  FOR f IN SELECT p.oid,pg_get_functiondef(p.oid) d,encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') h
   FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.prokind='f'
    AND EXISTS(SELECT 1 FROM jsonb_object_keys(changed) o WHERE position(o IN p.prosrc)>0) LOOP
   def:=f.d;
   FOR k IN SELECT jsonb_object_keys(changed) LOOP def:=replace(def,k,changed->>k);END LOOP;
   EXECUTE def;
   SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=f.oid;
   IF after IS DISTINCT FROM f.h THEN changed:=changed||jsonb_build_object(f.h,after);END IF;
   touched:=touched+1;
  END LOOP;
  EXIT WHEN touched=0;
 END LOOP;
 RAISE NOTICE 'M300 verificar acceso sin esperar lecturas largas: % funciones cambiadas',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m300$;
