-- 311 · Sincronizar el padrón propio con GRH: bajas y correcciones de alta en un lote, con dos personas.
-- Quien prepara sube el respaldo de GRH en el navegador; el archivo se lee ahí y al servidor llegan sólo legajo, fecha
-- y motivo de cada movimiento (basis): 'egress' (egreso en GRH: baja con último día = egreso − 1), 'stale' (sin
-- liquidaciones en GRH en los últimos 12 meses pero con alguna antes: baja con último día = fin del último mes
-- liquidado) y 'none' (ninguna liquidación en todo el respaldo y sin egreso: «Corregir alta histórica»). Los motivos y
-- la referencia los arma el servidor con textos fijos: no hay texto libre.
-- Cada movimiento queda como la MISMA propuesta que se prepara en la ficha (native_employment_lifecycle_proposal o
-- native_employment_void_proposal) y el lote las agrupa. «Aprobar todo» las decide con las funciones existentes de
-- revisión (native_employment_lifecycle_review_v2 y native_employment_void_review_v1), una por una dentro de la misma
-- operación: siguen valiendo todas sus comprobaciones, incluida la de dos personas. El lote además exige que quien
-- aprueba no sea quien preparó (membresía, correo y persona distintos), sin la excepción de operador único.
-- Quien prepara: además de «Proponer cambios de legajo», o está vinculado a un legajo vigente del padrón (como hoy), o
-- tiene la capacidad explícita nueva employee.lifecycle.batch.prepare y una identidad de auditoría por su vínculo
-- administrativo (la misma regla que ya usa «Corregir alta histórica»: vínculo con un contrato de GRH publicado o del
-- padrón propio, vigente o no). Sin persona identificable no se prepara nada: toda propuesta nombra a una persona.
-- Corrección de alta histórica con cálculo propio: la corrección existente se bloquea si el contrato aparece en
-- cualquier cálculo propio, aunque no esté confirmado (native_employment_void_dependencies_v1 busca en capturas y
-- resultados sin mirar su estado). En ese caso el lote prepara una BAJA con último día = día anterior al primer mes del
-- respaldo (motivo fijo que lo dice) en lugar de la corrección: no borra ni contradice ningún cálculo y queda auditada.
-- No cambia ninguna función ni tabla existente: crea dos tablas, una capacidad y funciones nuevas.
-- Segunda ejecución: corta con M311_ALREADY_INSTALLED sin cambiar nada. Archivo sin BEGIN/COMMIT.
DO $m311_guard$
BEGIN
 IF to_regclass('public.native_employment_sync_batch') IS NOT NULL OR to_regprocedure('public.native_employment_sync_prepare_v1(jsonb,jsonb,uuid)') IS NOT NULL THEN RAISE EXCEPTION 'M311_ALREADY_INSTALLED'; END IF;
 IF to_regclass('public.native_employment_lifecycle_proposal') IS NULL OR to_regclass('public.native_employment_lifecycle_review') IS NULL
  OR to_regclass('public.native_employment_void_proposal') IS NULL OR to_regclass('public.native_employment_void_review') IS NULL
  OR to_regprocedure('public.native_employment_lifecycle_review_v2(jsonb,jsonb,uuid)') IS NULL
  OR to_regprocedure('public.native_employment_lifecycle_adopted_context_v2(jsonb,text)') IS NULL
  OR to_regprocedure('public.native_employment_lifecycle_adopted_subject_v2(jsonb,uuid,jsonb)') IS NULL
  OR to_regprocedure('public.native_employment_lifecycle_adopted_state_v2(jsonb,uuid,jsonb)') IS NULL
  OR to_regprocedure('public.native_employment_lifecycle_adopted_after_v2(jsonb,text,date)') IS NULL
  OR to_regprocedure('public.native_employment_lifecycle_subject_v1(jsonb,uuid)') IS NULL
  OR to_regprocedure('public.native_employment_lifecycle_state_v1(jsonb,uuid,jsonb)') IS NULL
  OR to_regprocedure('public.native_employment_lifecycle_after_v1(jsonb,text,date)') IS NULL
  OR to_regprocedure('public.native_employment_lifecycle_scope_v1(jsonb,jsonb)') IS NULL
  OR to_regprocedure('public.native_employment_lifecycle_lock_v1(jsonb,uuid)') IS NULL
  OR to_regprocedure('public.native_employment_lifecycle_capacity_v1(integer)') IS NULL
  OR to_regprocedure('public.native_employment_lifecycle_immutable_v1()') IS NULL
  OR to_regprocedure('public.native_employment_void_context_v1(jsonb,text)') IS NULL
  OR to_regprocedure('public.native_employment_void_subject_v1(jsonb,jsonb,uuid,boolean)') IS NULL
  OR to_regprocedure('public.native_employment_void_scope_v1(jsonb,uuid)') IS NULL
  OR to_regprocedure('public.native_employment_void_state_v1(jsonb,uuid)') IS NULL
  OR to_regprocedure('public.native_employment_void_dependencies_v1(jsonb,uuid,boolean)') IS NULL
  OR to_regprocedure('public.native_employment_void_propose_v1(jsonb,jsonb,uuid)') IS NULL
  OR to_regprocedure('public.native_employment_void_review_v1(jsonb,jsonb,uuid)') IS NULL
  OR to_regprocedure('public.native_employee_context_v1(jsonb,boolean)') IS NULL
  OR to_regprocedure('public.action_center_context_has_capability(jsonb,text)') IS NULL THEN RAISE EXCEPTION 'M311_PREREQUISITE'; END IF;
 IF EXISTS(SELECT 1 FROM public.iam_capability WHERE capability_key='employee.lifecycle.batch.prepare') THEN RAISE EXCEPTION 'M311_CAPABILITY_CONFLICT'; END IF;
