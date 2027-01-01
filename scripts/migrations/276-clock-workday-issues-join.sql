-- 276 · Relojes: el preparte de un mes de pm-03 tardaba 42 s (y cortaba a los 20 s).
-- En attendance_clock_workday_source_v2, cada marca del período buscaba sus observaciones recorriendo una por una
-- todas las filas de origen del punto (CTE materializado, sin índice): ~6.000 × 37.000 comparaciones por consulta.
-- Ahora las observaciones se agrupan una vez por equipo y huella (issues_by_row) y se cruzan con un JOIN.
-- Mismo resultado, mismo orden: en producción, octubre de pm-03 dio la misma huella con las dos formas
-- (5.890 filas; 27,3 s antes, 0,2 s después).
-- Además, la verificación de «otra asignación activa del mismo reloj» comparaba identity_hmac_sha256 convertido a texto,
-- lo que impedía usar attendance_identity_lookup_idx: ahora compara character(64) con character(64) (mismos valores).
-- Ninguna otra parte de la función cambia.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $patch$ DECLARE src text; n int;
 a_old constant text:='    SELECT unnest(sr.issue_codes) issue FROM source_rows sr WHERE sr.device_id=r.device_id AND sr.raw_hash=r.raw_hash'||chr(10);
 a_new constant text:='    SELECT unnest(coalesce(ib.issue_list,''{}''::text[])) issue'||chr(10);
 b_old constant text:='  FROM linked r CROSS JOIN access a'||chr(10)||' ), payloads AS MATERIALIZED (';
 b_new constant text:='  FROM linked r CROSS JOIN access a'||chr(10)||'  LEFT JOIN issues_by_row ib ON ib.issue_device=r.device_id AND ib.issue_hash=r.raw_hash'||chr(10)||' ), payloads AS MATERIALIZED (';
 d_old constant text:=' AND other.identity_hmac_sha256=r.identity_hmac'||chr(10);
 d_new constant text:=' AND other.identity_hmac_sha256=r.identity_hmac::character(64)'||chr(10);
 c_old constant text:=' ), projected AS MATERIALIZED ('||chr(10);
 c_new constant text:=' ), issues_by_row AS MATERIALIZED ('||chr(10)||
  '  SELECT sr.device_id issue_device,sr.raw_hash issue_hash,array_agg(DISTINCT i.issue ORDER BY i.issue) issue_list'||chr(10)||
  '  FROM source_rows sr CROSS JOIN LATERAL unnest(sr.issue_codes) i(issue) GROUP BY 1,2'||chr(10)||
  ' ), projected AS MATERIALIZED ('||chr(10);
BEGIN
 src:=pg_get_functiondef('public.attendance_clock_workday_source_v2(text,uuid,integer,text,uuid,uuid,text,date,date,uuid)'::regprocedure);
 IF position('issues_by_row' IN src)>0 THEN RETURN; END IF;
 FOREACH n IN ARRAY ARRAY[
  (length(src)-length(replace(src,a_old,'')))/length(a_old),
  (length(src)-length(replace(src,b_old,'')))/length(b_old),
  (length(src)-length(replace(src,c_old,'')))/length(c_old),
  (length(src)-length(replace(src,d_old,'')))/length(d_old)] LOOP
  IF n<>1 THEN RAISE EXCEPTION 'M276_WORKDAY_SOURCE_DRIFT'; END IF;
 END LOOP;
 src:=replace(replace(replace(replace(src,a_old,a_new),b_old,b_new),c_old,c_new),d_old,d_new);
 EXECUTE src;
END $patch$;

DO $v$ BEGIN
 IF position('issues_by_row' IN (SELECT prosrc FROM pg_proc WHERE oid='public.attendance_clock_workday_source_v2(text,uuid,integer,text,uuid,uuid,text,date,date,uuid)'::regprocedure))=0 THEN
  RAISE EXCEPTION 'M276_NOT_APPLIED';
 END IF;
END $v$;
