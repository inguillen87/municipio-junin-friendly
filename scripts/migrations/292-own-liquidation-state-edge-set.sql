-- 292 · El estado de una liquidación deja de leer cada lote de novedades una vez por persona.
-- 290 dejó la pregunta "¿alguna persona de la corrida tiene sucesión de novedades?" en una sola consulta, pero esa
-- consulta une las personas de la corrida con los lotes v3 aprobados del período y, por cada par persona-lote,
-- descomprime la foto del lote y recorre todos sus renglones: con 79 personas y L lotes son 79·L lecturas de fotos de
-- hasta 8 MB. Lo usan el detalle de cada liquidación, Confirmar/anular (dos veces) y la revisión de anulación (por
-- corrida del mes). Ahora se arma una vez el conjunto de contratos de esos lotes y se cruza con la población.
-- Misma respuesta (existe o no un contrato en común) y mismas huellas de estado; el camino con sucesión no cambia.
-- Las funciones que fijan la huella de una función cambiada se actualizan en cadena, como en 264, 268 y 286-290.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m292$
DECLARE
 fn constant text := 'public.own_liquidation_state_v1(jsonb,public.own_payroll_run_capture)';
 pairs text[][] := ARRAY[
  [$a$SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM jsonb_array_elements(c.payload#>'{population,employees}') person JOIN public.own_payroll_novelty_event e ON e.tenant_id=c.tenant_id AND e.source_binding_id=c.source_binding_id AND e.period_month=(c.body->>'period'||'-01')::date AND e.payroll_type=c.body->>'liquidationType' AND e.command='approve' AND e.status='approved' AND e.snapshot->>'version'='own-payroll-novelty-batch.v3' WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(e.snapshot->'rows') r WHERE r#>>'{values,contractId}'=((person->>'contractId')::uuid)::text)) THEN$a$,
   $b$SELECT CASE WHEN NOT EXISTS(
 /* 292: contratos con sucesión aprobada (lotes v3 del período y tipo), leyendo cada lote una vez; antes cada lote se
    descomprimía y recorría una vez por cada persona de la corrida. */
 SELECT 1 FROM(SELECT DISTINCT r#>>'{values,contractId}' k FROM public.own_payroll_novelty_event e CROSS JOIN LATERAL jsonb_array_elements(e.snapshot->'rows') r WHERE true AND e.tenant_id=c.tenant_id AND e.source_binding_id=c.source_binding_id AND e.period_month=(c.body->>'period'||'-01')::date AND e.payroll_type=c.body->>'liquidationType' AND e.command='approve' AND e.status='approved' AND e.snapshot->>'version'='own-payroll-novelty-batch.v3' OFFSET 0) edge
 JOIN jsonb_array_elements(c.payload#>'{population,employees}') person ON edge.k=((person->>'contractId')::uuid)::text) THEN$b$]];
 def text; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; i int;
BEGIN
 IF to_regprocedure(fn) IS NULL THEN RAISE EXCEPTION 'M292_STATE_MISSING';END IF;
 SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
  IF position('edge.k' IN def)>0 THEN RAISE EXCEPTION 'M292_ALREADY_INSTALLED';END IF;
 FOR i IN 1..array_length(pairs,1) LOOP
  cnt:=(length(def)-length(replace(def,pairs[i][1],'')))/length(pairs[i][1]);
  IF cnt<>1 THEN RAISE EXCEPTION 'M292_NEEDLE %: % veces',i,cnt;END IF;
  def:=replace(def,pairs[i][1],pairs[i][2]);
 END LOOP;
 EXECUTE def;
 SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 changed:=changed||jsonb_build_object(before,after);
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M292_PIN_CHAIN_TOO_LONG';END IF;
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
 RAISE NOTICE 'M292 estado de liquidación sin releer lotes por persona: % funciones cambiadas',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m292$;
