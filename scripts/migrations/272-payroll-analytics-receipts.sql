-- 272 · «Análisis»: septiembre, octubre y noviembre, y agosto completo.
-- Los recibos de GRH importados (payroll_detail_dataset / payroll_detail_statement) traen en cada recibo sus líneas de
-- totales: 993 haberes sujetos, 994 no sujetos, 996 retenciones, 998 neto, 990 contribución patronal. Julio coincide
-- exacto con los hechos mensuales; agosto en los hechos estaba incompleto (549 M de neto contra 857 M en los recibos).
-- Orden de preferencia por mes, tipo y convenio: cierre de MuniControl > recibos de GRH > hechos mensuales de GRH.
-- Para un mes y tipo con recibos importados, los hechos de ese mes y tipo no se usan. Sólo lectura y sólo agregados.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $pre$ BEGIN
 IF to_regprocedure('public.attendance_gateway_assert_session_v1(text,uuid,integer,text,uuid,uuid)') IS NULL
  OR to_regprocedure('public.tenant_iam_effective_capabilities(uuid)') IS NULL
  OR to_regclass('public.payroll_monthly_fact') IS NULL OR to_regclass('public.own_payroll_close_event') IS NULL
  OR to_regclass('public.attendance_canonical_punch') IS NULL
  OR to_regclass('public.payroll_detail_dataset') IS NULL OR to_regclass('public.payroll_detail_statement') IS NULL
  OR to_regprocedure('public.payroll_analytics_v1(text,uuid,integer,text,uuid,uuid)') IS NULL THEN RAISE EXCEPTION 'M272_DEPENDENCY_MISSING';END IF;
END $pre$;

