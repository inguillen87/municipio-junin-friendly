-- 293 · Las filas de una liquidación dejan de armar las novedades vigentes del municipio por cada persona.
-- own_liquidation_rows_v1 (detalle de cada liquidación, Confirmar/anular, revisión de anulación) pregunta, para cada
-- persona en estado "calculada" cuando quien mira puede aprobar, si sus novedades siguen vigentes
-- (own_novelty_capture_current_v1). Esa función arma TODAS las novedades vigentes del municipio, descomprime el payload
-- de la corrida y recorre los lotes: es el mismo costo por persona que 290 sacó de own_liquidation_state_v1.
-- La respuesta es "sí" siempre que ningún lote v3 aprobado del período y tipo incluya a la persona (approvedEdges
-- vacío). Ahora se arma una vez ese conjunto de contratos (sólo si hay alguna persona calculada) y la función completa
-- se llama sólo para las personas que están en él. Además, el conjunto de cerrados (289) se lee directo de la tabla con
-- el mismo filtro que own_close_active_v1, sin armar el arreglo de fotos completas. Mismas filas y mismos comandos.
-- Las funciones que fijan la huella de una función cambiada se actualizan en cadena, como en 264, 268 y 286-290.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m293$
DECLARE
 fn constant text := 'public.own_liquidation_rows_v1(jsonb,public.own_payroll_run_capture)';
 pairs text[][] := ARRAY[
  [$a$independent boolean;closed_set jsonb;BEGIN$a$,
   $b$independent boolean;closed_set jsonb;edge_keys jsonb;BEGIN$b$],
  [$a$closed_set:=(SELECT coalesce(jsonb_object_agg(e.value->>'contractId',true),'{}'::jsonb) FROM jsonb_array_elements(public.own_close_active_v1(ctx,c.body->>'period',c.body->>'liquidationType')) g CROSS JOIN LATERAL jsonb_array_elements(g.value#>'{snapshot,employees}') e WHERE e.value->>'contractId' IS NOT NULL);$a$,
   $b$-- 293: el mismo conjunto leído de la tabla con el filtro de own_close_active_v1, sin armar el arreglo con las fotos
 -- completas de todos los cierres (~130 MB en noviembre) para después recorrerlo.
 closed_set:=(SELECT coalesce(jsonb_object_agg(e.value->>'contractId',true),'{}'::jsonb) FROM public.own_payroll_close_event g CROSS JOIN LATERAL jsonb_array_elements(g.snapshot->'employees') e WHERE g.tenant_id=(ctx->>'tenantId')::uuid AND g.source_binding_id=(ctx->>'sourceBindingId')::uuid AND g.period=c.body->>'period' AND g.liquidation_type=c.body->>'liquidationType' AND g.command='close' AND NOT EXISTS(SELECT 1 FROM public.own_payroll_close_event r WHERE r.tenant_id=g.tenant_id AND r.source_binding_id=g.source_binding_id AND r.group_id=g.id AND r.command='reopen') AND e.value->>'contractId' IS NOT NULL);$b$],
  [$a$allowed:='[]';IF state='calculated'$a$,
   $b$-- 293: contratos con sucesión aprobada en el período y tipo, una vez y sólo si hace falta.
  IF edge_keys IS NULL AND state='calculated' THEN edge_keys:=(SELECT coalesce(jsonb_object_agg(s.k,true),'{}'::jsonb) FROM(SELECT DISTINCT nov_row#>>'{values,contractId}' k FROM public.own_payroll_novelty_event nov CROSS JOIN LATERAL jsonb_array_elements(nov.snapshot->'rows') nov_row WHERE nov.tenant_id=c.tenant_id AND nov.source_binding_id=c.source_binding_id AND nov.period_month=(c.body->>'period'||'-01')::date AND nov.payroll_type=c.body->>'liquidationType' AND nov.command='approve' AND nov.status='approved' AND nov.snapshot->>'version'='own-payroll-novelty-batch.v3') s WHERE s.k IS NOT NULL);END IF;
  allowed:='[]';IF state='calculated'$b$],
  [$a$public.own_novelty_capture_current_v1(ctx,c,(person->>'contractId')::uuid)$a$,
   $b$(coalesce(c.tenant_id=(ctx->>'tenantId')::uuid AND c.source_binding_id=(ctx->>'sourceBindingId')::uuid AND NOT edge_keys ? (((person->>'contractId')::uuid)::text),false) OR public.own_novelty_capture_current_v1(ctx,c,(person->>'contractId')::uuid))$b$]];
 def text; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; i int;
BEGIN
 IF to_regprocedure(fn) IS NULL THEN RAISE EXCEPTION 'M293_ROWS_MISSING';END IF;
 SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
  IF position('edge_keys' IN def)>0 THEN RAISE EXCEPTION 'M293_ALREADY_INSTALLED';END IF;
 FOR i IN 1..array_length(pairs,1) LOOP
  cnt:=(length(def)-length(replace(def,pairs[i][1],'')))/length(pairs[i][1]);
  IF cnt<>1 THEN RAISE EXCEPTION 'M293_NEEDLE %: % veces',i,cnt;END IF;
  def:=replace(def,pairs[i][1],pairs[i][2]);
 END LOOP;
 EXECUTE def;
 SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 changed:=changed||jsonb_build_object(before,after);
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M293_PIN_CHAIN_TOO_LONG';END IF;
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
 RAISE NOTICE 'M293 filas de liquidación sin novedades vigentes por persona: % funciones cambiadas',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m293$;
