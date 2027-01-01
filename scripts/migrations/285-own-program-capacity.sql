-- 285 · Capacidad del cálculo propio para todos los convenios (docentes, Jardines y aguinaldo).
-- El programa de reglas admitía 1.000 reglas y 1.000 entradas: con los convenios 1, 2, 4, 6, 7 y 11 ya va por 800 reglas
-- y 908 entradas, y los docentes (5, 12, 13, 14), Jardines y el aguinaldo suman más de 600 reglas. Topes nuevos:
--   reglas 4.000; entradas 6.000; fases de cantidad 4.000; validación de fuentes condicionales 500.000 pasos;
--   corrida: entrada hasta 32 MiB y total hasta 128 MiB; captura hasta 128 MiB; extra por operación 256 MiB.
-- El presupuesto general sigue siendo el de 281 (10 GiB). Mismo cambio que assets/own-payroll-engine.js (OWN_PAYROLL_LIMITS),
-- assets/own-payroll-program-model.js y assets/own-payroll-conditional-sources.js. Huellas en cadena como en 261, 282 y 283.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m285$
DECLARE
 edits constant jsonb := jsonb_build_array(
  jsonb_build_array('public.own_program_definition_v1(jsonb,jsonb)','jsonb_array_length(p->''bindings'')>1000','jsonb_array_length(p->''bindings'')>6000',1),
  jsonb_build_array('public.own_program_definition_v1(jsonb,jsonb)','jsonb_array_length(p->''rules'') NOT BETWEEN 1 AND 1000','jsonb_array_length(p->''rules'') NOT BETWEEN 1 AND 4000',1),
  jsonb_build_array('public.own_participation_policy_v1(jsonb)','jsonb_array_length(p->''rules'') NOT BETWEEN 1 AND 1000','jsonb_array_length(p->''rules'') NOT BETWEEN 1 AND 4000',1),
  jsonb_build_array('public.own_program_quantity_definition_v1(jsonb,jsonb)','ELSE 0 END) NOT BETWEEN 1 AND 1000','ELSE 0 END) NOT BETWEEN 1 AND 4000',1),
  jsonb_build_array('public.own_run_official_result_check_v1(jsonb,jsonb)','jsonb_array_length(input_value->''rules'') NOT BETWEEN 1 AND 1000','jsonb_array_length(input_value->''rules'') NOT BETWEEN 1 AND 4000',1),
  jsonb_build_array('public.own_run_official_result_check_v1(jsonb,jsonb)','jsonb_array_length(input_value->''quantityPhases'') NOT BETWEEN 1 AND 1000','jsonb_array_length(input_value->''quantityPhases'') NOT BETWEEN 1 AND 4000',1),
  jsonb_build_array('public.own_program_conditional_guard_v1(jsonb,jsonb)','IF visits>100000 THEN','IF visits>1000000 THEN',1),
  jsonb_build_array('public.own_program_conditional_options_v1(jsonb)','IF inspected>50000 THEN','IF inspected>500000 THEN',2),
  jsonb_build_array('public.own_run_complete_full_v1(jsonb,uuid,jsonb,jsonb,text)','+8192>33554432 THEN','+8192>134217728 THEN',1),
  jsonb_build_array('public.own_run_complete_quantity_full_v1(jsonb,uuid,jsonb,jsonb,text)','+8192>33554432 OR octet_length(input_value::text)>8388608','+8192>134217728 OR octet_length(input_value::text)>33554432',1),
  jsonb_build_array('public.own_run_complete_official_full_v1(jsonb,uuid,jsonb,jsonb,text)','+8192>33554432 OR octet_length(input_value::text)>8388608','+8192>134217728 OR octet_length(input_value::text)>33554432',1),
  jsonb_build_array('public.own_run_capture_v1(jsonb,jsonb,uuid,text)','octet_length(payload_value::text)+octet_length(body::text)+8192>33554432','octet_length(payload_value::text)+octet_length(body::text)+8192>134217728',1),
  jsonb_build_array('public.own_run_capacity_v1(bigint)','IF extra>41943040 OR','IF extra>268435456 OR',1));
 e jsonb; fn text; def text; cnt int; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int;
 defs jsonb := '{}'::jsonb;
BEGIN
 IF EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.own_program_definition_v1(jsonb,jsonb)') AND prosrc LIKE '%>6000%') THEN RAISE EXCEPTION 'M285_ALREADY_INSTALLED';END IF;
 FOR e IN SELECT value FROM jsonb_array_elements(edits) LOOP
  fn:=e->>0;
  IF NOT defs ? fn THEN
   SELECT pg_get_functiondef(p.oid) INTO def FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
   IF def IS NULL THEN RAISE EXCEPTION 'M285_FUNCTION_MISSING %',fn;END IF;
   defs:=defs||jsonb_build_object(fn,def);
  END IF;
  def:=defs->>fn;
  cnt:=(length(def)-length(replace(def,e->>1,'')))/length(e->>1);
  IF cnt<>(e->>3)::int THEN RAISE EXCEPTION 'M285_NEEDLE % en %: % veces',e->>1,fn,cnt;END IF;
  defs:=jsonb_set(defs,ARRAY[fn],to_jsonb(replace(def,e->>1,e->>2)));
 END LOOP;
 FOR fn IN SELECT jsonb_object_keys(defs) LOOP
  SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO before FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
  EXECUTE defs->>fn;
  SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
  changed:=changed||jsonb_build_object(before,after);
 END LOOP;
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M285_PIN_CHAIN_TOO_LONG';END IF;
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
 RAISE NOTICE 'M285 capacidad del cálculo propio ampliada; huellas actualizadas: %',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m285$;
