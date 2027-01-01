-- 327: estado del mes en una sola lectura liviana, para el bloque «Tu próximo paso» de Liquidaciones.
-- Antes, saber «qué falta» exigía leer los estados de cada corrida (4 s cada una, 40 corridas en un mes) y el detalle de
-- cierre por corrida (más de un minuto cada uno, porque arma la foto completa del mes). Esta función cuenta, por persona
-- y por convenio del mes, cuántas están calculadas sin confirmar, confirmadas sin cerrar y cerradas. Sólo cuenta: no
-- devuelve nombres, legajos, importes ni contratos. No escribe nada ni toma candados.
--   · Estado de una persona en una corrida: el último cambio registrado por las decisiones (confirm/annul/cancel); sin
--     decisión, «calculada».
--   · Cerrada: está en la foto de un cierre del período que no fue reabierto.
--   · Por convenio: la clasificación aprobada del mes (own_period_agreements_v1, la misma que usa el cálculo).
DO $$BEGIN
 IF to_regprocedure('public.own_liquidation_context_v1(jsonb,boolean,text)') IS NULL THEN RAISE EXCEPTION 'M327_REQUIRES_LIQUIDATION';END IF;
 IF to_regprocedure('public.own_period_agreements_v1(jsonb,text)') IS NULL THEN RAISE EXCEPTION 'M327_REQUIRES_321';END IF;
 IF to_regprocedure('public.own_month_status_v1(jsonb,text,text)') IS NOT NULL THEN RAISE EXCEPTION 'M327_ALREADY_INSTALLED';END IF;
END$$;
CREATE FUNCTION public.own_month_status_v1(p jsonb,period_value text,type_value text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE ctx jsonb;tenant uuid;binding uuid;me uuid;agreements jsonb;value jsonb;BEGIN
 IF period_value IS NULL OR period_value!~'^(19|20)[0-9]{2}-(0[1-9]|1[0-2])$' OR type_value IS NULL OR type_value NOT IN('monthly','first_fortnight','sac','vacation','supplementary','final','other') THEN RAISE EXCEPTION 'OWN_LIQ_INPUT_INVALID';END IF;
 ctx:=public.own_liquidation_context_v1(p,false);tenant:=(ctx->>'tenantId')::uuid;binding:=(ctx->>'sourceBindingId')::uuid;me:=(ctx->>'membershipId')::uuid;
 agreements:=coalesce(public.own_period_agreements_v1(p,period_value)->'rows','[]'::jsonb);
 WITH runs AS(SELECT c.id,c.actor_membership_id FROM public.own_payroll_run_capture c WHERE c.tenant_id=tenant AND c.source_binding_id=binding AND c.body->>'period'=period_value AND c.body->>'liquidationType'=type_value),
 members AS(SELECT ru.id run_id,ru.actor_membership_id am,e->>'contractId' cid FROM runs ru JOIN public.own_payroll_run_result r ON r.capture_id=ru.id CROSS JOIN LATERAL jsonb_array_elements(coalesce(r.result->'employeeTotals','[]'::jsonb)) e),
 ev AS(SELECT DISTINCT ON(le.capture_id,ch->>'contractId') le.capture_id,ch->>'contractId' cid,ch->>'state' st FROM public.own_payroll_liquidation_event le CROSS JOIN LATERAL jsonb_array_elements(le.changes) ch
  WHERE le.tenant_id=tenant AND le.source_binding_id=binding AND le.capture_id IN(SELECT id FROM runs) ORDER BY le.capture_id,ch->>'contractId',(ch->>'version')::int DESC,le.recorded_at DESC),
 st AS(SELECT m.cid,m.am,coalesce(ev.st,'calculated') st FROM members m LEFT JOIN ev ON ev.capture_id=m.run_id AND ev.cid=m.cid),
 closed AS(SELECT DISTINCT emp->>'contractId' cid FROM public.own_payroll_close_event ce CROSS JOIN LATERAL jsonb_array_elements(coalesce(ce.snapshot->'employees','[]'::jsonb)) emp
  WHERE ce.tenant_id=tenant AND ce.source_binding_id=binding AND ce.period=period_value AND ce.liquidation_type=type_value AND ce.command='close'
   AND NOT EXISTS(SELECT 1 FROM public.own_payroll_close_event ro WHERE ro.tenant_id=ce.tenant_id AND ro.source_binding_id=ce.source_binding_id AND ro.group_id=ce.group_id AND ro.command='reopen')),
 per AS(SELECT s.cid,bool_or(s.st='confirmed') conf,bool_or(s.st='calculated') calc,bool_or(s.st='calculated' AND s.am=me) mine FROM st s GROUP BY s.cid),
 tagged AS(SELECT per.*,per.cid IN(SELECT cid FROM closed) is_closed,coalesce(a.value->>'agreement',a.value->>'agreementCode','Sin convenio del mes') agr,a.value->>'agreementCode' code
  FROM per LEFT JOIN LATERAL(SELECT x.value FROM jsonb_array_elements(agreements) x WHERE x.value->>'contractId'=per.cid LIMIT 1) a ON true WHERE per.conf OR per.calc),
 counts AS(SELECT agr,code,count(*) people,count(*) FILTER(WHERE conf AND is_closed) closed_n,count(*) FILTER(WHERE conf AND NOT is_closed) open_n,count(*) FILTER(WHERE calc) calc_n,count(*) FILTER(WHERE mine) mine_n FROM tagged GROUP BY agr,code)
 SELECT jsonb_build_object('version','own-month-status.v1','period',period_value,'liquidationType',type_value,'runs',(SELECT count(*) FROM runs),
  'people',coalesce(sum(people),0),'closed',coalesce(sum(closed_n),0),'confirmedOpen',coalesce(sum(open_n),0),'calculatedPending',coalesce(sum(calc_n),0),'calculatedPendingMine',coalesce(sum(mine_n),0),
  'agreements',coalesce(jsonb_agg(jsonb_build_object('agreement',agr,'agreementCode',code,'people',people,'closed',closed_n,'confirmedOpen',open_n,'calculatedPending',calc_n) ORDER BY agr),'[]'::jsonb))
 INTO value FROM counts;
 RETURN value;END $$;
REVOKE ALL ON FUNCTION public.own_month_status_v1(jsonb,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.own_month_status_v1(jsonb,text,text) TO municontrol_actions_runtime_app;
SELECT 'M327 estado del mes: instalado' AS result;
