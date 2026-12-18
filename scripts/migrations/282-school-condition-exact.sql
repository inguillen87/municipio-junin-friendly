-- 282 · La exclusión de ayuda escolar (311/312 fuera de febrero) exige la condición exacta de GRH de cada convenio.
-- codliq de GRH (28/10/2026): 1, 2, 3, 4, 6, 7 y 8 usan L[101] == 2 en 311 y 312; 9, 11, 12 y 13 usan L[101] == 2 en 311
-- y L[101] == 0 || L[101] == 2 en 312; 5 usa L[101] == 3 en ambos; 14 usa L[101] == 3 en 311 y L[101] == 0 || L[101] == 3 en 312.
-- Mismo cambio que assets/own-payroll-source-coverage.js (schoolCondition). Las condiciones ya aprobadas (L[101] == 2) siguen valiendo.
-- Huellas en cadena como en 261. Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
CREATE OR REPLACE FUNCTION public.own_school_condition_v1(agreement text,code text) RETURNS jsonb
 LANGUAGE sql IMMUTABLE SET search_path TO 'pg_catalog','public','pg_temp' AS $f$
 SELECT CASE
  WHEN code='311' AND agreement=ANY(ARRAY['1','2','3','4','6','7','8','9','11','12','13']) THEN '{"reference":"L[101]","operator":"eq","value":2}'::jsonb
  WHEN code='311' AND agreement=ANY(ARRAY['5','14']) THEN '{"reference":"L[101]","operator":"eq","value":3}'::jsonb
  WHEN code='312' AND agreement=ANY(ARRAY['1','2','3','4','6','7','8']) THEN '{"reference":"L[101]","operator":"eq","value":2}'::jsonb
  WHEN code='312' AND agreement=ANY(ARRAY['9','11','12','13']) THEN '{"reference":"L[101]","operator":"in","value":[0,2]}'::jsonb
  WHEN code='312' AND agreement='5' THEN '{"reference":"L[101]","operator":"eq","value":3}'::jsonb
  WHEN code='312' AND agreement='14' THEN '{"reference":"L[101]","operator":"in","value":[0,3]}'::jsonb
 END
$f$;
REVOKE ALL ON FUNCTION public.own_school_condition_v1(text,text) FROM PUBLIC;
DO $m282$
DECLARE
 fn constant text := 'public.own_program_source_coverage_options_v1(jsonb)';
 needles constant text[] := ARRAY[
  'OR basis#>>''{condition,reference}'' IS DISTINCT FROM ''L[101]'' OR basis#>>''{condition,operator}'' IS DISTINCT FROM ''eq''',
  'OR basis#>''{condition,value}'' IS DISTINCT FROM ''2''::jsonb',
  'OR NOT (policy->>''agreementCode'')=ANY(ARRAY[''1'',''2'',''3'',''4'',''6'',''7'',''8''])'];
 replacements constant text[] := ARRAY[
  'OR basis->''condition'' IS DISTINCT FROM public.own_school_condition_v1(policy->>''agreementCode'',code_value)',
  'OR public.own_school_condition_v1(policy->>''agreementCode'',code_value) IS NULL',
  'OR NOT (policy->>''agreementCode'')=ANY(ARRAY[''1'',''2'',''3'',''4'',''5'',''6'',''7'',''8'',''9'',''11'',''12'',''13'',''14''])'];
 def text; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; i int;
BEGIN
 SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 IF def IS NULL THEN RAISE EXCEPTION 'M282_FUNCTION_MISSING';END IF;
 IF position('own_school_condition_v1' IN def)>0 THEN RAISE EXCEPTION 'M282_ALREADY_INSTALLED';END IF;
 FOR i IN 1..3 LOOP
  cnt:=(length(def)-length(replace(def,needles[i],'')))/length(needles[i]);
  IF cnt<>1 THEN RAISE EXCEPTION 'M282_NEEDLE_%: % veces',i,cnt;END IF;
  def:=replace(def,needles[i],replacements[i]);
 END LOOP;
 EXECUTE def;
 SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 changed:=jsonb_build_object(before,after);
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M282_PIN_CHAIN_TOO_LONG';END IF;
  FOR f IN SELECT p.oid,pg_get_functiondef(p.oid) d,encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') h
   FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prokind='f'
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
 RAISE NOTICE 'M282 ayuda escolar con condición exacta por convenio; huellas actualizadas: %',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m282$;
