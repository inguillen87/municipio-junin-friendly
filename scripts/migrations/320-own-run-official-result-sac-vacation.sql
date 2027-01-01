-- 320 · El verificador de resultados con totales oficiales acepta también la 2.ª liquidación (vacation) y el aguinaldo
-- (sac), igual que ya los acepta la política de totales oficiales del programa (own_program_official_policy_v1).
-- Hasta ahora own_run_official_result_check_v1 exigía liquidationType='monthly' y rechazaba el bono de diciembre con
-- OWN_RUN_OFFICIAL_VERSION_SCOPE_INVALID; el resto de la verificación ya filtra reglas y fases por el tipo de la corrida.
-- Cambia una función, con un reemplazo exacto de una sola aparición sobre el texto con el que se probó (huellas de
-- prosrc previa y resultante fijas); con otro texto corta con M320_UNEXPECTED_BEFORE sin cambiar nada.
-- Nada cambia para la liquidación mensual. Los otros tipos (primera quincena, complementaria, final, otro) siguen
-- rechazados. Cadena de huellas igual que 318/319; certificado y familias tienen que dar lo mismo antes y después.
-- Ningún dato guardado cambia. No crea funciones ni concede permisos.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m320$
DECLARE
 attester constant regprocedure := 'public.own_run_release_attest_c1_v1(text)'::regprocedure;
 f constant regprocedure := 'public.own_run_official_result_check_v1(jsonb,jsonb)'::regprocedure;
 before_sha constant text := '8fd4cab19e6eefb6aa00e547e140ba2c31e693fbef8c18adb31525936289dfd5';
 after_sha constant text := '2b735e45cd4860fe04fc61caa16f51ad21e1ce14567de5fede861c3c26c0ae9b';
 needle constant text := $a$kind_value IS DISTINCT FROM 'monthly'$a$;
 repl constant text := $b$coalesce(kind_value IN('monthly','sac','vacation'),false) IS NOT TRUE /* 320 */$b$;
 src text; body text; old_sha text; new_sha text; k text;
 queue text[][] := ARRAY[]::text[][]; pair int := 1; g record; chained int := 0; replaced jsonb := '[]'::jsonb;
 state_before jsonb; state_after jsonb;
BEGIN
 IF position('/* 320' IN (SELECT prosrc FROM pg_proc WHERE oid=f))>0 THEN RAISE EXCEPTION 'M320_ALREADY_INSTALLED'; END IF;
 IF (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc WHERE oid=f) IS DISTINCT FROM before_sha THEN RAISE EXCEPTION 'M320_UNEXPECTED_BEFORE'; END IF;
 IF (SELECT (length(prosrc)-length(replace(prosrc,before_sha,'')))/64 FROM pg_proc WHERE oid=attester)<>1 THEN RAISE EXCEPTION 'M320_UNEXPECTED_BEFORE pins'; END IF;

 state_before:='{}'::jsonb;
 FOREACH k IN ARRAY ARRAY['quantity','official'] LOOP BEGIN state_before:=state_before||jsonb_build_object('attest_'||k,public.own_run_release_attest_c1_v1(k)->'complete');EXCEPTION WHEN OTHERS THEN state_before:=state_before||jsonb_build_object('attest_'||k,SQLERRM);END; END LOOP;
 BEGIN state_before:=state_before||jsonb_build_object('official',public.own_run_official_family_v1()->'complete');EXCEPTION WHEN OTHERS THEN state_before:=state_before||jsonb_build_object('official',SQLERRM);END;
 BEGIN state_before:=state_before||jsonb_build_object('quantity',public.own_run_quantity_family_v1()->'complete');EXCEPTION WHEN OTHERS THEN state_before:=state_before||jsonb_build_object('quantity',SQLERRM);END;

 SELECT prosrc INTO body FROM pg_proc WHERE oid=f; src:=pg_get_functiondef(f);
 IF (length(body)-length(replace(body,needle,'')))/length(needle)<>1 OR (length(src)-length(replace(src,needle,'')))/length(needle)<>1 THEN RAISE EXCEPTION 'M320_NEEDLE'; END IF;
 EXECUTE replace(src,needle,repl);
 SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') INTO new_sha FROM pg_proc WHERE oid=f;
 IF new_sha IS DISTINCT FROM after_sha THEN RAISE EXCEPTION 'M320_RESULT %',new_sha; END IF;
 queue:=queue||ARRAY[[before_sha,new_sha]];
 WHILE pair<=array_length(queue,1) LOOP
  IF pair>80 THEN RAISE EXCEPTION 'M320_CHAIN_TOO_LONG'; END IF;
  FOR g IN SELECT p2.oid, p2.prosrc FROM pg_proc p2 WHERE p2.pronamespace='public'::regnamespace AND position(queue[pair][1] IN p2.prosrc)>0 ORDER BY p2.oid::regprocedure::text LOOP
   old_sha:=encode(sha256(convert_to(g.prosrc,'UTF8')),'hex');
   src:=pg_get_functiondef(g.oid);
   IF (length(src)-length(replace(src,queue[pair][1],'')))<>(length(g.prosrc)-length(replace(g.prosrc,queue[pair][1],''))) THEN RAISE EXCEPTION 'M320_CHAIN_DRIFT %',g.oid::regprocedure; END IF;
   EXECUTE replace(src,queue[pair][1],queue[pair][2]);
   SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') INTO new_sha FROM pg_proc WHERE oid=g.oid;
   queue:=queue||ARRAY[[old_sha,new_sha]]; chained:=chained+1;
  END LOOP;
  pair:=pair+1;
 END LOOP;
 IF chained<1 THEN RAISE EXCEPTION 'M320_CHAIN_NOT_FOUND'; END IF;
 FOR pair IN 1..array_length(queue,1) LOOP replaced:=replaced||to_jsonb(queue[pair][1]); END LOOP;
 IF EXISTS(SELECT 1 FROM pg_proc x CROSS JOIN LATERAL jsonb_array_elements_text(replaced) o WHERE x.pronamespace='public'::regnamespace AND position(o IN x.prosrc)>0)
 THEN RAISE EXCEPTION 'M320_PIN_LEFT'; END IF;
 RAISE NOTICE 'M320: 1 función cambiada; % huellas actualizadas en cadena',chained;

 state_after:='{}'::jsonb;
 FOREACH k IN ARRAY ARRAY['quantity','official'] LOOP BEGIN state_after:=state_after||jsonb_build_object('attest_'||k,public.own_run_release_attest_c1_v1(k)->'complete');EXCEPTION WHEN OTHERS THEN state_after:=state_after||jsonb_build_object('attest_'||k,SQLERRM);END; END LOOP;
 BEGIN state_after:=state_after||jsonb_build_object('official',public.own_run_official_family_v1()->'complete');EXCEPTION WHEN OTHERS THEN state_after:=state_after||jsonb_build_object('official',SQLERRM);END;
 BEGIN state_after:=state_after||jsonb_build_object('quantity',public.own_run_quantity_family_v1()->'complete');EXCEPTION WHEN OTHERS THEN state_after:=state_after||jsonb_build_object('quantity',SQLERRM);END;
 IF state_after IS DISTINCT FROM state_before THEN RAISE EXCEPTION 'M320_CHAIN_CHANGED % -> %',state_before,state_after; END IF;
END $m320$;
