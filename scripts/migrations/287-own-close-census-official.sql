-- 287 · El censo histórico de cierres (reportes, F931 y cajas) acepta los cierres oficiales v4 y v5.
-- El censo admitía sólo cierres v1, v2 y v3 con el sobre exacto de 17 campos. Los 8 cierres reales de noviembre 2026
-- son v5 (con fuentes, cantidades, emisión y totales de renglones): el censo los rechazaba con OWN_CLOSE_CONTRACT_INVALID
-- y los reportes del mes no se podían armar. Ahora v4/v5 se aceptan con su sobre exacto: los 17 campos más los 8 oficiales
-- (y cappedDeductionEffectCount cuando el cierre lo tiene). El resto de las verificaciones no cambia; el recibo completo
-- de cada grupo se sigue verificando entero al leerlo.
-- Las funciones que fijan la huella de una función cambiada se actualizan en cadena, como en 264, 268 y 286.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m287$
DECLARE
 fn constant text := 'public.own_close_report_census_v1(jsonb,text,text)';
 pairs text[][] := ARRAY[
  [$a$IF public.own_program_exact_v1(event_value.snapshot,ARRAY['version','period','liquidationType','populationDomain','rosterVersion','selection','employeeCount','populationCount','populationComplete','precision','totals','employees','concepts','conceptCount','payrollCalculated','payrollPosted','paymentExecuted']) IS NOT TRUE$a$,
   $b$IF NOT(public.own_program_exact_v1(event_value.snapshot,ARRAY['version','period','liquidationType','populationDomain','rosterVersion','selection','employeeCount','populationCount','populationComplete','precision','totals','employees','concepts','conceptCount','payrollCalculated','payrollPosted','paymentExecuted']) IS TRUE
  -- 287: cierres oficiales v4/v5 (con fuentes, cantidades y emisión): el mismo sobre más sus campos oficiales.
  OR(event_value.snapshot->>'version' IN('own-close-snapshot.v4','own-close-snapshot.v5') AND(
   public.own_program_exact_v1(event_value.snapshot,ARRAY['version','period','liquidationType','populationDomain','rosterVersion','selection','employeeCount','populationCount','populationComplete','precision','totals','employees','concepts','conceptCount','payrollCalculated','payrollPosted','paymentExecuted','lineTotals','netDifferenceFromLines','sources','quantityCount','familyTariffDecisionCount','emissionDecisionCount','receiptRowCount','economicRowsPreserved']) IS TRUE
   OR public.own_program_exact_v1(event_value.snapshot,ARRAY['version','period','liquidationType','populationDomain','rosterVersion','selection','employeeCount','populationCount','populationComplete','precision','totals','employees','concepts','conceptCount','payrollCalculated','payrollPosted','paymentExecuted','lineTotals','netDifferenceFromLines','sources','quantityCount','familyTariffDecisionCount','emissionDecisionCount','receiptRowCount','economicRowsPreserved','cappedDeductionEffectCount']) IS TRUE)))$b$],
  [$a$event_value.snapshot->>'version' NOT IN('own-close-snapshot.v1','own-close-snapshot.v2','own-close-snapshot.v3')$a$,
   $b$event_value.snapshot->>'version' NOT IN('own-close-snapshot.v1','own-close-snapshot.v2','own-close-snapshot.v3','own-close-snapshot.v4','own-close-snapshot.v5')$b$]];
 def text; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; i int;
BEGIN
 IF to_regprocedure(fn) IS NULL THEN RAISE EXCEPTION 'M287_CENSUS_MISSING';END IF;
 SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
  IF position('own-close-snapshot.v5' IN def)>0 THEN RAISE EXCEPTION 'M287_ALREADY_INSTALLED';END IF;
 FOR i IN 1..array_length(pairs,1) LOOP
  cnt:=(length(def)-length(replace(def,pairs[i][1],'')))/length(pairs[i][1]);
  IF cnt<>1 THEN RAISE EXCEPTION 'M287_NEEDLE %: % veces',i,cnt;END IF;
  def:=replace(def,pairs[i][1],pairs[i][2]);
 END LOOP;
 EXECUTE def;
 SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 changed:=changed||jsonb_build_object(before,after);
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M287_PIN_CHAIN_TOO_LONG';END IF;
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
 RAISE NOTICE 'M287 censo histórico con cierres oficiales v4/v5: % funciones cambiadas',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m287$;