END $m311_guard$;

INSERT INTO public.iam_capability(capability_key,label,description,scope_kind,sensitivity) VALUES
 ('employee.lifecycle.batch.prepare','Preparar bajas desde GRH sin legajo vigente','Permite preparar el lote de bajas y correcciones de alta desde el respaldo de GRH a una cuenta sin legajo vigente, identificada por su vínculo administrativo. No aprueba: el lote lo aprueba otra persona.','tenant','privileged');

CREATE TABLE public.native_employment_sync_batch(
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES public.platform_tenant(id), source_binding_id uuid NOT NULL,
 backup_date date NOT NULL CHECK(backup_date BETWEEN DATE '2000-01-01' AND DATE '2099-12-31'),
 first_month date NOT NULL CHECK(extract(day FROM first_month)=1 AND first_month<=backup_date),
 items jsonb NOT NULL CHECK(jsonb_typeof(items)='array' AND jsonb_array_length(items) BETWEEN 1 AND 1200),
 skipped jsonb NOT NULL CHECK(jsonb_typeof(skipped)='array' AND jsonb_array_length(skipped)<=1200),
 actor_membership_id uuid NOT NULL, actor_person_id uuid NOT NULL REFERENCES public.person_identity(id), actor_email text NOT NULL CHECK(actor_email=lower(btrim(actor_email))),
 actor_label text NOT NULL CHECK(length(actor_label) BETWEEN 1 AND 160), actor_session_id uuid NOT NULL, actor_session_version integer NOT NULL CHECK(actor_session_version>0),
 release_sha text NOT NULL, request_key uuid NOT NULL, request_sha256 text NOT NULL CHECK(request_sha256~'^[a-f0-9]{64}$'),
 receipt jsonb NOT NULL CHECK(jsonb_typeof(receipt)='object'), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(tenant_id,source_binding_id,actor_membership_id,request_key), UNIQUE(tenant_id,source_binding_id,id),
 FOREIGN KEY(actor_membership_id,tenant_id) REFERENCES public.tenant_membership(id,tenant_id),
 FOREIGN KEY(tenant_id,source_binding_id) REFERENCES public.platform_tenant_source_binding(tenant_id,id),
 CHECK(octet_length(items::text)+octet_length(skipped::text)<=1048576)
);
CREATE TABLE public.native_employment_sync_decision(
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL, source_binding_id uuid NOT NULL, batch_id uuid NOT NULL UNIQUE,
 decision text NOT NULL CHECK(decision IN('approve','reject')), results jsonb NOT NULL CHECK(jsonb_typeof(results)='array'),
 actor_membership_id uuid NOT NULL, actor_person_id uuid NOT NULL REFERENCES public.person_identity(id), actor_email text NOT NULL CHECK(actor_email=lower(btrim(actor_email))),
 actor_label text NOT NULL CHECK(length(actor_label) BETWEEN 1 AND 160), actor_session_id uuid NOT NULL, actor_session_version integer NOT NULL CHECK(actor_session_version>0),
 release_sha text NOT NULL, request_key uuid NOT NULL, request_sha256 text NOT NULL CHECK(request_sha256~'^[a-f0-9]{64}$'),
 receipt jsonb NOT NULL CHECK(jsonb_typeof(receipt)='object'), decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(tenant_id,source_binding_id,actor_membership_id,request_key),
 FOREIGN KEY(tenant_id,source_binding_id,batch_id) REFERENCES public.native_employment_sync_batch(tenant_id,source_binding_id,id),
 FOREIGN KEY(actor_membership_id,tenant_id) REFERENCES public.tenant_membership(id,tenant_id)
);
ALTER TABLE public.native_employment_sync_batch ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.native_employment_sync_decision ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.native_employment_sync_batch,public.native_employment_sync_decision FROM PUBLIC;
CREATE TRIGGER native_employment_sync_batch_immutable BEFORE UPDATE OR DELETE ON public.native_employment_sync_batch FOR EACH ROW EXECUTE FUNCTION public.native_employment_lifecycle_immutable_v1();
CREATE TRIGGER native_employment_sync_batch_no_truncate BEFORE TRUNCATE ON public.native_employment_sync_batch FOR EACH STATEMENT EXECUTE FUNCTION public.native_employment_lifecycle_immutable_v1();
CREATE TRIGGER native_employment_sync_decision_immutable BEFORE UPDATE OR DELETE ON public.native_employment_sync_decision FOR EACH ROW EXECUTE FUNCTION public.native_employment_lifecycle_immutable_v1();
CREATE TRIGGER native_employment_sync_decision_no_truncate BEFORE TRUNCATE ON public.native_employment_sync_decision FOR EACH STATEMENT EXECUTE FUNCTION public.native_employment_lifecycle_immutable_v1();

-- Clave de cada propuesta del lote: derivada de la clave del lote y del orden (forma UUID v4, como exigen las tablas).
CREATE FUNCTION public.native_employment_sync_key_v1(k uuid,ordinal integer,part text) RETURNS uuid LANGUAGE sql IMMUTABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT (substr(h,1,8)||'-'||substr(h,9,4)||'-4'||substr(h,14,3)||'-8'||substr(h,18,3)||'-'||substr(h,21,12))::uuid
 FROM (SELECT encode(sha256(convert_to('native-employment-sync:'||k::text||':'||part||':'||ordinal::text,'UTF8')),'hex') h) x $$;

CREATE FUNCTION public.native_employment_sync_day_v1(d date) RETURNS text LANGUAGE sql IMMUTABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$ SELECT to_char(d,'DD/MM/YYYY') $$;
CREATE FUNCTION public.native_employment_sync_month_v1(d date) RETURNS text LANGUAGE sql IMMUTABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$ SELECT to_char(d,'MM/YYYY') $$;

