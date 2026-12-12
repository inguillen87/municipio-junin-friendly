-- 275 · «Personal y asistencia hoy»: totales en vivo del plantel y de los relojes para la intendencia y los funcionarios.
-- Se calcula en cada consulta desde los contratos vigentes, las personas y las marcas normalizadas: no hay corte fijo.
-- Sólo agregados. Ningún nombre, legajo, documento ni importe. Los grupos de menos de 10 personas se juntan en «Otros»;
-- si «Otros» también queda por debajo de 10, se informa sin número. Los totales por día u hora no tienen desglose nominal.
-- Sectores y dependencias se nombran con los catálogos efectivos de GRH (096). Sólo lectura.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $pre$ BEGIN
 IF to_regprocedure('public.attendance_gateway_assert_session_v1(text,uuid,integer,text,uuid,uuid)') IS NULL
  OR to_regprocedure('public.tenant_iam_effective_capabilities(uuid)') IS NULL
  OR to_regclass('public.employment_contract') IS NULL OR to_regclass('public.person_identity') IS NULL
  OR to_regclass('public.attendance_canonical_punch') IS NULL OR to_regclass('public.grh_effective_catalog_rows_v1') IS NULL THEN
  RAISE EXCEPTION 'M275_DEPENDENCY_MISSING';
 END IF;
END $pre$;

