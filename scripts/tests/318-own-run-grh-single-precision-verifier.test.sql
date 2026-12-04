-- Ensayo de la 318 en una base LOCAL de laboratorio (copia con funciones del repositorio, la 318 ya instalada).
-- Sólo datos SINTÉTICOS (fila tomada del cálculo del motor sobre la fixture sintética own-payroll-native-official-pg18
-- con las reglas de concepto pasadas al modo grh_single_precision). Todo termina en ROLLBACK.
-- Uso: psql -h 127.0.0.1 -p <puerto> -d <base t318...> -f scripts/tests/318-own-run-grh-single-precision-verifier.test.sql
\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
 IF inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet OR current_database() NOT LIKE 't318%' THEN RAISE EXCEPTION 'T318_LOCAL_LAB_REQUIRED';END IF;
 IF position('/* 318' IN (SELECT prosrc FROM pg_proc WHERE oid='public.own_run_quantity_quantize_v1(jsonb,jsonb)'::regprocedure))=0 THEN RAISE EXCEPTION 'T318_MIGRATION_REQUIRED';END IF;
END $$;
DO $t318$
DECLARE
 grh constant jsonb:='{"precision":2,"mode":"grh_single_precision"}';
 emp constant jsonb:='{"contractId":"50000000-0000-4000-8000-000000000001","employeeNumber":"900001","agreementCode":"1","departmentCode":"1"}';
 rule_value constant jsonb:='{"code":"1","unit":"money","nature":"remuneration","rounding":{"precision":2,"mode":"grh_single_precision"},"validFrom":"2026-10","expression":{"op":"literal","unit":"money","value":"547877.93"},"validUntil":"2026-10","agreementCode":"1","ruleReference":"Regla inventada QA; sin norma municipal","liquidationTypes":["monthly"]}';
 row_value constant jsonb:='{"contractId":"50000000-0000-4000-8000-000000000001","employeeNumber":"900001","agreementCode":"1","departmentCode":"1","conceptCode":"1","nature":"remuneration","unit":"money","amount":"547877.94","exactValue":{"numerator":"27393897","denominator":"50"},"rounding":{"precision":2,"mode":"grh_single_precision"},"ruleReference":"Regla inventada QA; sin norma municipal","dependencies":[],"trace":[{"operation":"literal","reference":null,"stage":null,"result":{"numerator":"54787793","denominator":"100"}}]}';
 c record;
BEGIN
 -- 1 · Redondeo: ejemplos de GRH (los de assets/grh-single-precision.js y grh-coexistence-compose.js).
 FOR c IN SELECT * FROM (VALUES
  ('{"numerator":"54787793","denominator":"100"}','547877.94'),('{"numerator":"28763591","denominator":"100"}','287635.90'),
  ('{"numerator":"38269271","denominator":"100"}','382692.72'),('{"numerator":"23152909","denominator":"50"}','463058.20'),
  ('{"numerator":"-54787793","denominator":"100"}','-547877.94'),('{"numerator":"1","denominator":"3"}','0.33'),
  ('{"numerator":"13107199","denominator":"100"}','131071.99'),('{"numerator":"1102155","denominator":"2"}','551077.50'),
  ('{"numerator":"0","denominator":"1"}','0.00'),('{"numerator":"-1","denominator":"300"}','0.00')) v(x,amount) LOOP
  IF public.own_run_quantity_quantize_v1(c.x::jsonb,grh)->>'amount' IS DISTINCT FROM c.amount THEN RAISE EXCEPTION 'T318 redondeo % -> % (esperado %)',c.x,public.own_run_quantity_quantize_v1(c.x::jsonb,grh),c.amount;END IF;
 END LOOP;
 IF public.own_run_quantity_quantize_v1('{"numerator":"0","denominator":"1"}','{"precision":4,"mode":"grh_single_precision"}') IS NOT NULL THEN RAISE EXCEPTION 'T318 sólo precisión 2';END IF;
 IF public.own_run_quantity_quantize_v1('{"numerator":"54787793","denominator":"100"}','{"precision":2,"mode":"half_up"}')->>'amount' IS DISTINCT FROM '547877.93' THEN RAISE EXCEPTION 'T318 half_up cambió';END IF;
 -- 2 · Fila de concepto con el modo: válida tal como la emite el motor.
 IF public.own_run_official_money_row_v1(row_value,emp,rule_value) IS NOT TRUE THEN RAISE EXCEPTION 'T318 fila válida rechazada';END IF;
 -- 3 · Adulteraciones: importe en centavos sin precisión simple, valor exacto calculado en lugar del guardado, traza cambiada.
 IF public.own_run_official_money_row_v1(row_value||'{"amount":"547877.93"}',emp,rule_value) IS NOT FALSE THEN RAISE EXCEPTION 'T318 importe adulterado aceptado';END IF;
 IF public.own_run_official_money_row_v1(row_value||'{"exactValue":{"numerator":"54787793","denominator":"100"}}',emp,rule_value) IS NOT FALSE THEN RAISE EXCEPTION 'T318 valor exacto adulterado aceptado';END IF;
 IF public.own_run_official_money_row_v1(jsonb_set(row_value,'{trace,0,result}','{"numerator":"54787795","denominator":"100"}'),emp,rule_value) IS NOT FALSE THEN RAISE EXCEPTION 'T318 traza adulterada aceptada';END IF;
 IF public.own_run_official_money_row_v1(row_value||'{"trace":[]}',emp,rule_value) IS NOT FALSE THEN RAISE EXCEPTION 'T318 traza vacía aceptada';END IF;
 -- 4 · Sin el modo, igual que antes: la misma regla con half_up exige el valor calculado y el importe en centavos.
 IF public.own_run_official_money_row_v1(row_value||'{"rounding":{"precision":2,"mode":"half_up"},"amount":"547877.93","exactValue":{"numerator":"54787793","denominator":"100"}}',emp,rule_value||'{"rounding":{"precision":2,"mode":"half_up"}}') IS NOT TRUE
  OR public.own_run_official_money_row_v1(row_value||'{"rounding":{"precision":2,"mode":"half_up"}}',emp,rule_value||'{"rounding":{"precision":2,"mode":"half_up"}}') IS NOT FALSE
 THEN RAISE EXCEPTION 'T318 half_up cambió en la fila';END IF;
 -- 5 · La cadena de huellas sigue completa.
 IF (public.own_run_release_attest_c1_v1('quantity')->>'complete')::boolean IS NOT TRUE OR (public.own_run_release_attest_c1_v1('official')->>'complete')::boolean IS NOT TRUE
  OR (public.own_run_official_family_v1()->>'complete')::boolean IS NOT TRUE OR (public.own_run_quantity_family_v1()->>'complete')::boolean IS NOT TRUE
 THEN RAISE EXCEPTION 'T318 cadena incompleta';END IF;
 RAISE NOTICE 'T318: todos los casos como se esperaba';
END $t318$;
ROLLBACK;
