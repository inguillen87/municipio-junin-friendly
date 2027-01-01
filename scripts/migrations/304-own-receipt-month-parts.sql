-- 304 · Recibos de un mes entero: el mes se emite en varias emisiones comunes («partes») y se lee como un conjunto.
-- Un conjunto de recibos está limitado a 32 MiB (cada recibo oficial pesa 130 a 250 KB por su evidencia económica), así
-- que un mes de 900 a 1.200 recibos (145 MB medidos en laboratorio con 1.110) no entra en una emisión y tampoco puede
-- viajar ni verificarse entero en un navegador. No se toca ese tope ni el contenido de los recibos: la pantalla parte
-- el mes en emisiones comunes, cada una dentro del tope, con las mismas verificaciones, huellas, regla de dos personas
-- e idempotencia de siempre. Esta migración agrega sólo lo que le falta a ese recorrido:
--
-- 1. own_receipt_month_v1(p, período) — lectura NUEVA y liviana (no cambia ninguna función existente de lectura). Devuelve
--    el padrón de los cierres vigentes del período (contrato, legajo, convenio y repartición de cada participación) y, por
--    cada emisión conservada del período, su estado, huella, parámetros y la lista (cierre, contrato) de sus recibos. Con
--    eso la pantalla sabe qué falta emitir, arma las partes, retoma un mes a medio emitir sin repetir nada y el banco
--    comprueba que el mes esté completo y sin recibos repetidos, sin bajar 145 MB para averiguarlo. No verifica huellas
--    ni reemplaza ninguna verificación: es una ayuda de planificación; cada recibo se sigue verificando al revisarlo,
--    conservarlo, leerlo y aprobarlo con las funciones de siempre. Mismo permiso que el historial (own_receipt_context_v1).
--
-- 2. Presupuesto de almacenamiento de own_receipt_command_v1. Hoy rechaza con OWN_RECEIPT_LIMIT cuando la suma del
--    TEXTO de todas las emisiones guardadas supera 256 MiB: un solo mes entero (145 a 250 MB de texto) lo agota, y para
--    medirlo cada conservación, aprobación o retiro descomprime y serializa la tabla completa. Ahora mide los bytes
--    realmente guardados (pg_column_size: comprimidos, sin descomprimir nada; en laboratorio un mes de 145 MB de texto
--    ocupa 20 MB) más el texto de la emisión nueva (cota superior de lo que va a ocupar), con tope de 1 GiB guardado.
--    El tope de 3.000 eventos por municipio, el de 32 MiB por emisión (CHECK de la tabla y own_receipt_snapshot_v1), la
--    idempotencia, el rechazo de duplicados, la regla de dos personas y los candados quedan exactamente igual.
--
-- 3. own_receipt_self_v1 (Mis recibos). Con un mes aprobado en 8 partes de ~18 MB, la consulta de UN agente tardaba
--    268 s en laboratorio: el plan recalculaba la huella de cada emisión aprobada del municipio por cada emisión (64
--    huellas de 18 MB) y abría todas las copias, cuando al agente le corresponde un recibo de una sola. Ahora recorre
--    las emisiones aprobadas y no retiradas en el mismo orden, saltea sin abrir las emisiones por contratos exactos que
--    no nombran a su contrato, y recalcula la huella y la vigencia de fuentes una vez por emisión que sí tiene un recibo
--    suyo. Mismo resultado (comprobado en laboratorio contra la función anterior, byte a byte) y mismas verificaciones
--    sobre cada recibo que se entrega.
--
-- 4. own_receipt_list_v1 (historial del período). Para saber de qué período era cada emisión abría la copia de TODAS
--    las emisiones del municipio (20 a 30 MB cada una): con un año de meses enteros, cada consulta del historial
--    descomprimiría varios GB. Ahora lee el período del pedido guardado (body.params, unos cientos de bytes, que son los
--    mismos parámetros con los que own_receipt_command_v1 arma y guarda la copia) y abre sólo las emisiones de ese
--    período. Misma salida.
--
-- No cambian firmas, lenguaje, SECURITY DEFINER, volatilidad, search_path, dueño ni permisos de las tres funciones
-- parchadas; las funciones que fijan su huella (own_run_release_attest_c1_v1 y municipal_adoption_ready_v1 fijan la de
-- own_receipt_self_v1) se actualizan en cadena, como en 300, 301 y 303. La migración exige el texto exacto de las tres
-- funciones sobre el que se probó (huella de prosrc); con otro texto corta con M304_UNEXPECTED_BEFORE sin cambiar nada.
-- También corta (M304_PARAMS_MISMATCH) si alguna emisión ya guardada tiene en su copia un período o una lista de
-- contratos distintos de los de su pedido, que es lo que los puntos 3 y 4 dan por cierto.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m304$
DECLARE
 fn_command constant text := 'public.own_receipt_command_v1(jsonb,jsonb,uuid)';
 fn_self constant text := 'public.own_receipt_self_v1(jsonb)';
 fn_list constant text := 'public.own_receipt_list_v1(jsonb,text)';
 -- Texto exacto sobre el que se probó (huella de prosrc de producción al 02/12/2026).
 before_command constant text := '1a16b07d7c359c2ec7015645e46cddb15b3737ac1ac3b0dfc97f3dc84cb8a0fc';
 before_self constant text := 'cfc96029375be944c0f4372f7e606ded6a13362d03ea8d99bc31b3cd0a7d23f6';
 before_list constant text := '1b9fe55d9909bad28e27c9bff5ae67317c82dfdce66d6dd33ecc0aad2cfed6cb';
 list_pairs text[][] := ARRAY[
  [$a$ AND command='prepare' AND snapshot#>>'{params,period}'=period_value;$a$,
   $b$ AND command='prepare' AND /* 304: el período se lee del pedido guardado (mismos parámetros que la copia), sin abrir las copias de otros meses */ body#>>'{params,period}'=period_value;$b$]];
 command_pairs text[][] := ARRAY[
  [$a$(SELECT coalesce(sum(coalesce(octet_length(le.snapshot::text),0)+octet_length(le.body::text)),0) FROM public.own_payroll_receipt_event le)+coalesce(octet_length(s::text),0)+octet_length(body::text)>268435456 THEN$a$,
   $b$/* 304: bytes guardados (comprimidos), sin descomprimir la tabla; tope 1 GiB */(SELECT coalesce(sum(coalesce(pg_column_size(le.snapshot),0)+pg_column_size(le.body)),0) FROM public.own_payroll_receipt_event le)+coalesce(octet_length(s::text),0)+octet_length(body::text)>1073741824 THEN$b$]];
 self_pairs text[][] := ARRAY[
  [$a$DECLARE ctx jsonb;target uuid;person uuid;items jsonb;BEGIN ctx:=public.own_receipt_context_v1(p,'self');$a$,
   $b$DECLARE ctx jsonb;target uuid;person uuid;items jsonb;ev record;mine jsonb;BEGIN ctx:=public.own_receipt_context_v1(p,'self');$b$],
  [$a$ SELECT coalesce(jsonb_agg(jsonb_build_object('batchId',e.id,'preparedAt',e.recorded_at,'approvedAt',a.recorded_at,'params',(e.snapshot->'params')-'filters'-'types'-'contracts','record',r.value,'source',s.value-'employeeCount'-'populationCount'-'selectedCount','signatureState','pending','paymentDateBasis','declared','payrollPosted',false,'paymentExecuted',false) ORDER BY e.recorded_at DESC,e.id,r.value->>'sourceGroupId'),'[]') INTO items FROM public.own_payroll_receipt_event e JOIN public.own_payroll_receipt_event a ON a.batch_id=e.id AND a.command='approve' AND a.tenant_id=e.tenant_id AND a.source_binding_id=e.source_binding_id CROSS JOIN LATERAL jsonb_array_elements(e.snapshot->'records') r JOIN LATERAL jsonb_array_elements(e.snapshot->'sources') s ON s.value->>'id'=r.value->>'sourceGroupId' WHERE e.tenant_id=(ctx->>'tenantId')::uuid AND e.source_binding_id=(ctx->>'sourceBindingId')::uuid AND e.command='prepare' AND r.value->>'contractId'=target::text AND r.value->>'personId'=person::text AND e.snapshot_sha256=public.own_run_hash_v1(e.snapshot) AND e.snapshot->>'sourceVersion'=public.own_receipt_source_version_v1(ctx,e.snapshot->'params') AND NOT EXISTS(SELECT 1 FROM public.own_payroll_receipt_event w WHERE w.batch_id=e.id AND w.command='withdraw');$a$,
   $b$ -- 304: mismas emisiones, mismos recibos y mismo orden que antes, pero la huella de una emisión se recalcula una sola
 -- vez y sólo si esa emisión contiene un recibo de este contrato (antes el plan podía recalcularla por cada emisión
 -- aprobada del municipio, una y otra vez). Una emisión por contratos exactos que no nombra a este contrato no puede
 -- contenerlo (own_receipt_snapshot_v1 sólo incluye los contratos elegidos y guarda los mismos parámetros del pedido),
 -- así que se saltea sin descomprimir su copia. Las verificaciones de cada emisión que sí aporta son las de siempre.
 items:='[]';
 FOR ev IN SELECT e.id,e.recorded_at,e.snapshot,e.snapshot_sha256,a.recorded_at AS approved_at FROM public.own_payroll_receipt_event e JOIN public.own_payroll_receipt_event a ON a.batch_id=e.id AND a.command='approve' AND a.tenant_id=e.tenant_id AND a.source_binding_id=e.source_binding_id WHERE e.tenant_id=(ctx->>'tenantId')::uuid AND e.source_binding_id=(ctx->>'sourceBindingId')::uuid AND e.command='prepare' AND(NOT((e.body->'params') ? 'contracts') OR(e.body#>'{params,contracts}') ? target::text) AND NOT EXISTS(SELECT 1 FROM public.own_payroll_receipt_event w WHERE w.batch_id=e.id AND w.command='withdraw') ORDER BY e.recorded_at DESC,e.id LOOP
  SELECT jsonb_agg(jsonb_build_object('batchId',ev.id,'preparedAt',ev.recorded_at,'approvedAt',ev.approved_at,'params',(ev.snapshot->'params')-'filters'-'types'-'contracts','record',r.value,'source',s.value-'employeeCount'-'populationCount'-'selectedCount','signatureState','pending','paymentDateBasis','declared','payrollPosted',false,'paymentExecuted',false) ORDER BY r.value->>'sourceGroupId') INTO mine FROM jsonb_array_elements(ev.snapshot->'records') r JOIN LATERAL jsonb_array_elements(ev.snapshot->'sources') s ON s.value->>'id'=r.value->>'sourceGroupId' WHERE r.value->>'contractId'=target::text AND r.value->>'personId'=person::text;
  IF mine IS NULL THEN CONTINUE;END IF;
  IF ev.snapshot_sha256 IS DISTINCT FROM public.own_run_hash_v1(ev.snapshot) OR ev.snapshot->>'sourceVersion' IS DISTINCT FROM public.own_receipt_source_version_v1(ctx,ev.snapshot->'params') THEN CONTINUE;END IF;
  items:=items||mine;
 END LOOP;$b$]];
 pairs text[][]; fn text; expected text; step int;
 def text; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; i int;
BEGIN
 IF to_regprocedure(fn_command) IS NULL OR to_regprocedure(fn_self) IS NULL OR to_regprocedure(fn_list) IS NULL THEN RAISE EXCEPTION 'M304_FUNCTION_MISSING';END IF;
 IF position('/* 304' IN pg_get_functiondef(to_regprocedure(fn_command)))>0 OR position('-- 304:' IN pg_get_functiondef(to_regprocedure(fn_self)))>0 OR position('/* 304' IN pg_get_functiondef(to_regprocedure(fn_list)))>0 OR to_regprocedure('public.own_receipt_month_v1(jsonb,text)') IS NOT NULL THEN RAISE EXCEPTION 'M304_ALREADY_INSTALLED';END IF;
 -- Los puntos 3 y 4 leen período y contratos del pedido guardado (body.params) en lugar de abrir la copia. Eso es exacto
 -- porque own_receipt_snapshot_v1 guarda en la copia los mismos parámetros del pedido; acá se comprueba (período y
 -- contratos) sobre TODAS las emisiones ya guardadas, una sola vez, al instalar. Si alguna difiere, no se instala nada.
 IF EXISTS(SELECT 1 FROM public.own_payroll_receipt_event e WHERE e.command='prepare' AND(e.body#>>'{params,period}' IS DISTINCT FROM e.snapshot#>>'{params,period}' OR e.body#>'{params,contracts}' IS DISTINCT FROM e.snapshot#>'{params,contracts}')) THEN RAISE EXCEPTION 'M304_PARAMS_MISMATCH';END IF;
 FOR step IN 1..3 LOOP
  IF step=1 THEN fn:=fn_command;pairs:=command_pairs;expected:=before_command;ELSIF step=2 THEN fn:=fn_self;pairs:=self_pairs;expected:=before_self;ELSE fn:=fn_list;pairs:=list_pairs;expected:=before_list;END IF;
  SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
  IF before<>expected THEN RAISE EXCEPTION 'M304_UNEXPECTED_BEFORE % %',fn,before;END IF;
  FOR i IN 1..array_length(pairs,1) LOOP
   cnt:=(length(def)-length(replace(def,pairs[i][1],'')))/length(pairs[i][1]);
   IF cnt<>1 THEN RAISE EXCEPTION 'M304_NEEDLE % %: % veces',fn,i,cnt;END IF;
   def:=replace(def,pairs[i][1],pairs[i][2]);
  END LOOP;
  EXECUTE def;
  SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
  changed:=changed||jsonb_build_object(before,after);
 END LOOP;
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M304_PIN_CHAIN_TOO_LONG';END IF;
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
 RAISE NOTICE 'M304 recibos de un mes entero: % funciones cambiadas',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m304$;

CREATE FUNCTION public.own_receipt_month_v1(p jsonb, period_value text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE ctx jsonb;g record;e public.own_payroll_receipt_event;r public.own_payroll_receipt_event;closes jsonb:='[]';emissions jsonb:='[]';s jsonb;state_value text;current_value boolean;independent boolean;result_value jsonb;BEGIN
 ctx:=public.own_receipt_context_v1(p);IF coalesce(period_value,'')!~'^(19|20)[0-9]{2}-(0[1-9]|1[0-2])$' THEN RAISE EXCEPTION 'OWN_RECEIPT_INPUT_INVALID';END IF;
 -- Padrón de los cierres vigentes del período, en el mismo orden en que own_receipt_snapshot_v1 recorre cierres y personas.
 FOR g IN SELECT c.id,c.liquidation_type,c.snapshot_sha256,c.snapshot->'employeeCount' AS employee_count,
   (SELECT coalesce(jsonb_agg(jsonb_build_object('contractId',x.value->>'contractId','employeeNumber',x.value->>'employeeNumber','agreementCode',x.value->>'agreementCode','departmentCode',x.value->>'departmentCode') ORDER BY CASE WHEN x.value->>'employeeNumber'~'^[0-9]{1,9}$' THEN(x.value->>'employeeNumber')::numeric END,(CASE WHEN x.value->>'employeeNumber'~'^[0-9]{1,9}$' THEN NULL ELSE x.value->>'employeeNumber' END) COLLATE "C",x.value->>'contractId'),'[]') FROM jsonb_array_elements(c.snapshot->'employees') x) AS employees
  FROM public.own_payroll_close_event c WHERE c.tenant_id=(ctx->>'tenantId')::uuid AND c.source_binding_id=(ctx->>'sourceBindingId')::uuid AND c.period=period_value AND c.command='close' AND NOT EXISTS(SELECT 1 FROM public.own_payroll_close_event o WHERE o.tenant_id=c.tenant_id AND o.source_binding_id=c.source_binding_id AND o.group_id=c.id AND o.command='reopen') ORDER BY c.liquidation_type,c.id LOOP
  closes:=closes||jsonb_build_array(jsonb_build_object('id',g.id,'type',g.liquidation_type,'snapshotSha256',g.snapshot_sha256,'employeeCount',g.employee_count,'employees',g.employees));
 END LOOP;
 IF jsonb_array_length(closes)>1000 THEN RAISE EXCEPTION 'OWN_RECEIPT_LIMIT';END IF;
 -- Emisiones conservadas del período: estado, huella y qué recibos (cierre, contrato) contiene cada una. Los permisos se
 -- calculan con la misma regla que own_receipt_batch_value_v1; la decisión la vuelve a comprobar own_receipt_command_v1.
 FOR e IN SELECT pe.* FROM public.own_payroll_receipt_event pe WHERE pe.tenant_id=(ctx->>'tenantId')::uuid AND pe.source_binding_id=(ctx->>'sourceBindingId')::uuid AND pe.command='prepare' AND pe.body#>>'{params,period}'=period_value ORDER BY pe.recorded_at,pe.id LOOP
  s:=e.snapshot;state_value:='prepared';r:=NULL;
  -- El período se filtró por el pedido guardado (liviano); la copia tiene que decir lo mismo.
  IF s#>>'{params,period}' IS DISTINCT FROM period_value THEN RAISE EXCEPTION 'OWN_RECEIPT_CONTRACT_INVALID';END IF;
  SELECT * INTO r FROM public.own_payroll_receipt_event d WHERE d.tenant_id=e.tenant_id AND d.source_binding_id=e.source_binding_id AND d.batch_id=e.id AND d.command<>'prepare' ORDER BY CASE d.command WHEN 'withdraw' THEN 0 ELSE 1 END LIMIT 1;
  IF r.id IS NOT NULL THEN state_value:=CASE r.command WHEN 'approve' THEN 'approved' ELSE 'withdrawn' END;END IF;
  current_value:=s->>'sourceVersion'=public.own_receipt_source_version_v1(ctx,s->'params');
  independent:=e.actor_membership_id IS DISTINCT FROM(ctx->>'membershipId')::uuid AND e.actor_person_id IS DISTINCT FROM(ctx->>'actorPersonId')::uuid AND e.actor_email IS DISTINCT FROM ctx->>'actorEmail';
  emissions:=emissions||jsonb_build_array(jsonb_build_object('id',e.id,'preparedAt',e.recorded_at,'preparedBy',e.actor_label,'state',state_value,'sourceCurrent',current_value,'snapshotSha256',e.snapshot_sha256,'sourceVersion',s->>'sourceVersion','params',s->'params','recordCount',s->'recordCount','conceptCount',s->'conceptCount',
   'records',(SELECT coalesce(jsonb_agg(jsonb_build_object('sourceGroupId',x.value->>'sourceGroupId','contractId',x.value->>'contractId') ORDER BY x.ordinality),'[]') FROM jsonb_array_elements(s->'records') WITH ORDINALITY x),
   'review',CASE WHEN r.id IS NULL THEN NULL ELSE jsonb_build_object('id',r.id,'decision',state_value,'at',r.recorded_at,'by',r.actor_label,'reason',r.body->>'reason') END,
   'permissions',jsonb_build_object('canApprove',state_value='prepared' AND current_value AND independent AND public.action_center_context_has_capability(ctx,'payroll.receipt.approve'),'canWithdraw',state_value<>'withdrawn' AND public.action_center_context_has_capability(ctx,'payroll.receipt.approve'),'canDownload',state_value<>'withdrawn' AND current_value)));
 END LOOP;
 IF jsonb_array_length(emissions)>1000 THEN RAISE EXCEPTION 'OWN_RECEIPT_LIMIT';END IF;
 result_value:=jsonb_build_object('version','own-receipt-month.v1','scopeVersion',public.native_salary_scope_v1(ctx),'period',period_value,'closes',closes,'emissions',emissions);
 IF octet_length(result_value::text)>33546240 THEN RAISE EXCEPTION 'OWN_RECEIPT_LIMIT';END IF;RETURN result_value;
END $function$;
REVOKE ALL ON FUNCTION public.own_receipt_month_v1(jsonb,text) FROM PUBLIC,municontrol_actions_runtime_app;
GRANT EXECUTE ON FUNCTION public.own_receipt_month_v1(jsonb,text) TO municontrol_actions_runtime_app;
