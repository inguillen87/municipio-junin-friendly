-- 297 · [REQUIERE DECISIÓN] El padrón del cierre deja de recalcular la huella de cada foto de cierre vigente.
-- own_close_roster_v1 corre en cada detalle de cierre (pantalla de cierre, reportes, cajas y F931 lo leen) y en cada
-- cierre. Antes de armar el padrón recalcula la huella de TODAS las fotos de cierre vigentes del período y tipo: en
-- noviembre, 8 fotos de 16-17 MB, ~110 s (la misma medición de 288). Es una verificación de integridad: la tabla es
-- inmutable por disparador (UPDATE/DELETE/TRUNCATE prohibidos) y la huella se calcula al insertar a partir de la misma
-- foto, así que sólo detecta alteraciones que saltean los disparadores o corrupción física. Igual que 288 en el censo,
-- se sigue exigiendo que la huella esté declarada; la lectura de cada grupo y el censo con grupo siguen verificándola.
-- Este cambio SÍ quita una verificación: instalarlo sólo si se acepta el mismo criterio que 288.
-- Las funciones que fijan la huella de una función cambiada se actualizan en cadena, como en 264, 268 y 286-290.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m297$
DECLARE
 fn constant text := 'public.own_close_roster_v1(jsonb,text)';
 pairs text[][] := ARRAY[
  [$a$AND e.snapshot_sha256 IS DISTINCT FROM public.own_run_hash_v1(e.snapshot)) THEN RAISE EXCEPTION 'OWN_CLOSE_CONTRACT_INVALID';END IF;$a$,
   $b$
  -- 297: la huella de la foto no se recalcula acá (~14 s por cierre grande); se sigue exigiendo declarada, como en 288.
  AND coalesce(e.snapshot_sha256,'')!~'^[a-f0-9]{64}$') THEN RAISE EXCEPTION 'OWN_CLOSE_CONTRACT_INVALID';END IF;$b$]];
 def text; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; i int;
BEGIN
 IF to_regprocedure(fn) IS NULL THEN RAISE EXCEPTION 'M297_ROSTER_MISSING';END IF;
 SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
  IF position('-- 297:' IN def)>0 THEN RAISE EXCEPTION 'M297_ALREADY_INSTALLED';END IF;
 FOR i IN 1..array_length(pairs,1) LOOP
  cnt:=(length(def)-length(replace(def,pairs[i][1],'')))/length(pairs[i][1]);
  IF cnt<>1 THEN RAISE EXCEPTION 'M297_NEEDLE %: % veces',i,cnt;END IF;
  def:=replace(def,pairs[i][1],pairs[i][2]);
 END LOOP;
 EXECUTE def;
 SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 changed:=changed||jsonb_build_object(before,after);
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M297_PIN_CHAIN_TOO_LONG';END IF;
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
 RAISE NOTICE 'M297 padrón de cierre sin recalcular huellas de fotos: % funciones cambiadas',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m297$;
