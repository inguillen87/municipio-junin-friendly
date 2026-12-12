-- 321 · Convenio del mes: lectura para la tarjeta de Liquidaciones.
-- El cálculo pone a cada persona en el convenio de su clasificación aprobada del período (si la tiene) y no en el del
-- padrón. La tarjeta agrupaba por el padrón: quien cambió de convenio en el mes trababa el cálculo de su convenio viejo
-- («un convenio por vez»). own_period_agreements_v1(p, período) devuelve, para los contratos con clasificación aprobada
-- de ese período en el municipio de la sesión, el código de convenio que usa el cálculo y su nombre en el padrón.
-- Sólo lee. Valida la sesión igual que el listado de liquidaciones (own_liquidation_context_v1). No devuelve nombres de
-- personas, legajos ni importes: sólo contrato y convenio. Concede EXECUTE sólo al rol de la aplicación.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m321$
BEGIN
 IF to_regprocedure('public.own_period_agreements_v1(jsonb,text)') IS NOT NULL THEN RAISE EXCEPTION 'M321_ALREADY_INSTALLED';END IF;
 IF to_regprocedure('public.own_liquidation_context_v1(jsonb,boolean,text)') IS NULL OR to_regprocedure('public.own_period_classification_current_v1(jsonb,uuid,text)') IS NULL
  OR to_regclass('public.own_period_classification_event') IS NULL THEN RAISE EXCEPTION 'M321_PREREQUISITE';END IF;
END $m321$;
CREATE FUNCTION public.own_period_agreements_v1(p jsonb, period_value text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET "TimeZone" TO 'UTC' AS $$
DECLARE ctx jsonb; out jsonb;
BEGIN
 ctx:=public.own_liquidation_context_v1(p);
 IF coalesce(period_value,'')!~'^(19|20)[0-9]{2}-(0[1-9]|1[0-2])$' THEN RAISE EXCEPTION 'OWN_PERIOD_AGREEMENTS_PERIOD_INVALID';END IF;
 WITH approved AS (SELECT DISTINCT e.contract_id FROM public.own_period_classification_event e
   WHERE e.tenant_id=(ctx->>'tenantId')::uuid AND e.source_binding_id=(ctx->>'sourceBindingId')::uuid AND e.period_month=(period_value||'-01')::date AND e.command='approve'),
  resolved AS (SELECT a.contract_id, public.own_period_classification_current_v1(ctx,a.contract_id,period_value)#>>'{definition,agreementCode}' AS code FROM approved a),
  names AS (SELECT DISTINCT ON (c.agreement_code) c.agreement_code AS code, c.source_payload#>>'{employment,agreementName}' AS name FROM public.employment_contract c
   WHERE c.tenant_id=(ctx->>'tenantId')::uuid AND c.source_system='MUNICONTROL' AND coalesce(c.source_payload#>>'{employment,agreementName}','')<>''
   GROUP BY c.agreement_code, c.source_payload#>>'{employment,agreementName}' ORDER BY c.agreement_code, count(*) DESC)
 SELECT coalesce(jsonb_agg(jsonb_build_object('contractId',r.contract_id,'agreementCode',r.code,'agreement',n.name) ORDER BY r.contract_id),'[]'::jsonb) INTO out
 FROM resolved r LEFT JOIN names n ON n.code=r.code WHERE r.code IS NOT NULL;
 IF jsonb_array_length(out)>5000 THEN RAISE EXCEPTION 'OWN_PERIOD_AGREEMENTS_LIMIT';END IF;
 RETURN jsonb_build_object('version','own-period-agreements.v1','period',period_value,'rows',out);
END $$;
REVOKE ALL ON FUNCTION public.own_period_agreements_v1(jsonb,text) FROM PUBLIC;
DO $g321$ BEGIN IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='municontrol_actions_runtime_app') THEN GRANT EXECUTE ON FUNCTION public.own_period_agreements_v1(jsonb,text) TO municontrol_actions_runtime_app;END IF; END $g321$;
