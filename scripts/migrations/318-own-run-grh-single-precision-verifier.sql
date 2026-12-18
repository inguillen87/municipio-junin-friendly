-- 318 · El verificador del cálculo con totales oficiales acepta el modo de redondeo «grh_single_precision» (310).
-- Desde que se aprobó el programa con el modo (convivencia con GRH), todo cálculo con totales oficiales fallaba con
-- OWN_RUN_OFFICIAL_RULE_INVALID: la 310 enseñó el modo al programa y a la fuente de aportes del total oficial, pero no a
-- own_run_quantity_quantize_v1, que es el redondeo con el que el verificador del servidor repite el del motor. Para un
-- modo que no conoce devuelve null, y el verificador (own_run_official_result_check_v1, 235) rechaza la regla.
-- Cambian tres funciones, cada una con reemplazos de texto exactos de una sola aparición, sobre el texto con el que se
-- probó (huella de prosrc previa y resultante fijas); con otro texto corta con M318_UNEXPECTED_BEFORE sin cambiar nada:
--  1. own_run_quantity_quantize_v1: el modo nuevo, sólo con precisión 2, hace lo mismo que quantize() del motor
--     (assets/own-payroll-exact.js): redondea a centavos como half_up y después da el importe que guarda GRH en precisión
--     simple (assets/grh-single-precision.js: la escritura más corta, de 1 a 9 dígitos significativos, que vuelve al
--     mismo número de 32 bits; si no cabe en centavos, quedan los centavos). Los demás modos no cambian (el bloque nuevo
--     sólo corre con mode = grh_single_precision, que antes devolvía null). Con esto la validación de reglas y fases
--     del verificador acepta el modo sin tocarla.
--  2. own_run_official_money_row_v1: en una fila con el modo, el valor exacto es el importe guardado (así lo emite el
--     motor: es el valor del concepto para referencias y acumuladores) y la traza termina en el valor calculado. Se
--     verifica la traza contra el valor calculado y que el importe guardado sea exactamente el de redondear ese valor con
--     el modo. Sin el modo, igual que antes.
--  3. own_run_family_tariff_result_verify_candidate_v2: igual para las filas que leen tarifas familiares (compara el
--     valor exacto de la fila con el importe guardado, no con el calculado). Sin el modo, igual que antes.
-- Cadena de huellas (como 281, 304, 310 y 317): las funciones que guardan la huella SHA-256 del texto de otra (certificado
-- own_run_release_attest_c1_v1 y, en cadena, las familias) pasan a guardar la nueva; ninguna conserva una vieja. Antes y
-- después se evalúan el certificado y las dos familias: tienen que dar exactamente lo mismo; si no, se revierte todo.
-- Ningún dato guardado cambia y ningún programa cambia. No crea funciones ni concede permisos.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m318$
DECLARE
 fn_quantize constant regprocedure := 'public.own_run_quantity_quantize_v1(jsonb,jsonb)'::regprocedure;
 fn_money_row constant regprocedure := 'public.own_run_official_money_row_v1(jsonb,jsonb,jsonb)'::regprocedure;
 fn_tariff constant regprocedure := 'public.own_run_family_tariff_result_verify_candidate_v2(jsonb,jsonb,jsonb)'::regprocedure;
 attester constant regprocedure := 'public.own_run_release_attest_c1_v1(text)'::regprocedure;
 patches jsonb := jsonb_build_array(
  jsonb_build_object('fn',fn_quantize::text,'before','0dbef8ef493f4ec2d8c98419ecf17316307733b0709ae8e55deed74ee25d1ba7','after','e223c524a8593014589e9af86493de7db1e50a6202543c9b5ec74263e2be225c','pins',3,'edits',jsonb_build_array(jsonb_build_array(
   $a$ IF rounding->>'precision' !~ '^[0-8]$' OR coalesce(rounding->>'mode' IN('exact','half_up','half_even','toward_zero','floor','ceiling'),false) IS NOT TRUE THEN RETURN NULL;END IF;$a$,
   $b$ IF rounding->>'mode'='grh_single_precision' AND rounding->>'precision'='2' THEN /* 318: convivencia con GRH (310), como quantize() de assets/own-payroll-exact.js */
  DECLARE m318_cents jsonb;m318_text text;m318_single real;m318_double double precision;m318_k integer:=0;m318_exact numeric;m318_e integer:=0;m318_n numeric;m318_candidate numeric;m318_plain text;m318_stored text;
  BEGIN
   -- Primero a centavos, mitad alejada del cero.
   m318_cents:=public.own_run_quantity_quantize_v1(exact,'{"precision":2,"mode":"half_up"}'::jsonb);
   IF m318_cents IS NULL THEN RETURN NULL;END IF;
   m318_text:=m318_cents->>'amount';
   -- grhSinglePrecision(): fuera de este formato no afirma nada y quedan los centavos.
   IF m318_text !~ '^-?(0|[1-9][0-9]{0,12})(\.[0-9]{1,6})?$' THEN RETURN m318_cents;END IF;
   -- Por debajo de 131.072 todos los centavos se guardan iguales (comprobado uno por uno con grhSinglePrecision()).
   IF abs(m318_text::numeric)<131072 THEN RETURN m318_cents;END IF;
   -- Math.fround(Number(texto)): decimal a doble (redondeo correcto) y doble a simple (al par), como JavaScript.
   m318_single:=(ltrim(m318_text,'-')::double precision)::real;
   m318_double:=m318_single;
   IF m318_double=0 THEN m318_plain:='0.00';
   ELSE
    -- Valor exacto del número de 32 bits: entero de hasta 24 bits por 2^-k.
    WHILE m318_double<>trunc(m318_double) LOOP m318_double:=m318_double*2;m318_k:=m318_k+1;IF m318_k>160 THEN RETURN m318_cents;END IF;END LOOP;
    m318_exact:=m318_double::bigint::numeric;
    FOR i IN 1..m318_k LOOP m318_exact:=m318_exact*0.5;END LOOP;
    WHILE m318_exact>=('1e'||(m318_e+1))::numeric LOOP m318_e:=m318_e+1;END LOOP;
    WHILE m318_exact<('1e'||m318_e)::numeric LOOP m318_e:=m318_e-1;END LOOP;
    -- toPrecision(1..9): la primera escritura que vuelve al mismo número de 32 bits (empate: la mayor, como JavaScript).
    FOR m318_digits IN 1..9 LOOP
     m318_n:=round(m318_exact*('1e'||(m318_digits-1-m318_e))::numeric);
     m318_candidate:=m318_n*('1e'||(m318_e-m318_digits+1))::numeric;
     IF ((m318_candidate::text)::double precision)::real=m318_single THEN EXIT;END IF;
     m318_candidate:=NULL;
    END LOOP;
    IF m318_candidate IS NULL THEN RETURN m318_cents;END IF;
    m318_candidate:=trim_scale(m318_candidate);
    IF scale(m318_candidate)=0 THEN m318_plain:=m318_candidate::text||'.00';
    ELSIF scale(m318_candidate)<=2 THEN m318_plain:=round(m318_candidate,2)::text;
    ELSE RETURN m318_cents;END IF;
   END IF;
   m318_stored:=CASE WHEN m318_text LIKE '-%' AND m318_plain<>'0.00' THEN '-' ELSE '' END||m318_plain;
   IF m318_stored=m318_text THEN RETURN m318_cents;END IF;
   m318_n:=trunc(m318_stored::numeric*100);
   RETURN public.own_run_quantity_quantize_v1(jsonb_build_object('numerator',trunc(div(m318_n,gcd(m318_n,100)))::text,'denominator',trunc(div(100,gcd(m318_n,100)))::text),'{"precision":2,"mode":"half_up"}'::jsonb);
  END;
 END IF;
 IF rounding->>'precision' !~ '^[0-8]$' OR coalesce(rounding->>'mode' IN('exact','half_up','half_even','toward_zero','floor','ceiling'),false) IS NOT TRUE THEN RETURN NULL;END IF;$b$))),
  jsonb_build_object('fn',fn_money_row::text,'before','8fe17df3f6e3cfd2e4723804bebaa63bced92d793e88c492495e43fafd3dd626','after','07388ad0934e4f0e8e25d3188474afdaa1093dc55bdafba695d3ddfb59e6f0f9','pins',2,'edits',jsonb_build_array(
   jsonb_build_array(
    $a$public.own_run_official_trace_v1(row_value->'trace',rule_value->'expression',row_value->'exactValue')$a$,
    $b$public.own_run_official_trace_v1(row_value->'trace',rule_value->'expression',CASE WHEN row_value->'rounding'='{"precision":2,"mode":"grh_single_precision"}'::jsonb /* 318: convivencia con GRH; la traza termina en el valor calculado y el valor exacto es el importe guardado */ THEN row_value->'trace'->(-1)->'result' ELSE row_value->'exactValue' END)$b$),
   jsonb_build_array(
    $a$rounded:=public.own_run_quantity_quantize_v1(row_value->'exactValue',row_value->'rounding');$a$,
    $b$rounded:=public.own_run_quantity_quantize_v1(CASE WHEN row_value->'rounding'='{"precision":2,"mode":"grh_single_precision"}'::jsonb /* 318 */ THEN row_value->'trace'->(-1)->'result' ELSE row_value->'exactValue' END,row_value->'rounding');
 IF row_value->'rounding'='{"precision":2,"mode":"grh_single_precision"}'::jsonb /* 318: el importe guardado es el del modo */ AND rounded->'value' IS DISTINCT FROM row_value->'exactValue' THEN RETURN false;END IF;$b$))),
  jsonb_build_object('fn',fn_tariff::text,'before','70071f73c6142e325bac6d909a30d847c275cb60e20c9198e707aad5bce99119','after','8392fe92a8dafe433f9df4ceb4e6f9a3868fca9fae366265c7d2774e7130d812','pins',1,'edits',jsonb_build_array(jsonb_build_array(
   $a$OR calculated->'value' IS DISTINCT FROM row_value->'exactValue' OR$a$,
   $b$OR (CASE WHEN r->'rounding'='{"precision":2,"mode":"grh_single_precision"}'::jsonb /* 318: convivencia con GRH; el valor exacto de la fila es el importe guardado */ THEN rounded->'value' ELSE calculated->'value' END) IS DISTINCT FROM row_value->'exactValue' OR$b$))));
 p jsonb; e jsonb; f regprocedure; src text; body text; old_sha text; new_sha text; n_src int; n_body int; k text;
 queue text[][] := ARRAY[]::text[][]; pair int := 1; g record; chained int := 0; replaced jsonb := '[]'::jsonb;
 state_before jsonb; state_after jsonb;
