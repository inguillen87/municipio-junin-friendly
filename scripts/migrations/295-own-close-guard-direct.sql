-- 295 · La guarda de cierre deja de armar las fotos completas de todos los cierres del período.
-- own_close_guard_v1 (Confirmar/anular y cada cálculo de corrida: own_run_capture_v1 y own_run_complete_*) preguntaba si
-- algún contrato elegido está cerrado llamando a own_close_active_v1, que arma un arreglo con la foto completa de cada
-- cierre vigente (~17 MB cada una, ~130 MB en noviembre) para después recorrerlo. Ahora se recorren los empleados de
-- esas mismas fotos directo desde la tabla, con el mismo filtro (cierre del período y tipo, no reabierto).
-- Misma respuesta y mismo error (OWN_CLOSE_REOPEN_REQUIRED).
-- Las funciones que fijan la huella de una función cambiada se actualizan en cadena, como en 264, 268 y 286-290.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m295$
DECLARE
 fn constant text := 'public.own_close_guard_v1(jsonb,text,text,uuid[])';
 pairs text[][] := ARRAY[
  [$a$BEGIN IF EXISTS(SELECT 1 FROM jsonb_array_elements(public.own_close_active_v1(ctx,period_value,type_value)) g CROSS JOIN LATERAL jsonb_array_elements(g.value#>'{snapshot,employees}') e WHERE (e.value->>'contractId')::uuid=ANY(contracts)) THEN$a$,
   $b$BEGIN
 -- 295: mismo filtro que own_close_active_v1, sin armar el arreglo de fotos completas.
 IF EXISTS(SELECT 1 FROM public.own_payroll_close_event g CROSS JOIN LATERAL jsonb_array_elements(g.snapshot->'employees') e WHERE g.tenant_id=(ctx->>'tenantId')::uuid AND g.source_binding_id=(ctx->>'sourceBindingId')::uuid AND g.period=period_value AND g.liquidation_type=type_value AND g.command='close' AND NOT EXISTS(SELECT 1 FROM public.own_payroll_close_event r WHERE r.tenant_id=g.tenant_id AND r.source_binding_id=g.source_binding_id AND r.group_id=g.id AND r.command='reopen') AND (e.value->>'contractId')::uuid=ANY(contracts)) THEN$b$]];
 def text; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; i int;
BEGIN
 IF to_regprocedure(fn) IS NULL THEN RAISE EXCEPTION 'M295_GUARD_MISSING';END IF;
 SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
  IF position('295:' IN def)>0 THEN RAISE EXCEPTION 'M295_ALREADY_INSTALLED';END IF;
 FOR i IN 1..array_length(pairs,1) LOOP
  cnt:=(length(def)-length(replace(def,pairs[i][1],'')))/length(pairs[i][1]);
  IF cnt<>1 THEN RAISE EXCEPTION 'M295_NEEDLE %: % veces',i,cnt;END IF;
  def:=replace(def,pairs[i][1],pairs[i][2]);
 END LOOP;
 EXECUTE def;
 SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 changed:=changed||jsonb_build_object(before,after);
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M295_PIN_CHAIN_TOO_LONG';END IF;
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
 RAISE NOTICE 'M295 guarda de cierre sin armar fotos: % funciones cambiadas',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m295$;
