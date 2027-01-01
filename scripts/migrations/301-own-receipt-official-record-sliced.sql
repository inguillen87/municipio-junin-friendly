-- 301 · La revisión de recibos deja de pasarle a cada persona la foto de cierre y la corrida enteras.
-- own_receipt_snapshot_v1 (vista previa y preparación de recibos) llamaba por CADA persona a
-- own_receipt_official_record_candidate_v1 con la foto de cierre (~17 MB) y la corrida original (payload ~5 MB,
-- entrada ~2,6 MB, resultado ~17 MB). Ahí, por persona: (a) se repetía la verificación de topes de la corrida
-- (own_run_capped_verify_v1: inventario, fuentes, recálculo de efectos y varias huellas own_run_hash_v1), que sólo
-- depende de la corrida y que own_close_official_capture_check_candidate_v1 ya hace una vez por corrida con los mismos
-- documentos; (b) se recorrían enteros r->'rows', los totales, cantidades, tarifas, emisiones, claves de renglón,
-- efectos de topes, los registros tarifarios de la entrada y los conceptos de la foto para quedarse con los de un
-- contrato. Además el snapshot descomprimía por persona la foto (versión), el payload (período, tipo, espacio de
-- nombres, población capturada) y la entrada; recorría dos veces el catálogo completo por cada renglón; y copiaba el
-- documento de recibos entero en cada persona (O(N²)).
-- Ahora: una vez por cierre, la versión y las claves livianas de la foto; una vez por (cierre, corrida), al llegar a
-- la primera persona de esa corrida (corridas intercaladas no cambian nada), índices por contrato en el orden original
-- (WITH ORDINALITY) de los arreglos de la corrida, de la población capturada y del catálogo (recortados a los
-- contratos, códigos y convenios del cierre). A cada persona le llegan documentos livianos: las mismas claves que lee
-- el registro oficial (ni una más: se respetan ?, ?| y coalesce sobre claves ausentes), con los arreglos ya recortados
-- a su contrato y en el mismo orden; si un arreglo no tiene la forma esperada se pasa tal cual y falla igual que antes.
-- El registro oficial sólo cambia en una línea: saltea own_run_capped_verify_v1 cuando la captura trae la marca
-- runCappedVerified=true. La marca la pone únicamente own_receipt_snapshot_v1, como clave de primer nivel de un objeto
-- que arma ella misma con jsonb_build_object (los documentos guardados sólo entran como VALORES de 'saved'; en el camino
-- de respaldo, de 'payload' y 'saved': ningún dato guardado puede agregar una clave de primer nivel) y sólo después de
-- verificar en esta misma llamada las mismas filas de las que salen los recortes: en el cierre donde la corrida pasa
-- own_close_official_capture_check_candidate_v1 (que llama a own_run_capped_verify_v1 con los mismos tres argumentos
-- que usaba el registro oficial) las bases y los recortes se arman en esa misma vuelta del bucle, con las mismas
-- variables; si la corrida ya venía verificada de un cierre anterior de la llamada (corrida compartida entre dos
-- cierres), las filas se leyeron de nuevo y se repite own_run_capped_verify_v1 sobre lo recién leído antes de armar
-- las bases y los recortes de ese cierre. El argumento no depende de que las filas sean inmutables. El registro
-- oficial es SECURITY DEFINER y su EXECUTE está fijado a su dueño (acl {neondb_owner=X/neondb_owner} en los
-- validadores), y su único llamador es own_receipt_snapshot_v1: nadie más puede pasarle la marca.
-- Mismos recibos (byte a byte), mismas verificaciones y mismos errores en el mismo orden. Las filas de corridas y
-- resultados se siguen leyendo por persona; como en 291, período, tipo y espacio de nombres de la corrida se guardan
-- por corrida porque son filas inmutables (disparadores de 123); bases y recortes, por (cierre, corrida). Sin funciones nuevas; no cambian firmas, lenguaje, SECURITY DEFINER, volatilidad, search_path, dueño ni
-- permisos (se comprueba). Las funciones que fijan la huella de una función cambiada se actualizan en cadena, como en
-- 264, 268, 286-291 y 299.
-- La migración exige el texto exacto de las dos funciones sobre el que se probó (huella de prosrc); si producción
-- tuviera otro texto, corta con M301_UNEXPECTED_BEFORE sin cambiar nada.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m301$
DECLARE
 fn_record constant text := 'public.own_receipt_official_record_candidate_v1(jsonb,jsonb,jsonb,jsonb)';
 fn_snapshot constant text := 'public.own_receipt_snapshot_v1(jsonb,jsonb)';
 record_pairs text[][] := ARRAY[
  [$a$ PERFORM public.own_run_capped_verify_v1(capture->'payload',i,r);$a$,
   $b$ IF capture->'runCappedVerified' IS DISTINCT FROM 'true'::jsonb THEN PERFORM public.own_run_capped_verify_v1(capture->'payload',i,r);END IF; -- 301: ver own_receipt_snapshot_v1$b$]];
 snapshot_pairs text[][] := ARRAY[
  [$a$seen_records jsonb:='{}';BEGIN$a$,
   $b$seen_records jsonb:='{}';closed_version text;closed_base jsonb;close_contracts jsonb;close_agreements jsonb;close_codes jsonb;run_meta jsonb:='{}';res_meta jsonb:='{}';bases jsonb:='{}';pop_runs jsonb;pop_slices jsonb;label_runs jsonb;labels jsonb;slice_runs jsonb;slices jsonb;pop_value jsonb;lab jsonb;light_capture jsonb;ri jsonb;rr jsonb;rk text;rec_list jsonb[]:='{}';checked_in jsonb:='{}';BEGIN$b$],
  [$a$  FOR employee IN SELECT value FROM jsonb_array_elements(g.snapshot->'employees') ORDER BY$a$,
   $b$  -- 301: una vez por cierre: la versión de la foto (antes se descomprimía la foto entera dos veces por persona), las
  -- claves que lee el registro oficial y los contratos, convenios y códigos del cierre (para recortar los índices por
  -- corrida). Los índices por (cierre, corrida) se arman al llegar a la primera persona de cada corrida.
  closed_version:=g.snapshot->>'version';
  closed_base:=CASE WHEN jsonb_typeof(g.snapshot)='object' THEN(SELECT coalesce(jsonb_object_agg(k,g.snapshot->k),'{}'::jsonb) FROM unnest(ARRAY['version','period','liquidationType','sources']) k WHERE g.snapshot ? k) END;
  SELECT coalesce(jsonb_object_agg(x.value->>'contractId',true) FILTER(WHERE x.value->>'contractId' IS NOT NULL),'{}'::jsonb),coalesce(jsonb_object_agg(x.value->>'agreementCode',true) FILTER(WHERE x.value->>'agreementCode' IS NOT NULL),'{}'::jsonb) INTO close_contracts,close_agreements FROM jsonb_array_elements(CASE WHEN jsonb_typeof(g.snapshot->'employees')='array' THEN g.snapshot->'employees' ELSE '[]'::jsonb END) x;
  close_codes:=(SELECT coalesce(jsonb_object_agg(x.value->>'conceptCode',true),'{}'::jsonb) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(g.snapshot->'concepts')='array' THEN g.snapshot->'concepts' ELSE '[]'::jsonb END) x WHERE x.value->>'conceptCode' IS NOT NULL);
  pop_runs:='{}';pop_slices:='{}';label_runs:='{}';labels:='{}';slice_runs:='{}';slices:='{}';bases:='{}';
  FOR employee IN SELECT value FROM jsonb_array_elements(g.snapshot->'employees') ORDER BY$b$],
  [$a$    payload_verified:=payload_verified||jsonb_build_object(c.id::text,true);
   END IF;$a$,
   $b$    payload_verified:=payload_verified||jsonb_build_object(c.id::text,true);
   END IF;
   -- 301: lo que se compara del payload por persona se lee una vez por corrida (antes: el payload, ~5 MB, se
   -- descomprimía de nuevo en cada persona).
   IF NOT run_meta ? c.id::text THEN
    run_meta:=run_meta||jsonb_build_object(c.id::text,jsonb_build_object('period',c.payload->>'period','type',c.payload->>'liquidationType','ns',coalesce(c.payload#>>'{programState,program,definition,namespaceVersion}'='own-payroll-namespaces.v2',false)));
   END IF;$b$],
  [$a$   IF g.snapshot->>'version' IN('own-close-snapshot.v4','own-close-snapshot.v5') AND employee->>'inputVersion' IN('own-payroll-input.v4','own-payroll-input.v5') THEN
    SELECT * INTO run_result FROM public.own_payroll_run_result WHERE capture_id=c.id;$a$,
   $b$   IF closed_version IN('own-close-snapshot.v4','own-close-snapshot.v5') AND employee->>'inputVersion' IN('own-payroll-input.v4','own-payroll-input.v5') THEN
    SELECT * INTO run_result FROM public.own_payroll_run_result WHERE capture_id=c.id;
    -- 301: período y tipo de la entrada original, una vez por corrida (antes: la entrada se descomprimía por persona).
    IF run_result.capture_id IS NOT NULL AND NOT res_meta ? c.id::text THEN
     res_meta:=res_meta||jsonb_build_object(c.id::text,jsonb_build_object('period',run_result.input->>'period','type',run_result.input->>'liquidationType'));
    END IF;$b$],
  [$a$    OR c.payload->>'period' IS DISTINCT FROM g.period OR c.payload->>'liquidationType' IS DISTINCT FROM g.liquidation_type
    OR run_result.input->>'period' IS DISTINCT FROM g.period OR run_result.input->>'liquidationType' IS DISTINCT FROM g.liquidation_type$a$,
   $b$    OR (run_meta#>>ARRAY[c.id::text,'period']) IS DISTINCT FROM g.period OR (run_meta#>>ARRAY[c.id::text,'type']) IS DISTINCT FROM g.liquidation_type
    OR (res_meta#>>ARRAY[c.id::text,'period']) IS DISTINCT FROM g.period OR (res_meta#>>ARRAY[c.id::text,'type']) IS DISTINCT FROM g.liquidation_type$b$],
  [$a$    -- 291: el documento original de la corrida se arma una vez mientras no cambie la corrida (filas inmutables).
    IF original_capture IS NULL OR original_capture->>'id' IS DISTINCT FROM c.id::text THEN
     original_capture:=jsonb_build_object('id',c.id,'payload',c.payload,'payloadSha256',c.payload_sha256,'saved',public.own_run_saved_v1(run_result));
    END IF;
    IF NOT verified_runs ? c.id::text THEN
$a$,
   $b$    -- 291/301: el documento original de la corrida (~25 MB) se arma sólo para verificarla, una vez por corrida; al
    -- registro oficial le llega una versión liviana (ver más abajo).
    IF NOT verified_runs ? c.id::text THEN
     original_capture:=jsonb_build_object('id',c.id,'payload',c.payload,'payloadSha256',c.payload_sha256,'saved',public.own_run_saved_v1(run_result));
     checked_in:=checked_in||jsonb_build_object(c.id::text,g.id);
$b$],
  [$a$   subject:=public.payroll_fixed_registry_subject_v2(ctx||jsonb_build_object('certifiedBindingId',ctx->>'sourceBindingId'),(employee->>'contractId')::uuid,true);$a$,
   $b$   subject:=public.payroll_fixed_registry_subject_v2(ctx||jsonb_build_object('certifiedBindingId',ctx->>'sourceBindingId'),(employee->>'contractId')::uuid,true);
   -- 301: la población capturada, agrupada por contrato una vez por (cierre, corrida) y en su orden (antes: el payload
   -- entero se descomprimía y recorría por persona). Si no es un arreglo se usa tal cual y falla igual que antes.
   IF NOT pop_runs ? c.id::text THEN
    pop_value:=c.payload#>'{population,employees}';
    IF jsonb_typeof(pop_value)='array' THEN
     pop_slices:=pop_slices||(SELECT coalesce(jsonb_object_agg(c.id::text||' '||s.k,s.v),'{}'::jsonb) FROM(SELECT x.value->>'contractId' k,jsonb_agg(x.value ORDER BY x.o) v FROM jsonb_array_elements(pop_value) WITH ORDINALITY x(value,o) WHERE close_contracts ? (x.value->>'contractId') GROUP BY 1) s);
    END IF;
    pop_runs:=pop_runs||jsonb_build_object(c.id::text,coalesce(jsonb_typeof(pop_value)='array',false));
   END IF;
   pop_value:=CASE WHEN (pop_runs->>c.id::text)::boolean THEN coalesce(pop_slices->(c.id::text||' '||(employee->>'contractId')),'[]'::jsonb) ELSE c.payload#>'{population,employees}' END;$b$],
  [$a$jsonb_array_elements(c.payload#>'{population,employees}') captured$a$,
   $b$jsonb_array_elements(pop_value) captured$b$],
  [$a$ns:=coalesce(c.payload#>>'{programState,program,definition,namespaceVersion}'='own-payroll-namespaces.v2',false);$a$,
   $b$ns:=(run_meta#>>ARRAY[c.id::text,'ns'])::boolean;$b$],
  [$a$   IF catalog_run IS DISTINCT FROM c.id THEN catalog_items:=c.payload#>'{programState,salaryCatalog,items}';catalog_run:=c.id;END IF;$a$,
   $b$   -- 301: el catálogo, agrupado por (tipo, código, convenio) una vez por (cierre, corrida), en su orden y recortado a
   -- los códigos y convenios del cierre (antes: dos recorridas del catálogo completo por cada renglón).
   IF NOT label_runs ? c.id::text THEN
    catalog_items:=c.payload#>'{programState,salaryCatalog,items}';
    IF jsonb_typeof(catalog_items)='array' THEN
     labels:=labels||(SELECT coalesce(jsonb_object_agg(c.id::text||s.k,s.v),'{}'::jsonb) FROM(SELECT jsonb_build_array(x.value->>'kind',x.value->>'code',x.value->>'agreementCode')::text k,jsonb_agg(x.value ORDER BY x.o) v FROM jsonb_array_elements(catalog_items) WITH ORDINALITY x(value,o) WHERE x.value->>'kind' IS NOT NULL AND close_codes ? (x.value->>'code') AND close_agreements ? (x.value->>'agreementCode') GROUP BY 1) s);
    END IF;
    label_runs:=label_runs||jsonb_build_object(c.id::text,coalesce(jsonb_typeof(catalog_items)='array',false));
   END IF;
   IF (label_runs->>c.id::text)::boolean IS NOT TRUE THEN catalog_items:=c.payload#>'{programState,salaryCatalog,items}';END IF;$b$],
  [$a$    SELECT x.value INTO item FROM jsonb_array_elements(catalog_items) x$a$,
   $b$    lab:=CASE WHEN (label_runs->>c.id::text)::boolean THEN coalesce(labels->(c.id::text||jsonb_build_array(CASE WHEN ns AND line->>'nature'='auxiliary' THEN 'auxiliary' ELSE 'concept' END,line->>'conceptCode',employee->>'agreementCode')::text),'[]'::jsonb) ELSE catalog_items END;
    SELECT x.value INTO item FROM jsonb_array_elements(lab) x$b$],
  [$a$IF item IS NULL OR(SELECT count(*) FROM jsonb_array_elements(catalog_items) x$a$,
   $b$IF item IS NULL OR(SELECT count(*) FROM jsonb_array_elements(lab) x$b$],
  [$a$   IF g.snapshot->>'version' IN('own-close-snapshot.v4','own-close-snapshot.v5') AND employee->>'inputVersion' IN('own-payroll-input.v4','own-payroll-input.v5') THEN
    has_official:=true;$a$,
   $b$   IF closed_version IN('own-close-snapshot.v4','own-close-snapshot.v5') AND employee->>'inputVersion' IN('own-payroll-input.v4','own-payroll-input.v5') THEN
    has_official:=true;$b$],
  [$a$    record_value:=public.own_receipt_official_record_candidate_v1(record_value,g.snapshot,employee,original_capture);$a$,
   $b$    -- 301: el registro oficial recibe una foto y una corrida livianas: sólo las claves que lee, con los arreglos ya
    -- recortados a este contrato y en el mismo orden. Las bases (claves chicas de entrada y resultado) se arman una vez
    -- por corrida; los recortes, una vez por (cierre, corrida). La verificación de topes de la corrida ya la hizo
    -- own_close_official_capture_check_candidate_v1 arriba, con estos mismos documentos y en esta misma llamada: la
    -- marca runCappedVerified evita repetirla por persona. Si algo no tiene la forma esperada se usa el camino anterior.
    IF NOT slice_runs ? c.id::text THEN
     -- La marca sólo vale para las filas que se verificaron. En el cierre donde se verificó la corrida, este bloque
     -- corre en la misma vuelta del bucle (mismas variables c y run_result que recibió la verificación). Si la corrida
     -- ya se había verificado en un cierre anterior de esta llamada, las filas se leyeron de nuevo: se repite acá la
     -- verificación de topes sobre lo recién leído (mismo lugar y mismos argumentos que usaba el registro oficial).
     IF checked_in->>c.id::text IS DISTINCT FROM g.id::text THEN PERFORM public.own_run_capped_verify_v1(c.payload,run_result.input,run_result.result);END IF;
     ri:=CASE WHEN jsonb_typeof(run_result.input)='object' THEN run_result.input||'{}'::jsonb END;
     rr:=CASE WHEN jsonb_typeof(run_result.result)='object' THEN run_result.result||'{}'::jsonb END;
     bases:=bases||jsonb_build_object(c.id::text,CASE WHEN ri IS NOT NULL AND rr IS NOT NULL THEN jsonb_build_object(
      'tariff',coalesce(jsonb_typeof(ri->'familyTariffCapture')='object' AND jsonb_typeof(ri#>'{familyTariffCapture,records}')='array',false),
      'i',(SELECT coalesce(jsonb_object_agg(k,CASE WHEN k='familyTariffCapture' AND jsonb_typeof(ri->k)='object' AND jsonb_typeof(ri#>'{familyTariffCapture,records}')='array' THEN (ri->k)||'{"records":[]}'::jsonb ELSE ri->k END),'{}'::jsonb)
       FROM unnest(ARRAY['version','period','liquidationType','officialTotalsPolicy','officialTotalsCapture','quantityPhasesVersion','quantityPhases','familyTariffsVersion','familyTariffCapture','rowEmissionVersion','rowEmissionPolicies','cappedDeductionsVersion','cappedDeductionCapture']) k WHERE ri ? k),
      'r',(SELECT coalesce(jsonb_object_agg(k,CASE WHEN k<>ALL(ARRAY['version','period','liquidationType','cappedDeductionsVersion','cappedDeductionEffectCount']) AND jsonb_typeof(rr->k)='array' THEN '[]'::jsonb ELSE rr->k END),'{}'::jsonb)
       FROM unnest(ARRAY['version','period','liquidationType','cappedDeductionsVersion','cappedDeductionEffectCount','rows','employeeTotals','lineEmployeeTotals','totalReconciliations','quantities','familyTariffDecisions','rowEmissions','receiptRowKeys','cappedDeductionEffects']) k WHERE rr ? k))
      ELSE 'null'::jsonb END);
     IF bases->c.id::text<>'null'::jsonb THEN
      slices:=slices||(SELECT coalesce(jsonb_object_agg(c.id::text||' '||z.cid,z.v),'{}'::jsonb) FROM(
       SELECT e.cid,jsonb_build_object('r',coalesce(jsonb_object_agg(e.k,e.v) FILTER(WHERE e.k<>'#t'),'{}'::jsonb),'t',coalesce((array_agg(e.v) FILTER(WHERE e.k='#t'))[1],'[]'::jsonb)) v
       FROM(SELECT a.k,CASE WHEN a.k='receiptRowKeys' THEN split_part(x.value#>>'{}',':',1) ELSE x.value->>'contractId' END cid,jsonb_agg(x.value ORDER BY x.o) v
        FROM unnest(ARRAY['rows','employeeTotals','lineEmployeeTotals','totalReconciliations','quantities','familyTariffDecisions','rowEmissions','receiptRowKeys','cappedDeductionEffects','#t']) a(k)
        CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN a.k='#t' THEN CASE WHEN (bases#>>ARRAY[c.id::text,'tariff'])::boolean THEN ri#>'{familyTariffCapture,records}' ELSE '[]'::jsonb END WHEN jsonb_typeof(rr->a.k)='array' THEN rr->a.k ELSE '[]'::jsonb END) WITH ORDINALITY x(value,o)
        WHERE close_contracts ? (CASE WHEN a.k='receiptRowKeys' THEN split_part(x.value#>>'{}',':',1) ELSE x.value->>'contractId' END)
        GROUP BY 1,2) e GROUP BY e.cid) z);
     END IF;
     slice_runs:=slice_runs||jsonb_build_object(c.id::text,bases->c.id::text<>'null'::jsonb);
    END IF;
    IF (slice_runs->>c.id::text)::boolean AND closed_base IS NOT NULL THEN
     rk:=c.id::text||' '||(employee->>'contractId');
     light_capture:=jsonb_build_object('id',c.id,'payloadSha256',c.payload_sha256,'runCappedVerified',true,'saved',jsonb_build_object(
      'inputSha256',run_result.input_sha256,'resultSha256',run_result.result_sha256,
      'input',CASE WHEN (bases#>>ARRAY[c.id::text,'tariff'])::boolean THEN (bases#>ARRAY[c.id::text,'i'])||jsonb_build_object('familyTariffCapture',(bases#>ARRAY[c.id::text,'i','familyTariffCapture'])||jsonb_build_object('records',coalesce(slices#>ARRAY[rk,'t'],'[]'::jsonb))) ELSE bases#>ARRAY[c.id::text,'i'] END,
      'result',(bases#>ARRAY[c.id::text,'r'])||coalesce(slices#>ARRAY[rk,'r'],'{}'::jsonb)));
     record_value:=public.own_receipt_official_record_candidate_v1(record_value,closed_base||jsonb_build_object('concepts',coalesce(concept_index->(employee->>'contractId'),'[]'::jsonb)),employee,light_capture);
    ELSE
     IF original_capture IS NULL OR original_capture->>'id' IS DISTINCT FROM c.id::text THEN
      original_capture:=jsonb_build_object('id',c.id,'payload',c.payload,'payloadSha256',c.payload_sha256,'saved',public.own_run_saved_v1(run_result));
     END IF;
     record_value:=public.own_receipt_official_record_candidate_v1(record_value,g.snapshot,employee,original_capture);
    END IF;$b$],
  [$a$   records:=records||jsonb_build_array(record_value);n:=n+1;concept_count:=concept_count+jsonb_array_length(concepts);
   IF jsonb_array_length(records)>20000 OR concept_count>250000 THEN RAISE EXCEPTION 'OWN_RECEIPT_LIMIT';END IF;$a$,
   $b$   -- 301: los recibos se acumulan en un jsonb[] (antes: el documento de recibos entero se copiaba en cada persona,
   -- O(N²)); mismo orden y mismos límites en el mismo momento.
   rec_list:=array_append(rec_list,record_value);n:=n+1;concept_count:=concept_count+jsonb_array_length(concepts);
   IF cardinality(rec_list)>20000 OR concept_count>250000 THEN RAISE EXCEPTION 'OWN_RECEIPT_LIMIT';END IF;$b$],
  [$a$FROM jsonb_array_elements(records) x WHERE x.value->>'sourceGroupId'=g.id::text$a$,
   $b$FROM unnest(rec_list) x(value) WHERE x.value->>'sourceGroupId'=g.id::text$b$],
  [$a$ result_value:=jsonb_build_object('version',CASE WHEN has_emission$a$,
   $b$ records:=to_jsonb(rec_list);
 result_value:=jsonb_build_object('version',CASE WHEN has_emission$b$]];
 fns text[] := ARRAY[fn_record,fn_snapshot];
 expected_before text[] := ARRAY['d4767d8a092e698de8989c010b537b60668dbb76913178888e4c17894c0422b4','798d694729f884924c0e2033c29bf6cbf9df3c220d04ca173510d068ac08889f'];
 def text; before text; after text; meta_before jsonb; meta_after jsonb; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; i int; j int; pairs text[][];
BEGIN
 IF to_regprocedure(fn_record) IS NULL OR to_regprocedure(fn_snapshot) IS NULL THEN RAISE EXCEPTION 'M301_RECEIPT_FUNCTIONS_MISSING';END IF;
 IF position('runCappedVerified' IN (SELECT prosrc FROM pg_proc WHERE oid=to_regprocedure(fn_record)))>0
 OR position('rec_list' IN (SELECT prosrc FROM pg_proc WHERE oid=to_regprocedure(fn_snapshot)))>0 THEN RAISE EXCEPTION 'M301_ALREADY_INSTALLED';END IF;
 -- 291 tiene que estar instalada (las agujas del snapshot parten de su texto).
 IF position('payload_verified' IN (SELECT prosrc FROM pg_proc WHERE oid=to_regprocedure(fn_snapshot)))=0 THEN RAISE EXCEPTION 'M301_REQUIRES_M291';END IF;
 FOR j IN 1..2 LOOP
  pairs:=CASE j WHEN 1 THEN record_pairs ELSE snapshot_pairs END;
  SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex'),
   jsonb_build_object('owner',p.proowner,'acl',p.proacl::text,'config',to_jsonb(p.proconfig),'definer',p.prosecdef,'volatility',p.provolatile,
    'strict',p.proisstrict,'parallel',p.proparallel,'cost',p.procost,'rows',p.prorows,'leakproof',p.proleakproof,'language',p.prolang,
    'result',p.prorettype,'args',to_jsonb(p.proargnames),'support',p.prosupport::oid)
   INTO def,before,meta_before FROM pg_proc p WHERE p.oid=to_regprocedure(fns[j]);
  IF before<>expected_before[j] THEN RAISE EXCEPTION 'M301_UNEXPECTED_BEFORE %: %',fns[j],before;END IF;
  FOR i IN 1..array_length(pairs,1) LOOP
   cnt:=(length(def)-length(replace(def,pairs[i][1],'')))/length(pairs[i][1]);
   IF cnt<>1 THEN RAISE EXCEPTION 'M301_NEEDLE %.%: % veces',j,i,cnt;END IF;
   def:=replace(def,pairs[i][1],pairs[i][2]);
  END LOOP;
  EXECUTE def;
  SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex'),
   jsonb_build_object('owner',p.proowner,'acl',p.proacl::text,'config',to_jsonb(p.proconfig),'definer',p.prosecdef,'volatility',p.provolatile,
    'strict',p.proisstrict,'parallel',p.proparallel,'cost',p.procost,'rows',p.prorows,'leakproof',p.proleakproof,'language',p.prolang,
    'result',p.prorettype,'args',to_jsonb(p.proargnames),'support',p.prosupport::oid)
   INTO after,meta_after FROM pg_proc p WHERE p.oid=to_regprocedure(fns[j]);
  IF meta_after IS DISTINCT FROM meta_before THEN RAISE EXCEPTION 'M301_METADATA_CHANGED %',fns[j];END IF;
  changed:=changed||jsonb_build_object(before,after);
 END LOOP;
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M301_PIN_CHAIN_TOO_LONG';END IF;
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
 RAISE NOTICE 'M301 recibos con foto y corrida recortadas por contrato: % funciones cambiadas',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m301$;