BEGIN
 IF position('/* 318' IN (SELECT prosrc FROM pg_proc WHERE oid=fn_quantize))>0 THEN RAISE EXCEPTION 'M318_ALREADY_INSTALLED'; END IF;
 -- 310 instalada: el programa ya admite el modo.
 IF position('grh_single_precision' IN (SELECT prosrc FROM pg_proc WHERE oid='public.own_program_rounding_v1(jsonb)'::regprocedure))=0 THEN RAISE EXCEPTION 'M318_UNEXPECTED_BEFORE 310'; END IF;
 FOR p IN SELECT value FROM jsonb_array_elements(patches) LOOP
  f:=(p->>'fn')::regprocedure;
  IF (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc WHERE oid=f) IS DISTINCT FROM p->>'before' THEN RAISE EXCEPTION 'M318_UNEXPECTED_BEFORE %',f; END IF;
  -- La huella previa sólo la guarda el certificado, la cantidad de veces conocida.
  IF (SELECT count(*) FROM pg_proc x WHERE x.pronamespace='public'::regnamespace AND position(p->>'before' IN x.prosrc)>0)<>1
   OR (SELECT (length(prosrc)-length(replace(prosrc,p->>'before','')))/64 FROM pg_proc WHERE oid=attester)<>(p->>'pins')::int
  THEN RAISE EXCEPTION 'M318_UNEXPECTED_BEFORE pins %',f; END IF;
 END LOOP;

 -- Estado de la cadena antes: certificado de las dos familias y las dos familias (completa o error exacto).
 state_before:='{}'::jsonb;
 FOREACH k IN ARRAY ARRAY['quantity','official'] LOOP state_before:=state_before||jsonb_build_object('attest_'||k,public.own_run_release_attest_c1_v1(k)->'complete');END LOOP;
 BEGIN state_before:=state_before||jsonb_build_object('official',public.own_run_official_family_v1()->'complete');EXCEPTION WHEN OTHERS THEN state_before:=state_before||jsonb_build_object('official',SQLERRM);END;
 BEGIN state_before:=state_before||jsonb_build_object('quantity',public.own_run_quantity_family_v1()->'complete');EXCEPTION WHEN OTHERS THEN state_before:=state_before||jsonb_build_object('quantity',SQLERRM);END;

 FOR p IN SELECT value FROM jsonb_array_elements(patches) LOOP
  f:=(p->>'fn')::regprocedure;
  SELECT prosrc INTO body FROM pg_proc WHERE oid=f; src:=pg_get_functiondef(f);
  FOR e IN SELECT value FROM jsonb_array_elements(p->'edits') LOOP
   n_body:=(length(body)-length(replace(body,e->>0,'')))/length(e->>0);
   n_src:=(length(src)-length(replace(src,e->>0,'')))/length(e->>0);
   IF n_body<>1 OR n_src<>1 THEN RAISE EXCEPTION 'M318_NEEDLE % % %',f,n_body,n_src; END IF;
   body:=replace(body,e->>0,e->>1); src:=replace(src,e->>0,e->>1);
  END LOOP;
  EXECUTE src;
  SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') INTO new_sha FROM pg_proc WHERE oid=f;
  IF new_sha IS DISTINCT FROM p->>'after' THEN RAISE EXCEPTION 'M318_RESULT % %',f,new_sha; END IF;
  queue:=queue||ARRAY[[p->>'before',new_sha]];
 END LOOP;
 -- Cadena de huellas: cada función que guarda una huella vieja pasa a guardar la nueva (y su propia huella entra a la cola).
 WHILE pair<=array_length(queue,1) LOOP
  IF pair>60 THEN RAISE EXCEPTION 'M318_CHAIN_TOO_LONG'; END IF;
  FOR g IN SELECT p2.oid, p2.prosrc FROM pg_proc p2 WHERE p2.pronamespace='public'::regnamespace AND position(queue[pair][1] IN p2.prosrc)>0 ORDER BY p2.oid::regprocedure::text LOOP
   old_sha:=encode(sha256(convert_to(g.prosrc,'UTF8')),'hex');
   src:=pg_get_functiondef(g.oid);
   IF (length(src)-length(replace(src,queue[pair][1],'')))<>(length(g.prosrc)-length(replace(g.prosrc,queue[pair][1],''))) THEN RAISE EXCEPTION 'M318_CHAIN_DRIFT %',g.oid::regprocedure; END IF;
   EXECUTE replace(src,queue[pair][1],queue[pair][2]);
   SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') INTO new_sha FROM pg_proc WHERE oid=g.oid;
   queue:=queue||ARRAY[[old_sha,new_sha]]; chained:=chained+1;
  END LOOP;
  pair:=pair+1;
 END LOOP;
 IF chained<1 THEN RAISE EXCEPTION 'M318_CHAIN_NOT_FOUND'; END IF;
 -- Ninguna función conserva una huella reemplazada.
 FOR pair IN 1..array_length(queue,1) LOOP replaced:=replaced||to_jsonb(queue[pair][1]); END LOOP;
 IF EXISTS(SELECT 1 FROM pg_proc x CROSS JOIN LATERAL jsonb_array_elements_text(replaced) o WHERE x.pronamespace='public'::regnamespace AND position(o IN x.prosrc)>0)
 THEN RAISE EXCEPTION 'M318_PIN_LEFT'; END IF;
 RAISE NOTICE 'M318: 3 funciones cambiadas; % huellas actualizadas en cadena',chained;

 state_after:='{}'::jsonb;
 FOREACH k IN ARRAY ARRAY['quantity','official'] LOOP state_after:=state_after||jsonb_build_object('attest_'||k,public.own_run_release_attest_c1_v1(k)->'complete');END LOOP;
 BEGIN state_after:=state_after||jsonb_build_object('official',public.own_run_official_family_v1()->'complete');EXCEPTION WHEN OTHERS THEN state_after:=state_after||jsonb_build_object('official',SQLERRM);END;
 BEGIN state_after:=state_after||jsonb_build_object('quantity',public.own_run_quantity_family_v1()->'complete');EXCEPTION WHEN OTHERS THEN state_after:=state_after||jsonb_build_object('quantity',SQLERRM);END;
 IF state_after IS DISTINCT FROM state_before THEN RAISE EXCEPTION 'M318_CHAIN_CHANGED % -> %',state_before,state_after; END IF;

 -- Ejemplos de GRH (noviembre de 2026 y assets/grh-single-precision.js) y los modos de siempre sin cambios.
 IF public.own_run_quantity_quantize_v1('{"numerator":"54787793","denominator":"100"}','{"precision":2,"mode":"grh_single_precision"}')->>'amount' IS DISTINCT FROM '547877.94'
  OR public.own_run_quantity_quantize_v1('{"numerator":"28763591","denominator":"100"}','{"precision":2,"mode":"grh_single_precision"}')->>'amount' IS DISTINCT FROM '287635.90'
  OR public.own_run_quantity_quantize_v1('{"numerator":"38269271","denominator":"100"}','{"precision":2,"mode":"grh_single_precision"}')->>'amount' IS DISTINCT FROM '382692.72'
  OR public.own_run_quantity_quantize_v1('{"numerator":"-23152909","denominator":"50"}','{"precision":2,"mode":"grh_single_precision"}') IS DISTINCT FROM '{"amount":"-463058.20","value":{"numerator":"-2315291","denominator":"5"}}'::jsonb
  OR public.own_run_quantity_quantize_v1('{"numerator":"1","denominator":"3"}','{"precision":2,"mode":"grh_single_precision"}') IS DISTINCT FROM '{"amount":"0.33","value":{"numerator":"33","denominator":"100"}}'::jsonb
  OR public.own_run_quantity_quantize_v1('{"numerator":"0","denominator":"1"}','{"precision":2,"mode":"grh_single_precision"}')->>'amount' IS DISTINCT FROM '0.00'
  OR public.own_run_quantity_quantize_v1('{"numerator":"0","denominator":"1"}','{"precision":4,"mode":"grh_single_precision"}') IS NOT NULL
  OR public.own_run_quantity_quantize_v1('{"numerator":"54787793","denominator":"100"}','{"precision":2,"mode":"half_up"}')->>'amount' IS DISTINCT FROM '547877.93'
 THEN RAISE EXCEPTION 'M318_QUANTIZE_CHECK'; END IF;
END $m318$;
