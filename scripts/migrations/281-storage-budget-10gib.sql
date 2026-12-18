-- 281 · Espacio: el tope interno de 1 GiB pasa a 10 GiB.
-- Once funciones de escritura (novedades fijas, condiciones salariales, anulaciones y correcciones de lotes, datos de
-- familia, bajas y cambios de legajo) frenan cuando la suma de las bases supera 1 GiB: un presupuesto de cuando el
-- proyecto estaba en el plan gratuito. El proyecto está en el plan Launch de Neon (almacenamiento por uso) y el
-- servidor informa neon.max_cluster_size = 16 TB; la base ya pasa los 1.008 MiB y esos circuitos quedaron frenados.
-- Cambia sólo el número 1056964608 por 10737418240 en esas funciones y el mismo tope en la política de certificados
-- escolares. Cadena de huellas: el certificado del cálculo (own_run_release_attest_c1_v1) guarda la huella SHA-256 del
-- texto de seis de ellas, y own_run_quantity_family_v1 / own_run_official_family_v1 guardan la del certificado. Cada
-- huella vieja se reemplaza por la nueva, calculada igual. Antes y después se evalúan el certificado y las dos familias:
-- tienen que dar exactamente lo mismo (completo / sin error); si no, la instalación entera se revierte.
-- Ningún dato guardado (corridas, resultados, cierres, liquidaciones) contiene estas huellas.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
-- Estado de la cadena: certificado completo por familia y si cada familia se evalúa sin error (sólo para comparar).
CREATE OR REPLACE FUNCTION public.m281_chain_state() RETURNS jsonb LANGUAGE plpgsql AS $state$
DECLARE r jsonb:='{}'; k text;
BEGIN
 FOREACH k IN ARRAY ARRAY['quantity','official'] LOOP r:=r||jsonb_build_object('attest_'||k,public.own_run_release_attest_c1_v1(k)->'complete'); END LOOP;
 BEGIN PERFORM public.own_run_quantity_family_v1(); r:=r||'{"quantityFamily":"ok"}'; EXCEPTION WHEN OTHERS THEN r:=r||jsonb_build_object('quantityFamily',SQLERRM); END;
 BEGIN PERFORM public.own_run_official_family_v1(); r:=r||'{"officialFamily":"ok"}'; EXCEPTION WHEN OTHERS THEN r:=r||jsonb_build_object('officialFamily',SQLERRM); END;
 RETURN r;
END $state$;
DO $budget$
DECLARE f record; src text; attest text; fam text; old_sha text; new_sha text; n int; patched int:=0; pins int:=0;
 before_state jsonb; after_state jsonb; attest_old text; attest_new text;
 old_limit constant text:='1056964608'; new_limit constant text:='10737418240';
 attest_sig constant regprocedure:='public.own_run_release_attest_c1_v1(text)'::regprocedure;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace AND prosrc LIKE '%'||old_limit||'%') THEN RETURN; END IF;
 before_state:=public.m281_chain_state();
 attest:=pg_get_functiondef(attest_sig);
 SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') INTO attest_old FROM pg_proc WHERE oid=attest_sig;
 FOR f IN SELECT p.oid, p.prosrc FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.prosrc LIKE '%'||old_limit||'%'
   AND p.oid<>attest_sig ORDER BY p.oid::regprocedure::text LOOP
  old_sha:=encode(sha256(convert_to(f.prosrc,'UTF8')),'hex');
  src:=pg_get_functiondef(f.oid);
  n:=(length(f.prosrc)-length(replace(f.prosrc,old_limit,'')))/length(old_limit);
  IF n<1 OR n>2 OR (length(src)-length(replace(src,old_limit,'')))/length(old_limit)<>n THEN RAISE EXCEPTION 'M281_LIMIT_DRIFT %',f.oid::regprocedure; END IF;
  EXECUTE replace(src,old_limit,new_limit);
  SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') INTO new_sha FROM pg_proc WHERE oid=f.oid;
  IF position(old_sha IN attest)>0 THEN attest:=replace(attest,old_sha,new_sha); pins:=pins+1; END IF;
  patched:=patched+1;
 END LOOP;
 IF patched<>11 OR pins<>6 THEN RAISE EXCEPTION 'M281_UNEXPECTED_SET % %',patched,pins; END IF;
 EXECUTE attest;
 SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') INTO attest_new FROM pg_proc WHERE oid=attest_sig;
 FOR f IN SELECT p.oid FROM pg_proc p WHERE p.oid IN ('public.own_run_quantity_family_v1()'::regprocedure,'public.own_run_official_family_v1()'::regprocedure) LOOP
  fam:=pg_get_functiondef(f.oid);
  IF (length(fam)-length(replace(fam,attest_old,'')))/64<>2 THEN RAISE EXCEPTION 'M281_FAMILY_DRIFT %',f.oid::regprocedure; END IF;
  EXECUTE replace(fam,attest_old,attest_new);
 END LOOP;
 after_state:=public.m281_chain_state();
 IF after_state IS DISTINCT FROM before_state THEN RAISE EXCEPTION 'M281_CHAIN_CHANGED % -> %',before_state,after_state; END IF;
 UPDATE public.school_certificate_storage_policy SET cluster_limit_bytes=10737418240 WHERE cluster_limit_bytes=1073741824;
END $budget$;
DROP FUNCTION IF EXISTS public.m281_chain_state();
