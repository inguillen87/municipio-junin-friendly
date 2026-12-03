-- 313 · Calcular una corrida deja de validar el programa entero dos veces (captura y completado) cada vez.
-- Síntoma (03/12, con la 307 instalada): calcular 1 persona tarda ~145 s y 10 personas ~160 s: domina un costo fijo.
-- Causa: own_run_capture_v1 comprueba que own_program_definition_composed_v1(programa, maestro) devuelva el mismo
-- programa, y al completar own_run_monthly_forced_capture_check_candidate_v1 vuelve a hacer la misma comprobación sobre
-- el programa que quedó en la captura. Con el programa de producción (1.573 reglas, 1.799 vínculos, 2.659 definiciones)
-- cada pasada cuesta ~49 s en laboratorio (con la 307), y el programa cambia sólo cuando se aprueba otro.
-- Ahora la comprobación pasa por own_program_definition_composed_known_v1(p,items), que devuelve exactamente lo mismo:
--  · Si ya se comprobó antes que composed_v1(p,items) devuelve p con EXACTAMENTE las mismas funciones (huella de todo el
--    cierre de funciones que composed_v1 alcanza: firma, volatilidad, configuración y texto, más la versión del
--    servidor), devuelve p sin recalcular. Esa huella se recalcula en cada llamada: cualquier cambio en cualquiera de esas
--    funciones (otra migración) invalida lo recordado.
--  · Si no, calcula composed_v1(p,items) como siempre (mismos errores, mismo orden) y, sólo si el resultado es p, guarda
--    la clave sha256(versión, huella del cierre, sha256 de p, sha256 de items) en own_program_validated.
--  · Sólo se recuerda cuando TODO el cierre es IMMUTABLE (se verifica en cada llamada; si no, calcula siempre): el
--    resultado depende únicamente de los argumentos y del texto de las funciones. Se comprobó al preparar esta migración
--    que el cierre no lee tablas, no usa EXECUTE ni la hora.
--  · En una transacción de sólo lectura no se guarda nada (calcula como antes).
-- Mismo resultado y mismos errores: un programa inválido nunca se recuerda (la excepción sale igual), y un resultado
-- distinto de p tampoco (el llamador lo rechaza igual que antes).
-- Cambia el texto de own_run_capture_v1 (2 llamadas) y own_run_monthly_forced_capture_check_candidate_v1 (1 llamada),
-- miembros de las familias atestadas: como en 307, se actualizan en cadena las funciones que fijan su huella.
-- Ojo, igual que en 307: una captura hecha ANTES de instalar y todavía no completada fija la familia anterior y hay que
-- volver a capturarla (OWN_RUN_OFFICIAL_FAMILY_REQUIRED). Conviene instalar sin corridas a medio calcular.
-- Agrega una tabla (sólo claves y huellas, ningún dato personal), REVOKE a PUBLIC y al rol de la aplicación.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $prerequisite$
BEGIN
 IF to_regclass('public.own_program_validated') IS NOT NULL OR to_regprocedure('public.own_program_definition_composed_known_v1(jsonb,jsonb)') IS NOT NULL
 THEN RAISE EXCEPTION 'M313_ALREADY_INSTALLED' USING ERRCODE='P0001';END IF;
 IF to_regprocedure('public.own_program_definition_composed_v1(jsonb,jsonb)') IS NULL
 OR to_regprocedure('public.own_run_capture_v1(jsonb,jsonb,uuid,text)') IS NULL
 OR to_regprocedure('public.own_run_monthly_forced_capture_check_candidate_v1(jsonb,jsonb,jsonb)') IS NULL
 THEN RAISE EXCEPTION 'M313_PREREQUISITE' USING ERRCODE='P0001';END IF;
END
$prerequisite$;
CREATE TABLE public.own_program_validated(
 key text PRIMARY KEY CHECK(key~'^[a-f0-9]{64}$'),
 program_sha256 text NOT NULL CHECK(program_sha256~'^[a-f0-9]{64}$'),
 items_sha256 text NOT NULL CHECK(items_sha256~'^[a-f0-9]{64}$'),
 closure_sha256 text NOT NULL CHECK(closure_sha256~'^[a-f0-9]{64}$'),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp());
REVOKE ALL ON public.own_program_validated FROM PUBLIC;
DO $m313_role$ BEGIN IF to_regrole('municontrol_actions_runtime_app') IS NOT NULL THEN REVOKE ALL ON public.own_program_validated FROM municontrol_actions_runtime_app;END IF;END $m313_role$;
CREATE FUNCTION public.own_program_validated_immutable_v1() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$ BEGIN RAISE EXCEPTION 'OWN_PROGRAM_VALIDATED_IMMUTABLE'; END $$;
CREATE TRIGGER own_program_validated_immutable BEFORE UPDATE ON public.own_program_validated FOR EACH ROW EXECUTE FUNCTION public.own_program_validated_immutable_v1();
-- Huella del cierre de own_program_definition_composed_v1: todas las funciones del esquema public que alcanza por nombre
-- (sobreaproxima: cualquier función con ese nombre cuenta). NULL si alguna no es IMMUTABLE: entonces no se recuerda nada.
CREATE FUNCTION public.own_program_composed_closure_sha256_v1() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 WITH RECURSIVE c(oid) AS (
  SELECT 'public.own_program_definition_composed_v1(jsonb,jsonb)'::regprocedure::oid
  UNION SELECT p.oid FROM c JOIN pg_proc q ON q.oid=c.oid JOIN pg_proc p ON p.pronamespace='public'::regnamespace AND p.oid<>q.oid AND position(p.proname IN q.prosrc)>0 AND q.prosrc ~ ('\m'||p.proname||'\s*\('))
 SELECT CASE WHEN bool_and(p.provolatile='i') THEN encode(sha256(convert_to(current_setting('server_version_num')||E'\n'||string_agg(p.oid::regprocedure::text||E'\x1f'||p.provolatile::text||E'\x1f'||coalesce(p.proconfig::text,'')||E'\x1f'||l.lanname::text||E'\x1f'||coalesce(p.probin,'')||E'\x1f'||p.prosrc,E'\x1e' ORDER BY p.oid::regprocedure::text),'UTF8')),'hex') END
 FROM c JOIN pg_proc p ON p.oid=c.oid JOIN pg_language l ON l.oid=p.prolang
