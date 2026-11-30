-- 279 · Programa de cálculo: lectura liviana de lo que espera decisión, para la bandeja y la campanita.
-- La lectura «pending» usaba own_program_bootstrap_v1 completo: el catálogo salarial (~0,4 MB), el programa vigente
-- (~1,2 MB) y las 11 propuestas con todas sus reglas (~16 MB), que el servidor validaba entero para quedarse con
-- versiones y propuestas pendientes: unos 7 s en cada pantalla de Liquidaciones.
-- Esta función devuelve exactamente ese resumen (las mismas funciones, el mismo bloqueo, el mismo orden y los mismos
-- campos que ownProgramPendingSummary), sin las reglas. No decide, no escribe y no concede permisos nuevos.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $prerequisite$
BEGIN
 IF to_regprocedure('public.own_program_bootstrap_v1(jsonb)') IS NULL
 OR to_regprocedure('public.own_program_proposal_v1(jsonb,own_payroll_program_event)') IS NULL
 OR to_regprocedure('public.own_program_current_v1(jsonb)') IS NULL
 OR to_regprocedure('public.native_salary_catalog_v1(jsonb)') IS NULL
 THEN RAISE EXCEPTION 'OWN_PROGRAM_PENDING_PREREQUISITE' USING ERRCODE='P0001';END IF;
END
$prerequisite$;
CREATE OR REPLACE FUNCTION public.own_program_pending_v1(p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET "TimeZone" TO 'UTC' AS $$
DECLARE ctx jsonb;catalog jsonb;program jsonb;proposals jsonb;
 keep constant text[]:=ARRAY['id','status','reason','decision','canReview','createdAt','authorLabel','baseVersion','requestSha256','salaryVersion'];
BEGIN
 ctx:=public.native_salary_administrative_context_v1(p);PERFORM public.own_program_lock_v1(ctx);
 catalog:=public.native_salary_catalog_v1(ctx);program:=public.own_program_current_v1(ctx);
 SELECT coalesce(jsonb_agg((SELECT coalesce(jsonb_object_agg(k.key,k.value),'{}'::jsonb) FROM jsonb_each(x.v) k WHERE k.key=ANY(keep)) ORDER BY x.recorded_at,x.id),'[]')
 INTO proposals
 FROM (SELECT public.own_program_proposal_v1(ctx,e) v,e.recorded_at,e.id FROM public.own_payroll_program_event e
       WHERE e.tenant_id=(ctx->>'tenantId')::uuid AND e.source_binding_id=(ctx->>'sourceBindingId')::uuid AND e.command='propose') x
 WHERE x.v->>'status'='pending';
 IF jsonb_array_length(proposals)>1000 THEN RAISE EXCEPTION 'OWN_PROGRAM_LIMIT';END IF;
 RETURN jsonb_build_object('version','own-program-pending.v1','scopeVersion',public.native_salary_scope_v1(ctx),
  'permissions',jsonb_build_object(
   'canPropose',ctx->>'actorPersonId' IS NOT NULL AND coalesce((ctx->>'parameterActorVerified')::boolean,false) AND public.action_center_context_has_capability(ctx,'payroll.parameter.prepare'),
   'canReview',ctx->>'actorPersonId' IS NOT NULL AND coalesce((ctx->>'parameterActorVerified')::boolean,false) AND public.action_center_context_has_capability(ctx,'payroll.parameter.approve')),
  'program',jsonb_build_object('version',program->'version','revision',program->'revision'),
  'salaryCatalog',jsonb_build_object('version',catalog->'version','revision',catalog->'revision'),
  'proposals',proposals);
END $$;
REVOKE ALL ON FUNCTION public.own_program_pending_v1(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.own_program_pending_v1(jsonb) TO municontrol_actions_runtime_app;