-- Contexto. read: consulta del padrón. prepare: persona de auditoría y capacidad. approve: como la revisión de la ficha
-- (legajo vigente y «Aprobar cambios de legajo»).
CREATE FUNCTION public.native_employment_sync_context_v1(p jsonb,operation text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE c jsonb;
BEGIN
 IF operation NOT IN('read','prepare','approve') THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_SYNC_INPUT_INVALID'; END IF;
 IF operation='approve' THEN RETURN public.native_employment_lifecycle_adopted_context_v2(p,'employee.record.approve'); END IF;
 c:=public.native_employment_void_context_v1(p);
 IF operation='prepare' THEN
  IF NOT public.action_center_context_has_capability(c,'employee.record.propose') THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_SYNC_FORBIDDEN'; END IF;
  IF c->>'employmentContractId' IS NULL AND NOT public.action_center_context_has_capability(c,'employee.lifecycle.batch.prepare') THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_SYNC_EMPLOYMENT_REQUIRED'; END IF;
  IF c->>'actorPersonId' IS NULL THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_SYNC_ACTOR_REQUIRED'; END IF;
 END IF;
 RETURN c;
END $$;

-- Padrón propio para comparar en el navegador: legajo, nombre, último período y si está activo.
CREATE FUNCTION public.native_employment_sync_roster_v1(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE c jsonb;rows_value jsonb;today date:=(statement_timestamp() AT TIME ZONE 'America/Argentina/Mendoza')::date;can_prepare boolean;why text;
BEGIN
 c:=public.native_employment_sync_context_v1(p,'read');
 WITH contracts AS (
  SELECT ec.id,ec.legacy_legajo,ec.status,ec.start_date,ec.end_date,i.full_name
  FROM public.employment_contract ec
  JOIN public.native_employee_registration n ON n.contract_id=ec.id AND n.person_id=ec.person_id AND n.tenant_id=ec.tenant_id AND n.source_binding_id=(c->>'sourceBindingId')::uuid AND n.id::text=ec.source_payload#>>'{native,registrationId}'
  LEFT JOIN public.person_identity i ON i.id=ec.person_id
  WHERE ec.tenant_id=(c->>'tenantId')::uuid AND ec.source_system='MUNICONTROL' AND ec.legacy_company_id=(c->>'sourceCompanyId')::bigint AND ec.source_batch_id IS NULL
 ), applied AS (
  SELECT DISTINCT ON (r.contract_id) r.contract_id,r.after_contract->'intervals' AS intervals FROM public.native_employment_lifecycle_review r
  WHERE r.tenant_id=(c->>'tenantId')::uuid AND r.source_binding_id=(c->>'sourceBindingId')::uuid AND r.decision='approve' ORDER BY r.contract_id,r.revision DESC
 ), shaped AS (
  SELECT k.*,a.intervals,
   coalesce((a.intervals->-1)->>'startDate',k.start_date::text) AS last_start,
   CASE WHEN a.intervals IS NULL THEN k.end_date::text ELSE (a.intervals->-1)->>'endDate' END AS last_end,
   EXISTS(SELECT 1 FROM public.native_employment_void_review v WHERE v.contract_id=k.id AND v.tenant_id=(c->>'tenantId')::uuid AND v.source_binding_id=(c->>'sourceBindingId')::uuid AND v.decision='approve') AS voided,
   (EXISTS(SELECT 1 FROM public.native_employment_lifecycle_proposal q WHERE q.contract_id=k.id AND q.tenant_id=(c->>'tenantId')::uuid AND q.source_binding_id=(c->>'sourceBindingId')::uuid AND NOT EXISTS(SELECT 1 FROM public.native_employment_lifecycle_review r WHERE r.proposal_id=q.id))
    OR EXISTS(SELECT 1 FROM public.native_employment_void_proposal q WHERE q.contract_id=k.id AND q.tenant_id=(c->>'tenantId')::uuid AND q.source_binding_id=(c->>'sourceBindingId')::uuid AND NOT EXISTS(SELECT 1 FROM public.native_employment_void_review r WHERE r.proposal_id=q.id))) AS pending
  FROM contracts k LEFT JOIN applied a ON a.contract_id=k.id
 )
 SELECT coalesce(jsonb_agg(jsonb_build_object('contractId',s.id,'legajo',s.legacy_legajo,'employeeName',s.full_name,'startDate',s.last_start,'endDate',s.last_end,
   'active',s.status='active' AND NOT s.voided AND (s.last_end IS NULL OR s.last_end::date>=today),'open',s.status='active' AND NOT s.voided AND s.last_end IS NULL,
   'voided',s.voided,'pending',s.pending) ORDER BY s.legacy_legajo,s.id),'[]') INTO rows_value FROM shaped s;
 can_prepare:=public.action_center_context_has_capability(c,'employee.record.propose') AND c->>'actorPersonId' IS NOT NULL
  AND (c->>'employmentContractId' IS NOT NULL OR public.action_center_context_has_capability(c,'employee.lifecycle.batch.prepare'));
 why:=CASE WHEN can_prepare THEN NULL WHEN NOT public.action_center_context_has_capability(c,'employee.record.propose') THEN 'propose'
  WHEN c->>'employmentContractId' IS NULL AND NOT public.action_center_context_has_capability(c,'employee.lifecycle.batch.prepare') THEN 'capability' ELSE 'identity' END;
 RETURN jsonb_build_object('version','native-employment-sync-roster.v1','today',to_char(today,'YYYY-MM-DD'),'sourceCompanyId',(c->>'sourceCompanyId')::bigint,'rows',rows_value,
  'permissions',jsonb_build_object('canPrepare',can_prepare,'prepareBlocked',why,
   'canReview',public.action_center_context_has_capability(c,'employee.record.approve') AND c->>'employmentContractId' IS NOT NULL));
END $$;

-- Baja (terminate) con las mismas comprobaciones que la propuesta de la ficha, a nombre de quien prepara el lote.
CREATE FUNCTION public.native_employment_sync_terminate_v1(p jsonb,c jsonb,target uuid,event_date date,reason_value text,reference_value text,k uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE adopted boolean;before_row jsonb;subject jsonb;current_value jsonb;after_row jsonb;proposal_id uuid:=gen_random_uuid();payload jsonb;fingerprint text;receipt_value jsonb;contract_version text;
BEGIN
 SELECT (ec.source_payload->'native')?'adoptionProposalId' OR (ec.source_payload->'native')?'adoptionReviewId' INTO adopted FROM public.employment_contract ec
 WHERE ec.id=target AND ec.tenant_id=(c->>'tenantId')::uuid AND ec.legacy_company_id=(c->>'sourceCompanyId')::bigint AND ec.source_system='MUNICONTROL' AND ec.source_batch_id IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_LIFECYCLE_NOT_FOUND'; END IF;
 contract_version:=CASE WHEN adopted THEN 'native-employment-lifecycle.v2' ELSE 'native-employment-lifecycle.v1' END;
 PERFORM public.native_employment_lifecycle_lock_v1(c,target);
 SELECT to_jsonb(ec) INTO before_row FROM public.employment_contract ec WHERE ec.id=target AND ec.tenant_id=(c->>'tenantId')::uuid AND ec.source_system='MUNICONTROL' FOR UPDATE NOWAIT;
 IF public.native_employment_void_state_v1(c,target)->'voided'='true'::jsonb THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_VOID_WITHDRAWN'; END IF;
 IF EXISTS(SELECT 1 FROM public.native_employment_lifecycle_proposal q WHERE q.contract_id=target AND q.tenant_id=(c->>'tenantId')::uuid AND q.source_binding_id=(c->>'sourceBindingId')::uuid AND NOT EXISTS(SELECT 1 FROM public.native_employment_lifecycle_review r WHERE r.proposal_id=q.id))
  THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_SYNC_PENDING_EXISTS'; END IF;
 IF adopted THEN
  subject:=public.native_employment_lifecycle_adopted_subject_v2(c,target,p); current_value:=public.native_employment_lifecycle_adopted_state_v2(c,target,subject);
  IF NOT (current_value->>'datesVerified')::boolean THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_LIFECYCLE_DATES_REQUIRED'; END IF;
  before_row:=jsonb_build_object('contract',before_row,'intervals',current_value->'intervals');
  after_row:=public.native_employment_lifecycle_adopted_after_v2(before_row,'terminate',event_date);
 ELSE
  subject:=public.native_employment_lifecycle_subject_v1(c,target); current_value:=public.native_employment_lifecycle_state_v1(c,target,subject);
  before_row:=jsonb_build_object('contract',before_row,'intervals',current_value->'intervals');
  after_row:=public.native_employment_lifecycle_after_v1(before_row,'terminate',event_date);
 END IF;
 IF before_row=after_row THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_LIFECYCLE_NO_CHANGE'; END IF;
 IF (SELECT count(*) FROM public.native_employment_lifecycle_proposal WHERE contract_id=target)>=100 OR (SELECT count(*) FROM public.native_employment_lifecycle_proposal WHERE tenant_id=(c->>'tenantId')::uuid AND source_binding_id=(c->>'sourceBindingId')::uuid)>=1000 THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_LIFECYCLE_LIMIT'; END IF;
 PERFORM public.native_employment_lifecycle_capacity_v1(octet_length(before_row::text)+octet_length(after_row::text)+16384);
 payload:=jsonb_build_object('baseVersion',current_value->>'version','contractId',target,'date',to_char(event_date,'YYYY-MM-DD'),'identityToken',subject->>'identityToken','legalReference',reference_value,'movement','terminate','reason',reason_value,'scopeVersion',public.native_employment_lifecycle_scope_v1(c,subject));
 fingerprint:=encode(public.digest(jsonb_build_object('version',contract_version,'operation','propose','body',payload)::text,'sha256'),'hex');
 receipt_value:=jsonb_build_object('version',contract_version,'operation','propose','contractId',target,'proposalId',proposal_id,'status','pending','employmentVersion',current_value->>'version','revision',(current_value->>'revision')::integer,'replayed',false,'payrollModified',false);
 INSERT INTO public.native_employment_lifecycle_proposal(id,tenant_id,source_binding_id,contract_id,registration_id,subject,base_revision,base_version,movement,movement_date,before_contract,after_contract,reason,legal_reference,actor_membership_id,actor_person_id,actor_email,actor_session_id,actor_session_version,release_sha,author_label,request_key,request_sha256,receipt)
 VALUES(proposal_id,(c->>'tenantId')::uuid,(c->>'sourceBindingId')::uuid,target,(subject->>'registrationId')::uuid,subject,(current_value->>'revision')::integer,current_value->>'version','terminate',event_date,before_row,after_row,reason_value,reference_value,(c->>'membershipId')::uuid,(c->>'actorPersonId')::uuid,c->>'actorEmail',(p->>'actorSessionId')::uuid,(p->>'actorSessionVersion')::integer,p->>'releaseSha',c->>'actorLabel',k,fingerprint,receipt_value);
 RETURN proposal_id;
END $$;

CREATE FUNCTION public.native_employment_sync_error_v1(message text) RETURNS text LANGUAGE sql IMMUTABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT coalesce(substring(message FROM '(NATIVE_EMPLOYMENT_(?:LIFECYCLE|VOID|SYNC)_[A-Z_]+)'),'UNAVAILABLE') $$;

CREATE FUNCTION public.native_employment_sync_prepare_v1(p jsonb,body jsonb,k uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE c jsonb;cv jsonb;fp text;prior public.native_employment_sync_batch;backup date;first_m date;item jsonb;ordinal integer:=0;target uuid;n integer;
 basis text;event_date date;since date;legajo_value text;items jsonb:='[]';skipped jsonb:='[]';proposal uuid;deps jsonb;s jsonb;r jsonb;fallback boolean;
 reason_value text;reference_value text;batch_id uuid:=gen_random_uuid();receipt_value jsonb;start_value date;
BEGIN
 c:=public.native_employment_sync_context_v1(p,'prepare');
 IF k IS NULL OR k::text!~'^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$' THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_SYNC_INPUT_INVALID'; END IF;
 IF jsonb_typeof(body) IS DISTINCT FROM 'object' OR octet_length(body::text)>262144 OR (SELECT array_agg(x ORDER BY x) FROM jsonb_object_keys(body) x) IS DISTINCT FROM ARRAY['backupDate','firstMonth','items','version']::text[]
  OR body->>'version' IS DISTINCT FROM 'native-employment-sync.v1' OR jsonb_typeof(body->'items') IS DISTINCT FROM 'array' OR jsonb_array_length(body->'items') NOT BETWEEN 1 AND 1200
  OR coalesce(body->>'backupDate','')!~'^\d{4}-\d{2}-\d{2}$' OR coalesce(body->>'firstMonth','')!~'^\d{4}-\d{2}$' THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_SYNC_INPUT_INVALID'; END IF;
 BEGIN backup:=(body->>'backupDate')::date; first_m:=((body->>'firstMonth')||'-01')::date; EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_SYNC_INPUT_INVALID'; END;
 IF backup NOT BETWEEN DATE '2000-01-01' AND (statement_timestamp() AT TIME ZONE 'America/Argentina/Mendoza')::date OR first_m>backup THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_SYNC_INPUT_INVALID'; END IF;
 IF (SELECT count(DISTINCT x->>'legajo') FROM jsonb_array_elements(body->'items') x)<>jsonb_array_length(body->'items') THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_SYNC_INPUT_INVALID'; END IF;
 fp:=encode(public.digest(jsonb_build_object('version','native-employment-sync.v1','operation','prepare','body',body)::text,'sha256'),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended('native-employment-sync:'||(c->>'tenantId')||':'||(c->>'sourceBindingId'),0));
 SELECT * INTO prior FROM public.native_employment_sync_batch WHERE tenant_id=(c->>'tenantId')::uuid AND source_binding_id=(c->>'sourceBindingId')::uuid AND actor_membership_id=(c->>'membershipId')::uuid AND request_key=k;
 IF FOUND THEN
  IF prior.request_sha256<>fp OR prior.actor_email<>c->>'actorEmail' THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_SYNC_IDEMPOTENCY_REUSE'; END IF;
  RETURN prior.receipt||'{"replayed":true}'::jsonb;
 END IF;
 IF EXISTS(SELECT 1 FROM public.native_employment_sync_batch b WHERE b.tenant_id=(c->>'tenantId')::uuid AND b.source_binding_id=(c->>'sourceBindingId')::uuid AND NOT EXISTS(SELECT 1 FROM public.native_employment_sync_decision d WHERE d.batch_id=b.id))
  THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_SYNC_PENDING_EXISTS'; END IF;
 cv:=public.native_employment_void_context_v1(p);
 FOR item IN SELECT value FROM jsonb_array_elements(body->'items') LOOP
  ordinal:=ordinal+1;
  IF jsonb_typeof(item) IS DISTINCT FROM 'object' OR (SELECT array_agg(x ORDER BY x) FROM jsonb_object_keys(item) x) IS DISTINCT FROM ARRAY['basis','date','legajo','since']::text[]
   OR jsonb_typeof(item->'legajo') IS DISTINCT FROM 'string' OR coalesce(item->>'legajo','')!~'^[0-9]{1,12}$' OR item->>'basis' NOT IN('egress','stale','none') THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_SYNC_INPUT_INVALID'; END IF;
  basis:=item->>'basis'; legajo_value:=item->>'legajo';
  BEGIN
   event_date:=CASE WHEN jsonb_typeof(item->'date')='string' AND item->>'date'~'^\d{4}-\d{2}-\d{2}$' THEN (item->>'date')::date END;
   since:=CASE WHEN jsonb_typeof(item->'since')='string' AND item->>'since'~'^\d{4}-\d{2}$' THEN ((item->>'since')||'-01')::date END;
  EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_SYNC_INPUT_INVALID'; END;
  IF basis='egress' AND (event_date IS NULL OR item->'since'<>'null'::jsonb OR event_date>backup+400)
   OR basis='stale' AND (event_date IS NULL OR since IS NULL OR since<>(date_trunc('month',event_date)+interval '1 month')::date OR since>backup OR since<first_m)
   OR basis='none' AND (item->'date'<>'null'::jsonb OR since IS DISTINCT FROM first_m) THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_SYNC_INPUT_INVALID'; END IF;
  SELECT count(*),min(ec.id::text)::uuid INTO n,target FROM public.employment_contract ec
  JOIN public.native_employee_registration reg ON reg.contract_id=ec.id AND reg.tenant_id=ec.tenant_id AND reg.source_binding_id=(c->>'sourceBindingId')::uuid AND reg.id::text=ec.source_payload#>>'{native,registrationId}'
  WHERE ec.tenant_id=(c->>'tenantId')::uuid AND ec.source_system='MUNICONTROL' AND ec.legacy_company_id=(c->>'sourceCompanyId')::bigint AND ec.source_batch_id IS NULL AND ec.legacy_legajo=legajo_value;
  IF n<>1 THEN skipped:=skipped||jsonb_build_array(jsonb_build_object('legajo',legajo_value,'basis',basis,'code',CASE WHEN n=0 THEN 'NOT_FOUND' ELSE 'AMBIGUOUS' END)); CONTINUE; END IF;
  fallback:=false; proposal:=NULL;
  BEGIN
   IF basis='egress' THEN
    reason_value:='Egreso registrado en GRH (respaldo '||public.native_employment_sync_day_v1(backup)||')';
    proposal:=public.native_employment_sync_terminate_v1(p,c,target,event_date,reason_value,'Respaldo GRH '||public.native_employment_sync_day_v1(backup),public.native_employment_sync_key_v1(k,ordinal,'item'));
   ELSIF basis='stale' THEN
    reason_value:='Sin liquidaciones en GRH desde '||public.native_employment_sync_month_v1(since)||' (respaldo '||public.native_employment_sync_day_v1(backup)||')';
    proposal:=public.native_employment_sync_terminate_v1(p,c,target,event_date,reason_value,'Respaldo GRH '||public.native_employment_sync_day_v1(backup),public.native_employment_sync_key_v1(k,ordinal,'item'));
   ELSE
    reason_value:='Sin liquidaciones en GRH desde '||public.native_employment_sync_month_v1(first_m)||' (respaldo '||public.native_employment_sync_day_v1(backup)||')';
    deps:=NULL;
    BEGIN s:=public.native_employment_void_subject_v1(p,cv,target); deps:=public.native_employment_void_dependencies_v1(cv,target,false);
    EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%NATIVE_EMPLOYMENT_VOID_ORIGIN_NOT_SUPPORTED%' THEN RAISE; END IF; deps:='["origin"]'::jsonb; END;
    IF deps='[]'::jsonb THEN
     r:=public.native_employment_void_propose_v1(p,jsonb_build_object('acknowledgement','historical_without_current_relationship','baseVersion',s->>'baseVersion','contractId',target,'reason',reason_value,'scopeVersion',public.native_employment_void_scope_v1(cv,target)),public.native_employment_sync_key_v1(k,ordinal,'item'));
     proposal:=(r->>'proposalId')::uuid;
    ELSE
     -- Con cálculo propio (aunque no esté confirmado) la corrección se bloquea: baja al día anterior al primer mes del respaldo.
     fallback:=true; event_date:=(first_m-1);
     proposal:=public.native_employment_sync_terminate_v1(p,c,target,event_date,reason_value||'; tiene cálculo propio: baja en lugar de corrección de alta','Respaldo GRH '||public.native_employment_sync_day_v1(backup),public.native_employment_sync_key_v1(k,ordinal,'item'));
    END IF;
   END IF;
   items:=items||jsonb_build_array(jsonb_build_object('ordinal',ordinal,'legajo',legajo_value,'contractId',target,'basis',basis,'kind',CASE WHEN basis='none' AND NOT fallback THEN 'void' ELSE 'terminate' END,
    'date',CASE WHEN event_date IS NULL THEN NULL ELSE to_char(event_date,'YYYY-MM-DD') END,'since',CASE WHEN since IS NULL THEN NULL ELSE to_char(since,'YYYY-MM') END,'fallback',fallback,'proposalId',proposal));
  EXCEPTION WHEN OTHERS THEN
   skipped:=skipped||jsonb_build_array(jsonb_build_object('legajo',legajo_value,'basis',basis,'code',replace(replace(replace(public.native_employment_sync_error_v1(SQLERRM),'NATIVE_EMPLOYMENT_LIFECYCLE_',''),'NATIVE_EMPLOYMENT_VOID_','VOID_'),'NATIVE_EMPLOYMENT_SYNC_','')));
  END;
 END LOOP;
 IF jsonb_array_length(items)=0 THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_SYNC_NOTHING_TO_PREPARE %',skipped::text; END IF;
 receipt_value:=jsonb_build_object('version','native-employment-sync.v1','operation','prepare','batchId',batch_id,'status','pending',
  'terminate',(SELECT count(*) FROM jsonb_array_elements(items) x WHERE x->>'kind'='terminate'),'void',(SELECT count(*) FROM jsonb_array_elements(items) x WHERE x->>'kind'='void'),
  'fallback',(SELECT count(*) FROM jsonb_array_elements(items) x WHERE (x->>'fallback')::boolean),'skipped',skipped,'replayed',false);
 INSERT INTO public.native_employment_sync_batch(id,tenant_id,source_binding_id,backup_date,first_month,items,skipped,actor_membership_id,actor_person_id,actor_email,actor_label,actor_session_id,actor_session_version,release_sha,request_key,request_sha256,receipt)
 VALUES(batch_id,(c->>'tenantId')::uuid,(c->>'sourceBindingId')::uuid,backup,first_m,items,skipped,(c->>'membershipId')::uuid,(c->>'actorPersonId')::uuid,c->>'actorEmail',c->>'actorLabel',(p->>'actorSessionId')::uuid,(p->>'actorSessionVersion')::integer,p->>'releaseSha',k,fp,receipt_value);
 RETURN receipt_value;
EXCEPTION WHEN lock_not_available OR deadlock_detected THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_SYNC_BUSY'; END $$;

-- Estado de cada propuesta del lote, desde las tablas de la ficha.
CREATE FUNCTION public.native_employment_sync_item_status_v1(item jsonb) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT coalesce(CASE item->>'kind'
  WHEN 'void' THEN (SELECT CASE decision WHEN 'approve' THEN 'approved' ELSE 'rejected' END FROM public.native_employment_void_review WHERE proposal_id=(item->>'proposalId')::uuid)
  ELSE (SELECT CASE decision WHEN 'approve' THEN 'approved' ELSE 'rejected' END FROM public.native_employment_lifecycle_review WHERE proposal_id=(item->>'proposalId')::uuid) END,'pending') $$;

CREATE FUNCTION public.native_employment_sync_summary_v1(c jsonb,b public.native_employment_sync_batch) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
 SELECT jsonb_build_object('id',b.id,'backupDate',to_char(b.backup_date,'YYYY-MM-DD'),'firstMonth',to_char(b.first_month,'YYYY-MM'),'createdAt',b.created_at,'authorLabel',b.actor_label,
  'status',coalesce((SELECT CASE d.decision WHEN 'approve' THEN 'approved' ELSE 'rejected' END FROM public.native_employment_sync_decision d WHERE d.batch_id=b.id),'pending'),
  'decision',(SELECT jsonb_build_object('decision',d.decision,'reviewerLabel',d.actor_label,'decidedAt',d.decided_at,'results',d.results) FROM public.native_employment_sync_decision d WHERE d.batch_id=b.id),
  'items',(SELECT coalesce(jsonb_agg((x-'ordinal')||jsonb_build_object('employeeName',(SELECT i.full_name FROM public.employment_contract ec JOIN public.person_identity i ON i.id=ec.person_id WHERE ec.id=(x->>'contractId')::uuid),
     'status',public.native_employment_sync_item_status_v1(x)) ORDER BY (x->>'ordinal')::integer),'[]') FROM jsonb_array_elements(b.items) x),
  'skipped',b.skipped,
  'canReview',NOT EXISTS(SELECT 1 FROM public.native_employment_sync_decision d WHERE d.batch_id=b.id)
   AND public.action_center_context_has_capability(c,'employee.record.approve') AND c->>'employmentContractId' IS NOT NULL AND c->>'actorPersonId' IS NOT NULL
   AND b.actor_membership_id<>(c->>'membershipId')::uuid AND b.actor_email<>c->>'actorEmail' AND b.actor_person_id<>(c->>'actorPersonId')::uuid) $$;

CREATE FUNCTION public.native_employment_sync_pending_v1(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE c jsonb;batches jsonb;
BEGIN
 c:=public.native_employment_sync_context_v1(p,'read');
 SELECT coalesce(jsonb_agg(public.native_employment_sync_summary_v1(c,b) ORDER BY b.created_at DESC,b.id),'[]') INTO batches FROM (
  SELECT * FROM public.native_employment_sync_batch WHERE tenant_id=(c->>'tenantId')::uuid AND source_binding_id=(c->>'sourceBindingId')::uuid ORDER BY created_at DESC,id LIMIT 10) b;
 RETURN jsonb_build_object('version','native-employment-sync-pending.v1','batches',batches);
END $$;

-- «Aprobar todo» o «Rechazar todo»: cada propuesta pendiente se decide con la función de revisión de la ficha.
CREATE FUNCTION public.native_employment_sync_review_v1(p jsonb,body jsonb,k uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE c jsonb;cv jsonb;b public.native_employment_sync_batch;prior public.native_employment_sync_decision;fp text;decision_value text;item jsonb;results jsonb:='[]';
 target uuid;adopted boolean;subject jsonb;reason_value text;status_value text;r jsonb;qv text;receipt_value jsonb;decision_id uuid:=gen_random_uuid();ordinal integer:=0;
BEGIN
 c:=public.native_employment_sync_context_v1(p,'approve');
 IF k IS NULL OR k::text!~'^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$' THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_SYNC_INPUT_INVALID'; END IF;
 IF jsonb_typeof(body) IS DISTINCT FROM 'object' OR (SELECT array_agg(x ORDER BY x) FROM jsonb_object_keys(body) x) IS DISTINCT FROM ARRAY['batchId','decision','version']::text[]
  OR body->>'version' IS DISTINCT FROM 'native-employment-sync.v1' OR coalesce(body->>'batchId','')!~*'^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' OR body->>'decision' NOT IN('approve','reject') THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_SYNC_INPUT_INVALID'; END IF;
 decision_value:=body->>'decision';
 fp:=encode(public.digest(jsonb_build_object('version','native-employment-sync.v1','operation','review','body',body||jsonb_build_object('batchId',lower(body->>'batchId')))::text,'sha256'),'hex');
 PERFORM pg_advisory_xact_lock(hashtextextended('native-employment-sync:'||(c->>'tenantId')||':'||(c->>'sourceBindingId'),0));
 SELECT * INTO prior FROM public.native_employment_sync_decision WHERE tenant_id=(c->>'tenantId')::uuid AND source_binding_id=(c->>'sourceBindingId')::uuid AND actor_membership_id=(c->>'membershipId')::uuid AND request_key=k;
 IF FOUND THEN
  IF prior.request_sha256<>fp OR prior.actor_email<>c->>'actorEmail' THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_SYNC_IDEMPOTENCY_REUSE'; END IF;
  RETURN prior.receipt||'{"replayed":true}'::jsonb;
 END IF;
 SELECT * INTO b FROM public.native_employment_sync_batch WHERE id=(body->>'batchId')::uuid AND tenant_id=(c->>'tenantId')::uuid AND source_binding_id=(c->>'sourceBindingId')::uuid;
 IF NOT FOUND THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_SYNC_NOT_FOUND'; END IF;
 IF EXISTS(SELECT 1 FROM public.native_employment_sync_decision WHERE batch_id=b.id) THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_SYNC_DECIDED'; END IF;
 -- Dos personas, sin excepción de operador único: quien preparó el lote no lo decide con ninguna de sus cuentas.
 IF b.actor_membership_id=(c->>'membershipId')::uuid OR b.actor_email=c->>'actorEmail' OR b.actor_person_id=(c->>'actorPersonId')::uuid OR c->>'actorPersonId' IS NULL THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_SYNC_MAKER_CHECKER_REQUIRED'; END IF;
 reason_value:=CASE decision_value WHEN 'approve' THEN 'Aprobación del lote de sincronización con GRH (respaldo ' ELSE 'Rechazo del lote de sincronización con GRH (respaldo ' END||public.native_employment_sync_day_v1(b.backup_date)||')';
 FOR item IN SELECT value FROM jsonb_array_elements(b.items) ORDER BY (value->>'ordinal')::integer LOOP
  ordinal:=(item->>'ordinal')::integer; target:=(item->>'contractId')::uuid; status_value:=public.native_employment_sync_item_status_v1(item);
  IF status_value<>'pending' THEN results:=results||jsonb_build_array(jsonb_build_object('legajo',item->>'legajo','kind',item->>'kind','status','already_'||status_value)); CONTINUE; END IF;
  BEGIN
   IF item->>'kind'='void' THEN
    cv:=public.native_employment_void_context_v1(p,'employee.record.approve');
    SELECT proposal_version INTO qv FROM public.native_employment_void_proposal WHERE id=(item->>'proposalId')::uuid;
    r:=public.native_employment_void_review_v1(p,jsonb_build_object('contractId',target,'decision',decision_value,'proposalId',item->>'proposalId','proposalVersion',qv,'reason',reason_value,'scopeVersion',public.native_employment_void_scope_v1(cv,target)),public.native_employment_sync_key_v1(k,ordinal,'review'));
   ELSE
    SELECT (ec.source_payload->'native')?'adoptionProposalId' OR (ec.source_payload->'native')?'adoptionReviewId' INTO adopted FROM public.employment_contract ec WHERE ec.id=target;
    subject:=CASE WHEN adopted THEN public.native_employment_lifecycle_adopted_subject_v2(c,target,p) ELSE public.native_employment_lifecycle_subject_v1(c,target) END;
    r:=public.native_employment_lifecycle_review_v2(p,jsonb_build_object('contractId',target,'decision',decision_value,'proposalId',item->>'proposalId','reason',reason_value,'scopeVersion',public.native_employment_lifecycle_scope_v1(c,subject)),public.native_employment_sync_key_v1(k,ordinal,'review'));
   END IF;
   results:=results||jsonb_build_array(jsonb_build_object('legajo',item->>'legajo','kind',item->>'kind','status',r->>'status'));
  EXCEPTION WHEN OTHERS THEN
   results:=results||jsonb_build_array(jsonb_build_object('legajo',item->>'legajo','kind',item->>'kind','status','not_applied','code',replace(replace(replace(public.native_employment_sync_error_v1(SQLERRM),'NATIVE_EMPLOYMENT_LIFECYCLE_',''),'NATIVE_EMPLOYMENT_VOID_','VOID_'),'NATIVE_EMPLOYMENT_SYNC_','')));
  END;
 END LOOP;
 receipt_value:=jsonb_build_object('version','native-employment-sync.v1','operation','review','batchId',b.id,'status',CASE decision_value WHEN 'approve' THEN 'approved' ELSE 'rejected' END,
  'applied',(SELECT count(*) FROM jsonb_array_elements(results) x WHERE x->>'status' IN('approved','rejected')),
  'notApplied',(SELECT count(*) FROM jsonb_array_elements(results) x WHERE x->>'status'='not_applied'),
  'alreadyDecided',(SELECT count(*) FROM jsonb_array_elements(results) x WHERE x->>'status' LIKE 'already_%'),'results',results,'replayed',false);
 INSERT INTO public.native_employment_sync_decision(id,tenant_id,source_binding_id,batch_id,decision,results,actor_membership_id,actor_person_id,actor_email,actor_label,actor_session_id,actor_session_version,release_sha,request_key,request_sha256,receipt)
 VALUES(decision_id,b.tenant_id,b.source_binding_id,b.id,decision_value,results,(c->>'membershipId')::uuid,(c->>'actorPersonId')::uuid,c->>'actorEmail',c->>'actorLabel',(p->>'actorSessionId')::uuid,(p->>'actorSessionVersion')::integer,p->>'releaseSha',k,fp,receipt_value);
 RETURN receipt_value;
EXCEPTION WHEN lock_not_available OR deadlock_detected THEN RAISE EXCEPTION 'NATIVE_EMPLOYMENT_SYNC_BUSY'; END $$;

DO $m311_acl$
DECLARE x record;
BEGIN
 FOR x IN SELECT p.oid::regprocedure sig FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname LIKE 'native_employment_sync_%' LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',x.sig);
 END LOOP;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='municontrol_actions_runtime_app') THEN
  REVOKE ALL ON public.native_employment_sync_batch,public.native_employment_sync_decision FROM municontrol_actions_runtime_app;
  GRANT EXECUTE ON FUNCTION public.native_employment_sync_roster_v1(jsonb),public.native_employment_sync_pending_v1(jsonb),
   public.native_employment_sync_prepare_v1(jsonb,jsonb,uuid),public.native_employment_sync_review_v1(jsonb,jsonb,uuid) TO municontrol_actions_runtime_app;
 END IF;
END $m311_acl$;
