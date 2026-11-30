-- 269 · Al cerrar una parte, el padrón del cierre revisa sólo a las personas de esa parte.
-- El padrón del cierre recorre a cada persona que todavía no está cerrada y resuelve sus datos fijos y su encuadre del mes
-- (unos 0,2 s por persona). Medido en producción el 29/11/2026, en una transacción de sólo lectura: unos 2 minutos con
-- ~600 personas sin cerrar, y se hacía dos veces por parte (al buscar y al cerrar).
-- Cuando el pedido es de una sola corrida (municontrol.own_close_run, de 264), el detalle ya se limita a las personas
-- confirmadas en esa corrida, que son un subconjunto de las que la corrida calculó. Ahora el padrón también se limita a
-- ellas (más las ya cerradas, como antes): para una parte de 72 personas revisa 72, no 600.
-- El pedido del mes completo (sin corrida) no cambia: sigue revisando a todo el padrón con todas sus verificaciones.
-- En el pedido por corrida, un problema en los datos de una persona de OTRA corrida ya no impide cerrar ésta.
-- Las funciones que fijan la huella de la función cambiada se actualizan en cadena, como en 264.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m269$
DECLARE
 fn constant text := 'public.own_close_roster_v1(jsonb,text)';
 pairs text[][] := ARRAY[
  [$a$last_date date:=(first_date+interval '1 month - 1 day')::date;BEGIN$a$,
   $b$last_date date:=(first_date+interval '1 month - 1 day')::date;run_contracts jsonb;BEGIN
 -- 269: en el pedido de una sola corrida, sólo las personas que esa corrida calculó.
 IF coalesce(current_setting('municontrol.own_close_run',true),'')<>'' THEN
  IF current_setting('municontrol.own_close_run',true)!~'^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RAISE EXCEPTION 'OWN_CLOSE_INPUT_INVALID';END IF;
  SELECT coalesce(jsonb_object_agg(e.value->>'contractId',true),'{}') INTO run_contracts FROM public.own_payroll_run_result r CROSS JOIN LATERAL jsonb_array_elements(r.input->'employees') e
   WHERE r.capture_id=current_setting('municontrol.own_close_run',true)::uuid AND e.value->>'contractId' IS NOT NULL;
 END IF;$b$],
  [$a$AND ec.source_system='MUNICONTROL' AND ec.source_batch_id IS NULL ORDER BY ec.id LOOP$a$,
   $b$AND ec.source_system='MUNICONTROL' AND ec.source_batch_id IS NULL AND(run_contracts IS NULL OR run_contracts ? n.contract_id::text) ORDER BY ec.id LOOP$b$]];
 def text; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; i int;
BEGIN
 IF to_regprocedure(fn) IS NULL THEN RAISE EXCEPTION 'M269_ROSTER_MISSING';END IF;
 SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 IF position('run_contracts' IN def)>0 THEN RAISE EXCEPTION 'M269_ALREADY_INSTALLED';END IF;
 FOR i IN 1..array_length(pairs,1) LOOP
  cnt:=(length(def)-length(replace(def,pairs[i][1],'')))/length(pairs[i][1]);
  IF cnt<>1 THEN RAISE EXCEPTION 'M269_NEEDLE %: % veces',i,cnt;END IF;
  def:=replace(def,pairs[i][1],pairs[i][2]);
 END LOOP;
 EXECUTE def;
 SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 changed:=changed||jsonb_build_object(before,after);
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M269_PIN_CHAIN_TOO_LONG';END IF;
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
 RAISE NOTICE 'M269 padrón del cierre por corrida: % funciones cambiadas',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m269$;
