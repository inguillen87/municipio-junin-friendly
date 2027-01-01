-- 306 · Totales oficiales también para el aguinaldo («sac») y la segunda liquidación del bono («vacation»).
-- La captura de una corrida exige una política de totales oficiales para el convenio, el mes y el TIPO de liquidación
-- (own_run_capture_v1: OWN_RUN_OFFICIAL_POLICY_REQUIRED) y el motor también (selectOfficialTotalsPolicy). Pero el
-- validador de programas sólo admitía políticas del tipo mensual (own_program_official_policy_v1:
-- OWN_PROGRAM_OFFICIAL_SCOPE_INVALID). Resultado: con el programa de producción ninguna corrida de aguinaldo ni del bono
-- de diciembre (240.000, Acta Paritaria 007/2026, liquidación V de GRH) podía capturarse.
-- Cambio: el validador acepta liquidationType 'monthly', 'sac' o 'vacation'. Los demás tipos siguen rechazados. No cambian
-- la forma de la política, ni las demás comprobaciones, ni la firma, lenguaje, SECURITY DEFINER, volatilidad,
-- search_path, dueño o permisos. Las funciones que fijan la huella de esta función se actualizan en cadena (como 303).
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m306$
DECLARE
 fn constant text := 'public.own_program_official_policy_v1(jsonb)';
 pairs text[][] := ARRAY[
  [$a$OR p->'liquidationType' IS DISTINCT FROM '"monthly"'::jsonb THEN RAISE EXCEPTION 'OWN_PROGRAM_OFFICIAL_SCOPE_INVALID'$a$,
   $b$OR coalesce(p->>'liquidationType' IN('monthly','sac','vacation'),false) IS NOT TRUE /* 306 */ THEN RAISE EXCEPTION 'OWN_PROGRAM_OFFICIAL_SCOPE_INVALID'$b$]];
 def text; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; i int;
BEGIN
 IF to_regprocedure(fn) IS NULL THEN RAISE EXCEPTION 'M306_FUNCTION_MISSING';END IF;
 SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 IF position('/* 306 */' IN def)>0 THEN RAISE EXCEPTION 'M306_ALREADY_INSTALLED';END IF;
 FOR i IN 1..array_length(pairs,1) LOOP
  cnt:=(length(def)-length(replace(def,pairs[i][1],'')))/length(pairs[i][1]);
  IF cnt<>1 THEN RAISE EXCEPTION 'M306_NEEDLE %: % veces',i,cnt;END IF;
  def:=replace(def,pairs[i][1],pairs[i][2]);
 END LOOP;
 EXECUTE def;
 SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 changed:=changed||jsonb_build_object(before,after);
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M306_PIN_CHAIN_TOO_LONG';END IF;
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
 RAISE NOTICE 'M306 totales oficiales para aguinaldo y bono: % funciones cambiadas',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m306$;
