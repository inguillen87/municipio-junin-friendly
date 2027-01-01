-- 296 · Cerrar y reabrir calculan la huella de la foto una sola vez.
-- own_close_command_capacity_core_v2 calculaba la huella de la foto (~17 MB, ~14 s con el serializador SQL) dos veces al
-- cerrar (en el comprobante y en el INSERT) y tres veces al reabrir (verificación de la foto original, comprobante e
-- INSERT), siempre sobre el mismo valor. Ahora se calcula una vez y se reutiliza. Mismo comprobante, misma fila y mismos
-- errores. Ahorro: ~14 s por cierre y ~28 s por reapertura de un grupo grande.
-- Las funciones que fijan la huella de una función cambiada se actualizan en cadena, como en 264, 268 y 286-290.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m296$
DECLARE
 fn constant text := 'public.own_close_command_capacity_core_v2(jsonb,jsonb,uuid,integer)';
 pairs text[][] := ARRAY[
  [$a$val text;period_value text;type_value text;BEGIN$a$,
   $b$val text;period_value text;type_value text;snapshot_hash text;BEGIN$b$],
  [$a$snapshot_value:=public.own_close_snapshot_v1(detail,body->'selection');$a$,
   $b$snapshot_value:=public.own_close_snapshot_v1(detail,body->'selection');snapshot_hash:=public.own_run_hash_v1(snapshot_value);$b$],
  [$a$IF original.snapshot_sha256<>public.own_run_hash_v1(original.snapshot) THEN RAISE EXCEPTION 'OWN_CLOSE_CONTRACT_INVALID';END IF;snapshot_value:=original.snapshot;$a$,
   $b$snapshot_hash:=public.own_run_hash_v1(original.snapshot);IF original.snapshot_sha256<>snapshot_hash THEN RAISE EXCEPTION 'OWN_CLOSE_CONTRACT_INVALID';END IF;snapshot_value:=original.snapshot;$b$],
  [$a$'snapshotSha256',public.own_run_hash_v1(snapshot_value),$a$,
   $b$'snapshotSha256',snapshot_hash,$b$],
  [$a$snapshot_value,public.own_run_hash_v1(snapshot_value),receipt_value,at_time);$a$,
   $b$snapshot_value,snapshot_hash,receipt_value,at_time);$b$]];
 def text; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; i int;
BEGIN
 IF to_regprocedure(fn) IS NULL THEN RAISE EXCEPTION 'M296_CLOSE_COMMAND_MISSING';END IF;
 SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
  IF position('snapshot_hash' IN def)>0 THEN RAISE EXCEPTION 'M296_ALREADY_INSTALLED';END IF;
 FOR i IN 1..array_length(pairs,1) LOOP
  cnt:=(length(def)-length(replace(def,pairs[i][1],'')))/length(pairs[i][1]);
  IF cnt<>1 THEN RAISE EXCEPTION 'M296_NEEDLE %: % veces',i,cnt;END IF;
  def:=replace(def,pairs[i][1],pairs[i][2]);
 END LOOP;
 EXECUTE def;
 SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 changed:=changed||jsonb_build_object(before,after);
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M296_PIN_CHAIN_TOO_LONG';END IF;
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
 RAISE NOTICE 'M296 cierre con una sola huella de foto: % funciones cambiadas',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m296$;
