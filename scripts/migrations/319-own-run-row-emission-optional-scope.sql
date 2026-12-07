-- 319 · Un tipo de liquidación sin renglones que omitir del recibo (2.ª liquidación, aguinaldo) se calcula: se emiten
-- todos los renglones. Con la emisión de renglones v2 en el programa, la base exigía al menos una política de omisión
-- vigente para el convenio y el tipo de cada corrida; las únicas que existen son las de las asignaciones 302 y 306 de la
-- liquidación mensual. Por eso la 2.ª liquidación del bono de diciembre (y el aguinaldo) se rechazaba entera con
-- POLICY_SUCCESSION_INVALID (lista vacía) u OWN_RUN_ROW_EMISSION_CAPTURE_SCOPE_INVALID, en cualquier convenio.
-- No se puede resolver con una política: la omisión exige un concepto no remunerativo en dinero que aporte al 995 del
-- tipo, y el aguinaldo no tiene ninguno.
-- Cambian cuatro funciones, con reemplazos de texto exactos de una sola aparición sobre el texto con el que se probó
-- (huellas de prosrc previa y resultante fijas); con otro texto corta con M319_UNEXPECTED_BEFORE sin cambiar nada:
--  1. own_policy_resolve_candidate_v1: para la familia row-emission (sólo esa) admite la lista vacía (devuelve []).
--  2. own_program_row_emission_temporal_candidate_v1: admite la lista vacía (y su orden canónico vacío).
--  3. own_run_row_emission_inventory_candidate_v1: si el convenio y el tipo no tienen NINGUNA política, la captura sale
--     con cero decisiones esperadas. Si tienen políticas pero ninguna vigente en el mes, sigue rechazando como antes.
--  4. own_run_row_emission_decisions_check_v1: lo mismo al verificar: sin políticas del alcance, cero decisiones y todos
--     los renglones no auxiliares en el recibo (lo que ya calculaba la verificación con una lista vacía).
-- Nada cambia para la liquidación mensual (sus políticas siguen exigidas y verificadas igual).
-- Cadena de huellas igual que 318: las funciones que guardan la huella SHA-256 del texto de otra pasan a guardar la
-- nueva; ninguna conserva una vieja. Antes y después se evalúan el certificado y las dos familias: tienen que dar lo mismo.
-- Ningún dato guardado cambia y ningún programa cambia. No crea funciones ni concede permisos.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m319$
DECLARE
 attester constant regprocedure := 'public.own_run_release_attest_c1_v1(text)'::regprocedure;
 patches jsonb := jsonb_build_array(
  jsonb_build_object('fn','public.own_policy_resolve_candidate_v1(jsonb,text)','before','0f4e00c3a9cc50eadff53e642bc2948383f0dbfd039a3ca8e4b3d9d33c84762b','after','c95f34017812cc986c79b0a4f47eae6cf6a99f335c6efd69ec61961c1cdb7cfc','pins',1,'edits',jsonb_build_array(
   jsonb_build_array($a$jsonb_array_length(policies) NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'POLICY_SUCCESSION_INVALID'$a$,$b$jsonb_array_length(policies) NOT BETWEEN (kind<>'row-emission')::integer /* 319: row-emission admite un tipo sin renglones que omitir */ AND 1000 THEN RAISE EXCEPTION 'POLICY_SUCCESSION_INVALID'$b$))),
  jsonb_build_object('fn','public.own_program_row_emission_temporal_candidate_v1(jsonb)','before','93c0c7203ba48cef1d51966122529f7e2269b08442781d92e244c10bee00ba39','after','cbe1723f77dc6c48ced0f9ea4758d40a2d95f6ddc3e14cd25b069c0b959fe2e4','pins',1,'edits',jsonb_build_array(
   jsonb_build_array($a$jsonb_array_length(policies) NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'OWN_RUN_ROW_EMISSION_POLICY_INVALID'$a$,$b$jsonb_array_length(policies) NOT BETWEEN 0 /* 319 */ AND 1000 THEN RAISE EXCEPTION 'OWN_RUN_ROW_EMISSION_POLICY_INVALID'$b$),
   jsonb_build_array($a$IF policies IS DISTINCT FROM ordered THEN$a$,$b$IF policies IS DISTINCT FROM coalesce(ordered,'[]'::jsonb) /* 319 */ THEN$b$))),
  jsonb_build_object('fn','public.own_run_row_emission_inventory_candidate_v1(jsonb,jsonb)','before','8acddbcfe178dede88533b66d5d5678c6889496fc2c148ed1a0a6e166cc6b635','after','35dcc8d31fe2bf4cebda3fc7d345737397c90b36ad072a4699402c9ac63929ee','pins',2,'edits',jsonb_build_array(
   jsonb_build_array($a$IF jsonb_array_length(active_policies)=0 THEN RAISE EXCEPTION 'OWN_RUN_ROW_EMISSION_CAPTURE_SCOPE_INVALID';END IF;$a$,$b$IF jsonb_array_length(active_policies)=0 AND jsonb_array_length(scope_policies)>0 /* 319: sin políticas del tipo, se emiten todos los renglones */ THEN RAISE EXCEPTION 'OWN_RUN_ROW_EMISSION_CAPTURE_SCOPE_INVALID';END IF;$b$))),
  jsonb_build_object('fn','public.own_run_row_emission_decisions_check_v1(jsonb,jsonb)','before','694972a3f9bee33a2a69895f46b564a050c72e7b6b1ac79a3365b4e97fa14ebd','after','2693b23f8807b14c3934f00bfd1c2351280a76ee5473dbc5d2c597e5fe287001','pins',2,'edits',jsonb_build_array(
   jsonb_build_array($a$IF jsonb_array_length(active_policies)=0 THEN RAISE EXCEPTION 'OWN_RUN_ROW_EMISSION_SCOPE_INVALID';END IF;$a$,$b$IF jsonb_array_length(active_policies)=0 AND jsonb_array_length(policies)>0 /* 319: sin políticas del tipo, se emiten todos los renglones */ THEN RAISE EXCEPTION 'OWN_RUN_ROW_EMISSION_SCOPE_INVALID';END IF;$b$))));
 p jsonb; e jsonb; f regprocedure; src text; body text; old_sha text; new_sha text; n_src int; n_body int; k text;
 queue text[][] := ARRAY[]::text[][]; pair int := 1; g record; chained int := 0; replaced jsonb := '[]'::jsonb;
 state_before jsonb; state_after jsonb; program_policies jsonb; temporal_before jsonb; temporal_after jsonb;
