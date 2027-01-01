-- 315 · Fuentes propias con corte explícito: Estructura, Ausentismo, Licencias y estados del padrón sin GRH en vivo.
-- Lecturas agregadas (cantidades, sin datos de personas) sobre datos PROPIOS de MuniControl, y para los meses
-- ANTERIORES al corte, sobre el archivo histórico de GRH aprobado (314). Cada bloque declara su procedencia:
--   source='municontrol' → «Fuente: MuniControl»; source='grh_archive' → «Fuente: GRH (histórico)». Nunca se suman.
-- El corte es un evento explícito (fecha = primer día de un mes), append-only, con actor y motivo; vale el último.
-- Sin corte declarado no se usa el archivo: todo lo que se muestra es MuniControl y se dice que falta el corte.
-- Lo que no existe en datos propios vuelve como «missing» (la pantalla dice «Sin datos propios todavía: cargá…»),
-- nunca como cero. No toca vistas grh_effective_*, lotes de GRH, liquidaciones, recibos ni el archivo (sólo lee).
-- Sin BEGIN/COMMIT: el instalador de producción la envuelve en una transacción.
DO $m315$ BEGIN
 IF to_regclass('public.own_source_cutover_event') IS NOT NULL THEN RAISE EXCEPTION 'M315_ALREADY_INSTALLED';END IF;
 IF EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname LIKE 'own_source_%') THEN RAISE EXCEPTION 'M315_OBJECT_CONFLICT';END IF;
 IF to_regclass('public.grh_archive_import') IS NULL OR to_regclass('public.native_leave_event') IS NULL OR to_regclass('public.own_payroll_close_event') IS NULL
  OR to_regclass('public.annual_position_budget_event') IS NULL OR to_regclass('public.own_position_assignment_event') IS NULL
  OR to_regclass('public.native_employment_catalog_review') IS NULL OR to_regclass('public.attendance_time_exception_event') IS NULL
  OR to_regclass('public.attendance_area_effectivity_review') IS NULL OR to_regclass('public.native_employee_registration') IS NULL
  OR to_regprocedure('public.native_employment_change_context_v1(jsonb,text)') IS NULL OR to_regprocedure('public.action_center_context_has_capability(jsonb,text)') IS NULL
  OR to_regprocedure('public.native_employment_lifecycle_subject_v1(jsonb,uuid)') IS NULL OR to_regprocedure('public.native_employment_lifecycle_state_v1(jsonb,uuid,jsonb)') IS NULL
  OR to_regprocedure('public.annual_budget_current_v1(jsonb,integer)') IS NULL OR to_regprocedure('public.grh_archive_provenance_v1(public.grh_archive_import)') IS NULL
 THEN RAISE EXCEPTION 'M315_PREREQUISITE';END IF;
