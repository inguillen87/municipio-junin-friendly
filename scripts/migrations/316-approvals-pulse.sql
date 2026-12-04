-- 316 · Pulso de «Para aprobar»: una lectura mínima que dice sólo si algo cambió en los circuitos de aprobación.
-- La campanita, «Para aprobar (N)» y el aviso de Novedades se actualizaban sólo con F5: releer los ~20 circuitos cada
-- pocos segundos sería caro (son lecturas grandes que compiten con las pantallas por la base). En cambio, una pestaña por
-- navegador pregunta cada 20 s este pulso y relee los circuitos recién cuando el pulso cambia.
-- approvals_pulse_v1(ctx) devuelve {version:'approvals-pulse.v1', token:<sha256 hex>}: la huella de cuántas filas tiene y
-- cuándo se registró la última de cada tabla de propuestas/eventos de los circuitos que la cuenta puede leer, sólo de su
-- municipio. No devuelve filas, nombres, legajos, montos ni cantidades: sólo la huella. No escribe, no bloquea filas de
-- los circuitos y no concede permisos nuevos (valida la sesión igual que el resto de las lecturas).
-- Cada circuito entra en la huella sólo si la cuenta tiene el permiso de lectura de ese circuito (el mismo que la bandeja):
--   payroll.parameter.read  → programa, maestro, parámetros, familia, encuadre, jornadas, cuentas, contabilidad,
--                             períodos parciales, antigüedad, condiciones salariales, cálculos y confirmaciones;
--   payroll.novelty.read    → novedades propias, lotes mensuales, novedades fijas y sus grupos, anulaciones y correcciones;
--   employee.record.approve → adopción de legajos, bajas y altas desde GRH, bajas y reingresos;
--   actions.read            → licencias enviadas (Centro de Acciones).
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m316$
DECLARE c text;BEGIN
 IF to_regprocedure('public.approvals_pulse_v1(jsonb)') IS NOT NULL THEN RAISE EXCEPTION 'M316_ALREADY_INSTALLED';END IF;
 IF to_regprocedure('public.action_center_assert_tenant_read_session_v2(text,uuid,integer,text,uuid,uuid)') IS NULL
  OR to_regprocedure('public.action_center_context_has_capability(jsonb,text)') IS NULL THEN RAISE EXCEPTION 'M316_PREREQUISITE';END IF;
 -- Cada tabla y columna que lee la huella existe (tabla.columna de tiempo; todas tienen tenant_id).
 FOREACH c IN ARRAY ARRAY['own_payroll_program_event.recorded_at','native_salary_event.recorded_at','payroll_parameter_proposal.updated_at',
  'own_family_payroll_facts_event.recorded_at','own_period_classification_event.recorded_at','own_agreement_working_time_event.recorded_at',
  'own_bank_account_event.recorded_at','own_payroll_accounting_event.recorded_at','own_participation_event.recorded_at','own_seniority_event.recorded_at',
  'own_working_time_event.recorded_at','own_salary_conditions_event.recorded_at','own_salary_conditions_native_event.recorded_at',
  'own_payroll_run_capture.created_at','own_payroll_liquidation_event.recorded_at',
  'own_payroll_novelty_event.recorded_at','payroll_novelty_batch.updated_at','payroll_novelty_event.occurred_at','payroll_fixed_novelty_event.occurred_at',
  'payroll_fixed_review_group.created_at','payroll_fixed_annul_group.created_at','payroll_fixed_correction_group.created_at',
  'payroll_monthly_annul_proposal.created_at','payroll_monthly_annul_review.created_at','payroll_monthly_correction_proposal.created_at','payroll_monthly_correction_review.created_at',
  'employment_adoption_proposal.created_at','employment_adoption_decision.created_at','native_employment_sync_batch.created_at','native_employment_sync_decision.decided_at',
  'native_employment_lifecycle_proposal.created_at','native_employment_lifecycle_review.reviewed_at','action_case.updated_at'] LOOP
  IF to_regclass('public.'||split_part(c,'.',1)) IS NULL
   OR NOT EXISTS(SELECT 1 FROM pg_attribute a WHERE a.attrelid=to_regclass('public.'||split_part(c,'.',1)) AND a.attname=split_part(c,'.',2) AND NOT a.attisdropped)
   OR NOT EXISTS(SELECT 1 FROM pg_attribute a WHERE a.attrelid=to_regclass('public.'||split_part(c,'.',1)) AND a.attname='tenant_id' AND NOT a.attisdropped)
  THEN RAISE EXCEPTION 'M316_PREREQUISITE %',c;END IF;
 END LOOP;
