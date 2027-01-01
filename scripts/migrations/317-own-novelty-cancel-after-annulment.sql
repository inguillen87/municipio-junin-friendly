-- 317 · Un lote de novedades propias aprobado se puede cancelar cuando ninguna liquidación que lo usa está vigente.
-- Desde la 249, own_novelty_command_v1 rechazaba la cancelación (OWN_NOVELTY_IN_USE) apenas una captura que incluye el lote
-- tenía CUALQUIER evento de liquidación. Una confirmación anulada después sigue siendo un evento, así que una confirmación
-- hecha por error y anulada dejaba el lote imposible de cancelar o corregir para siempre (cada captura incrusta todos los
-- lotes aprobados del período).
-- Desde esta migración la cancelación sólo se rechaza si alguna captura que incluye el lote tiene un contrato cuya
-- liquidación está VIGENTE. El estado de cada contrato en cada captura es, como en own_liquidation_current_v1 (124) y
-- own_liquidation_rows_v1, el del último cambio (mayor «version») de ese contrato en own_payroll_liquidation_event.changes:
--  · confirmed → vigente (también si el período está cerrado: un contrato cerrado no se puede anular sin reabrir, 146);
--  · annulled / cancelled → no vigente. La anulación por grupo (own_annul_command_v1, 146) también escribe estos cambios.
-- Se mira contrato por contrato: una anulación parcial que deja otros contratos confirmados con esa captura sigue
-- bloqueando. Un estado desconocido o ausente cuenta como vigente (se rechaza: falla cerrada).
-- Todo lo demás queda igual: mismos bloqueos de la 249 (own_run_lock_v1 y SHARE NOWAIT de capturas, resultados y eventos),
-- y el disparador de la 249 (OWN_NOVELTY_NOT_CURRENT) sigue impidiendo resultados o confirmaciones nuevas sobre capturas
-- con un lote que ya no está aprobado: después de cancelar hay que volver a calcular.
-- own_novelty_command_v1 está fijada por huella en municipal_adoption_ready_v1 y en el atestador; el atestador fija la
-- huella de municipal_adoption_ready_v1 y las dos familias fijan la del atestador (dos veces cada una). Se recompone todo en
-- el mismo paso, igual que la 249: huella previa y resultante exactas del comando y cantidad exacta de apariciones de cada
-- huella fijada. Las huellas previas de adopción, atestador y familias se leen de la base (cambiaron con 258, 281, 304 y 310)
-- y al final ninguna función conserva una huella vieja. El atestador y las familias tienen que dar lo mismo antes y después.
-- La huella previa exacta del comando implica que la 249 (y la 258) están instaladas.
-- No escribe datos ni concede permisos.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m317$
DECLARE item record;definition text;body text;actual text;occurrences integer;attester_definition text;
 changed jsonb:='{}'::jsonb;state_before jsonb;state_after jsonb;k text;
 adoption_before text;adoption_after text;attester_before text;attester_after text;
 use_needle constant text:=$n$b->>'id'=batch::text AND EXISTS(SELECT 1 FROM public.own_payroll_liquidation_event l WHERE l.capture_id=c.id)) THEN RAISE EXCEPTION 'OWN_NOVELTY_IN_USE';$n$;
 use_replacement constant text:=$n$b->>'id'=batch::text AND EXISTS(SELECT 1 FROM(SELECT DISTINCT ON(x.value->>'contractId') x.value->>'state' state FROM public.own_payroll_liquidation_event l CROSS JOIN LATERAL jsonb_array_elements(l.changes) x WHERE l.capture_id=c.id ORDER BY x.value->>'contractId',(x.value->>'version')::integer DESC) z WHERE coalesce(z.state,'') NOT IN('annulled','cancelled')) /* 317: sólo si alguna liquidación con esta captura sigue vigente */) THEN RAISE EXCEPTION 'OWN_NOVELTY_IN_USE';$n$;
 command constant text:='public.own_novelty_command_v1(jsonb,jsonb,uuid)';
 command_before constant text:='80c5ddb44bc71dc18f0cadd88feb7868e876fbb6b54b5c358d427d5edaa826de';
 command_after constant text:='802ea662cd77db8797053113b98d3fc2b212c54af3139258a51f61dc6f5dcd90';
 adoption constant text:='public.municipal_adoption_ready_v1()';
 attester constant text:='public.own_run_release_attest_c1_v1(text)';
 families constant text[]:=ARRAY['public.own_run_official_family_v1()','public.own_run_quantity_family_v1()'];
