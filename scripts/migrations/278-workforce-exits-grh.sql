-- 278 · Inicio: las bajas de los últimos 24 meses figuraban en 0.
-- Los contratos que terminaron vienen de GRH y se guardaron sin tenant_id (son de la empresa 101, la misma de los
-- contratos de MuniControl), así que el conteo de workforce_analytics_v1 no los encontraba.
-- Ahora una baja es una persona cuyo contrato terminó en el mes (del municipio o de GRH de la misma empresa) y que hoy
-- no tiene ningún contrato vigente: un cambio de categoría o de convenio no cuenta como baja.
-- En producción da entre 2 y 11 por mes (71 en los últimos 12 meses). Solo cambia ese conteo; el resto de la función queda igual.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $patch$ DECLARE src text;
 e_old constant text:='   ''exits'',(SELECT count(*) FROM employment_contract c WHERE c.tenant_id=p_tenant AND c.end_date>=m AND c.end_date<m+interval ''1 month'')) ORDER BY m) INTO x'||chr(10)||'';
 e_new constant text:='   ''exits'',(SELECT count(DISTINCT c.person_id) FROM employment_contract c'||chr(10)||'     WHERE c.end_date>=m AND c.end_date<m+interval ''1 month'''||chr(10)||'      AND (c.tenant_id=p_tenant OR (c.tenant_id IS NULL AND c.source_system=''GRH'' AND c.legacy_company_id IN'||chr(10)||'       (SELECT DISTINCT t.legacy_company_id FROM employment_contract t WHERE t.tenant_id=p_tenant AND t.legacy_company_id IS NOT NULL)))'||chr(10)||'      AND NOT EXISTS (SELECT 1 FROM employment_contract a WHERE a.person_id=c.person_id AND a.tenant_id=p_tenant AND a.status=''active'''||chr(10)||'       AND (a.end_date IS NULL OR a.end_date>=today)))) ORDER BY m) INTO x'||chr(10)||'';
BEGIN
 src:=pg_get_functiondef('public.workforce_analytics_v1(text,uuid,integer,text,uuid,uuid)'::regprocedure);
 IF position('c.legacy_company_id IN' IN src)>0 THEN RETURN; END IF;
 IF (length(src)-length(replace(src,e_old,'')))/length(e_old)<>1 THEN RAISE EXCEPTION 'M278_WORKFORCE_DRIFT'; END IF;
 EXECUTE replace(src,e_old,e_new);
END $patch$;

DO $v$ BEGIN
 IF position('c.legacy_company_id IN' IN (SELECT prosrc FROM pg_proc WHERE oid='public.workforce_analytics_v1(text,uuid,integer,text,uuid,uuid)'::regprocedure))=0 THEN
  RAISE EXCEPTION 'M278_NOT_APPLIED';
 END IF;
END $v$;