END $m316$;
-- STABLE: sólo lee. La validación de sesión es la misma de todas las lecturas (action_center_assert_tenant_read_session_v2).
-- Cada tabla se filtra por municipio (tenant_id, primera columna de sus índices) y se cuenta una vez: count + último registro.
CREATE FUNCTION public.approvals_pulse_v1(p jsonb) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET "TimeZone" TO 'UTC' AS $$
DECLARE ctx jsonb;t uuid;parts text[]:='{}';s text;
 param boolean;novelty boolean;record boolean;leave boolean;
BEGIN
 IF jsonb_typeof(p) IS DISTINCT FROM 'object' OR (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(p) k)
  IS DISTINCT FROM ARRAY['actorEmail','actorSessionId','actorSessionVersion','membershipId','releaseSha','tenantId']::text[]
  OR coalesce(p->>'actorSessionId','')!~'^[0-9a-f-]{36}$' OR coalesce(p->>'tenantId','')!~'^[0-9a-f-]{36}$' OR coalesce(p->>'membershipId','')!~'^[0-9a-f-]{36}$'
  OR jsonb_typeof(p->'actorSessionVersion') IS DISTINCT FROM 'number'
 THEN RAISE EXCEPTION 'APPROVALS_PULSE_SESSION_INVALID';END IF;
 ctx:=public.action_center_assert_tenant_read_session_v2(p->>'actorEmail',(p->>'actorSessionId')::uuid,(p->>'actorSessionVersion')::integer,
  p->>'releaseSha',(p->>'tenantId')::uuid,(p->>'membershipId')::uuid);
 t:=(ctx->>'tenantId')::uuid;
 param:=public.action_center_context_has_capability(ctx,'payroll.parameter.read');
 novelty:=public.action_center_context_has_capability(ctx,'payroll.novelty.read');
 record:=public.action_center_context_has_capability(ctx,'employee.record.approve');
 leave:=public.action_center_context_has_capability(ctx,'actions.read');
 IF NOT (param OR novelty OR record OR leave) THEN RAISE EXCEPTION 'APPROVALS_PULSE_FORBIDDEN';END IF;
 IF param THEN
  SELECT string_agg(x,',' ORDER BY x) INTO STRICT s FROM (
   SELECT 'program:'||count(*)||'@'||coalesce(max(recorded_at)::text,'-') x FROM public.own_payroll_program_event WHERE tenant_id=t
   UNION ALL SELECT 'salary:'||count(*)||'@'||coalesce(max(recorded_at)::text,'-') FROM public.native_salary_event WHERE tenant_id=t
   UNION ALL SELECT 'parameters:'||count(*)||'@'||coalesce(max(updated_at)::text,'-') FROM public.payroll_parameter_proposal WHERE tenant_id=t
   UNION ALL SELECT 'family:'||count(*)||'@'||coalesce(max(recorded_at)::text,'-') FROM public.own_family_payroll_facts_event WHERE tenant_id=t
   UNION ALL SELECT 'classification:'||count(*)||'@'||coalesce(max(recorded_at)::text,'-') FROM public.own_period_classification_event WHERE tenant_id=t
   UNION ALL SELECT 'agreement-time:'||count(*)||'@'||coalesce(max(recorded_at)::text,'-') FROM public.own_agreement_working_time_event WHERE tenant_id=t
   UNION ALL SELECT 'bank-accounts:'||count(*)||'@'||coalesce(max(recorded_at)::text,'-') FROM public.own_bank_account_event WHERE tenant_id=t
   UNION ALL SELECT 'accounting:'||count(*)||'@'||coalesce(max(recorded_at)::text,'-') FROM public.own_payroll_accounting_event WHERE tenant_id=t
   UNION ALL SELECT 'participation:'||count(*)||'@'||coalesce(max(recorded_at)::text,'-') FROM public.own_participation_event WHERE tenant_id=t
   UNION ALL SELECT 'seniority:'||count(*)||'@'||coalesce(max(recorded_at)::text,'-') FROM public.own_seniority_event WHERE tenant_id=t
   UNION ALL SELECT 'working-time:'||count(*)||'@'||coalesce(max(recorded_at)::text,'-') FROM public.own_working_time_event WHERE tenant_id=t
   UNION ALL SELECT 'conditions:'||count(*)||'@'||coalesce(max(recorded_at)::text,'-') FROM public.own_salary_conditions_event WHERE tenant_id=t
   UNION ALL SELECT 'conditions-native:'||count(*)||'@'||coalesce(max(recorded_at)::text,'-') FROM public.own_salary_conditions_native_event WHERE tenant_id=t
   UNION ALL SELECT 'run-capture:'||count(*)||'@'||coalesce(max(created_at)::text,'-') FROM public.own_payroll_run_capture WHERE tenant_id=t
   UNION ALL SELECT 'run-confirm:'||count(*)||'@'||coalesce(max(recorded_at)::text,'-') FROM public.own_payroll_liquidation_event WHERE tenant_id=t
  ) q;
  parts:=parts||('param='||s);
 END IF;
 IF novelty THEN
  SELECT string_agg(x,',' ORDER BY x) INTO STRICT s FROM (
   SELECT 'own-novelties:'||count(*)||'@'||coalesce(max(recorded_at)::text,'-') x FROM public.own_payroll_novelty_event WHERE tenant_id=t
   UNION ALL SELECT 'monthly-batches:'||count(*)||'@'||coalesce(max(updated_at)::text,'-') FROM public.payroll_novelty_batch WHERE tenant_id=t
   UNION ALL SELECT 'monthly-events:'||count(*)||'@'||coalesce(max(occurred_at)::text,'-') FROM public.payroll_novelty_event WHERE tenant_id=t
   UNION ALL SELECT 'fixed:'||count(*)||'@'||coalesce(max(occurred_at)::text,'-') FROM public.payroll_fixed_novelty_event WHERE tenant_id=t
   UNION ALL SELECT 'fixed-review:'||count(*)||'@'||coalesce(max(created_at)::text,'-') FROM public.payroll_fixed_review_group WHERE tenant_id=t
   UNION ALL SELECT 'fixed-annul:'||count(*)||'@'||coalesce(max(created_at)::text,'-') FROM public.payroll_fixed_annul_group WHERE tenant_id=t
   UNION ALL SELECT 'fixed-correction:'||count(*)||'@'||coalesce(max(created_at)::text,'-') FROM public.payroll_fixed_correction_group WHERE tenant_id=t
   UNION ALL SELECT 'annul:'||count(*)||'@'||coalesce(max(created_at)::text,'-') FROM public.payroll_monthly_annul_proposal WHERE tenant_id=t
   UNION ALL SELECT 'annul-review:'||count(*)||'@'||coalesce(max(created_at)::text,'-') FROM public.payroll_monthly_annul_review WHERE tenant_id=t
   UNION ALL SELECT 'correction:'||count(*)||'@'||coalesce(max(created_at)::text,'-') FROM public.payroll_monthly_correction_proposal WHERE tenant_id=t
   UNION ALL SELECT 'correction-review:'||count(*)||'@'||coalesce(max(created_at)::text,'-') FROM public.payroll_monthly_correction_review WHERE tenant_id=t
  ) q;
  parts:=parts||('novelty='||s);
 END IF;
 IF record THEN
  SELECT string_agg(x,',' ORDER BY x) INTO STRICT s FROM (
   SELECT 'adoption:'||count(*)||'@'||coalesce(max(created_at)::text,'-') x FROM public.employment_adoption_proposal WHERE tenant_id=t
   UNION ALL SELECT 'adoption-decision:'||count(*)||'@'||coalesce(max(created_at)::text,'-') FROM public.employment_adoption_decision WHERE tenant_id=t
   UNION ALL SELECT 'grh-sync:'||count(*)||'@'||coalesce(max(created_at)::text,'-') FROM public.native_employment_sync_batch WHERE tenant_id=t
   UNION ALL SELECT 'grh-sync-decision:'||count(*)||'@'||coalesce(max(decided_at)::text,'-') FROM public.native_employment_sync_decision WHERE tenant_id=t
   UNION ALL SELECT 'lifecycle:'||count(*)||'@'||coalesce(max(created_at)::text,'-') FROM public.native_employment_lifecycle_proposal WHERE tenant_id=t
   UNION ALL SELECT 'lifecycle-review:'||count(*)||'@'||coalesce(max(reviewed_at)::text,'-') FROM public.native_employment_lifecycle_review WHERE tenant_id=t
  ) q;
  parts:=parts||('record='||s);
 END IF;
 IF leave THEN
  -- Índice (tenant_id, source_binding_id, case_type, status, updated_at DESC) de la 006: sólo las licencias enviadas.
  SELECT 'leave:'||count(*)||'@'||coalesce(max(updated_at)::text,'-') INTO STRICT s FROM public.action_case
   WHERE tenant_id=t AND source_binding_id=(ctx->>'sourceBindingId')::uuid AND case_type='leave_request' AND status='submitted';
  parts:=parts||('leave='||s);
 END IF;
 RETURN jsonb_build_object('version','approvals-pulse.v1',
  'token',encode(sha256(convert_to('approvals-pulse.v1|'||t::text||'|'||array_to_string(parts,'|'),'UTF8')),'hex'));
END $$;
DO $grants$
BEGIN
 REVOKE ALL ON FUNCTION public.approvals_pulse_v1(jsonb) FROM PUBLIC;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='municontrol_actions_runtime_app') THEN GRANT EXECUTE ON FUNCTION public.approvals_pulse_v1(jsonb) TO municontrol_actions_runtime_app;END IF;
END $grants$;
