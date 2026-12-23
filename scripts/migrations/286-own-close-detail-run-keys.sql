-- 286 · El detalle del cierre deja de descomprimir la corrida entera por cada persona.
-- Medido en producción el 01/12/2026: el detalle de noviembre completo (8 cierres, 531 personas cerradas, 8 corridas de
-- ~1 MB comprimido cada una) tardó 235 segundos y terminó en OWN_CLOSE_LIMIT; reportes, cajas y F931 lo leen dos veces.
-- Por cada persona el detalle (a) copiaba la corrida y su resultado completos desde un arreglo de caché y (b) recorría
-- todas las personas de la entrada de la corrida (r.input) para comprobar que la persona está en ella.
-- Ahora, por corrida y una sola vez: se guarda la huella del resultado y el conjunto de personas (contrato, legajo,
-- convenio y área). Por persona: una búsqueda en ese conjunto y la corrida leída por su clave. Mismas filas, mismos
-- estados, mismas verificaciones y mismos errores; sólo cambia cómo se busca.
-- Las funciones que fijan la huella de una función cambiada se actualizan en cadena, como en 264 y 268.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m286$
DECLARE
 fn constant text := 'public.own_close_detail_capacity_core_v2(jsonb,text,text,integer)';
 pairs text[][] := ARRAY[
  [$a$result_cache public.own_payroll_run_result[]:='{}';$a$,
   $b$result_cache public.own_payroll_run_result[]:='{}';run_sha jsonb:='{}';emp_keys jsonb:='{}';$b$],
  [$a$capture_cache:=array_append(capture_cache,c);result_cache:=array_append(result_cache,r);$a$,
   $b$run_sha:=run_sha||jsonb_build_object(c.id::text,r.result_sha256);
   -- 286: las personas de la corrida, una vez: contrato, legajo, convenio y área (sin vacíos, como la comparación anterior).
   emp_keys:=emp_keys||jsonb_build_object(c.id::text,(SELECT coalesce(jsonb_object_agg(k,true),'{}') FROM(SELECT DISTINCT jsonb_build_array(x.value->>'contractId',x.value->>'employeeNumber',x.value->>'agreementCode',x.value->>'departmentCode')::text k FROM jsonb_array_elements(r.input->'employees') x WHERE x.value->>'contractId' IS NOT NULL AND x.value->>'employeeNumber' IS NOT NULL AND x.value->>'agreementCode' IS NOT NULL AND x.value->>'departmentCode' IS NOT NULL) s));$b$],
  [$a$ELSE c:=capture_cache[cache_index];r:=result_cache[cache_index];END IF;$a$,
   $b$ELSE SELECT * INTO c FROM public.own_payroll_run_capture WHERE id=run_ids[cache_index];END IF;$b$],
  [$a$IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(r.input->'employees') x WHERE x.value->>'contractId'=person->>'contractId' AND x.value->>'employeeNumber'=person->>'employeeNumber' AND x.value->>'agreementCode'=person->>'agreementCode' AND x.value->>'departmentCode'=person->>'departmentCode') THEN RAISE EXCEPTION 'OWN_CLOSE_CONTRACT_INVALID';END IF;$a$,
   $b$IF NOT coalesce((emp_keys->(c.id::text)) ? (jsonb_build_array(person->>'contractId',person->>'employeeNumber',person->>'agreementCode',person->>'departmentCode')::text),false) THEN RAISE EXCEPTION 'OWN_CLOSE_CONTRACT_INVALID';END IF;$b$],
  [$a$'resultSha256',r.result_sha256,$a$,
   $b$'resultSha256',run_sha->>(c.id::text),$b$]];
 def text; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; i int;
BEGIN
 IF to_regprocedure(fn) IS NULL THEN RAISE EXCEPTION 'M286_CLOSE_DETAIL_MISSING';END IF;
 SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 IF position('closed_gid' IN def)=0 THEN RAISE EXCEPTION 'M286_REQUIRES_268';END IF;
 IF position('emp_keys' IN def)>0 THEN RAISE EXCEPTION 'M286_ALREADY_INSTALLED';END IF;
 FOR i IN 1..array_length(pairs,1) LOOP
  cnt:=(length(def)-length(replace(def,pairs[i][1],'')))/length(pairs[i][1]);
  IF cnt<>1 THEN RAISE EXCEPTION 'M286_NEEDLE %: % veces',i,cnt;END IF;
  def:=replace(def,pairs[i][1],pairs[i][2]);
 END LOOP;
 EXECUTE def;
 SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 changed:=changed||jsonb_build_object(before,after);
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M286_PIN_CHAIN_TOO_LONG';END IF;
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
 RAISE NOTICE 'M286 detalle del cierre por corrida: % funciones cambiadas',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m286$;
