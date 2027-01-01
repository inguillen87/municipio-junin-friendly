-- 268 · El detalle del cierre deja de recorrer todos los cierres del mes por cada persona.
-- Para cada persona del padrón (unas 1.100 en Junín), el detalle buscaba si ya estaba cerrada recorriendo la foto completa
-- de cada cierre del mes (unos 15 MB cada una). Con cada parte cerrada el recorrido crecía: el 28/11/2026 las últimas
-- partes del Personal Interino tardaron más de 20 minutos. Medido en laboratorio con 8 cierres de 72 personas y un padrón
-- de 1.100: unos 570 segundos antes, 1,8 segundos después.
-- Ahora se arma una sola vez, al principio, un índice de quién está cerrado (y en qué cierre) y otro de la versión
-- confirmada vigente de cada persona. El resultado es el mismo: mismas filas, mismos estados, mismas verificaciones y
-- mismos errores. Cambia sólo cómo se busca. De la persona cerrada el detalle usa sólo su corrida y su versión.
-- Además, al registrar un cierre ya no se mide el tamaño de TODOS los cierres guardados desde siempre (cada vez más lento,
-- mes a mes): el tope total de 64 GiB (267) se controla con el tamaño que la base informa de la tabla, al instante.
-- Las funciones que fijan la huella de una función cambiada se actualizan en cadena, como en 264.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m268$
DECLARE
 fn constant text := 'public.own_close_detail_capacity_core_v2(jsonb,text,text,integer)';
 fn2 constant text := 'public.own_close_command_capacity_core_v2(jsonb,jsonb,uuid,integer)';
 total_old constant text := $a$IF(SELECT coalesce(sum(octet_length(le.body::text)+octet_length(le.snapshot::text)+octet_length(le.receipt::text)),0) FROM public.own_payroll_close_event le)+octet_length(body::text)+octet_length(snapshot_value::text)+octet_length(receipt_value::text)>68719476736$a$;
 total_new constant text := $b$IF pg_total_relation_size('public.own_payroll_close_event'::regclass)+octet_length(body::text)+octet_length(snapshot_value::text)+octet_length(receipt_value::text)>68719476736$b$;
 pairs text[][] := ARRAY[
  -- variables nuevas
  [$a$detail_bytes bigint:=8192+4;BEGIN$a$,
   $b$detail_bytes bigint:=8192+4;closed_gid jsonb:='{}';closed_emp jsonb:='{}';confirmed_map jsonb:='{}';BEGIN$b$],
  -- los índices, una sola vez: quién está cerrado (primer cierre que lo tiene, como antes) y su versión confirmada vigente
  [$a$closed:=public.own_close_active_v1(ctx,period_value,type_value);$a$,
   $b$closed:=public.own_close_active_v1(ctx,period_value,type_value);
 -- 268: índices armados una vez. Ante una repetición gana la primera aparición, igual que la búsqueda anterior. De cada
 -- persona cerrada se guarda sólo lo que el detalle usa (corrida y versión), no su cálculo entero. OFFSET 0: sin él, el
 -- planificador ordena arrastrando la foto entera de cada cierre (medido: 45 s en vez de 0,5 s).
 SELECT coalesce(jsonb_object_agg(k,gid ORDER BY go DESC,eo DESC),'{}'),coalesce(jsonb_object_agg(k,emp ORDER BY go DESC,eo DESC),'{}') INTO closed_gid,closed_emp
  FROM(SELECT e.value->>'contractId' k,g.value->'id' gid,jsonb_build_object('runId',e.value->'runId','liquidationVersion',e.value->'liquidationVersion') emp,g.ordinality go,e.ordinality eo FROM jsonb_array_elements(closed) WITH ORDINALITY g(value,ordinality),LATERAL jsonb_array_elements(g.value#>'{snapshot,employees}') WITH ORDINALITY e(value,ordinality) WHERE e.value->>'contractId' IS NOT NULL OFFSET 0) s;
 SELECT coalesce(jsonb_object_agg(k,v),'{}') INTO confirmed_map FROM(SELECT x.value->>'contractId' k,jsonb_agg(x.value ORDER BY x.ordinality) v FROM jsonb_array_elements(current_rows) WITH ORDINALITY x(value,ordinality) WHERE x.value->>'state'='confirmed' AND x.value->>'contractId' IS NOT NULL GROUP BY 1) s;$b$],
  [$a$WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(current_rows) d WHERE d.value->>'contractId'=x.value->>'contractId' AND d.value->>'state'='confirmed' AND d.value->>'runId'=current_setting('municontrol.own_close_run',true))$a$,
   $b$WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(confirmed_map->(x.value->>'contractId'),'[]')) d WHERE d.value->>'runId'=current_setting('municontrol.own_close_run',true))$b$],
  [$a$AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(closed) g CROSS JOIN LATERAL jsonb_array_elements(g.value#>'{snapshot,employees}') e WHERE e.value->>'contractId'=x.value->>'contractId'));$a$,
   $b$AND NOT closed_gid ? (x.value->>'contractId'));$b$],
  [$a$SELECT g.value INTO group_value FROM jsonb_array_elements(closed) g WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(g.value#>'{snapshot,employees}') x WHERE x.value->>'contractId'=person->>'contractId');$a$,
   $b$group_value:=CASE WHEN closed_gid ? (person->>'contractId') THEN jsonb_build_object('id',closed_gid->(person->>'contractId')) END;$b$],
  [$a$IF(SELECT count(*) FROM jsonb_array_elements(current_rows) x WHERE x.value->>'contractId'=person->>'contractId' AND x.value->>'state'='confirmed')>1 THEN$a$,
   $b$IF jsonb_array_length(coalesce(confirmed_map->(person->>'contractId'),'[]'))>1 THEN$b$],
  [$a$SELECT x.value INTO decision FROM jsonb_array_elements(current_rows) x WHERE x.value->>'contractId'=person->>'contractId' AND x.value->>'state'='confirmed';$a$,
   $b$decision:=confirmed_map->(person->>'contractId')->0;$b$],
  [$a$ELSE SELECT x.value INTO decision FROM jsonb_array_elements(group_value#>'{snapshot,employees}') x WHERE x.value->>'contractId'=person->>'contractId';END IF;$a$,
   $b$ELSE decision:=closed_emp->(person->>'contractId');END IF;$b$]];
 def text; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; i int;
BEGIN
 IF to_regprocedure(fn) IS NULL THEN RAISE EXCEPTION 'M268_CLOSE_DETAIL_MISSING';END IF;
 SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 IF position('closed_gid' IN def)>0 THEN RAISE EXCEPTION 'M268_ALREADY_INSTALLED';END IF;
 FOR i IN 1..array_length(pairs,1) LOOP
  cnt:=(length(def)-length(replace(def,pairs[i][1],'')))/length(pairs[i][1]);
  IF cnt<>1 THEN RAISE EXCEPTION 'M268_NEEDLE %: % veces',i,cnt;END IF;
  def:=replace(def,pairs[i][1],pairs[i][2]);
 END LOOP;
 EXECUTE def;
 SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 changed:=changed||jsonb_build_object(before,after);
 -- El registro del cierre: el tope total se controla con el tamaño de la tabla, sin leer cada cierre guardado.
 IF to_regprocedure(fn2) IS NULL THEN RAISE EXCEPTION 'M268_CLOSE_COMMAND_MISSING';END IF;
 SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before FROM pg_proc p WHERE p.oid=to_regprocedure(fn2);
 cnt:=(length(def)-length(replace(def,total_old,'')))/length(total_old);
 IF cnt<>1 THEN RAISE EXCEPTION 'M268_TOTAL_NEEDLE: % veces (¿falta 267?)',cnt;END IF;
 EXECUTE replace(def,total_old,total_new);
 SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(fn2);
 changed:=changed||jsonb_build_object(before,after);
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M268_PIN_CHAIN_TOO_LONG';END IF;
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
 RAISE NOTICE 'M268 cierre con índices y tope instantáneo: % funciones cambiadas',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m268$;