CREATE OR REPLACE FUNCTION public.workforce_analytics_group_v1(p jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=public,pg_temp AS $$
 -- p: [{label,value}] ordenado; junta en «Otros» lo menor a 10 y oculta un «Otros» chico.
 WITH g AS (SELECT x->>'label' label,(x->>'value')::int value FROM jsonb_array_elements(coalesce(p,'[]')) x),
 big AS (SELECT label,value FROM g WHERE value>=10),
 small AS (SELECT coalesce(sum(value),0)::int value FROM g WHERE value<10)
 SELECT coalesce((SELECT jsonb_agg(jsonb_build_object('label',label,'value',value) ORDER BY value DESC,label) FROM big),'[]'::jsonb)
  || CASE WHEN (SELECT value FROM small)>=10 THEN jsonb_build_array(jsonb_build_object('label','Otros','value',(SELECT value FROM small)))
          WHEN (SELECT value FROM small)>0 THEN jsonb_build_array(jsonb_build_object('label','Otros','value',null))
          ELSE '[]'::jsonb END
$$;

CREATE OR REPLACE FUNCTION public.workforce_analytics_active_v1(p_tenant uuid,p_today date)
RETURNS TABLE(contract_id uuid,agreement text,sector text,org text,sex text,birth date,start date)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT c.id,coalesce(nullif(c.agreement_code,''),'?')::text,c.sector_source_id::text,c.organization_unit_source_id::text,
  CASE WHEN upper(left(p.sex_code,1))='M' THEN 'M' WHEN upper(left(p.sex_code,1))='F' THEN 'F' ELSE '?' END,p.birth_date,c.start_date
 FROM employment_contract c LEFT JOIN person_identity p ON p.id=c.person_id
 WHERE c.tenant_id=p_tenant AND c.status='active' AND (c.end_date IS NULL OR c.end_date>=p_today)
$$;
CREATE OR REPLACE FUNCTION public.workforce_analytics_punch_v1(p_tenant uuid,p_today date,p_tz text)
RETURNS TABLE(contract_id uuid,local timestamp,site uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT p.employment_contract_id,p.occurred_at AT TIME ZONE p_tz,p.site_id FROM attendance_canonical_punch p
 WHERE p.tenant_id=p_tenant AND p.occurred_at>=(p_today-120)::timestamp AT TIME ZONE p_tz
$$;

CREATE OR REPLACE FUNCTION public.workforce_analytics_v1(
 p_email text,p_session uuid,p_version integer,p_release text,p_tenant uuid,p_membership uuid
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp SET "TimeZone" TO 'UTC' AS $$
DECLARE ctx jsonb; tz text:='America/Argentina/Mendoza'; today date; r jsonb:='{}'::jsonb; active int; x jsonb;
BEGIN
 ctx:=attendance_gateway_assert_session_v1(p_email,p_session,p_version,p_release,p_tenant,p_membership);
 IF NOT EXISTS(SELECT 1 FROM tenant_iam_effective_capabilities(p_membership)
  WHERE capability_key IN('payroll.calculation.read','payroll.novelty.read','payroll.analytics.read','management.analytics.read','workforce.summary.read')) THEN
  RAISE EXCEPTION 'WORKFORCE_ANALYTICS_CAPABILITY_REQUIRED';
 END IF;
 today:=(now() AT TIME ZONE tz)::date;

 SELECT count(*) INTO active FROM workforce_analytics_active_v1(p_tenant,today);

 r:=r||jsonb_build_object('version','workforce-analytics.v1','generatedAt',now(),'today',today,'active',active);
 -- Convenios (el nombre lo pone la pantalla, con el mismo mapa del análisis de sueldos).
 SELECT workforce_analytics_group_v1(jsonb_agg(jsonb_build_object('label',agreement,'value',n) ORDER BY n DESC)) INTO x
 FROM (SELECT agreement,count(*) n FROM workforce_analytics_active_v1(p_tenant,today) GROUP BY 1) a;
 r:=r||jsonb_build_object('byAgreement',x);
 SELECT workforce_analytics_group_v1(jsonb_agg(jsonb_build_object('label',label,'value',n) ORDER BY n DESC)) INTO x
 FROM (SELECT coalesce(initcap(lower(s.label)),'Sin sector') label,count(*) n FROM workforce_analytics_active_v1(p_tenant,today) a
  LEFT JOIN grh_effective_catalog_rows_v1 s ON s.catalog='sectors' AND (s.source_key::jsonb->>'sectorCode')=a.sector
  GROUP BY 1) q;
 r:=r||jsonb_build_object('bySector',x);
 SELECT workforce_analytics_group_v1(jsonb_agg(jsonb_build_object('label',label,'value',n) ORDER BY n DESC)) INTO x
 FROM (SELECT coalesce(initcap(lower(o.label)),'Sin dependencia') label,count(*) n FROM workforce_analytics_active_v1(p_tenant,today) a
  LEFT JOIN grh_effective_catalog_rows_v1 o ON o.catalog='organizations' AND (o.source_key::jsonb->>'organizationId')=a.org
  GROUP BY 1) q;
 r:=r||jsonb_build_object('byOrganization',x);
 SELECT workforce_analytics_group_v1(jsonb_agg(jsonb_build_object('label',label,'value',n))) INTO x
 FROM (SELECT CASE sex WHEN 'M' THEN 'Hombres' WHEN 'F' THEN 'Mujeres' ELSE 'Sin dato' END label,count(*) n FROM workforce_analytics_active_v1(p_tenant,today) GROUP BY 1) q;
 r:=r||jsonb_build_object('bySex',x);
 -- Edad y antigüedad en tramos fijos, en el orden del tramo (no por cantidad).
 SELECT jsonb_agg(jsonb_build_object('label',b.label,'value',CASE WHEN coalesce(q.n,0) BETWEEN 1 AND 9 THEN NULL ELSE coalesce(q.n,0) END) ORDER BY b.o) INTO x
 FROM (VALUES(1,'Menos de 30'),(2,'30 a 39'),(3,'40 a 49'),(4,'50 a 59'),(5,'60 o más'),(6,'Sin dato')) b(o,label)
 LEFT JOIN (SELECT CASE WHEN birth IS NULL THEN 'Sin dato' WHEN age(today,birth)<'30 years' THEN 'Menos de 30' WHEN age(today,birth)<'40 years' THEN '30 a 39'
   WHEN age(today,birth)<'50 years' THEN '40 a 49' WHEN age(today,birth)<'60 years' THEN '50 a 59' ELSE '60 o más' END label,count(*) n FROM workforce_analytics_active_v1(p_tenant,today) GROUP BY 1) q ON q.label=b.label
 WHERE b.label<>'Sin dato' OR coalesce(q.n,0)>0;
 r:=r||jsonb_build_object('byAge',x);
 SELECT jsonb_agg(jsonb_build_object('label',b.label,'value',CASE WHEN coalesce(q.n,0) BETWEEN 1 AND 9 THEN NULL ELSE coalesce(q.n,0) END) ORDER BY b.o) INTO x
 FROM (VALUES(1,'Menos de 2 años'),(2,'2 a 5'),(3,'5 a 10'),(4,'10 a 20'),(5,'20 o más'),(6,'Sin dato')) b(o,label)
 LEFT JOIN (SELECT CASE WHEN start IS NULL OR start>today THEN 'Sin dato' WHEN age(today,start)<'2 years' THEN 'Menos de 2 años' WHEN age(today,start)<'5 years' THEN '2 a 5'
   WHEN age(today,start)<'10 years' THEN '5 a 10' WHEN age(today,start)<'20 years' THEN '10 a 20' ELSE '20 o más' END label,count(*) n FROM workforce_analytics_active_v1(p_tenant,today) GROUP BY 1) q ON q.label=b.label
 WHERE b.label<>'Sin dato' OR coalesce(q.n,0)>0;
 r:=r||jsonb_build_object('bySeniority',x);

 -- Altas y bajas por mes, últimos 24 meses (totales; sin desglose).
 SELECT jsonb_agg(jsonb_build_object('period',to_char(m,'YYYY-MM'),
   'hires',(SELECT count(*) FROM employment_contract c WHERE c.tenant_id=p_tenant AND c.start_date>=m AND c.start_date<m+interval '1 month'),
   'exits',(SELECT count(*) FROM employment_contract c WHERE c.tenant_id=p_tenant AND c.end_date>=m AND c.end_date<m+interval '1 month')) ORDER BY m) INTO x
 FROM generate_series(date_trunc('month',today)-interval '23 months',date_trunc('month',today),interval '1 month') m;
 r:=r||jsonb_build_object('movements',x);

 -- Relojes: personas que ficharon y marcas por día (120 días), hora de la primera marca (60 días) y mapa día × hora (90 días).
 SELECT coalesce(jsonb_agg(jsonb_build_object('day',d,'marks',marks,'people',people,'sites',sites) ORDER BY d),'[]') INTO x
 FROM (SELECT local::date d,count(*) marks,count(DISTINCT contract_id) people,count(DISTINCT site) sites FROM workforce_analytics_punch_v1(p_tenant,today,tz) GROUP BY 1) q;
 r:=r||jsonb_build_object('daily',x);
 SELECT coalesce(jsonb_agg(jsonb_build_object('hour',h,'people',n) ORDER BY h),'[]') INTO x
 FROM (SELECT extract(hour FROM first_mark)::int h,count(*) n FROM (
   SELECT contract_id,local::date,min(local) first_mark FROM workforce_analytics_punch_v1(p_tenant,today,tz) WHERE contract_id IS NOT NULL AND local>=(today-60)::timestamp GROUP BY 1,2) f GROUP BY 1) q;
 r:=r||jsonb_build_object('entryHours',x);
 SELECT coalesce(jsonb_agg(jsonb_build_object('weekday',w,'hour',h,'marks',n)),'[]') INTO x
 FROM (SELECT extract(isodow FROM local)::int w,extract(hour FROM local)::int h,count(*) n FROM workforce_analytics_punch_v1(p_tenant,today,tz) WHERE local>=(today-90)::timestamp GROUP BY 1,2) q;
 r:=r||jsonb_build_object('weekHour',x);
 -- Cuántos activos de cada convenio ficharon al menos una vez en los últimos 30 días (cobertura de los relojes).
 SELECT workforce_analytics_group_v1(jsonb_agg(jsonb_build_object('label',agreement,'value',n) ORDER BY n DESC)) INTO x
 FROM (SELECT a.agreement,count(*) n FROM workforce_analytics_active_v1(p_tenant,today) a WHERE EXISTS(SELECT 1 FROM workforce_analytics_punch_v1(p_tenant,today,tz) p WHERE p.contract_id=a.contract_id AND p.local>=(today-30)::timestamp) GROUP BY 1) q;
 r:=r||jsonb_build_object('clockCoverage',x);
 RETURN r;
END $$;

REVOKE ALL ON FUNCTION public.workforce_analytics_group_v1(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.workforce_analytics_active_v1(uuid,date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.workforce_analytics_punch_v1(uuid,date,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.workforce_analytics_v1(text,uuid,integer,text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.workforce_analytics_v1(text,uuid,integer,text,uuid,uuid) TO municontrol_actions_runtime_app;

DO $v$ BEGIN
 IF to_regprocedure('public.workforce_analytics_v1(text,uuid,integer,text,uuid,uuid)') IS NULL THEN RAISE EXCEPTION 'M275_NOT_APPLIED';END IF;
END $v$;
