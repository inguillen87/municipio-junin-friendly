-- 274 · Mayor dedicación: «lo que pagó GRH» toma el último recibo mensual importado (hasta 3 meses antes del mes base).
-- Para diciembre el mes base es noviembre, y la mensual de noviembre de GRH todavía no está importada: con 273 la columna
-- quedaba vacía. Ahora usa octubre y la pantalla dice de qué mes es (grhMonth). Sólo lectura; no toca tablas ni sueldos.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $pre$ BEGIN
 IF to_regprocedure('public.attendance_dedication_state_v1(text,uuid,integer,text,uuid,uuid,text)') IS NULL THEN RAISE EXCEPTION 'M274_DEPENDENCY_MISSING';END IF;
END $pre$;

CREATE OR REPLACE FUNCTION public.attendance_dedication_state_v1(
 p_email text,p_session uuid,p_version integer,p_release text,p_tenant uuid,p_membership uuid,p_period text
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp SET "TimeZone" TO 'UTC' AS $$
DECLARE ctx jsonb; basis date; batches jsonb; fixed jsonb; grh jsonb; grh_month text;
BEGIN
 ctx:=attendance_gateway_assert_session_v1(p_email,p_session,p_version,p_release,p_tenant,p_membership);
 IF NOT attendance_dedication_has_v1(p_membership,ARRAY['attendance.review','payroll.novelty.prepare']) THEN
  RAISE EXCEPTION 'ATTENDANCE_CAPABILITY_REQUIRED';
 END IF;
 IF p_period IS NULL OR p_period!~'^20[0-9]{2}-(0[1-9]|1[0-2])$' THEN RAISE EXCEPTION 'ATTENDANCE_DEDICATION_QUERY_INVALID';END IF;
 basis:=((p_period||'-01')::date-interval '1 month')::date;
 SELECT coalesce(jsonb_agg(jsonb_build_object('batchId',b.id,'period',b.period,'people',b.people,'changes',b.changes,
   'state',attendance_dedication_batch_state_v1(b.id),'createdAt',b.created_at,'createdBy',b.actor_email,
   'events',(SELECT jsonb_agg(jsonb_build_object('state',e.state,'at',e.occurred_at,'by',e.actor_email,'note',e.note) ORDER BY e.occurred_at,e.id)
     FROM attendance_dedication_batch_event e WHERE e.batch_id=b.id),
   'rows',(SELECT jsonb_agg(jsonb_build_object('contractId',d.contract_id,'legajo',ec.legacy_legajo,'agreementCode',ec.agreement_code,
     'decision',d.decision,'concept',d.concept,'percent',d.percent,'fixed',d.fixed,'note',d.note) ORDER BY ec.legacy_legajo)
     FROM attendance_dedication_decision d JOIN employment_contract ec ON ec.id=d.contract_id WHERE d.batch_id=b.id)
  ) ORDER BY b.created_at DESC),'[]') INTO batches
 FROM attendance_dedication_batch b WHERE b.tenant_id=p_tenant AND b.period=p_period;
 -- Fijas: la última decisión de cada contrato en meses anteriores, de envíos no retirados ni devueltos, si quedó fija.
 SELECT coalesce(jsonb_agg(jsonb_build_object('contractId',x.contract_id,'legajo',x.legacy_legajo,'agreementCode',x.agreement_code,'concept',x.concept,'percent',x.percent,'since',x.period)),'[]') INTO fixed
 FROM (SELECT DISTINCT ON (d.contract_id) d.contract_id,ec.legacy_legajo,ec.agreement_code,d.concept,d.percent,d.fixed,b.period
   FROM attendance_dedication_decision d JOIN attendance_dedication_batch b ON b.id=d.batch_id JOIN employment_contract ec ON ec.id=d.contract_id
   WHERE b.tenant_id=p_tenant AND b.period<p_period AND attendance_dedication_batch_state_v1(b.id) IN ('submitted','taken')
   ORDER BY d.contract_id,b.period DESC,b.created_at DESC) x WHERE x.fixed;
 -- Lo que pagó GRH en el recibo mensual del mes base (el último importado de ese mes).
 SELECT coalesce(jsonb_agg(jsonb_build_object('contractId',ec.id,'legajo',ec.legacy_legajo,'agreementCode',ec.agreement_code,'concept',g.concept,'percent',g.percent)),'[]') INTO grh
 FROM (SELECT s.source_legajo,CASE WHEN bool_or(ln->>'code'='95') THEN '95' ELSE '44' END concept,
    CASE WHEN bool_or(ln->>'code'='95') THEN 100 ELSE max((ln->>'quantity')::numeric) FILTER (WHERE ln->>'code'='44') END percent
   FROM (SELECT d.id FROM payroll_detail_dataset d
     WHERE d.tenant_id=p_tenant AND d.payroll_type='M' AND d.source_month BETWEEN 1 AND 12
      AND make_date(d.source_period,d.source_month,1) BETWEEN (basis-interval '3 months')::date AND basis
     ORDER BY d.source_period DESC,d.source_month DESC,d.imported_at DESC LIMIT 1) ds
   JOIN payroll_detail_statement s ON s.dataset_id=ds.id CROSS JOIN LATERAL jsonb_array_elements(s.lines) ln
   WHERE ln->>'code' IN ('44','95') AND coalesce(ln->>'quantity','0')~'^[0-9]+(\.[0-9]+)?$'
   GROUP BY 1) g
 JOIN employment_contract ec ON ec.tenant_id=p_tenant AND ec.legacy_legajo=g.source_legajo
 WHERE g.percent>0;
 SELECT to_char(make_date(d.source_period,d.source_month,1),'YYYY-MM') INTO grh_month FROM payroll_detail_dataset d
  WHERE d.tenant_id=p_tenant AND d.payroll_type='M' AND d.source_month BETWEEN 1 AND 12
   AND make_date(d.source_period,d.source_month,1) BETWEEN (basis-interval '3 months')::date AND basis
  ORDER BY d.source_period DESC,d.source_month DESC,d.imported_at DESC LIMIT 1;
 RETURN jsonb_build_object('version','attendance-dedication-state.v1','period',p_period,'basisMonth',to_char(basis,'YYYY-MM'),
  'batches',batches,'fixed',fixed,'grhPrevious',grh,'grhMonth',grh_month,
  'canDecide',attendance_dedication_has_v1(p_membership,ARRAY['attendance.review']),
  'canTake',attendance_dedication_has_v1(p_membership,ARRAY['payroll.novelty.prepare']));
END $$;

DO $v$ BEGIN
 IF position('grh_month' IN (SELECT prosrc FROM pg_proc WHERE proname='attendance_dedication_state_v1'))=0 THEN RAISE EXCEPTION 'M274_NOT_APPLIED';END IF;
END $v$;