CREATE OR REPLACE FUNCTION public.payroll_analytics_v1(
 p_email text,p_session uuid,p_version integer,p_release text,p_tenant uuid,p_membership uuid
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp SET "TimeZone" TO 'UTC' AS $$
DECLARE ctx jsonb; since integer; payroll jsonb; attendance jsonb; clocks jsonb;
BEGIN
 ctx:=attendance_gateway_assert_session_v1(p_email,p_session,p_version,p_release,p_tenant,p_membership);
 IF NOT EXISTS(SELECT 1 FROM tenant_iam_effective_capabilities(p_membership)
  WHERE capability_key IN('payroll.calculation.read','payroll.novelty.read','payroll.analytics.read')) THEN
  RAISE EXCEPTION 'PAYROLL_ANALYTICS_CAPABILITY_REQUIRED';
 END IF;
 since:=(extract(year FROM now())::int-2)*100+extract(month FROM now())::int;
 WITH own AS (
  SELECT e.period,e.liquidation_type,x->>'agreementCode' agreement,x->>'contractId' c,
   (x->'totals'->>'gross')::numeric gross,(x->'totals'->>'deduction')::numeric deduction,(x->'totals'->>'net')::numeric net,
   coalesce((x->'totals'->>'employer_contribution')::numeric,0) employer
  FROM own_payroll_close_event e CROSS JOIN LATERAL jsonb_array_elements(e.snapshot->'employees') x
  WHERE e.tenant_id=p_tenant AND e.command='close'
   AND NOT EXISTS(SELECT 1 FROM own_payroll_close_event r WHERE r.tenant_id=e.tenant_id AND r.group_id=e.id AND r.command='reopen')
 ), own_months AS (
  SELECT DISTINCT period,CASE liquidation_type WHEN 'monthly' THEN 'M' WHEN 'sac' THEN 'S' WHEN 'vacation' THEN 'V' ELSE 'O' END kind,coalesce(agreement,'?') agreement FROM own
 ), dsets AS (
  SELECT DISTINCT ON (d.source_period,d.source_month,d.payroll_type) d.id,
   to_char(make_date(d.source_period,d.source_month,1),'YYYY-MM') period,d.payroll_type kind
  FROM payroll_detail_dataset d
  WHERE d.tenant_id=p_tenant AND d.source_month BETWEEN 1 AND 12 AND d.source_period*100+d.source_month>=since
  ORDER BY d.source_period,d.source_month,d.payroll_type,d.imported_at DESC
 ), receipts AS (
  SELECT ds.period,ds.kind,s.source_legajo,
   coalesce((SELECT mode() WITHIN GROUP (ORDER BY ln->>'agreement') FROM jsonb_array_elements(s.lines) ln WHERE ln->>'agreement' IS NOT NULL),'?') agreement,
   t.subj,t.nonsubj,t.wh,t.net,t.emp
  FROM dsets ds JOIN payroll_detail_statement s ON s.dataset_id=ds.id AND s.tenant_id=p_tenant
  CROSS JOIN LATERAL (SELECT
    coalesce(sum((ln->>'amount')::numeric) FILTER (WHERE ln->>'code'='993'),0) subj,
    coalesce(sum((ln->>'amount')::numeric) FILTER (WHERE ln->>'code'='994'),0) nonsubj,
    coalesce(sum((ln->>'amount')::numeric) FILTER (WHERE ln->>'code'='996'),0) wh,
    coalesce(sum((ln->>'amount')::numeric) FILTER (WHERE ln->>'code'='998'),0) net,
    coalesce(sum((ln->>'amount')::numeric) FILTER (WHERE ln->>'code'='990'),0) emp
   FROM jsonb_array_elements(s.lines) ln WHERE ln->>'code' IN ('990','993','994','996','998')) t
 ), facts AS (
  SELECT to_char(make_date(f.source_period,f.source_month,1),'YYYY-MM') period,f.payroll_type kind,coalesce(f.dominant_agreement_source_id,'?') agreement,
   count(DISTINCT f.employment_contract_id) people,sum(coalesce(f.total_subject_earnings,0)+coalesce(f.total_non_subject_earnings,0)) gross,
   sum(coalesce(f.employee_withholdings,0)) deduction,sum(coalesce(f.net,0)) net,sum(coalesce(f.employer_contributions,0)) employer,'GRH' origin
  FROM payroll_monthly_fact f
  WHERE f.source_period*100+f.source_month>=since AND f.source_month BETWEEN 1 AND 12
   AND NOT EXISTS(SELECT 1 FROM own_months o WHERE o.period=to_char(make_date(f.source_period,f.source_month,1),'YYYY-MM') AND o.kind=f.payroll_type AND o.agreement=coalesce(f.dominant_agreement_source_id,'?'))
   AND NOT EXISTS(SELECT 1 FROM dsets x WHERE x.period=to_char(make_date(f.source_period,f.source_month,1),'YYYY-MM') AND x.kind=f.payroll_type)
  GROUP BY 1,2,3
  UNION ALL
  SELECT r.period,r.kind,r.agreement,count(DISTINCT r.source_legajo),sum(r.subj+r.nonsubj),sum(r.wh),sum(r.net),sum(r.emp),'GRH'
  FROM receipts r WHERE NOT EXISTS(SELECT 1 FROM own_months o WHERE o.period=r.period AND o.kind=r.kind AND o.agreement=r.agreement)
  GROUP BY 1,2,3
  UNION ALL
  SELECT period,CASE liquidation_type WHEN 'monthly' THEN 'M' WHEN 'sac' THEN 'S' WHEN 'vacation' THEN 'V' ELSE 'O' END,coalesce(agreement,'?'),
   count(DISTINCT c),sum(gross),sum(deduction),sum(net),sum(employer),'MuniControl'
  FROM own GROUP BY 1,2,3
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('period',period,'kind',kind,'agreement',agreement,'people',people,
  'gross',round(gross,2)::text,'deduction',round(deduction,2)::text,'net',round(net,2)::text,'employer',round(employer,2)::text,'origin',origin)
  ORDER BY period,kind,agreement),'[]') INTO payroll FROM facts;
 SELECT coalesce(jsonb_agg(jsonb_build_object('period',m,'site',site,'marks',marks,'people',people) ORDER BY m,site),'[]') INTO attendance FROM (
  SELECT to_char(date_trunc('month',p.occurred_at AT TIME ZONE 'America/Argentina/Buenos_Aires'),'YYYY-MM') m,coalesce(s.label,'Sin lugar') site,
   count(*) marks,count(DISTINCT p.employment_contract_id) people
  FROM attendance_canonical_punch p LEFT JOIN attendance_marking_site s ON s.id=p.site_id
  WHERE p.tenant_id=p_tenant AND p.occurred_at>=now()-interval '12 months' GROUP BY 1,2) a;
 SELECT coalesce(jsonb_agg(jsonb_build_object('site',s.label,'lastMark',(SELECT max(p.occurred_at) FROM attendance_canonical_punch p WHERE p.site_id=s.id)) ORDER BY s.label),'[]')
  INTO clocks FROM attendance_marking_site s WHERE s.tenant_id=p_tenant;
 RETURN jsonb_build_object('version','payroll-analytics.v1','generatedAt',now(),'payroll',payroll,'attendance',attendance,'clocks',clocks);
END $$;
REVOKE ALL ON FUNCTION public.payroll_analytics_v1(text,uuid,integer,text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.payroll_analytics_v1(text,uuid,integer,text,uuid,uuid) TO municontrol_actions_runtime_app;
DO $v$ BEGIN IF position('payroll_detail_statement' IN (SELECT prosrc FROM pg_proc WHERE proname='payroll_analytics_v1'))=0 THEN RAISE EXCEPTION 'M272_NOT_APPLIED';END IF;END $v$;
