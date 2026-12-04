-- 307 · Completar una corrida (y capturarla) deja de recalcular millones de veces la clave y el nodo de cada regla.
-- Síntoma (03/12): una tanda de 10 personas tardaba 154 s en own_run_complete_official_full_v1. Medido en producción
-- con sólo lectura, sobre la última captura de noviembre: 107,9 s eran own_run_monthly_forced_capture_check_candidate_v1,
-- que vuelve a validar el programa entero (own_program_definition_composed_v1). El costo no depende de la tanda sino
-- del tamaño del programa, que pasó de 299 a 1573 reglas (noviembre + diciembre + aguinaldo de 10 convenios).
-- En laboratorio, con ese mismo programa, own_program_definition_official_v1 tarda 150,6 s y 87,3 s son 9.628.136
-- llamadas a own_participation_rule_key_v1 desde:
--  · own_participation_policy_v1: por CADA tratamiento recorre TODAS las reglas calculando la clave de cada una
--    (1573 × 1573 por llamada, y se llama 3 veces);
--  · own_participation_expression_v1: por cada regla busca su tratamiento calculando la clave de la regla de nuevo
--    en cada fila de tratamientos (la función es SECURITY DEFINER con SET, no se pliega ni se reutiliza).
-- Ahora:
--  · own_participation_expression_v1 y own_program_quantity_treatment_v1 comparan contra (SELECT clave(r)): una
--    subconsulta sin correlación que PostgreSQL calcula una sola vez, recién al evaluar la primera fila (si no hay
--    tratamientos no se calcula, igual que antes). Mismo valor, mismo error si la regla está mal formada.
--  · own_participation_policy_v1 arma, la primera vez que la consulta original las calculaba (primer tratamiento ya
--    validado), un mapa clave -> (cantidad, primera regla en el orden del arreglo) calculando las claves de todas las
--    reglas en el mismo orden; luego cada tratamiento lee del mapa la misma cantidad y la misma regla. Una clave NULL
--    nunca coincidía (=), y no entra al mapa.
--  · own_program_definition_v1 (se ejecuta dos veces por validación: own_program_quantity_definition_v1 la repite con
--    los vínculos filtrados) recalculaba expresión y nodo de cada regla en cada ola de dependencias de cada convenio,
--    tipo y vigencia (369.833 nodos). El primer recorrido ya los calculó para TODAS las reglas sin error; antes de las
--    olas se guardan una vez por regla y las olas los leen (si faltara uno, se calcula como antes).
-- Medido en laboratorio con el programa de producción: own_program_definition_composed_v1 167,2 s -> 48,8 s, mismo
-- resultado byte a byte.
-- own_participation_rule_key_v1, own_participation_expression_v1 y own_program_node_v1/v2 son IMMUTABLE, sólo
-- dependen de sus argumentos y no tienen efectos: mismo valor en cada llamada (se comprueba antes de tocar nada).
-- Mismos resultados, mismos errores en el mismo orden. No cambian firma, lenguaje, SECURITY DEFINER, volatilidad,
-- search_path, dueño ni permisos. Las funciones que fijan la huella de una función cambiada se actualizan en cadena,
-- como en 300-306. Independiente de 306 (no toca lo mismo). Agujas de una sola línea (LF o CRLF da igual).
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m307$
DECLARE
 -- [función, aguja exacta, reemplazo, veces que la aguja debe aparecer]
 edits text[][] := ARRAY[
  ['expr', $n$ WHERE t->>'ruleKey'=public.own_participation_rule_key_v1(r);$n$,
           $n$ WHERE t->>'ruleKey'=(SELECT public.own_participation_rule_key_v1(r)) /* 307: una vez por consulta, al llegar a la primera fila */;$n$, '1'],
  ['treat', $n$WHERE xt->>'ruleKey'=public.own_participation_rule_key_v1(r) LIMIT 1)$n$,
            $n$WHERE xt->>'ruleKey'=(SELECT public.own_participation_rule_key_v1(r)) /* 307: una vez por consulta, al llegar a la primera fila */ LIMIT 1)$n$, '1'],
  ['def', $n$checked integer:=0;work integer:=0;$n$,
          $n$checked integer:=0;work integer:=0;rule_cache jsonb;cached jsonb;$n$, '1'],
  ['def', $n$ FOR group_row IN SELECT DISTINCT x->>'agreementCode' agreement,t.kind FROM jsonb_array_elements(p->'rules') x CROSS JOIN LATERAL jsonb_array_elements_text(x->'liquidationTypes') t(kind) LOOP$n$,
          $n$ -- 307: expresión y nodo de cada regla, una vez (el primer recorrido ya los calculó todos sin error; son puras).
 rule_cache:=(SELECT jsonb_object_agg(x::text,jsonb_build_object('e',e,'n',CASE WHEN ns THEN public.own_program_node_v2(e) ELSE public.own_program_node_v1(e) END)) FROM(SELECT x,public.own_participation_expression_v1(x,p) e FROM jsonb_array_elements(p->'rules') x) s);
 FOR group_row IN SELECT DISTINCT x->>'agreementCode' agreement,t.kind FROM jsonb_array_elements(p->'rules') x CROSS JOIN LATERAL jsonb_array_elements_text(x->'liquidationTypes') t(kind) LOOP$n$, '1'],
  ['def', $n$     node:=CASE WHEN ns THEN public.own_program_node_v2(public.own_participation_expression_v1(r,p)) ELSE public.own_program_node_v1(public.own_participation_expression_v1(r,p)) END;$n$,
          $n$     cached:=rule_cache->(r::text);node:=CASE WHEN cached->'n' IS NOT NULL AND cached->'n'<>'null'::jsonb THEN cached->'n' WHEN ns THEN public.own_program_node_v2(public.own_participation_expression_v1(r,p)) ELSE public.own_program_node_v1(public.own_participation_expression_v1(r,p)) END;$n$, '1'],
  ['def', $n$public.own_program_unit_v2(public.own_participation_expression_v1(r,p),$n$,
          $n$public.own_program_unit_v2(CASE WHEN cached->'e' IS NOT NULL AND cached->'e'<>'null'::jsonb THEN cached->'e' ELSE public.own_participation_expression_v1(r,p) END,$n$, '1'],
  ['def', $n$public.own_program_unit_v1(public.own_participation_expression_v1(r,p),$n$,
          $n$public.own_program_unit_v1(CASE WHEN cached->'e' IS NOT NULL AND cached->'e'<>'null'::jsonb THEN cached->'e' ELSE public.own_participation_expression_v1(r,p) END,$n$, '1'],
  ['policy', $n$DECLARE policy jsonb:=p->'periodParticipation';t jsonb;r jsonb;n integer;field text;$n$,
             $n$DECLARE policy jsonb:=p->'periodParticipation';t jsonb;r jsonb;n integer;field text;keyed jsonb;$n$, '1'],
  ['policy', $n$  SELECT count(*),(jsonb_agg(x))->0 INTO n,r FROM jsonb_array_elements(p->'rules') x WHERE public.own_participation_rule_key_v1(x)=t->>'ruleKey';$n$,
             $n$  -- 307: las claves de todas las reglas se calculan una sola vez, donde y en el orden en que la consulta original las calculaba primero.
  IF keyed IS NULL THEN
   SELECT coalesce(jsonb_object_agg(k,jsonb_build_object('n',c,'r',f)),'{}') INTO keyed FROM(SELECT k,count(*) c,(jsonb_agg(x ORDER BY o))->0 f FROM(SELECT x,o,public.own_participation_rule_key_v1(x) k FROM jsonb_array_elements(p->'rules') WITH ORDINALITY z(x,o)) s WHERE k IS NOT NULL GROUP BY k) g;
  END IF;
  n:=coalesce((keyed->(t->>'ruleKey')->>'n')::integer,0);r:=keyed->(t->>'ruleKey')->'r';$n$, '1']];
 targets text[][] := ARRAY[
  ['expr',  'public.own_participation_expression_v1(jsonb,jsonb)'],
  ['policy','public.own_participation_policy_v1(jsonb)'],
  ['treat', 'public.own_program_quantity_treatment_v1(jsonb,jsonb)'],
  ['def',   'public.own_program_definition_v1(jsonb,jsonb)']];
 def text; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; i int; t int;
BEGIN
 FOR t IN 1..array_length(targets,1) LOOP
  IF to_regprocedure(targets[t][2]) IS NULL THEN RAISE EXCEPTION 'M307_FUNCTION_MISSING %',targets[t][2];END IF;
  IF position('307:' IN pg_get_functiondef(to_regprocedure(targets[t][2])))>0 THEN RAISE EXCEPTION 'M307_ALREADY_INSTALLED';END IF;
 END LOOP;
 -- La equivalencia exige que la clave sea una función pura: se comprueba antes de tocar nada.
 IF EXISTS(SELECT 1 FROM unnest(ARRAY['public.own_participation_rule_key_v1(jsonb)','public.own_participation_expression_v1(jsonb,jsonb)','public.own_program_node_v1(jsonb,integer)','public.own_program_node_v2(jsonb,integer)']) g(sig)
  WHERE (SELECT p.provolatile FROM pg_proc p WHERE p.oid=to_regprocedure(g.sig)) IS DISTINCT FROM 'i')
 THEN RAISE EXCEPTION 'M307_NOT_IMMUTABLE';END IF;
 FOR t IN 1..array_length(targets,1) LOOP
  SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before
  FROM pg_proc p WHERE p.oid=to_regprocedure(targets[t][2]);
  FOR i IN 1..array_length(edits,1) LOOP
   CONTINUE WHEN edits[i][1]<>targets[t][1];
   cnt:=(length(def)-length(replace(def,edits[i][2],'')))/length(edits[i][2]);
   IF cnt<>edits[i][4]::int THEN RAISE EXCEPTION 'M307_NEEDLE % en %: % veces (se esperaban %)',i,targets[t][2],cnt,edits[i][4];END IF;
   def:=replace(def,edits[i][2],edits[i][3]);
  END LOOP;
  EXECUTE def;
  SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(targets[t][2]);
  IF after=before THEN RAISE EXCEPTION 'M307_NOT_CHANGED %',targets[t][2];END IF;
  changed:=changed||jsonb_build_object(before,after);
 END LOOP;
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M307_PIN_CHAIN_TOO_LONG';END IF;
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
 RAISE NOTICE 'M307 clave y nodo de cada regla calculados una vez: % funciones cambiadas',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m307$;
