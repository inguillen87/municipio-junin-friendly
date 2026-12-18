-- 284 · Encuadre del período: lectura de las propuestas que esperan decisión, para «Aprobar todo».
-- Un cambio de convenio o categoría de un mes (por ejemplo, un legajo que pasa de convenio 1 a 2) sólo se veía
-- abriendo ese contrato y ese período en la pantalla de encuadre: nadie lo encontraba para aprobarlo.
-- Esta función lista las propuestas sin decisión del ámbito, con el mismo contexto que la consulta del encuadre
-- (own_period_classification_context_v1), más contrato, período y legajo para ubicarlas.
-- canReview usa la misma regla de revisión independiente que own_period_classification_summary_v1 (177).
-- No decide, no escribe y no concede permisos: aprobar sigue pasando por own_period_classification_command_v1
-- con la consulta completa del contrato y período.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $prerequisite$
BEGIN
 IF to_regprocedure('public.own_period_classification_context_v1(jsonb)') IS NULL
 THEN RAISE EXCEPTION 'PERIOD_CLASSIFICATION_PENDING_PREREQUISITE' USING ERRCODE='P0001';END IF;
END
$prerequisite$;
CREATE OR REPLACE FUNCTION public.own_period_classification_pending_v1(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE ctx jsonb; items jsonb;
BEGIN
 ctx:=public.own_period_classification_context_v1(p);
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',e.id,'contractId',e.contract_id,'period',to_char(e.period_month,'YYYY-MM'),
   'legajo',ec.legacy_legajo,'agreementCode',e.body#>>'{definition,agreementCode}','categoryCode',e.body#>>'{definition,categoryCode}',
   'reason',e.body->>'reason','authorLabel',e.actor_label,'createdAt',e.recorded_at,
   'canReview',coalesce(public.action_center_context_has_capability(ctx,'payroll.parameter.approve') AND coalesce((ctx->>'parameterActorVerified')::boolean,false) AND ctx->>'actorPersonId' IS NOT NULL AND e.actor_membership_id<>(ctx->>'membershipId')::uuid AND e.actor_person_id<>(ctx->>'actorPersonId')::uuid AND e.actor_email<>ctx->>'actorEmail',false)) ORDER BY e.recorded_at,e.id),'[]') INTO items
 FROM public.own_period_classification_event e JOIN public.employment_contract ec ON ec.id=e.contract_id
 WHERE e.tenant_id=(ctx->>'tenantId')::uuid AND e.source_binding_id=(ctx->>'sourceBindingId')::uuid AND e.command='propose'
  AND NOT EXISTS(SELECT 1 FROM public.own_period_classification_event d WHERE d.proposal_id=e.id);
 IF jsonb_array_length(items)>500 THEN RAISE EXCEPTION 'PERIOD_CLASSIFICATION_LIMIT';END IF;
 RETURN jsonb_build_object('version','own-period-classification-pending.v1','proposals',items);
END $$;
REVOKE ALL ON FUNCTION public.own_period_classification_pending_v1(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.own_period_classification_pending_v1(jsonb) TO municontrol_actions_runtime_app;
