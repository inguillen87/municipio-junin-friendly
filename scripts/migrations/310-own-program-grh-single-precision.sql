-- 310 · Modo de redondeo «grh_single_precision» (modo de convivencia con GRH; se apaga al dejar GRH).
-- Mientras se liquida en paralelo con GRH, una regla de concepto puede declarar {"precision":2,"mode":"grh_single_precision"}:
-- el motor (assets/own-payroll-engine.js, assets/own-payroll-exact.js) redondea a centavos como half_up y después guarda
-- el importe en precisión simple, como GRH (assets/grh-single-precision.js); ese importe guardado es el valor del concepto
-- para las referencias y los acumuladores. El servidor no calcula: sólo valida. Cambian tres validaciones:
--  1. own_program_rounding_v1: admite el modo nuevo, sólo con precisión 2.
--  2. municipal_owner_program_command_core_v1: la política municipal de redondeo (192) admite el modo nuevo en el
--     resultado de una regla nueva (no en un redondeo dentro de la fórmula).
--  3. own_run_official_result_check_v1: una fila de concepto que entra en un total oficial puede tener el modo nuevo.
-- Cada cambio es un reemplazo de texto exacto, una sola vez, sobre el texto con el que se probó (huella de prosrc); con
-- otro texto corta con M310_UNEXPECTED_BEFORE sin cambiar nada. Cadena de huellas: las funciones que guardan la huella
-- SHA-256 del texto de otra (certificado del cálculo own_run_release_attest_c1_v1 y, en cadena, las familias) se
-- actualizan con la huella nueva, como en 281 y 304. Antes y después se evalúan el certificado y las dos familias: tienen
-- que dar exactamente lo mismo; si no, se revierte todo. Ningún dato guardado cambia; ningún programa cambia hasta que
-- una persona proponga el modo y otra lo apruebe. Sin el modo, todo da igual que antes.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
CREATE OR REPLACE FUNCTION public.m310_chain_state() RETURNS jsonb LANGUAGE plpgsql AS $state$
DECLARE r jsonb:='{}'; k text;
BEGIN
 FOREACH k IN ARRAY ARRAY['quantity','official'] LOOP r:=r||jsonb_build_object('attest_'||k,public.own_run_release_attest_c1_v1(k)->'complete'); END LOOP;
 BEGIN PERFORM public.own_run_quantity_family_v1(); r:=r||'{"quantityFamily":"ok"}'; EXCEPTION WHEN OTHERS THEN r:=r||jsonb_build_object('quantityFamily',SQLERRM); END;
 BEGIN PERFORM public.own_run_official_family_v1(); r:=r||'{"officialFamily":"ok"}'; EXCEPTION WHEN OTHERS THEN r:=r||jsonb_build_object('officialFamily',SQLERRM); END;
 RETURN r;
