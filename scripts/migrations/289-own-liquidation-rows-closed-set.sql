-- 289 · El detalle de una liquidación deja de armar todas las fotos de cierre del mes por cada persona.
-- Medido en producción el 01/12/2026: el detalle de una corrida de 79 personas tardó 382 s. own_liquidation_rows_v1
-- llamaba, dentro del recorrido por persona, a own_close_active_v1 (las 8 fotos de cierre de noviembre, ~130 MB) para
-- saber si esa persona ya estaba cerrada. Ahora se arma una vez el conjunto de contratos cerrados del período y tipo y
-- por persona se consulta ese conjunto. Mismas filas, mismos comandos permitidos y mismos errores.
-- Lo usan el F.931, los reportes con variables, Confirmar y anular y el detalle de cada liquidación.
-- Las funciones que fijan la huella de una función cambiada se actualizan en cadena, como en 264, 268 y 286-288.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m289$
DECLARE
 fn constant text := 'public.own_liquidation_rows_v1(jsonb,public.own_payroll_run_capture)';
 pairs text[][] := ARRAY[
  [$a$DECLARE person jsonb;last_change jsonb;events jsonb;blocked uuid;rows_value jsonb:='[]';active jsonb;state text;revision integer;liquidation integer;allowed jsonb;independent boolean;BEGIN$a$,
   $b$DECLARE person jsonb;last_change jsonb;events jsonb;blocked uuid;rows_value jsonb:='[]';active jsonb;state text;revision integer;liquidation integer;allowed jsonb;independent boolean;closed_set jsonb;BEGIN$b$],
  [$a$ independent:=(c.actor_person_id$a$,
   $b$ -- 289: quién está cerrado en el período y tipo, una sola vez (antes: todas las fotos de cierre del mes por cada persona).
 closed_set:=(SELECT coalesce(jsonb_object_agg(e.value->>'contractId',true),'{}'::jsonb) FROM jsonb_array_elements(public.own_close_active_v1(ctx,c.body->>'period',c.body->>'liquidationType')) g CROSS JOIN LATERAL jsonb_array_elements(g.value#>'{snapshot,employees}') e WHERE e.value->>'contractId' IS NOT NULL);
 independent:=(c.actor_person_id$b$],
  [$a$  IF EXISTS(SELECT 1 FROM jsonb_array_elements(public.own_close_active_v1(ctx,c.body->>'period',c.body->>'liquidationType')) g CROSS JOIN LATERAL jsonb_array_elements(g.value#>'{snapshot,employees}') e WHERE e.value->>'contractId'=person->>'contractId') THEN allowed:='[]';END IF;$a$,
   $b$  IF closed_set ? (person->>'contractId') THEN allowed:='[]';END IF;$b$]];
 def text; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; i int;
BEGIN
 IF to_regprocedure(fn) IS NULL THEN RAISE EXCEPTION 'M289_ROWS_MISSING';END IF;
 SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
  IF position('closed_set' IN def)>0 THEN RAISE EXCEPTION 'M289_ALREADY_INSTALLED';END IF;
 FOR i IN 1..array_length(pairs,1) LOOP
  cnt:=(length(def)-length(replace(def,pairs[i][1],'')))/length(pairs[i][1]);
  IF cnt<>1 THEN RAISE EXCEPTION 'M289_NEEDLE %: % veces',i,cnt;END IF;
  def:=replace(def,pairs[i][1],pairs[i][2]);
 END LOOP;
 EXECUTE def;
 SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 changed:=changed||jsonb_build_object(before,after);
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M289_PIN_CHAIN_TOO_LONG';END IF;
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
 RAISE NOTICE 'M289 filas de la liquidación sin releer los cierres por persona: % funciones cambiadas',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m289$;
