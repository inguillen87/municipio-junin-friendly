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
-- No cambian firmas, lenguaje, SECURITY DEFINER, volatilidad, search_path, dueño ni permisos de own_receipt_command_v1;
-- las funciones que fijen su huella se actualizan en cadena, como en 300, 301 y 303.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m304$
DECLARE
 fn constant text := 'public.own_receipt_command_v1(jsonb,jsonb,uuid)';
 pairs text[][] := ARRAY[
  [$a$(SELECT coalesce(sum(coalesce(octet_length(le.snapshot::text),0)+octet_length(le.body::text)),0) FROM public.own_payroll_receipt_event le)+coalesce(octet_length(s::text),0)+octet_length(body::text)>268435456 THEN$a$,
   $b$/* 304: bytes guardados (comprimidos), sin descomprimir la tabla; tope 1 GiB */(SELECT coalesce(sum(coalesce(pg_column_size(le.snapshot),0)+pg_column_size(le.body)),0) FROM public.own_payroll_receipt_event le)+coalesce(octet_length(s::text),0)+octet_length(body::text)>1073741824 THEN$b$]];
 def text; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; i int;
BEGIN
 IF to_regprocedure(fn) IS NULL THEN RAISE EXCEPTION 'M304_FUNCTION_MISSING';END IF;
 SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 IF position('/* 304' IN def)>0 OR to_regprocedure('public.own_receipt_month_v1(jsonb,text)') IS NOT NULL THEN RAISE EXCEPTION 'M304_ALREADY_INSTALLED';END IF;
 FOR i IN 1..array_length(pairs,1) LOOP
  cnt:=(length(def)-length(replace(def,pairs[i][1],'')))/length(pairs[i][1]);
  IF cnt<>1 THEN RAISE EXCEPTION 'M304_NEEDLE %: % veces',i,cnt;END IF;
  def:=replace(def,pairs[i][1],pairs[i][2]);
 END LOOP;
 EXECUTE def;
 SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 changed:=changed||jsonb_build_object(before,after);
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
 RAISE NOTICE 'M304 presupuesto de recibos por bytes guardados: % funciones cambiadas',(SELECT count(*) FROM jsonb_object_keys(changed));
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
 FOR e IN SELECT pe.* FROM public.own_payroll_receipt_event pe WHERE pe.tenant_id=(ctx->>'tenantId')::uuid AND pe.source_binding_id=(ctx->>'sourceBindingId')::uuid AND pe.command='prepare' AND pe.snapshot#>>'{params,period}'=period_value ORDER BY pe.recorded_at,pe.id LOOP
  s:=e.snapshot;state_value:='prepared';r:=NULL;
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