END $m315$;
-- Corte: desde cutover_on (inclusive) la fuente es MuniControl; antes, el archivo histórico de GRH.
CREATE TABLE public.own_source_cutover_event(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,source_binding_id uuid NOT NULL,
 cutover_on date NOT NULL CHECK(cutover_on BETWEEN DATE '2000-01-01' AND DATE '2099-12-01' AND extract(day FROM cutover_on)=1),
 reason text NOT NULL CHECK(length(reason) BETWEEN 10 AND 500 AND reason=btrim(reason) AND reason!~'[<>[:cntrl:]]'),
 actor_membership_id uuid NOT NULL,actor_person_id uuid,actor_email text NOT NULL CHECK(actor_email=lower(actor_email)),actor_label text NOT NULL,
 actor_session_id uuid,release_sha text,request_key uuid NOT NULL,recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(tenant_id,source_binding_id,actor_membership_id,request_key)
);
CREATE INDEX own_source_cutover_event_scope ON public.own_source_cutover_event(tenant_id,source_binding_id,recorded_at DESC);
ALTER TABLE public.own_source_cutover_event ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.own_source_cutover_event FROM PUBLIC;
CREATE FUNCTION public.own_source_immutable_v1() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$ BEGIN RAISE EXCEPTION 'OWN_SOURCE_IMMUTABLE';END $$;
CREATE TRIGGER own_source_cutover_event_immutable BEFORE UPDATE OR DELETE ON public.own_source_cutover_event FOR EACH ROW EXECUTE FUNCTION public.own_source_immutable_v1();
CREATE TRIGGER own_source_cutover_event_no_truncate BEFORE TRUNCATE ON public.own_source_cutover_event FOR EACH STATEMENT EXECUTE FUNCTION public.own_source_immutable_v1();
-- Contexto por pantalla: los mismos permisos que la pantalla GRH equivalente.
CREATE FUNCTION public.own_source_context_v1(p jsonb,screen text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE ctx jsonb;cap text:=CASE screen WHEN 'structure' THEN 'workforce.structure.read' WHEN 'absence' THEN 'absence.analytics.read' WHEN 'leave' THEN 'leave.policy.read'
 WHEN 'roster' THEN 'workforce.employee.read' WHEN 'cutover' THEN 'payroll.calculation.close' END;
BEGIN
 IF cap IS NULL THEN RAISE EXCEPTION 'OWN_SOURCE_INPUT_INVALID';END IF;
 ctx:=public.native_employment_change_context_v1(p,NULL);
 IF NOT coalesce(public.action_center_context_has_capability(ctx,cap),false) THEN RAISE EXCEPTION 'OWN_SOURCE_FORBIDDEN';END IF;
 RETURN ctx;
END $$;
CREATE FUNCTION public.own_source_period_ok_v1(v text) RETURNS boolean LANGUAGE sql IMMUTABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT coalesce(v~'^(20[0-9]{2})-(0[1-9]|1[0-2])$',false)
$$;
-- Meses pedidos (máximo 36) partidos por el corte.
CREATE FUNCTION public.own_source_months_v1(from_period text,to_period text) RETURNS text[] LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE a date;b date;BEGIN
 IF NOT public.own_source_period_ok_v1(from_period) OR NOT public.own_source_period_ok_v1(to_period) THEN RAISE EXCEPTION 'OWN_SOURCE_INPUT_INVALID';END IF;
 a:=(from_period||'-01')::date;b:=(to_period||'-01')::date;
 IF b<a OR b>=a+interval '36 months' THEN RAISE EXCEPTION 'OWN_SOURCE_RANGE_INVALID';END IF;
 RETURN ARRAY(SELECT to_char(m,'YYYY-MM') FROM generate_series(a,b,interval '1 month') m ORDER BY m);
END $$;
CREATE FUNCTION public.own_source_cutover_v1(ctx jsonb) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT (SELECT jsonb_build_object('cutoverOn',to_char(e.cutover_on,'YYYY-MM-DD'),'period',to_char(e.cutover_on,'YYYY-MM'),'reason',e.reason,'declaredBy',e.actor_label,'declaredAt',e.recorded_at,
   'declarations',(SELECT count(*) FROM public.own_source_cutover_event x WHERE x.tenant_id=e.tenant_id AND x.source_binding_id=e.source_binding_id))
  FROM public.own_source_cutover_event e WHERE e.tenant_id=(ctx->>'tenantId')::uuid AND e.source_binding_id=(ctx->>'sourceBindingId')::uuid ORDER BY e.recorded_at DESC,e.id DESC LIMIT 1)
$$;
-- Archivo histórico aprobado (314) del municipio, o NULL.
CREATE FUNCTION public.own_source_archive_v1(ctx jsonb) RETURNS public.grh_archive_import LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT i FROM public.grh_archive_import i JOIN public.grh_archive_decision d ON d.import_id=i.id AND d.command='approve' WHERE i.tenant_id=(ctx->>'tenantId')::uuid LIMIT 1
$$;
-- Encabezado común: corte, meses de cada fuente y procedencia del archivo.
CREATE FUNCTION public.own_source_frame_v1(ctx jsonb,months text[]) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE cut jsonb:=public.own_source_cutover_v1(ctx);a public.grh_archive_import:=public.own_source_archive_v1(ctx);arch text[];own text[];BEGIN
 IF cut IS NULL THEN arch:='{}';own:=months;
 ELSE arch:=ARRAY(SELECT m FROM unnest(months) m WHERE m<cut->>'period' ORDER BY m);own:=ARRAY(SELECT m FROM unnest(months) m WHERE m>=cut->>'period' ORDER BY m);END IF;
 RETURN jsonb_build_object('cutover',cut,'archivePeriods',to_jsonb(arch),'ownPeriods',to_jsonb(own),
  'archive',CASE WHEN a.id IS NULL THEN NULL ELSE public.grh_archive_provenance_v1(a)||jsonb_build_object('source','grh_archive') END,
  'ownLabel','Fuente: MuniControl','archiveLabel','Fuente: GRH (histórico)');
END $$;
-- Contratos propios del municipio con sus intervalos de vigencia aprobados (misma autoridad que el cierre propio).
CREATE FUNCTION public.own_source_contracts_v1(ctx jsonb) RETURNS TABLE(contract_id uuid,agreement_code text,category_code text,sector_code text,organization_code text,intervals jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE r record;BEGIN
 FOR r IN SELECT c.id,c.agreement_code,c.category_code,c.sector_source_id,c.organization_unit_source_id FROM public.native_employee_registration n JOIN public.employment_contract c ON c.id=n.contract_id
  WHERE n.tenant_id=(ctx->>'tenantId')::uuid AND n.source_binding_id=(ctx->>'sourceBindingId')::uuid AND c.tenant_id=n.tenant_id AND c.source_system='MUNICONTROL' AND c.source_batch_id IS NULL ORDER BY c.id LOOP
  contract_id:=r.id;agreement_code:=r.agreement_code;category_code:=r.category_code;sector_code:=r.sector_source_id;organization_code:=r.organization_unit_source_id;
  intervals:=coalesce(public.native_employment_lifecycle_state_v1(ctx,r.id,public.native_employment_lifecycle_subject_v1(ctx,r.id))->'intervals','[]');
  RETURN NEXT;
 END LOOP;
END $$;
CREATE FUNCTION public.own_source_active_in_v1(intervals jsonb,first_date date,last_date date) RETURNS boolean LANGUAGE sql IMMUTABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT EXISTS(SELECT 1 FROM jsonb_array_elements(intervals) r WHERE (r->>'startDate')::date<=last_date AND (r->>'endDate' IS NULL OR (r->>'endDate')::date>=first_date))
$$;
-- Catálogo de empleo aprobado vigente: {kind:{code:label}} (categorías: agreementCode/code).
CREATE FUNCTION public.own_source_catalog_v1(ctx jsonb) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT (SELECT jsonb_build_object('revision',r.revision,'approvedAt',r.reviewed_at,'items',jsonb_array_length(p.items),
   'labels',(SELECT coalesce(jsonb_object_agg(k.kind,k.map),'{}') FROM(SELECT i->>'kind' kind,jsonb_object_agg(CASE WHEN i->>'kind'='categories' THEN (i->>'agreementCode')||'/'||(i->>'code') ELSE i->>'code' END,i->>'label') map
     FROM jsonb_array_elements(p.items) i GROUP BY i->>'kind') k))
  FROM public.native_employment_catalog_review r JOIN public.native_employment_catalog_proposal p ON p.id=r.proposal_id
  WHERE r.tenant_id=(ctx->>'tenantId')::uuid AND r.source_binding_id=(ctx->>'sourceBindingId')::uuid AND r.decision='approve' ORDER BY r.revision DESC LIMIT 1)
$$;
-- Agrupa por código con la etiqueta del catálogo propio («Sin catálogo» si falta; «Sin dato» si el contrato no lo tiene).
CREATE FUNCTION public.own_source_group_v1(codes text[],labels jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('code',g.code,'label',g.label,'count',g.n) ORDER BY g.n DESC,g.label),'[]') FROM(
  SELECT c code,CASE WHEN c IS NULL THEN 'Sin dato en el legajo' ELSE coalesce(labels->>c,'Código '||c||' (sin catálogo propio)') END label,count(*) n FROM unnest(codes) c GROUP BY c) g
$$;
-- ESTRUCTURA: padrón propio, catálogo de empleo, encuadre presupuestario por período y presupuesto aprobado; antes del
-- corte, la historia del legajo del archivo de GRH (por período, convenio y área).
CREATE FUNCTION public.own_source_structure_v1(p jsonb,from_period text,to_period text,year_value integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE ctx jsonb:=public.own_source_context_v1(p,'structure');months text[]:=public.own_source_months_v1(from_period,to_period);frame jsonb;today date:=(statement_timestamp() AT TIME ZONE 'America/Argentina/Mendoza')::date;
 cat jsonb;budget jsonb;own jsonb;arch jsonb;missing jsonb:='[]';total integer;active integer;a public.grh_archive_import;assigned jsonb;budget_rows jsonb;
BEGIN
 IF year_value IS NULL OR year_value NOT BETWEEN 2000 AND 2099 THEN RAISE EXCEPTION 'OWN_SOURCE_INPUT_INVALID';END IF;
 frame:=public.own_source_frame_v1(ctx,months);cat:=public.own_source_catalog_v1(ctx);
 CREATE TEMP TABLE IF NOT EXISTS own_source_c(contract_id uuid,agreement_code text,category_code text,sector_code text,organization_code text,intervals jsonb) ON COMMIT DROP;TRUNCATE own_source_c;
 INSERT INTO own_source_c SELECT * FROM public.own_source_contracts_v1(ctx);
 SELECT count(*),count(*) FILTER(WHERE public.own_source_active_in_v1(intervals,today,today)) INTO total,active FROM own_source_c;
 IF total=0 THEN missing:=missing||jsonb_build_object('key','roster','text','Sin datos propios todavía: cargá los legajos en Personas → Alta de legajo (padrón propio).');END IF;
 IF cat IS NULL THEN missing:=missing||jsonb_build_object('key','catalog','text','Sin datos propios todavía: cargá y aprobá el catálogo de empleo (convenios, categorías, reparticiones y sectores).');END IF;
 budget:=public.annual_budget_current_v1(ctx,year_value);
 IF budget->'definition' IS NULL OR jsonb_typeof(budget->'definition')='null' THEN budget_rows:=NULL;
  missing:=missing||jsonb_build_object('key','budget','text','Sin datos propios todavía: cargá y aprobá la planta presupuestaria '||year_value||' en Estructura → Planta anual.');
 ELSE budget_rows:=budget#>'{definition,rows}';END IF;
 -- Encuadre presupuestario aprobado por contrato (última aprobación del año) y su vigencia.
 SELECT coalesce(jsonb_agg(x.allocations),'[]') INTO assigned FROM(SELECT DISTINCT ON(e.contract_id) e.allocations FROM public.own_position_assignment_event e
  WHERE e.tenant_id=(ctx->>'tenantId')::uuid AND e.source_binding_id=(ctx->>'sourceBindingId')::uuid AND e.budget_year=year_value AND e.command='approve' ORDER BY e.contract_id,e.revision DESC) x;
 IF budget_rows IS NOT NULL AND jsonb_array_length(assigned)=0 THEN
  missing:=missing||jsonb_build_object('key','assignments','text','Sin datos propios todavía: asigná los cargos de la planta '||year_value||' a los legajos (encuadre por período).');END IF;
 own:=jsonb_build_object('source','municontrol','label','Fuente: MuniControl','asOf',to_char(today,'YYYY-MM-DD'),
  'roster',CASE WHEN total=0 THEN NULL ELSE jsonb_build_object('contracts',total,'active',active,
   'byAgreement',public.own_source_group_v1(ARRAY(SELECT agreement_code FROM own_source_c WHERE public.own_source_active_in_v1(intervals,today,today)),cat#>'{labels,agreements}'),
   'byOrganization',public.own_source_group_v1(ARRAY(SELECT organization_code FROM own_source_c WHERE public.own_source_active_in_v1(intervals,today,today)),cat#>'{labels,organizations}'),
   'bySector',public.own_source_group_v1(ARRAY(SELECT sector_code FROM own_source_c WHERE public.own_source_active_in_v1(intervals,today,today)),cat#>'{labels,sectors}')) END,
  'catalog',CASE WHEN cat IS NULL THEN NULL ELSE cat-'labels' END,
  'monthly',CASE WHEN total=0 THEN '[]'::jsonb ELSE (SELECT coalesce(jsonb_agg(jsonb_build_object('period',m,'active',(SELECT count(*) FROM own_source_c WHERE public.own_source_active_in_v1(intervals,(m||'-01')::date,((m||'-01')::date+interval '1 month - 1 day')::date)),
    'assigned',CASE WHEN jsonb_array_length(assigned)=0 THEN NULL ELSE (SELECT count(*) FROM jsonb_array_elements(assigned) al WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(al.value) x
      WHERE (x->>'validFrom')::date<=((m||'-01')::date+interval '1 month - 1 day')::date AND (x->>'validTo' IS NULL OR (x->>'validTo')::date>=(m||'-01')::date))) END) ORDER BY m),'[]')
    FROM jsonb_array_elements_text(frame->'ownPeriods') AS t(m)) END,
  'budget',CASE WHEN budget_rows IS NULL THEN NULL ELSE jsonb_build_object('year',year_value,'revision',budget->'revision','rows',jsonb_array_length(budget_rows),
   'positions',(SELECT coalesce(sum((r->>'quantity')::numeric),0) FROM jsonb_array_elements(budget_rows) r WHERE r->>'unit'='position'),
   'teachingHours',(SELECT coalesce(sum((r->>'quantity')::numeric),0) FROM jsonb_array_elements(budget_rows) r WHERE r->>'unit'='teaching_hour'),
   'contractedStaff',(SELECT coalesce(sum((r->>'quantity')::numeric),0) FROM jsonb_array_elements(budget_rows) r WHERE r->>'unit'='contracted_staff'),
   'assignedContracts',jsonb_array_length(assigned)) END);
 a:=public.own_source_archive_v1(ctx);
 IF jsonb_array_length(frame->'archivePeriods')>0 THEN
  IF a.id IS NULL THEN arch:=jsonb_build_object('source','grh_archive','label','Fuente: GRH (histórico)','available',false,'text','Sin archivo histórico de GRH aprobado: importalo y aprobalo en Liquidaciones → Consultas → Archivo histórico de GRH.');
  ELSE arch:=jsonb_build_object('source','grh_archive','label','Fuente: GRH (histórico)','available',true,'monthly',(SELECT coalesce(jsonb_agg(jsonb_build_object('period',m,
    'legajos',(SELECT nullif(count(DISTINCT h.legajo),0) FROM public.grh_archive_history h WHERE h.import_id=a.id AND h.period=m),
    'byAgreement',(SELECT coalesce(jsonb_agg(jsonb_build_object('label',g.l,'count',g.n) ORDER BY g.n DESC,g.l),'[]') FROM(SELECT coalesce(nullif(btrim(h.data->>'agreement'),''),'Sin dato en GRH') l,count(DISTINCT h.legajo) n FROM public.grh_archive_history h WHERE h.import_id=a.id AND h.period=m GROUP BY 1) g),
    'byArea',(SELECT coalesce(jsonb_agg(jsonb_build_object('label',g.l,'count',g.n) ORDER BY g.n DESC,g.l),'[]') FROM(SELECT coalesce(nullif(btrim(h.data->>'area'),''),'Sin dato en GRH') l,count(DISTINCT h.legajo) n FROM public.grh_archive_history h WHERE h.import_id=a.id AND h.period=m GROUP BY 1) g)) ORDER BY m),'[]')
    FROM jsonb_array_elements_text(frame->'archivePeriods') AS t(m)));END IF;
 END IF;
 IF frame->'cutover' IS NULL OR jsonb_typeof(frame->'cutover')='null' THEN missing:=missing||jsonb_build_object('key','cutover','text','Sin corte declarado: todo lo que ves es MuniControl. Declará la fecha de corte para consultar los meses anteriores en el archivo histórico de GRH.');END IF;
 RETURN jsonb_build_object('version','own-source-structure.v1','frame',frame,'own',own,'archive',arch,'missing',missing);
END $$;
-- Solicitudes de licencia propias aprobadas (última revisión de cada solicitud) que tocan [first,last].
CREATE FUNCTION public.own_source_leaves_v1(ctx jsonb,first_date date,last_date date) RETURNS TABLE(contract_id uuid,reason text,days integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT l.contract_id,CASE WHEN l.payload->>'confidentiality'='restricted' THEN 'reservada' ELSE l.payload->>'reasonCode' END,
  (least((l.payload->>'endsOn')::date,last_date)-greatest((l.payload->>'startsOn')::date,first_date)+1)::integer
 FROM(SELECT DISTINCT ON(e.entity_id) e.* FROM public.native_leave_event e WHERE e.tenant_id=(ctx->>'tenantId')::uuid AND e.source_binding_id=(ctx->>'sourceBindingId')::uuid AND e.entity_kind='request'
  ORDER BY e.entity_id,e.revision DESC) l
 WHERE l.status='approved' AND (l.payload->>'startsOn')::date<=last_date AND (l.payload->>'endsOn')::date>=first_date
$$;
-- AUSENTISMO: licencias propias aprobadas, excepciones horarias y preparte (relojes) por mes; antes del corte, lo que el
-- archivo de GRH tiene (recibos por mes: el archivo NO guarda novedades de ausencia, se dice así y no se muestra cero).
CREATE FUNCTION public.own_source_absence_v1(p jsonb,from_period text,to_period text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE ctx jsonb:=public.own_source_context_v1(p,'absence');months text[]:=public.own_source_months_v1(from_period,to_period);frame jsonb;own jsonb;arch jsonb;missing jsonb:='[]';a public.grh_archive_import;
 any_leave boolean;any_exception boolean;preparte jsonb;BEGIN
 frame:=public.own_source_frame_v1(ctx,months);
 SELECT EXISTS(SELECT 1 FROM public.native_leave_event e WHERE e.tenant_id=(ctx->>'tenantId')::uuid AND e.source_binding_id=(ctx->>'sourceBindingId')::uuid AND e.entity_kind='request') INTO any_leave;
 SELECT EXISTS(SELECT 1 FROM public.attendance_time_exception_event e WHERE e.tenant_id=(ctx->>'tenantId')::uuid AND e.source_binding_id=(ctx->>'sourceBindingId')::uuid) INTO any_exception;
 SELECT (SELECT jsonb_build_object('effectiveFrom',to_char(pr.effective_from,'YYYY-MM-DD'),'contracts',pr.item_count,'approvedAt',rv.reviewed_at)
  FROM public.attendance_area_effectivity_review rv JOIN public.attendance_area_effectivity_proposal pr ON pr.id=rv.proposal_id
  WHERE pr.tenant_id=(ctx->>'tenantId')::uuid AND pr.source_binding_id=(ctx->>'sourceBindingId')::uuid AND rv.decision='approve' ORDER BY rv.reviewed_at DESC LIMIT 1) INTO preparte;
 IF NOT any_leave THEN missing:=missing||jsonb_build_object('key','leaves','text','Sin datos propios todavía: cargá y aprobá las licencias en Licencias → Solicitudes (licencias propias).');END IF;
 IF preparte IS NULL THEN missing:=missing||jsonb_build_object('key','preparte','text','Sin datos propios todavía: declará y aprobá las áreas del preparte (Relojes → Preparte) para leer las ausencias de reloj por área.');END IF;
 missing:=missing||jsonb_build_object('key','clockAbsence','text','Las jornadas sin marcación de los relojes se revisan en Relojes y marcaciones: Personal decide cuáles son ausencias; acá no se cuentan como ausencia.');
 own:=jsonb_build_object('source','municontrol','label','Fuente: MuniControl','preparte',preparte,
  'monthly',(SELECT coalesce(jsonb_agg(x ORDER BY x->>'period'),'[]') FROM(SELECT jsonb_build_object('period',m,
   'leaves',CASE WHEN NOT any_leave THEN NULL ELSE (SELECT jsonb_build_object('requests',count(*),'people',count(DISTINCT l.contract_id),'days',coalesce(sum(l.days),0),
     'byReason',(SELECT coalesce(jsonb_agg(jsonb_build_object('reason',z.reason,'requests',z.n,'days',z.d) ORDER BY z.d DESC,z.reason),'[]') FROM(SELECT y.reason,count(*) n,sum(y.days) d FROM public.own_source_leaves_v1(ctx,(m||'-01')::date,((m||'-01')::date+interval '1 month - 1 day')::date) y GROUP BY y.reason) z))
     FROM public.own_source_leaves_v1(ctx,(m||'-01')::date,((m||'-01')::date+interval '1 month - 1 day')::date) l) END,
   'timeExceptions',CASE WHEN NOT any_exception THEN NULL ELSE (SELECT count(*) FROM public.attendance_time_exception_event r WHERE r.tenant_id=(ctx->>'tenantId')::uuid AND r.source_binding_id=(ctx->>'sourceBindingId')::uuid AND r.command='register'
     AND r.valid_from<=((m||'-01')::date+interval '1 month - 1 day')::date AND (r.valid_to IS NULL OR r.valid_to>=(m||'-01')::date)
     AND NOT EXISTS(SELECT 1 FROM public.attendance_time_exception_event v WHERE v.exception_id=r.id AND v.command='revoke' AND (v.recorded_at AT TIME ZONE 'America/Argentina/Mendoza')::date<(m||'-01')::date)) END) x
   FROM jsonb_array_elements_text(frame->'ownPeriods') AS t(m)) q));
 a:=public.own_source_archive_v1(ctx);
 IF jsonb_array_length(frame->'archivePeriods')>0 THEN
  arch:=jsonb_build_object('source','grh_archive','label','Fuente: GRH (histórico)','available',a.id IS NOT NULL,'absenceDetail',false,
   'text',CASE WHEN a.id IS NULL THEN 'Sin archivo histórico de GRH aprobado: importalo y aprobalo en Liquidaciones → Consultas → Archivo histórico de GRH.'
    ELSE 'El archivo histórico de GRH guarda recibos e historia del legajo, no las novedades de ausencia: para estos meses no hay detalle de ausentismo (no es cero).' END,
   'monthly',CASE WHEN a.id IS NULL THEN '[]'::jsonb ELSE (SELECT coalesce(jsonb_agg(jsonb_build_object('period',m,'receipts',(SELECT nullif(count(*),0) FROM public.grh_archive_receipt r WHERE r.import_id=a.id AND r.period=m),
    'legajos',(SELECT nullif(count(DISTINCT r.legajo),0) FROM public.grh_archive_receipt r WHERE r.import_id=a.id AND r.period=m)) ORDER BY m),'[]') FROM jsonb_array_elements_text(frame->'archivePeriods') AS t(m)) END);
 END IF;
 IF frame->'cutover' IS NULL OR jsonb_typeof(frame->'cutover')='null' THEN missing:=missing||jsonb_build_object('key','cutover','text','Sin corte declarado: todo lo que ves es MuniControl. Declará la fecha de corte para consultar los meses anteriores en el archivo histórico de GRH.');END IF;
 RETURN jsonb_build_object('version','own-source-absence.v1','frame',frame,'own',own,'archive',arch,'missing',missing);
END $$;
-- LICENCIAS NORMATIVAS: ingreso del contrato propio, saldos declarados aprobados y consumos propios del año; si el año
-- es anterior al corte, los ingresos que trae el archivo de GRH (el archivo no trae consumos de licencias).
CREATE FUNCTION public.own_source_leave_v1(p jsonb,year_value integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE ctx jsonb:=public.own_source_context_v1(p,'leave');frame jsonb;own jsonb;arch jsonb;missing jsonb:='[]';a public.grh_archive_import;first_date date;last_date date;today date:=(statement_timestamp() AT TIME ZONE 'America/Argentina/Mendoza')::date;
 total integer;with_start integer;profiles integer;any_leave boolean;BEGIN
 IF year_value IS NULL OR year_value NOT BETWEEN 2000 AND 2099 THEN RAISE EXCEPTION 'OWN_SOURCE_INPUT_INVALID';END IF;
 first_date:=make_date(year_value,1,1);last_date:=make_date(year_value,12,31);
 frame:=public.own_source_frame_v1(ctx,public.own_source_months_v1(year_value||'-01',year_value||'-12'));
 SELECT count(*),count(*) FILTER(WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(intervals) r WHERE r->>'startDate' IS NOT NULL)) INTO total,with_start FROM public.own_source_contracts_v1(ctx) c WHERE public.own_source_active_in_v1(c.intervals,first_date,last_date);
 SELECT count(*) INTO profiles FROM(SELECT DISTINCT ON(e.entity_id) e.* FROM public.native_leave_event e WHERE e.tenant_id=(ctx->>'tenantId')::uuid AND e.source_binding_id=(ctx->>'sourceBindingId')::uuid AND e.entity_kind='profile' ORDER BY e.entity_id,e.revision DESC) x
  WHERE x.status='approved' AND x.payload->>'year'=year_value::text;
 SELECT EXISTS(SELECT 1 FROM public.native_leave_event e WHERE e.tenant_id=(ctx->>'tenantId')::uuid AND e.source_binding_id=(ctx->>'sourceBindingId')::uuid AND e.entity_kind='request') INTO any_leave;
 IF total=0 THEN missing:=missing||jsonb_build_object('key','roster','text','Sin datos propios todavía: cargá los legajos con su fecha de ingreso en Personas (padrón propio).');END IF;
 IF profiles=0 THEN missing:=missing||jsonb_build_object('key','profiles','text','Sin datos propios todavía: cargá y aprobá los saldos de licencia '||year_value||' (Licencias → Saldos declarados).');END IF;
 IF NOT any_leave THEN missing:=missing||jsonb_build_object('key','leaves','text','Sin datos propios todavía: cargá y aprobá las licencias en Licencias → Solicitudes (licencias propias).');END IF;
 own:=jsonb_build_object('source','municontrol','label','Fuente: MuniControl','year',year_value,
  'contracts',CASE WHEN total=0 THEN NULL ELSE total END,'withStartDate',CASE WHEN total=0 THEN NULL ELSE with_start END,'approvedProfiles',CASE WHEN profiles=0 THEN NULL ELSE profiles END,
  'consumption',CASE WHEN NOT any_leave OR jsonb_array_length(frame->'ownPeriods')=0 THEN NULL ELSE
   (SELECT jsonb_build_object('from',(frame->'ownPeriods'->>0),'requests',count(*),'people',count(DISTINCT l.contract_id),'days',coalesce(sum(l.days),0),
     'byReason',(SELECT coalesce(jsonb_agg(jsonb_build_object('reason',z.reason,'requests',z.n,'days',z.d) ORDER BY z.d DESC,z.reason),'[]') FROM(SELECT y.reason,count(*) n,sum(y.days) d FROM public.own_source_leaves_v1(ctx,greatest(first_date,((frame->'ownPeriods'->>0)||'-01')::date),last_date) y GROUP BY y.reason) z))
    FROM public.own_source_leaves_v1(ctx,greatest(first_date,((frame->'ownPeriods'->>0)||'-01')::date),last_date) l) END);
 a:=public.own_source_archive_v1(ctx);
 IF jsonb_array_length(frame->'archivePeriods')>0 THEN
  arch:=jsonb_build_object('source','grh_archive','label','Fuente: GRH (histórico)','available',a.id IS NOT NULL,'consumptionDetail',false,
   'text',CASE WHEN a.id IS NULL THEN 'Sin archivo histórico de GRH aprobado: importalo y aprobalo en Liquidaciones → Consultas → Archivo histórico de GRH.'
    ELSE 'El archivo histórico de GRH trae la fecha de ingreso de cada legajo, no los consumos de licencia: los días tomados antes del corte no están (no es cero).' END,
   'periods',frame->'archivePeriods',
   'legajos',CASE WHEN a.id IS NULL THEN NULL ELSE (SELECT count(*) FROM public.grh_archive_employee e WHERE e.import_id=a.id) END,
   'withEntryDate',CASE WHEN a.id IS NULL THEN NULL ELSE (SELECT count(*) FROM public.grh_archive_employee e WHERE e.import_id=a.id AND nullif(btrim(e.data->>'entryDate'),'') IS NOT NULL) END);
 END IF;
 IF frame->'cutover' IS NULL OR jsonb_typeof(frame->'cutover')='null' THEN missing:=missing||jsonb_build_object('key','cutover','text','Sin corte declarado: todo lo que ves es MuniControl. Declará la fecha de corte para consultar los meses anteriores en el archivo histórico de GRH.');END IF;
 RETURN jsonb_build_object('version','own-source-leave.v1','frame',frame,'own',own,'archive',arch,'missing',missing,'asOf',to_char(today,'YYYY-MM-DD'));
END $$;
-- PADRÓN: «liquidable», «brecha» y «último cierre» desde los cierres PROPIOS vigentes (no reabiertos) del último mes
-- con cierre mensual. Devuelve los contratos incluidos para que el padrón propio filtre; sin cierre propio → NULL.
CREATE FUNCTION public.own_source_last_close_v1(p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE ctx jsonb:=public.own_source_context_v1(p,'roster');period_value text;BEGIN
 SELECT max(e.period) INTO period_value FROM public.own_payroll_close_event e WHERE e.tenant_id=(ctx->>'tenantId')::uuid AND e.source_binding_id=(ctx->>'sourceBindingId')::uuid
  AND e.command='close' AND e.liquidation_type='monthly' AND NOT EXISTS(SELECT 1 FROM public.own_payroll_close_event r WHERE r.tenant_id=e.tenant_id AND r.source_binding_id=e.source_binding_id AND r.group_id=e.id AND r.command='reopen');
 IF period_value IS NULL THEN RETURN NULL;END IF;
 RETURN(SELECT jsonb_build_object('source','municontrol','label','Fuente: MuniControl (cierres propios)','period',period_value,'liquidationType','monthly','groups',count(DISTINCT e.id),'closedAt',max(e.recorded_at),
   'contractIds',(SELECT coalesce(jsonb_agg(DISTINCT x.value->>'contractId'),'[]') FROM public.own_payroll_close_event g CROSS JOIN LATERAL jsonb_array_elements(coalesce(g.snapshot->'employees','[]')) x
    WHERE g.tenant_id=(ctx->>'tenantId')::uuid AND g.source_binding_id=(ctx->>'sourceBindingId')::uuid AND g.period=period_value AND g.command='close' AND g.liquidation_type='monthly'
     AND NOT EXISTS(SELECT 1 FROM public.own_payroll_close_event r WHERE r.tenant_id=g.tenant_id AND r.source_binding_id=g.source_binding_id AND r.group_id=g.id AND r.command='reopen')))
  FROM public.own_payroll_close_event e WHERE e.tenant_id=(ctx->>'tenantId')::uuid AND e.source_binding_id=(ctx->>'sourceBindingId')::uuid AND e.period=period_value AND e.command='close' AND e.liquidation_type='monthly'
   AND NOT EXISTS(SELECT 1 FROM public.own_payroll_close_event r WHERE r.tenant_id=e.tenant_id AND r.source_binding_id=e.source_binding_id AND r.group_id=e.id AND r.command='reopen'));
END $$;
-- Estados del padrón por cantidades (activos propios hoy vs incluidos en el último cierre propio).
CREATE FUNCTION public.own_source_roster_status_v1(p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE ctx jsonb:=public.own_source_context_v1(p,'roster');last_close jsonb:=public.own_source_last_close_v1(p);today date:=(statement_timestamp() AT TIME ZONE 'America/Argentina/Mendoza')::date;
 active integer;total integer;included integer;gap integer;closed integer;BEGIN
 CREATE TEMP TABLE IF NOT EXISTS own_source_r(contract_id uuid,active boolean) ON COMMIT DROP;TRUNCATE own_source_r;
 INSERT INTO own_source_r SELECT c.contract_id,public.own_source_active_in_v1(c.intervals,today,today) FROM public.own_source_contracts_v1(ctx) c;
 SELECT count(*),count(*) FILTER(WHERE r.active) INTO total,active FROM own_source_r r;
 IF last_close IS NOT NULL THEN
  SELECT count(*) FILTER(WHERE r.active AND last_close->'contractIds' ? r.contract_id::text),count(*) FILTER(WHERE r.active AND NOT last_close->'contractIds' ? r.contract_id::text) INTO included,gap FROM own_source_r r;
  closed:=jsonb_array_length(last_close->'contractIds');
 END IF;
 RETURN jsonb_build_object('version','own-source-roster-status.v1','source','municontrol','label','Fuente: MuniControl','asOf',to_char(today,'YYYY-MM-DD'),
  'contracts',CASE WHEN total=0 THEN NULL ELSE total END,'active',CASE WHEN total=0 THEN NULL ELSE active END,
  'lastClose',CASE WHEN last_close IS NULL THEN NULL ELSE last_close-'contractIds'||jsonb_build_object('contracts',closed) END,
  'liquidable',included,'gap',gap,'lastClosed',closed,
  'missing',CASE WHEN total=0 THEN jsonb_build_array(jsonb_build_object('key','roster','text','Sin datos propios todavía: cargá los legajos en Personas → Alta de legajo (padrón propio).')) ELSE '[]'::jsonb END
   ||CASE WHEN last_close IS NULL THEN jsonb_build_array(jsonb_build_object('key','close','text','Sin datos propios todavía: cerrá una liquidación mensual propia (Liquidaciones → Cierre) para saber quién es liquidable, la brecha y el último cierre.')) ELSE '[]'::jsonb END);
END $$;
-- Estado del corte para la pantalla (cualquiera de las cuatro lecturas) y declaración (cerrar liquidaciones propias).
CREATE FUNCTION public.own_source_cutover_status_v1(p jsonb,screen text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE ctx jsonb:=public.own_source_context_v1(p,screen);first_close text;a public.grh_archive_import;BEGIN
 a:=public.own_source_archive_v1(ctx);
 SELECT min(e.period) INTO first_close FROM public.own_payroll_close_event e WHERE e.tenant_id=(ctx->>'tenantId')::uuid AND e.source_binding_id=(ctx->>'sourceBindingId')::uuid AND e.command='close';
 RETURN jsonb_build_object('version','own-source-cutover.v1','cutover',public.own_source_cutover_v1(ctx),'suggestedPeriod',first_close,
  'canDeclare',coalesce(public.action_center_context_has_capability(ctx,'payroll.calculation.close'),false),
  'archive',CASE WHEN a.id IS NULL THEN NULL ELSE public.grh_archive_provenance_v1(a)||jsonb_build_object('regularFirstPeriod',a.manifest->>'regularFirstPeriod','regularLastPeriod',a.manifest->>'regularLastPeriod') END);
END $$;
CREATE FUNCTION public.own_source_cutover_declare_v1(p jsonb,cutover_value date,reason_value text,key uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE ctx jsonb:=public.own_source_context_v1(p,'cutover');prior public.own_source_cutover_event;BEGIN
 IF key IS NULL OR cutover_value IS NULL OR extract(day FROM cutover_value)<>1 OR cutover_value NOT BETWEEN DATE '2000-01-01' AND DATE '2099-12-01'
  OR reason_value IS NULL OR length(reason_value) NOT BETWEEN 10 AND 500 OR reason_value<>btrim(reason_value) OR reason_value~'[<>[:cntrl:]]' THEN RAISE EXCEPTION 'OWN_SOURCE_INPUT_INVALID';END IF;
 IF ctx->>'actorPersonId' IS NULL THEN RAISE EXCEPTION 'OWN_SOURCE_IDENTITY_REQUIRED';END IF;
 IF NOT pg_try_advisory_xact_lock(hashtextextended('own-source-cutover:v1:'||(ctx->>'tenantId'),0)) THEN RAISE EXCEPTION 'OWN_SOURCE_BUSY';END IF;
 SELECT * INTO prior FROM public.own_source_cutover_event WHERE tenant_id=(ctx->>'tenantId')::uuid AND source_binding_id=(ctx->>'sourceBindingId')::uuid AND actor_membership_id=(ctx->>'membershipId')::uuid AND request_key=key;
 IF prior.id IS NOT NULL THEN
  IF prior.cutover_on<>cutover_value OR prior.reason<>reason_value THEN RAISE EXCEPTION 'OWN_SOURCE_IDEMPOTENCY_REUSE';END IF;
  RETURN jsonb_build_object('replayed',true,'cutover',public.own_source_cutover_v1(ctx));
 END IF;
 IF (SELECT count(*) FROM public.own_source_cutover_event WHERE tenant_id=(ctx->>'tenantId')::uuid)>=50 THEN RAISE EXCEPTION 'OWN_SOURCE_LIMIT';END IF;
 INSERT INTO public.own_source_cutover_event(tenant_id,source_binding_id,cutover_on,reason,actor_membership_id,actor_person_id,actor_email,actor_label,actor_session_id,release_sha,request_key)
 VALUES((ctx->>'tenantId')::uuid,(ctx->>'sourceBindingId')::uuid,cutover_value,reason_value,(ctx->>'membershipId')::uuid,(ctx->>'actorPersonId')::uuid,lower(ctx->>'actorEmail'),coalesce(ctx->>'actorLabel','Responsable municipal'),
  CASE WHEN p->>'actorSessionId'~'^[a-f0-9-]{36}$' THEN (p->>'actorSessionId')::uuid END,p->>'releaseSha',key);
 RETURN jsonb_build_object('replayed',false,'cutover',public.own_source_cutover_v1(ctx));
END $$;
DO $grants$
DECLARE f text;BEGIN
 FOREACH f IN ARRAY ARRAY['public.own_source_structure_v1(jsonb,text,text,integer)','public.own_source_absence_v1(jsonb,text,text)','public.own_source_leave_v1(jsonb,integer)',
  'public.own_source_last_close_v1(jsonb)','public.own_source_roster_status_v1(jsonb)','public.own_source_cutover_status_v1(jsonb,text)','public.own_source_cutover_declare_v1(jsonb,date,text,uuid)'] LOOP
  EXECUTE 'REVOKE ALL ON FUNCTION '||f||' FROM PUBLIC';
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='municontrol_actions_runtime_app') THEN EXECUTE 'GRANT EXECUTE ON FUNCTION '||f||' TO municontrol_actions_runtime_app';END IF;
 END LOOP;
 FOREACH f IN ARRAY ARRAY['public.own_source_immutable_v1()','public.own_source_context_v1(jsonb,text)','public.own_source_period_ok_v1(text)','public.own_source_months_v1(text,text)',
  'public.own_source_cutover_v1(jsonb)','public.own_source_archive_v1(jsonb)','public.own_source_frame_v1(jsonb,text[])','public.own_source_contracts_v1(jsonb)','public.own_source_active_in_v1(jsonb,date,date)',
  'public.own_source_catalog_v1(jsonb)','public.own_source_group_v1(text[],jsonb)','public.own_source_leaves_v1(jsonb,date,date)'] LOOP
  EXECUTE 'REVOKE ALL ON FUNCTION '||f||' FROM PUBLIC';
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='municontrol_actions_runtime_app') THEN EXECUTE 'REVOKE ALL ON FUNCTION '||f||' FROM municontrol_actions_runtime_app';END IF;
 END LOOP;
END $grants$;
