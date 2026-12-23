-- 291 · Los recibos dejan de recalcular la huella de la corrida y de releer sus documentos por cada persona.
-- own_receipt_snapshot_v1 (vista previa y preparación de recibos) recorre las personas de cada cierre y, por CADA
-- persona: (a) recalculaba la huella completa del payload de su corrida (~5 MB, ~4 s con el serializador SQL), aunque
-- todas las personas de un cierre suelen venir de la misma corrida; (b) volvía a armar el documento original de la
-- corrida (payload + entrada + resultado, ~25 MB); (c) por cada renglón de concepto descomprimía dos veces el payload
-- para buscar el rótulo en el catálogo; (d) recorría todos los conceptos de la foto de cierre (~17 MB) para quedarse con
-- los suyos; y (e) comparaba contra todos los recibos ya armados para detectar repetidos.
-- Ahora, por corrida y una sola vez: la huella del payload, el documento original y el catálogo. Por cierre, una vez:
-- los conceptos agrupados por persona (en el mismo orden). Los repetidos se buscan en un conjunto (tipo, contrato) que
-- se completa al terminar cada cierre, igual que antes se sumaba su fuente. Mismos recibos, mismas verificaciones y
-- mismos errores en el mismo orden; sólo cambia cuántas veces se hace el trabajo caro.
-- Las funciones que fijan la huella de una función cambiada se actualizan en cadena, como en 264, 268 y 286-290.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m291$
DECLARE
 fn constant text := 'public.own_receipt_snapshot_v1(jsonb,jsonb)';
 pairs text[][] := ARRAY[
  [$a$verified_runs jsonb:='{}';BEGIN$a$,
   $b$verified_runs jsonb:='{}';payload_verified jsonb:='{}';catalog_run uuid;catalog_items jsonb;concept_index jsonb;seen_records jsonb:='{}';BEGIN$b$],
  [$a$END IF;n:=0;$a$,
   $b$END IF;n:=0;
  -- 291: los conceptos de la foto agrupados por contrato, una vez por cierre y en el orden de la foto (antes: toda la
  -- foto recorrida por cada persona).
  concept_index:=(SELECT coalesce(jsonb_object_agg(s.k,s.v),'{}'::jsonb) FROM(SELECT x.value->>'contractId' k,jsonb_agg(x.value ORDER BY x.o) v FROM jsonb_array_elements(g.snapshot->'concepts') WITH ORDINALITY x(value,o) WHERE x.value->>'contractId' IS NOT NULL GROUP BY 1) s);$b$],
  [$a$   IF c.id IS NULL OR c.payload_sha256<>public.own_run_hash_v1(c.payload) THEN RAISE EXCEPTION 'OWN_RECEIPT_CONTRACT_INVALID';END IF;$a$,
   $b$   IF c.id IS NULL THEN RAISE EXCEPTION 'OWN_RECEIPT_CONTRACT_INVALID';END IF;
   -- 291: la huella del payload se recalcula una vez por corrida (antes: una vez por persona, ~4 s cada una).
   IF NOT payload_verified ? c.id::text THEN
    IF c.payload_sha256<>public.own_run_hash_v1(c.payload) THEN RAISE EXCEPTION 'OWN_RECEIPT_CONTRACT_INVALID';END IF;
    payload_verified:=payload_verified||jsonb_build_object(c.id::text,true);
   END IF;$b$],
  [$a$    original_capture:=jsonb_build_object('id',c.id,'payload',c.payload,'payloadSha256',c.payload_sha256,'saved',public.own_run_saved_v1(run_result));$a$,
   $b$    -- 291: el documento original de la corrida se arma una vez mientras no cambie la corrida (filas inmutables).
    IF original_capture IS NULL OR original_capture->>'id' IS DISTINCT FROM c.id::text THEN
     original_capture:=jsonb_build_object('id',c.id,'payload',c.payload,'payloadSha256',c.payload_sha256,'saved',public.own_run_saved_v1(run_result));
    END IF;$b$],
  [$a$   FOR line IN SELECT value FROM jsonb_array_elements(g.snapshot->'concepts') WHERE value->>'contractId'=employee->>'contractId' ORDER BY(value->>'conceptCode')::numeric LOOP$a$,
   $b$   -- 291: el catálogo de la corrida se extrae una vez por corrida (antes: dos veces por cada renglón).
   IF catalog_run IS DISTINCT FROM c.id THEN catalog_items:=c.payload#>'{programState,salaryCatalog,items}';catalog_run:=c.id;END IF;
   FOR line IN SELECT value FROM jsonb_array_elements(coalesce(concept_index->(employee->>'contractId'),'[]'::jsonb)) WHERE value->>'contractId'=employee->>'contractId' ORDER BY(value->>'conceptCode')::numeric LOOP$b$],
  [$a$SELECT x.value INTO item FROM jsonb_array_elements(c.payload#>'{programState,salaryCatalog,items}') x$a$,
   $b$SELECT x.value INTO item FROM jsonb_array_elements(catalog_items) x$b$],
  [$a$IF item IS NULL OR(SELECT count(*) FROM jsonb_array_elements(c.payload#>'{programState,salaryCatalog,items}') x$a$,
   $b$IF item IS NULL OR(SELECT count(*) FROM jsonb_array_elements(catalog_items) x$b$],
  [$a$OR EXISTS(SELECT 1 FROM jsonb_array_elements(records) old JOIN jsonb_array_elements(sources) source ON source.value->>'id'=old.value->>'sourceGroupId' WHERE source.value->>'type'=g.liquidation_type AND old.value->>'contractId'=employee->>'contractId')$a$,
   $b$OR coalesce(seen_records ? jsonb_build_array(g.liquidation_type,employee->>'contractId')::text,false)$b$],
  [$a$  sources:=sources||jsonb_build_array($a$,
   $b$  -- 291: (tipo, contrato) de los recibos de este cierre, en el mismo momento en que antes se sumaba su fuente.
  seen_records:=seen_records||(SELECT coalesce(jsonb_object_agg(jsonb_build_array(g.liquidation_type,x.value->>'contractId')::text,true),'{}'::jsonb) FROM jsonb_array_elements(records) x WHERE x.value->>'sourceGroupId'=g.id::text AND x.value->>'contractId' IS NOT NULL);
  sources:=sources||jsonb_build_array($b$]];
 def text; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; i int;
BEGIN
 IF to_regprocedure(fn) IS NULL THEN RAISE EXCEPTION 'M291_RECEIPT_SNAPSHOT_MISSING';END IF;
 SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
  IF position('payload_verified' IN def)>0 THEN RAISE EXCEPTION 'M291_ALREADY_INSTALLED';END IF;
 FOR i IN 1..array_length(pairs,1) LOOP
  cnt:=(length(def)-length(replace(def,pairs[i][1],'')))/length(pairs[i][1]);
  IF cnt<>1 THEN RAISE EXCEPTION 'M291_NEEDLE %: % veces',i,cnt;END IF;
  def:=replace(def,pairs[i][1],pairs[i][2]);
 END LOOP;
 EXECUTE def;
 SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 changed:=changed||jsonb_build_object(before,after);
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M291_PIN_CHAIN_TOO_LONG';END IF;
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
 RAISE NOTICE 'M291 recibos sin recalcular la corrida por persona: % funciones cambiadas',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m291$;
