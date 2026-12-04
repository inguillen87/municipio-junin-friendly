-- 270 · Mayor dedicación (concepto 44) y Full Time (concepto 95): propuesta mensual desde las marcas de los relojes.
-- Sólo lectura. Para el mes que se liquida, toma las marcas del MES ANTERIOR (se pagan con un mes de atraso) y, por
-- contrato y día, el tiempo entre la primera y la última marca de los días con al menos dos marcas. Las horas por encima
-- de 6 por día son las horas de dedicación. La escala es la del Acta Paritaria 20 que ya usa MuniControl: 6 horas = 5 %,
-- al paso más cercano, tope 100 %. Con 40 horas o más en el mes se propone Full Time (95).
-- Regla deducida el 30/11/2026 de las marcas de marzo a noviembre contra lo que pagó GRH: sin 44/95 la mediana es 1 h por
-- encima de 6 al mes; con 44, 27 h; con 95, 74 h. Es una PROPUESTA: Hugo la acepta, la cambia o la rechaza, y lo que él
-- decide pasa a Noelia como novedad para su aprobación. Esta función no escribe nada ni toca la liquidación.
-- Devuelve también lo aprobado el mes anterior para los conceptos 44 y 95 (novedades propias aprobadas), para comparar.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $pre$ BEGIN
 IF to_regprocedure('public.attendance_gateway_assert_session_v1(text,uuid,integer,text,uuid,uuid)') IS NULL
  OR to_regprocedure('public.attendance_gateway_assert_actor_v1(jsonb,text)') IS NULL
  OR to_regprocedure('public.tenant_iam_effective_capabilities(uuid)') IS NULL
  OR to_regclass('public.attendance_canonical_punch') IS NULL OR to_regclass('public.own_payroll_novelty_event') IS NULL THEN
  RAISE EXCEPTION 'M270_DEPENDENCY_MISSING';
 END IF;
END $pre$;

CREATE OR REPLACE FUNCTION public.attendance_dedication_history_v1(
 p_email text,p_session uuid,p_version integer,p_release text,p_tenant uuid,p_membership uuid,p_period text
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp SET "TimeZone" TO 'UTC' AS $$
DECLARE ctx jsonb; month_start date; basis_start date; basis_end date; people jsonb;
BEGIN
 ctx:=attendance_gateway_assert_session_v1(p_email,p_session,p_version,p_release,p_tenant,p_membership);
 ctx:=attendance_gateway_assert_actor_v1(ctx,'attendance.read');
 IF NOT EXISTS(SELECT 1 FROM tenant_iam_effective_capabilities(p_membership) WHERE capability_key='workforce.employee.read') THEN
  RAISE EXCEPTION 'ATTENDANCE_CAPABILITY_REQUIRED';
 END IF;
 IF p_period IS NULL OR p_period!~'^20[0-9]{2}-(0[1-9]|1[0-2])$' THEN RAISE EXCEPTION 'ATTENDANCE_DEDICATION_QUERY_INVALID';END IF;
 month_start:=(p_period||'-01')::date; basis_start:=(month_start-interval '1 month')::date; basis_end:=month_start;
 WITH marks AS (
  SELECT p.employment_contract_id c,(p.occurred_at AT TIME ZONE coalesce(s.timezone,'America/Argentina/Buenos_Aires')) t
  FROM attendance_canonical_punch p LEFT JOIN attendance_marking_site s ON s.id=p.site_id
  WHERE p.tenant_id=p_tenant AND p.employment_contract_id IS NOT NULL
   AND p.occurred_at>=(basis_start::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires') - interval '1 day'
   AND p.occurred_at<(basis_end::timestamp AT TIME ZONE 'America/Argentina/Buenos_Aires') + interval '1 day'
 ), days AS (
  SELECT c,t::date d,count(*) n,min(t) a,max(t) b FROM marks WHERE t::date>=basis_start AND t::date<basis_end GROUP BY 1,2
 ), worked AS (
  SELECT c,count(*) days,count(*) FILTER (WHERE n>=2) complete_days,
   sum(CASE WHEN n>=2 THEN extract(epoch FROM b-a) ELSE 0 END)::bigint span_seconds,
   sum(CASE WHEN n>=2 THEN greatest(extract(epoch FROM b-a)-6*3600,0) ELSE 0 END)::bigint above_seconds
  FROM days GROUP BY 1
 ), previous AS (
  SELECT (r->'values'->>'contractId')::uuid c,max(r->'values'->>'conceptSourceId') FILTER (WHERE r->'values'->>'conceptSourceId'='95') full_time,
   max((r->'values'->>'quantityDecimal')::numeric) FILTER (WHERE r->'values'->>'conceptSourceId'='44') percent
  FROM own_payroll_novelty_event e CROSS JOIN LATERAL jsonb_array_elements(e.snapshot->'rows') r
  WHERE e.tenant_id=p_tenant AND e.status='approved' AND e.period_month=basis_start AND e.payroll_type='monthly'
   AND r->'values'->>'conceptSourceId' IN('44','95') AND r->'values'->>'contractId'~'^[0-9a-f-]{36}$'
   AND coalesce(r->'values'->>'quantityDecimal','')~'^[0-9]+(\.[0-9]+)?$'
  GROUP BY 1
 ), subjects AS (
  SELECT c FROM worked UNION SELECT c FROM previous
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object(
   'contractId',ec.id,'legajo',ec.legacy_legajo,'agreementCode',ec.agreement_code,
   'days',coalesce(w.days,0),'completeDays',coalesce(w.complete_days,0),
   'spanSeconds',coalesce(w.span_seconds,0),'aboveSeconds',coalesce(w.above_seconds,0),
   'previous',CASE WHEN pv.c IS NULL THEN NULL WHEN pv.full_time IS NOT NULL THEN jsonb_build_object('concept','95','percent',100)
     ELSE jsonb_build_object('concept','44','percent',pv.percent) END
  ) ORDER BY ec.legacy_legajo),'[]') INTO people
 FROM subjects s JOIN employment_contract ec ON ec.id=s.c AND ec.tenant_id=p_tenant
 LEFT JOIN worked w ON w.c=s.c LEFT JOIN previous pv ON pv.c=s.c;
 RETURN jsonb_build_object('version','attendance-dedication.v1','period',p_period,'basisMonth',to_char(basis_start,'YYYY-MM'),
  'rule',jsonb_build_object('baseHoursPerDay',6,'hoursPerStep',6,'percentPerStep',5,'maxPercent',100,'fullTimeFromHours',40,'lagMonths',1),
  'people',people,'payrollCalculated',false,'payrollPosted',false);
END $$;
REVOKE ALL ON FUNCTION public.attendance_dedication_history_v1(text,uuid,integer,text,uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.attendance_dedication_history_v1(text,uuid,integer,text,uuid,uuid,text) TO municontrol_actions_runtime_app;
DO $v$ BEGIN RAISE NOTICE 'M270 mayor dedicación: % funciones',(SELECT count(*) FROM pg_proc WHERE proname='attendance_dedication_history_v1');END $v$;