$$;
CREATE FUNCTION public.own_program_definition_composed_known_v1(p jsonb, items jsonb) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE closure text;program_hash text;items_hash text;k text;result jsonb;
BEGIN
 IF jsonb_typeof(p) IS DISTINCT FROM 'object' THEN RETURN public.own_program_definition_composed_v1(p,items);END IF;
 closure:=public.own_program_composed_closure_sha256_v1();
 IF closure IS NULL THEN RETURN public.own_program_definition_composed_v1(p,items);END IF;
 program_hash:=encode(sha256(convert_to(p::text,'UTF8')),'hex');items_hash:=encode(sha256(convert_to(coalesce(items::text,'null'),'UTF8')),'hex');
 k:=encode(sha256(convert_to(jsonb_build_array('own-program-validated.v1',closure,program_hash,items_hash)::text,'UTF8')),'hex');
 IF EXISTS(SELECT 1 FROM public.own_program_validated v WHERE v.key=k) THEN RETURN p;END IF;
 result:=public.own_program_definition_composed_v1(p,items);
 IF result IS NOT DISTINCT FROM p AND current_setting('transaction_read_only')='off' THEN
  INSERT INTO public.own_program_validated(key,program_sha256,items_sha256,closure_sha256) VALUES(k,program_hash,items_hash,closure) ON CONFLICT(key) DO NOTHING;
 END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.own_program_definition_composed_known_v1(jsonb,jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.own_program_composed_closure_sha256_v1() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.own_program_validated_immutable_v1() FROM PUBLIC;
DO $m313$
DECLARE
 -- [función, aguja exacta, reemplazo, veces que la aguja debe aparecer]
 edits text[][] := ARRAY[
  ['capture', $n$public.own_program_definition_composed_v1(program_state#>'{program,definition}',program_state#>'{salaryCatalog,items}')$n$,
              $n$public.own_program_definition_composed_known_v1(program_state#>'{program,definition}',program_state#>'{salaryCatalog,items}') /* 313: validado una vez por programa */$n$, '2'],
  ['check',   $n$public.own_program_definition_composed_v1(programme,payload#>'{programState,salaryCatalog,items}')$n$,
              $n$public.own_program_definition_composed_known_v1(programme,payload#>'{programState,salaryCatalog,items}') /* 313: validado una vez por programa */$n$, '1']];
 targets text[][] := ARRAY[
  ['capture','public.own_run_capture_v1(jsonb,jsonb,uuid,text)'],
  ['check',  'public.own_run_monthly_forced_capture_check_candidate_v1(jsonb,jsonb,jsonb)']];
 def text; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; i int; t int;
BEGIN
 FOR t IN 1..array_length(targets,1) LOOP
  IF position('313:' IN pg_get_functiondef(to_regprocedure(targets[t][2])))>0 THEN RAISE EXCEPTION 'M313_ALREADY_INSTALLED';END IF;
 END LOOP;
 IF public.own_program_composed_closure_sha256_v1() IS NULL THEN RAISE EXCEPTION 'M313_CLOSURE_NOT_IMMUTABLE';END IF;
 FOR t IN 1..array_length(targets,1) LOOP
  SELECT replace(pg_get_functiondef(p.oid),E'\r\n',E'\n'),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before
  FROM pg_proc p WHERE p.oid=to_regprocedure(targets[t][2]);
  FOR i IN 1..array_length(edits,1) LOOP
   CONTINUE WHEN edits[i][1]<>targets[t][1];
   cnt:=(length(def)-length(replace(def,edits[i][2],'')))/length(edits[i][2]);
   IF cnt<>edits[i][4]::int THEN RAISE EXCEPTION 'M313_NEEDLE % en %: % veces (se esperaban %)',i,targets[t][2],cnt,edits[i][4];END IF;
   def:=replace(def,edits[i][2],edits[i][3]);
  END LOOP;
  EXECUTE def;
  SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(targets[t][2]);
  IF after=before THEN RAISE EXCEPTION 'M313_NOT_CHANGED %',targets[t][2];END IF;
  changed:=changed||jsonb_build_object(before,after);
 END LOOP;
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M313_PIN_CHAIN_TOO_LONG';END IF;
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
 RAISE NOTICE 'M313 programa validado una vez: % funciones cambiadas',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m313$;
