-- 288 · El censo histórico de cierres deja de recalcular la huella de cada foto de cierre.
-- Medido en producción el 01/12/2026: recalcular las huellas de las 8 fotos de noviembre (16-17 MB cada una) tarda 110 s;
-- es casi todo el tiempo del censo que usan reportes, F931 y cajas. La huella se sigue exigiendo declarada, y la lectura
-- de cada grupo (que todos esos informes hacen después) recalcula la huella de la foto completa y exige que coincida con
-- la del censo. El resto de las verificaciones no cambia.
-- Las funciones que fijan la huella de una función cambiada se actualizan en cadena, como en 264, 268, 286 y 287.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m288$
DECLARE
 fn constant text := 'public.own_close_report_census_v1(jsonb,text,text)';
 pairs text[][] := ARRAY[
  [$a$
  OR event_value.snapshot_sha256 IS DISTINCT FROM public.own_run_hash_v1(event_value.snapshot)$a$,
   $b$
  -- 288: la huella de la foto no se recalcula acá (14 s por cierre grande): la verifica entera la lectura de cada grupo,
  -- que además exige que coincida con la del censo. Se sigue exigiendo que esté declarada.
  OR coalesce(event_value.snapshot_sha256,'')!~'^[a-f0-9]{64}$'$b$]];
 def text; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; i int;
BEGIN
 IF to_regprocedure(fn) IS NULL THEN RAISE EXCEPTION 'M288_CENSUS_MISSING';END IF;
 SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
  IF position('own-close-snapshot.v5' IN def)=0 THEN RAISE EXCEPTION 'M288_REQUIRES_287';END IF;
 IF position('-- 288:' IN def)>0 THEN RAISE EXCEPTION 'M288_ALREADY_INSTALLED';END IF;
 FOR i IN 1..array_length(pairs,1) LOOP
  cnt:=(length(def)-length(replace(def,pairs[i][1],'')))/length(pairs[i][1]);
  IF cnt<>1 THEN RAISE EXCEPTION 'M288_NEEDLE %: % veces',i,cnt;END IF;
  def:=replace(def,pairs[i][1],pairs[i][2]);
 END LOOP;
 EXECUTE def;
 SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 changed:=changed||jsonb_build_object(before,after);
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M288_PIN_CHAIN_TOO_LONG';END IF;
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
 RAISE NOTICE 'M288 censo histórico sin recalcular fotos: % funciones cambiadas',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m288$;
