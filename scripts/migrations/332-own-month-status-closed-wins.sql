-- 332: una persona cerrada no figura como «calculada sin confirmar» aunque tenga un cálculo posterior que quedó sin
-- usar (el cierre manda), y sus importes son los de la versión que se cerró. Sigue siendo sólo lectura.
DO $$BEGIN
 IF to_regprocedure('public.own_month_status_v1(jsonb,text,text)') IS NULL THEN RAISE EXCEPTION 'M332_REQUIRES_327';END IF;
END$$;
CREATE OR REPLACE FUNCTION public.own_month_status_v1(p jsonb,period_value text,type_value text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE ctx jsonb;tenant uuid;binding uuid;me uuid;agreements jsonb;value jsonb;BEGIN
 IF period_value IS NULL OR period_value!~'^(19|20)[0-9]{2}-(0[1-9]|1[0-2])$' OR type_value IS NULL OR type_value NOT IN('monthly','first_fortnight','sac','vacation','supplementary','final','other') THEN RAISE EXCEPTION 'OWN_LIQ_INPUT_INVALID';END IF;
 ctx:=public.own_liquidation_context_v1(p,false);tenant:=(ctx->>'tenantId')::uuid;binding:=(ctx->>'sourceBindingId')::uuid;me:=(ctx->>'membershipId')::uuid;
 agreements:=coalesce(public.own_period_agreements_v1(p,period_value)->'rows','[]'::jsonb);
 WITH runs AS(SELECT c.id,c.actor_membership_id,c.created_at FROM public.own_payroll_run_capture c WHERE c.tenant_id=tenant AND c.source_binding_id=binding AND c.body->>'period'=period_value AND c.body->>'liquidationType'=type_value),
 members AS(SELECT ru.id run_id,ru.actor_membership_id am,ru.created_at at,e->>'contractId' cid,coalesce(e->>'net','0') net,coalesce(e->>'gross','0') gross,k.codes->>(e->>'contractId') code FROM runs ru JOIN public.own_payroll_run_result r ON r.capture_id=ru.id
  CROSS JOIN LATERAL(SELECT coalesce(jsonb_object_agg(i->>'contractId',i->>'agreementCode') FILTER(WHERE i->>'contractId' IS NOT NULL),'{}'::jsonb) codes FROM jsonb_array_elements(coalesce(r.input->'employees','[]'::jsonb)) i) k
  CROSS JOIN LATERAL jsonb_array_elements(coalesce(r.result->'employeeTotals','[]'::jsonb)) e),
 ev AS(SELECT DISTINCT ON(le.capture_id,ch->>'contractId') le.capture_id,ch->>'contractId' cid,ch->>'state' st FROM public.own_payroll_liquidation_event le CROSS JOIN LATERAL jsonb_array_elements(le.changes) ch
  WHERE le.tenant_id=tenant AND le.source_binding_id=binding AND le.capture_id IN(SELECT id FROM runs) ORDER BY le.capture_id,ch->>'contractId',(ch->>'version')::int DESC,le.recorded_at DESC),
 st AS(SELECT m.cid,m.am,m.code,m.at,m.net,m.gross,coalesce(ev.st,'calculated') st FROM members m LEFT JOIN ev ON ev.capture_id=m.run_id AND ev.cid=m.cid),
 closed AS(SELECT DISTINCT emp->>'contractId' cid FROM public.own_payroll_close_event ce CROSS JOIN LATERAL jsonb_array_elements(coalesce(ce.snapshot->'employees','[]'::jsonb)) emp
  WHERE ce.tenant_id=tenant AND ce.source_binding_id=binding AND ce.period=period_value AND ce.liquidation_type=type_value AND ce.command='close'
   AND NOT EXISTS(SELECT 1 FROM public.own_payroll_close_event ro WHERE ro.tenant_id=ce.tenant_id AND ro.source_binding_id=ce.source_binding_id AND ro.group_id=ce.group_id AND ro.command='reopen')),
 per AS(SELECT s.cid,max(s.code) run_code,(array_agg(s.net ORDER BY (s.st='confirmed') DESC,s.at DESC) FILTER(WHERE s.st IN('confirmed','calculated')))[1] net_c,(array_agg(s.net ORDER BY s.at DESC) FILTER(WHERE s.st IN('confirmed','calculated')))[1] net_l,(array_agg(s.gross ORDER BY (s.st='confirmed') DESC,s.at DESC) FILTER(WHERE s.st IN('confirmed','calculated')))[1] gross_c,(array_agg(s.gross ORDER BY s.at DESC) FILTER(WHERE s.st IN('confirmed','calculated')))[1] gross_l,bool_or(s.st='confirmed') conf,bool_or(s.st='calculated') calc,bool_or(s.st='calculated' AND s.am=me) mine,bool_or(s.st='confirmed' AND s.am=me) open_mine FROM st s GROUP BY s.cid),
 names AS(SELECT DISTINCT ON(c.agreement_code) c.agreement_code code,c.source_payload#>>'{employment,agreementName}' name FROM public.employment_contract c
  WHERE c.tenant_id=tenant AND c.source_system='MUNICONTROL' AND coalesce(c.source_payload#>>'{employment,agreementName}','')<>''
  GROUP BY c.agreement_code,c.source_payload#>>'{employment,agreementName}' ORDER BY c.agreement_code,count(*) DESC),
 coded AS(SELECT per.*,per.cid IN(SELECT cid FROM closed) is_closed,CASE WHEN per.conf AND per.cid IN(SELECT cid FROM closed) THEN per.net_c ELSE per.net_l END net,CASE WHEN per.conf AND per.cid IN(SELECT cid FROM closed) THEN per.gross_c ELSE per.gross_l END gross,coalesce(a.value->>'agreementCode',per.run_code) code,a.value->>'agreement' month_name
  FROM per LEFT JOIN LATERAL(SELECT x.value FROM jsonb_array_elements(agreements) x WHERE x.value->>'contractId'=per.cid LIMIT 1) a ON true WHERE per.conf OR per.calc),
 tagged AS(SELECT coded.*,coalesce(coded.month_name,n.name,CASE WHEN coded.code IS NULL THEN 'Sin convenio' ELSE 'Convenio '||coded.code END) agr FROM coded LEFT JOIN names n ON n.code=coded.code),
 counts AS(SELECT agr,code,count(*) people,count(*) FILTER(WHERE conf AND is_closed) closed_n,count(*) FILTER(WHERE conf AND NOT is_closed) open_n,count(*) FILTER(WHERE calc AND NOT (conf AND is_closed)) calc_n,count(*) FILTER(WHERE mine AND NOT (conf AND is_closed)) mine_n,count(*) FILTER(WHERE conf AND NOT is_closed AND open_mine) open_mine_n,sum(net::numeric) net_sum,sum(gross::numeric) gross_sum FROM tagged GROUP BY agr,code)
 SELECT jsonb_build_object('version','own-month-status.v1','period',period_value,'liquidationType',type_value,'runs',(SELECT count(*) FROM runs),
  'people',coalesce(sum(people),0),'closed',coalesce(sum(closed_n),0),'confirmedOpen',coalesce(sum(open_n),0),'calculatedPending',coalesce(sum(calc_n),0),'calculatedPendingMine',coalesce(sum(mine_n),0),'confirmedOpenMine',coalesce(sum(open_mine_n),0),'net',coalesce(sum(net_sum),0)::text,'gross',coalesce(sum(gross_sum),0)::text,
  'agreements',coalesce(jsonb_agg(jsonb_build_object('agreement',agr,'agreementCode',code,'people',people,'closed',closed_n,'confirmedOpen',open_n,'calculatedPending',calc_n,'net',coalesce(net_sum,0)::text,'gross',coalesce(gross_sum,0)::text) ORDER BY agr),'[]'::jsonb))
 INTO value FROM counts;
 RETURN value;END $$;
SELECT 'M332 estado del mes: el cierre manda: instalado' AS result;