END $state$;
DO $m310$
DECLARE
 fn_rounding constant regprocedure := 'public.own_program_rounding_v1(jsonb)'::regprocedure;
 fn_command constant regprocedure := 'public.municipal_owner_program_command_core_v1(jsonb,jsonb,uuid,text,jsonb)'::regprocedure;
 fn_official constant regprocedure := 'public.own_run_official_result_check_v1(jsonb,jsonb)'::regprocedure;
 before_rounding constant text := '1f78580afc7770e4ce5e7633e0405c23a461c791236cbba98bb36c1e7ecdc6de';
 before_command constant text := '4969034478bc7806e767df1faa043fcd7a3c5cd37a4d5fe4a37cfaa775349b88';
 before_official constant text := '8403cea772d6ba16ecfdafd23c51f0c17fb4f2ee887dc19a7fc82e6db014e1b8';
 patches jsonb := jsonb_build_array(
  jsonb_build_object('fn',fn_rounding::text,'before',before_rounding,
   'old',$a$v->>'mode' IN('exact','half_up','half_even','toward_zero','floor','ceiling')$a$,
   'new',$b$(v->>'mode' IN('exact','half_up','half_even','toward_zero','floor','ceiling') OR v->>'mode'='grh_single_precision' /* 310: convivencia con GRH */ AND v->>'precision'='2')$b$),
  jsonb_build_object('fn',fn_command::text,'before',before_command,
   'old',$a$(candidate.value#>>'{rounding,mode}'='half_up' AND candidate.value#>'{rounding,precision}'='2'::jsonb)$a$,
   'new',$b$(candidate.value#>>'{rounding,mode}' IN ('half_up','grh_single_precision') /* 310: convivencia con GRH */ AND candidate.value#>'{rounding,precision}'='2'::jsonb)$b$),
  jsonb_build_object('fn',fn_official::text,'before',before_official,
   'old',$a$row_value->'rounding' IS DISTINCT FROM '{"precision":2,"mode":"half_up"}'::jsonb THEN RAISE EXCEPTION 'OWN_RUN_OFFICIAL_CONTRIBUTION_SOURCE_INVALID'$a$,
   'new',$b$coalesce(row_value->'rounding' NOT IN ('{"precision":2,"mode":"half_up"}'::jsonb,'{"precision":2,"mode":"grh_single_precision"}'::jsonb) /* 310: convivencia con GRH */,true) THEN RAISE EXCEPTION 'OWN_RUN_OFFICIAL_CONTRIBUTION_SOURCE_INVALID'$b$));
 p jsonb; f regprocedure; src text; body text; old_sha text; new_sha text; n_src int; n_body int;
 queue text[][] := ARRAY[]::text[][]; pair int := 1; g record; chained int := 0;
 before_state jsonb; after_state jsonb;
BEGIN
 IF (SELECT prosrc FROM pg_proc WHERE oid=fn_rounding) LIKE '%grh_single_precision%' THEN RAISE EXCEPTION 'M310_ALREADY_INSTALLED'; END IF;
 FOR p IN SELECT value FROM jsonb_array_elements(patches) LOOP
  f:=(p->>'fn')::regprocedure;
  IF (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc WHERE oid=f) IS DISTINCT FROM p->>'before' THEN RAISE EXCEPTION 'M310_UNEXPECTED_BEFORE %',f; END IF;
 END LOOP;
 before_state:=public.m310_chain_state();
 FOR p IN SELECT value FROM jsonb_array_elements(patches) LOOP
  f:=(p->>'fn')::regprocedure;
  SELECT prosrc INTO body FROM pg_proc WHERE oid=f; src:=pg_get_functiondef(f);
  n_body:=(length(body)-length(replace(body,p->>'old','')))/length(p->>'old');
  n_src:=(length(src)-length(replace(src,p->>'old','')))/length(p->>'old');
  IF n_body<>1 OR n_src<>1 THEN RAISE EXCEPTION 'M310_NEEDLE % % %',f,n_body,n_src; END IF;
  old_sha:=p->>'before';
  EXECUTE replace(src,p->>'old',p->>'new');
  SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') INTO new_sha FROM pg_proc WHERE oid=f;
  queue:=queue||ARRAY[[old_sha,new_sha]];
 END LOOP;
 -- Cadena de huellas: cada función que guarda una huella vieja pasa a guardar la nueva (y su propia huella entra a la cola).
 WHILE pair<=array_length(queue,1) LOOP
  IF pair>60 THEN RAISE EXCEPTION 'M310_CHAIN_TOO_LONG'; END IF;
  FOR g IN SELECT p2.oid, p2.prosrc FROM pg_proc p2 WHERE p2.pronamespace='public'::regnamespace AND position(queue[pair][1] IN p2.prosrc)>0 ORDER BY p2.oid::regprocedure::text LOOP
   old_sha:=encode(sha256(convert_to(g.prosrc,'UTF8')),'hex');
   src:=pg_get_functiondef(g.oid);
   IF (length(src)-length(replace(src,queue[pair][1],'')))<>(length(g.prosrc)-length(replace(g.prosrc,queue[pair][1],''))) THEN RAISE EXCEPTION 'M310_CHAIN_DRIFT %',g.oid::regprocedure; END IF;
   EXECUTE replace(src,queue[pair][1],queue[pair][2]);
   SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') INTO new_sha FROM pg_proc WHERE oid=g.oid;
   queue:=queue||ARRAY[[old_sha,new_sha]]; chained:=chained+1;
  END LOOP;
  pair:=pair+1;
 END LOOP;
 IF chained<1 THEN RAISE EXCEPTION 'M310_CHAIN_NOT_FOUND'; END IF;
 RAISE NOTICE 'M310: 3 funciones cambiadas; % huellas actualizadas en cadena',chained;
 after_state:=public.m310_chain_state();
 IF after_state IS DISTINCT FROM before_state THEN RAISE EXCEPTION 'M310_CHAIN_CHANGED % -> %',before_state,after_state; END IF;
 IF NOT public.own_program_rounding_v1('{"precision":2,"mode":"grh_single_precision"}'::jsonb)
  OR public.own_program_rounding_v1('{"precision":4,"mode":"grh_single_precision"}'::jsonb)
  OR NOT public.own_program_rounding_v1('{"precision":2,"mode":"half_up"}'::jsonb) THEN RAISE EXCEPTION 'M310_ROUNDING_CHECK'; END IF;
END $m310$;
DROP FUNCTION IF EXISTS public.m310_chain_state();