BEGIN
 IF position('/* 317:' IN coalesce((SELECT prosrc FROM pg_proc WHERE oid=to_regprocedure(command)),''))>0
 THEN RAISE EXCEPTION 'M317_ALREADY_INSTALLED' USING ERRCODE='P0001';END IF;
 IF to_regprocedure(command) IS NULL OR to_regprocedure(adoption) IS NULL OR to_regprocedure(attester) IS NULL
 OR to_regprocedure(families[1]) IS NULL OR to_regprocedure(families[2]) IS NULL
 OR to_regclass('public.own_payroll_liquidation_event') IS NULL OR to_regclass('public.own_payroll_run_capture') IS NULL
 THEN RAISE EXCEPTION 'M317_PREREQUISITE' USING ERRCODE='P0001';END IF;

 -- Estado de la cadena antes: certificado de las dos familias y las dos familias (completa o error exacto).
 state_before:='{}'::jsonb;
 FOREACH k IN ARRAY ARRAY['quantity','official'] LOOP state_before:=state_before||jsonb_build_object('attest_'||k,public.own_run_release_attest_c1_v1(k)->'complete');END LOOP;
 BEGIN state_before:=state_before||jsonb_build_object('official',public.own_run_official_family_v1()->'complete');EXCEPTION WHEN OTHERS THEN state_before:=state_before||jsonb_build_object('official',SQLERRM);END;
 BEGIN state_before:=state_before||jsonb_build_object('quantity',public.own_run_quantity_family_v1()->'complete');EXCEPTION WHEN OTHERS THEN state_before:=state_before||jsonb_build_object('quantity',SQLERRM);END;

 -- 1 · La cancelación: un reemplazo con una sola aparición; huella previa y resultante exactas.
 SELECT pg_get_functiondef(f.oid),f.prosrc,encode(sha256(convert_to(f.prosrc,'UTF8')),'hex') INTO definition,body,actual
 FROM pg_proc f WHERE f.oid=to_regprocedure(command);
 IF actual IS DISTINCT FROM command_before THEN RAISE EXCEPTION 'M317_PREREQUISITE: % %',command,actual USING ERRCODE='P0001';END IF;
 IF (length(definition)-length(replace(definition,use_needle,'')))/length(use_needle)<>1
 OR (length(body)-length(replace(body,use_needle,'')))/length(use_needle)<>1
 THEN RAISE EXCEPTION 'M317_NEEDLE: %',command USING ERRCODE='P0001';END IF;
 EXECUTE replace(definition,use_needle,use_replacement);
 SELECT encode(sha256(convert_to(f.prosrc,'UTF8')),'hex') INTO actual FROM pg_proc f WHERE f.oid=to_regprocedure(command);
 IF actual IS DISTINCT FROM command_after THEN RAISE EXCEPTION 'M317_RESULT: % %',command,actual USING ERRCODE='P0001';END IF;
 changed:=changed||jsonb_build_object(command_before,command_after);

 -- 2 · La verificación de adopción fija la huella nueva del comando (exactamente una aparición).
 SELECT pg_get_functiondef(f.oid),encode(sha256(convert_to(f.prosrc,'UTF8')),'hex'),(length(f.prosrc)-length(replace(f.prosrc,command_before,'')))/64
 INTO definition,adoption_before,occurrences FROM pg_proc f WHERE f.oid=to_regprocedure(adoption);
 IF occurrences IS DISTINCT FROM 1 OR (length(definition)-length(replace(definition,command_before,'')))/64<>1
 THEN RAISE EXCEPTION 'M317_PIN: %',adoption USING ERRCODE='P0001';END IF;
 EXECUTE replace(definition,command_before,command_after);
 SELECT encode(sha256(convert_to(f.prosrc,'UTF8')),'hex') INTO adoption_after FROM pg_proc f WHERE f.oid=to_regprocedure(adoption);
 IF adoption_after=adoption_before THEN RAISE EXCEPTION 'M317_RESULT: %',adoption USING ERRCODE='P0001';END IF;
 changed:=changed||jsonb_build_object(adoption_before,adoption_after);

 -- 3 · El atestador fija las dos huellas nuevas: cada huella vieja aparece exactamente una vez y la nueva ninguna.
 SELECT pg_get_functiondef(f.oid),encode(sha256(convert_to(f.prosrc,'UTF8')),'hex') INTO attester_definition,attester_before
 FROM pg_proc f WHERE f.oid=to_regprocedure(attester);
 FOR item IN SELECT * FROM (VALUES (command_before,command_after),(adoption_before,adoption_after)) pins(before_sha256,after_sha256) LOOP
  IF (length(attester_definition)-length(replace(attester_definition,item.before_sha256,'')))/64<>1 OR position(item.after_sha256 IN attester_definition)<>0
  THEN RAISE EXCEPTION 'M317_PIN: %',attester USING ERRCODE='P0001';END IF;
  attester_definition:=replace(attester_definition,item.before_sha256,item.after_sha256);
 END LOOP;
 EXECUTE attester_definition;
 SELECT encode(sha256(convert_to(f.prosrc,'UTF8')),'hex') INTO attester_after FROM pg_proc f WHERE f.oid=to_regprocedure(attester);
 IF attester_after=attester_before THEN RAISE EXCEPTION 'M317_RESULT: %',attester USING ERRCODE='P0001';END IF;
 changed:=changed||jsonb_build_object(attester_before,attester_after);

 -- 4 · Las dos familias fijan la huella nueva del atestador (exactamente dos apariciones cada una).
 FOREACH k IN ARRAY families LOOP
  SELECT pg_get_functiondef(f.oid),encode(sha256(convert_to(f.prosrc,'UTF8')),'hex'),(length(f.prosrc)-length(replace(f.prosrc,attester_before,'')))/64
  INTO definition,actual,occurrences FROM pg_proc f WHERE f.oid=to_regprocedure(k);
  IF occurrences IS DISTINCT FROM 2 OR (length(definition)-length(replace(definition,attester_before,'')))/64<>2
  THEN RAISE EXCEPTION 'M317_PIN: %',k USING ERRCODE='P0001';END IF;
  EXECUTE replace(definition,attester_before,attester_after);
  SELECT encode(sha256(convert_to(f.prosrc,'UTF8')),'hex') INTO definition FROM pg_proc f WHERE f.oid=to_regprocedure(k);
  changed:=changed||jsonb_build_object(actual,definition);
 END LOOP;

 -- 5 · Ninguna función conserva una huella reemplazada (salvo como valor nuevo) y la cadena da lo mismo que antes.
 IF EXISTS(SELECT 1 FROM pg_proc f CROSS JOIN LATERAL jsonb_object_keys(changed) o WHERE f.pronamespace='public'::regnamespace AND position(o IN f.prosrc)>0)
 THEN RAISE EXCEPTION 'M317_PIN_LEFT' USING ERRCODE='P0001';END IF;
 state_after:='{}'::jsonb;
 FOREACH k IN ARRAY ARRAY['quantity','official'] LOOP state_after:=state_after||jsonb_build_object('attest_'||k,public.own_run_release_attest_c1_v1(k)->'complete');END LOOP;
 BEGIN state_after:=state_after||jsonb_build_object('official',public.own_run_official_family_v1()->'complete');EXCEPTION WHEN OTHERS THEN state_after:=state_after||jsonb_build_object('official',SQLERRM);END;
 BEGIN state_after:=state_after||jsonb_build_object('quantity',public.own_run_quantity_family_v1()->'complete');EXCEPTION WHEN OTHERS THEN state_after:=state_after||jsonb_build_object('quantity',SQLERRM);END;
 IF state_after IS DISTINCT FROM state_before THEN RAISE EXCEPTION 'M317_CHAIN_CHANGED % -> %',state_before,state_after USING ERRCODE='P0001';END IF;
 RAISE NOTICE 'M317 cancelación de lotes tras anulación: % huellas actualizadas; cadena %',(SELECT count(*) FROM jsonb_object_keys(changed)),state_after;
END
$m317$;
