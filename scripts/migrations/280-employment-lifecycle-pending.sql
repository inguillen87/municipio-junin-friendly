-- 280 · Bajas y reingresos: lectura de los movimientos que esperan decisión, para la bandeja y la campanita.
-- Hasta ahora una baja propuesta sólo se veía abriendo el legajo de esa persona: en producción hay bajas propuestas
-- el 6/11 que nadie revisó porque no aparecían en ningún lado.
-- Esta función lista los movimientos sin revisión del ámbito, con el mismo contexto que el legajo (adopted_context_v2), el mismo resumen y la misma regla de revisión
-- independiente que native_employment_lifecycle_summary_v1, más el contrato, el nombre y el legajo para ubicarlos.
-- No decide, no escribe y no concede permisos nuevos: aprobar o rechazar se sigue haciendo desde el legajo.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $prerequisite$
BEGIN
 IF to_regprocedure('public.native_employment_lifecycle_adopted_context_v2(jsonb,text)') IS NULL
 OR to_regprocedure('public.native_employment_lifecycle_summary_v1(jsonb,native_employment_lifecycle_proposal)') IS NULL
 THEN RAISE EXCEPTION 'EMPLOYMENT_LIFECYCLE_PENDING_PREREQUISITE' USING ERRCODE='P0001';END IF;
END
$prerequisite$;
CREATE OR REPLACE FUNCTION public.native_employment_lifecycle_pending_v1(ctx jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE c jsonb; items jsonb;
BEGIN
 c:=public.native_employment_lifecycle_adopted_context_v2(ctx);
 SELECT coalesce(jsonb_agg(public.native_employment_lifecycle_summary_v1(c,p)||jsonb_build_object('contractId',p.contract_id,
   'employeeName',p.subject->'employeeName','legajo',p.subject->'legajo') ORDER BY p.created_at,p.id),'[]') INTO items
 FROM public.native_employment_lifecycle_proposal p
 WHERE p.tenant_id=(c->>'tenantId')::uuid AND p.source_binding_id=(c->>'sourceBindingId')::uuid
  AND NOT EXISTS(SELECT 1 FROM public.native_employment_lifecycle_review r WHERE r.proposal_id=p.id);
 IF jsonb_array_length(items)>500 THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_LIFECYCLE_LIMIT';END IF;
 RETURN jsonb_build_object('version','native-employment-lifecycle-pending.v1','proposals',items);
END $$;
REVOKE ALL ON FUNCTION public.native_employment_lifecycle_pending_v1(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.native_employment_lifecycle_pending_v1(jsonb) TO municontrol_actions_runtime_app;