BEGIN
 IF position('/* 319' IN (SELECT prosrc FROM pg_proc WHERE oid='public.own_policy_resolve_candidate_v1(jsonb,text)'::regprocedure))>0 THEN RAISE EXCEPTION 'M319_ALREADY_INSTALLED'; END IF;
 FOR p IN SELECT value FROM jsonb_array_elements(patches) LOOP
  f:=(p->>'fn')::regprocedure;
  IF (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc WHERE oid=f) IS DISTINCT FROM p->>'before' THEN RAISE EXCEPTION 'M319_UNEXPECTED_BEFORE %',f; END IF;
  IF (SELECT (length(prosrc)-length(replace(prosrc,p->>'before','')))/64 FROM pg_proc WHERE oid=attester)<>(p->>'pins')::int
  THEN RAISE EXCEPTION 'M319_UNEXPECTED_BEFORE pins %',f; END IF;
 END LOOP;

 -- Las políticas de omisión del programa aprobado vigente (las mensuales 302/306): mismo resultado antes y después.
 SELECT x.body->'program'->'rowEmissionPolicies' INTO program_policies FROM public.own_payroll_program_event a
  JOIN public.own_payroll_program_event x ON x.proposal_id=a.proposal_id AND x.command='propose'
  WHERE a.command='approve' ORDER BY a.recorded_at DESC LIMIT 1;
 IF jsonb_typeof(program_policies)='array' THEN temporal_before:=public.own_program_row_emission_temporal_candidate_v1(program_policies); END IF;

 state_before:='{}'::jsonb;
 FOREACH k IN ARRAY ARRAY['quantity','official'] LOOP BEGIN state_before:=state_before||jsonb_build_object('attest_'||k,public.own_run_release_attest_c1_v1(k)->'complete');EXCEPTION WHEN OTHERS THEN state_before:=state_before||jsonb_build_object('attest_'||k,SQLERRM);END;END LOOP;
 BEGIN state_before:=state_before||jsonb_build_object('official',public.own_run_official_family_v1()->'complete');EXCEPTION WHEN OTHERS THEN state_before:=state_before||jsonb_build_object('official',SQLERRM);END;
 BEGIN state_before:=state_before||jsonb_build_object('quantity',public.own_run_quantity_family_v1()->'complete');EXCEPTION WHEN OTHERS THEN state_before:=state_before||jsonb_build_object('quantity',SQLERRM);END;

 FOR p IN SELECT value FROM jsonb_array_elements(patches) LOOP
  f:=(p->>'fn')::regprocedure;
  SELECT prosrc INTO body FROM pg_proc WHERE oid=f; src:=pg_get_functiondef(f);
  FOR e IN SELECT value FROM jsonb_array_elements(p->'edits') LOOP
   n_body:=(length(body)-length(replace(body,e->>0,'')))/length(e->>0);
   n_src:=(length(src)-length(replace(src,e->>0,'')))/length(e->>0);
   IF n_body<>1 OR n_src<>1 THEN RAISE EXCEPTION 'M319_NEEDLE % % %',f,n_body,n_src; END IF;
   body:=replace(body,e->>0,e->>1); src:=replace(src,e->>0,e->>1);
  END LOOP;
  EXECUTE src;
  SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') INTO new_sha FROM pg_proc WHERE oid=f;
  IF new_sha IS DISTINCT FROM p->>'after' THEN RAISE EXCEPTION 'M319_RESULT % %',f,new_sha; END IF;
  queue:=queue||ARRAY[[p->>'before',new_sha]];
 END LOOP;
 WHILE pair<=array_length(queue,1) LOOP
  IF pair>80 THEN RAISE EXCEPTION 'M319_CHAIN_TOO_LONG'; END IF;
  FOR g IN SELECT p2.oid, p2.prosrc FROM pg_proc p2 WHERE p2.pronamespace='public'::regnamespace AND position(queue[pair][1] IN p2.prosrc)>0 ORDER BY p2.oid::regprocedure::text LOOP
   old_sha:=encode(sha256(convert_to(g.prosrc,'UTF8')),'hex');
   src:=pg_get_functiondef(g.oid);
   IF (length(src)-length(replace(src,queue[pair][1],'')))<>(length(g.prosrc)-length(replace(g.prosrc,queue[pair][1],''))) THEN RAISE EXCEPTION 'M319_CHAIN_DRIFT %',g.oid::regprocedure; END IF;
   EXECUTE replace(src,queue[pair][1],queue[pair][2]);
   SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') INTO new_sha FROM pg_proc WHERE oid=g.oid;
   queue:=queue||ARRAY[[old_sha,new_sha]]; chained:=chained+1;
  END LOOP;
  pair:=pair+1;
 END LOOP;
 IF chained<1 THEN RAISE EXCEPTION 'M319_CHAIN_NOT_FOUND'; END IF;
 FOR pair IN 1..array_length(queue,1) LOOP replaced:=replaced||to_jsonb(queue[pair][1]); END LOOP;
 IF EXISTS(SELECT 1 FROM pg_proc x CROSS JOIN LATERAL jsonb_array_elements_text(replaced) o WHERE x.pronamespace='public'::regnamespace AND position(o IN x.prosrc)>0)
 THEN RAISE EXCEPTION 'M319_PIN_LEFT'; END IF;
 RAISE NOTICE 'M319: 4 funciones cambiadas; % huellas actualizadas en cadena',chained;

 state_after:='{}'::jsonb;
 FOREACH k IN ARRAY ARRAY['quantity','official'] LOOP BEGIN state_after:=state_after||jsonb_build_object('attest_'||k,public.own_run_release_attest_c1_v1(k)->'complete');EXCEPTION WHEN OTHERS THEN state_after:=state_after||jsonb_build_object('attest_'||k,SQLERRM);END;END LOOP;
 BEGIN state_after:=state_after||jsonb_build_object('official',public.own_run_official_family_v1()->'complete');EXCEPTION WHEN OTHERS THEN state_after:=state_after||jsonb_build_object('official',SQLERRM);END;
 BEGIN state_after:=state_after||jsonb_build_object('quantity',public.own_run_quantity_family_v1()->'complete');EXCEPTION WHEN OTHERS THEN state_after:=state_after||jsonb_build_object('quantity',SQLERRM);END;
 IF state_after IS DISTINCT FROM state_before THEN RAISE EXCEPTION 'M319_CHAIN_CHANGED % -> %',state_before,state_after; END IF;

 -- Comportamiento: la lista vacía se admite sólo para row-emission; las políticas del programa, igual que antes.
 IF public.own_policy_resolve_candidate_v1('[]'::jsonb,'row-emission') IS DISTINCT FROM '[]'::jsonb
  OR public.own_program_row_emission_temporal_candidate_v1('[]'::jsonb) IS DISTINCT FROM '[]'::jsonb THEN RAISE EXCEPTION 'M319_EMPTY_CHECK'; END IF;
 BEGIN PERFORM public.own_policy_resolve_candidate_v1('[]'::jsonb,'official-totals'); RAISE EXCEPTION 'M319_OTHER_KIND_EMPTY_ADMITTED';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'POLICY_SUCCESSION_INVALID' THEN RAISE; END IF; END;
 IF jsonb_typeof(program_policies)='array' THEN
  temporal_after:=public.own_program_row_emission_temporal_candidate_v1(program_policies);
  IF temporal_after IS DISTINCT FROM temporal_before THEN RAISE EXCEPTION 'M319_PROGRAM_POLICIES_CHANGED'; END IF;
 END IF;
END $m319$;
