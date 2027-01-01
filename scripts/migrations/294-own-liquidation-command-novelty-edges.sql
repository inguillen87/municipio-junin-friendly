-- 294 · Confirmar deja de armar las novedades vigentes del municipio por cada persona elegida.
-- own_liquidation_command_v1 con 'confirm' llama, por cada persona de la selección, a own_novelty_capture_current_v1
-- (todas las novedades vigentes del municipio + payload de la corrida). Con la misma lógica que 293: si ningún lote v3
-- aprobado del período y tipo incluye a la persona, la respuesta es "vigente"; la función completa se llama sólo para
-- las personas de ese conjunto. Mismos cambios, mismos errores (OWN_LIQ_SOURCE_CHANGED) en el mismo orden.
-- Las funciones que fijan la huella de una función cambiada se actualizan en cadena, como en 264, 268 y 286-290.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m294$
DECLARE
 fn constant text := 'public.own_liquidation_command_v1(jsonb,jsonb,uuid)';
 pairs text[][] := ARRAY[
  [$a$receipt_value jsonb;BEGIN$a$,
   $b$receipt_value jsonb;edge_keys jsonb;BEGIN$b$],
  [$a$rows_value:=public.own_liquidation_rows_v1(ctx,c);$a$,
   $b$rows_value:=public.own_liquidation_rows_v1(ctx,c);
 -- 294: contratos con sucesión aprobada en el período y tipo, una vez (sólo al confirmar).
 IF command='confirm' THEN edge_keys:=(SELECT coalesce(jsonb_object_agg(s.k,true),'{}'::jsonb) FROM(SELECT DISTINCT nov_row#>>'{values,contractId}' k FROM public.own_payroll_novelty_event nov CROSS JOIN LATERAL jsonb_array_elements(nov.snapshot->'rows') nov_row WHERE nov.tenant_id=c.tenant_id AND nov.source_binding_id=c.source_binding_id AND nov.period_month=(c.body->>'period'||'-01')::date AND nov.payroll_type=c.body->>'liquidationType' AND nov.command='approve' AND nov.status='approved' AND nov.snapshot->>'version'='own-payroll-novelty-batch.v3') s WHERE s.k IS NOT NULL);END IF;$b$],
  [$a$IF command='confirm' AND NOT public.own_novelty_capture_current_v1(ctx,c,(person->>'contractId')::uuid) THEN$a$,
   $b$IF command='confirm' AND NOT (coalesce(c.tenant_id=(ctx->>'tenantId')::uuid AND c.source_binding_id=(ctx->>'sourceBindingId')::uuid AND NOT edge_keys ? (((person->>'contractId')::uuid)::text),false) OR public.own_novelty_capture_current_v1(ctx,c,(person->>'contractId')::uuid)) THEN$b$]];
 def text; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; i int;
BEGIN
 IF to_regprocedure(fn) IS NULL THEN RAISE EXCEPTION 'M294_COMMAND_MISSING';END IF;
 SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
  IF position('edge_keys' IN def)>0 THEN RAISE EXCEPTION 'M294_ALREADY_INSTALLED';END IF;
 FOR i IN 1..array_length(pairs,1) LOOP
  cnt:=(length(def)-length(replace(def,pairs[i][1],'')))/length(pairs[i][1]);
  IF cnt<>1 THEN RAISE EXCEPTION 'M294_NEEDLE %: % veces',i,cnt;END IF;
  def:=replace(def,pairs[i][1],pairs[i][2]);
 END LOOP;
 EXECUTE def;
 SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 changed:=changed||jsonb_build_object(before,after);
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M294_PIN_CHAIN_TOO_LONG';END IF;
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
 RAISE NOTICE 'M294 confirmar sin novedades vigentes por persona: % funciones cambiadas',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m294$;
