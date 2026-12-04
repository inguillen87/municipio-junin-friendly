-- 299 · La huella de corridas y cierres (own_run_hash_v1) deja de serializar con una función recursiva por nodo.
-- Medido en PG17 local (no en producción) sobre un recibo de cierre real de 17,8 MB: native_salary_serialized_v1
-- tardaba ~24 s; ahora ~3,5 s. La serialización canónica es la misma byte a byte (claves ordenadas COLLATE "C"
-- y escritas como to_jsonb(k)::text, ':' y ',' sin espacios, arreglos en orden, escalares como v::text): se
-- comparó la salida vieja y la nueva en los 8 recibos de cierre de noviembre y en 3024 casos sintéticos difíciles.
-- Antes: una llamada SECURITY DEFINER con SET search_path por cada objeto/arreglo/hoja (~875 mil llamadas para
-- 17 MB). Ahora: una sola sentencia SQL con una CTE recursiva que recorre el documento una vez, le pone a cada
-- ficha un camino bytea (4 bytes big-endian por nivel: posición C entre las claves hermanas o posición en el
-- arreglo; el cierre lleva 0xffffffff) y concatena las fichas en orden de camino.
-- Sigue siendo LANGUAGE sql, IMMUTABLE, SECURITY DEFINER, mismo SET search_path, costo, dueño y permisos: los
-- validadores de metadatos que la fijan sólo ven cambiar el sha256 del cuerpo, que se actualiza en cadena como en
-- 264, 268 y 286-289. No agrega funciones nuevas.
-- Costo nuevo a vigilar: con work_mem=4MB la CTE y el orden usan archivos temporales (~460 MB por documento de
-- 17 MB). Revisar temp_file_limit antes de instalar.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m299$
DECLARE
 fn constant text := 'public.native_salary_serialized_v1(jsonb)';
 expected_before constant text := '44227bb4f1698c0b525bd4bbd1b529788ccbcb1518a1762bbe96b3d1490a3fff';
 -- Casos de control: claves que ordenan distinto en jsonb y en "C", vacío, Unicode, escapes, números y ', '/': ' dentro de strings.
 probes jsonb[] := ARRAY[
  $j${"b":1,"a":[1.50,-0,1e2,null,true,"x, \"y\": z"],"aa":{},"ab":[],"":{"é":"\u0001","z":"\\","Z":2E-3,"~":[[{}]]}}$j$::jsonb,
  '[]'::jsonb,
  '"a: b"'::jsonb];
 probe_sha constant text[] := ARRAY[
  'c416fb596a50624416fd1305df3a6fc96148e27cda40d1b912221a44a30124ca',
  '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945',
  '88e88c323141bdb80c96085e407657d97db2eec8112301193b4a5505550f291e'];
 new_def constant text := $def$CREATE OR REPLACE FUNCTION public.native_salary_serialized_v1(v jsonb)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
 WITH RECURSIVE t(path,x,tok,cls) AS (
  SELECT ''::bytea,CASE WHEN jsonb_typeof(v) IN ('object','array') THEN v END,
   CASE jsonb_typeof(v) WHEN 'object' THEN '{' WHEN 'array' THEN '[' ELSE v::text END,
   CASE jsonb_typeof(v) WHEN 'object' THEN '}' WHEN 'array' THEN ']' END
  UNION ALL
  SELECT t.path||int4send(c.n),CASE WHEN jsonb_typeof(c.y) IN ('object','array') THEN c.y END,
   CASE WHEN c.n>1 THEN ',' ELSE '' END||coalesce(to_jsonb(c.k)::text||':','')||CASE jsonb_typeof(c.y) WHEN 'object' THEN '{' WHEN 'array' THEN '[' ELSE c.y::text END,
   CASE jsonb_typeof(c.y) WHEN 'object' THEN '}' WHEN 'array' THEN ']' END
  FROM t CROSS JOIN LATERAL (
   SELECT e.k,e.y,(row_number() OVER (ORDER BY e.k COLLATE "C"))::integer n FROM jsonb_each(t.x) e(k,y) WHERE jsonb_typeof(t.x)='object'
   UNION ALL
   SELECT NULL,a.y,a.n::integer FROM jsonb_array_elements(t.x) WITH ORDINALITY a(y,n) WHERE jsonb_typeof(t.x)='array') c
  WHERE t.x IS NOT NULL)
 SELECT CASE WHEN v IS NOT NULL THEN string_agg(f.tok,'' ORDER BY f.path) END
 FROM (SELECT path,tok FROM t UNION ALL SELECT path||decode('ffffffff','hex'),cls FROM t WHERE cls IS NOT NULL) f
$function$$def$;
 meta_before jsonb; meta_after jsonb; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; i int; def text;
BEGIN
 IF to_regprocedure(fn) IS NULL THEN RAISE EXCEPTION 'M299_SERIALIZER_MISSING';END IF;
 SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex'),
  jsonb_build_object('owner',p.proowner,'acl',p.proacl::text,'config',to_jsonb(p.proconfig),'definer',p.prosecdef,'volatility',p.provolatile,
   'strict',p.proisstrict,'parallel',p.proparallel,'cost',p.procost,'rows',p.prorows,'leakproof',p.proleakproof,'language',p.prolang,
   'result',p.prorettype,'args',to_jsonb(p.proargnames),'support',p.prosupport::oid)
  INTO before,meta_before FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 IF position('WITH RECURSIVE' IN (SELECT prosrc FROM pg_proc WHERE oid=to_regprocedure(fn)))>0 THEN RAISE EXCEPTION 'M299_ALREADY_INSTALLED';END IF;
 IF before<>expected_before THEN RAISE EXCEPTION 'M299_SERIALIZER_UNEXPECTED: %',before;END IF;
 FOR i IN 1..array_length(probes,1) LOOP
  IF encode(sha256(convert_to(public.native_salary_serialized_v1(probes[i]),'UTF8')),'hex')<>probe_sha[i] THEN RAISE EXCEPTION 'M299_PROBE_BEFORE %',i;END IF;
 END LOOP;
 EXECUTE new_def;
 SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex'),
  jsonb_build_object('owner',p.proowner,'acl',p.proacl::text,'config',to_jsonb(p.proconfig),'definer',p.prosecdef,'volatility',p.provolatile,
   'strict',p.proisstrict,'parallel',p.proparallel,'cost',p.procost,'rows',p.prorows,'leakproof',p.proleakproof,'language',p.prolang,
   'result',p.prorettype,'args',to_jsonb(p.proargnames),'support',p.prosupport::oid)
  INTO after,meta_after FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 IF meta_after IS DISTINCT FROM meta_before THEN RAISE EXCEPTION 'M299_METADATA_CHANGED';END IF;
 FOR i IN 1..array_length(probes,1) LOOP
  IF encode(sha256(convert_to(public.native_salary_serialized_v1(probes[i]),'UTF8')),'hex')<>probe_sha[i] THEN RAISE EXCEPTION 'M299_PROBE_AFTER %',i;END IF;
 END LOOP;
 IF public.native_salary_serialized_v1(NULL) IS NOT NULL THEN RAISE EXCEPTION 'M299_PROBE_NULL';END IF;
 changed:=changed||jsonb_build_object(before,after);
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M299_PIN_CHAIN_TOO_LONG';END IF;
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
 RAISE NOTICE 'M299 serializador canónico en una sola sentencia: % funciones cambiadas',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m299$;
