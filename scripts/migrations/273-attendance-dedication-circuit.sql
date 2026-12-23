-- 273 · Mayor dedicación: circuito Hugo → Noelia, «Dejar fijo» y lo que pagó GRH el mes anterior.
-- Hugo (asistencia) no tiene permisos de novedades de sueldo desde la 257, y así sigue: él decide con attendance.review
-- y su decisión queda guardada como un ENVÍO a Liquidación. Mientras Noelia no lo tome, Hugo lo puede retirar y volver a
-- mandar corregido. Noelia (payroll.novelty.prepare) lo ve en Novedades, lo carga como novedades propias, que siguen su
-- aprobación de siempre, o lo devuelve con un comentario. Nada de esto calcula ni paga: sólo deja asentado qué se decidió.
-- «Dejar fijo»: una decisión marcada fija se propone sola en los meses siguientes hasta que Hugo la cambie.
-- «Mes anterior»: además de las novedades propias aprobadas, se lee lo que pagó GRH en el recibo mensual importado del
-- mes base (concepto 44 con su porcentaje en la cantidad; concepto 95 = Full Time).
-- Todo queda en tablas de sólo agregado (sin UPDATE ni DELETE): el historial completo de quién decidió qué y cuándo.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $pre$ BEGIN
 IF to_regprocedure('public.attendance_gateway_assert_session_v1(text,uuid,integer,text,uuid,uuid)') IS NULL
  OR to_regprocedure('public.tenant_iam_effective_capabilities(uuid)') IS NULL
  OR to_regclass('public.employment_contract') IS NULL OR to_regclass('public.own_payroll_novelty_event') IS NULL
  OR to_regclass('public.payroll_detail_dataset') IS NULL OR to_regclass('public.payroll_detail_statement') IS NULL
  OR to_regclass('public.tenant_membership') IS NULL OR to_regclass('public.grh_effective_payroll_monthly_fact_v1') IS NULL
  OR to_regprocedure('public.payroll_analytics_v1(text,uuid,integer,text,uuid,uuid)') IS NULL THEN
  RAISE EXCEPTION 'M273_DEPENDENCY_MISSING';
 END IF;
END $pre$;

CREATE TABLE IF NOT EXISTS public.attendance_dedication_batch (
 id uuid PRIMARY KEY, tenant_id uuid NOT NULL, period text NOT NULL CHECK (period ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
 people integer NOT NULL CHECK (people BETWEEN 1 AND 5000), changes integer NOT NULL CHECK (changes>=0),
 actor_membership_id uuid NOT NULL, actor_session_id uuid NOT NULL, actor_email text NOT NULL,
 idempotency_key uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (tenant_id, idempotency_key)
);
CREATE TABLE IF NOT EXISTS public.attendance_dedication_decision (
 batch_id uuid NOT NULL REFERENCES public.attendance_dedication_batch(id), tenant_id uuid NOT NULL,
 contract_id uuid NOT NULL REFERENCES public.employment_contract(id),
 decision text NOT NULL CHECK (decision IN ('accept','previous','custom','none')),
 concept text CHECK (concept IN ('44','95')), percent numeric(5,2) CHECK (percent BETWEEN 0 AND 100),
 fixed boolean NOT NULL DEFAULT false, note text CHECK (note IS NULL OR length(note)<=200),
 CHECK ((concept IS NULL AND percent IS NULL) OR (concept='95' AND percent=100) OR (concept='44' AND percent>0)),
 PRIMARY KEY (batch_id, contract_id)
);
CREATE TABLE IF NOT EXISTS public.attendance_dedication_batch_event (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), batch_id uuid NOT NULL REFERENCES public.attendance_dedication_batch(id),
 tenant_id uuid NOT NULL, state text NOT NULL CHECK (state IN ('submitted','withdrawn','taken','returned')),
 actor_membership_id uuid NOT NULL, actor_session_id uuid NOT NULL, actor_email text NOT NULL,
 note text CHECK (note IS NULL OR length(note)<=300), idempotency_key uuid NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE (tenant_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS attendance_dedication_batch_period ON public.attendance_dedication_batch (tenant_id, period);
CREATE INDEX IF NOT EXISTS attendance_dedication_event_batch ON public.attendance_dedication_batch_event (batch_id, occurred_at);
CREATE INDEX IF NOT EXISTS attendance_dedication_decision_contract ON public.attendance_dedication_decision (tenant_id, contract_id);

CREATE OR REPLACE FUNCTION public.attendance_dedication_reject_change_v1() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'ATTENDANCE_DEDICATION_APPEND_ONLY'; END $$;
DO $t$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['attendance_dedication_batch','attendance_dedication_decision','attendance_dedication_batch_event'] LOOP
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname=t||'_append_only') THEN
   EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.attendance_dedication_reject_change_v1()',t||'_append_only',t);
  END IF;
 END LOOP;
END $t$;
REVOKE ALL ON public.attendance_dedication_batch, public.attendance_dedication_decision, public.attendance_dedication_batch_event FROM PUBLIC;

-- Último estado de cada envío.
CREATE OR REPLACE FUNCTION public.attendance_dedication_batch_state_v1(p_batch uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT state FROM attendance_dedication_batch_event WHERE batch_id=p_batch ORDER BY occurred_at DESC, id DESC LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.attendance_dedication_batch_state_v1(uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.attendance_dedication_has_v1(p_membership uuid,p_caps text[]) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT EXISTS (SELECT 1 FROM tenant_iam_effective_capabilities(p_membership) WHERE capability_key=ANY(p_caps))
$$;
REVOKE ALL ON FUNCTION public.attendance_dedication_has_v1(uuid,text[]) FROM PUBLIC;

-- Lectura: envíos del mes con sus decisiones, decisiones fijas vigentes y lo que pagó GRH en el mes base.
CREATE OR REPLACE FUNCTION public.attendance_dedication_state_v1(
 p_email text,p_session uuid,p_version integer,p_release text,p_tenant uuid,p_membership uuid,p_period text
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp SET "TimeZone" TO 'UTC' AS $$
DECLARE ctx jsonb; basis date; batches jsonb; fixed jsonb; grh jsonb;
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
   FROM (SELECT DISTINCT ON (d.source_period,d.source_month) d.id FROM payroll_detail_dataset d
     WHERE d.tenant_id=p_tenant AND d.payroll_type='M' AND d.source_period=extract(year FROM basis)::int AND d.source_month=extract(month FROM basis)::int
     ORDER BY d.source_period,d.source_month,d.imported_at DESC) ds
   JOIN payroll_detail_statement s ON s.dataset_id=ds.id CROSS JOIN LATERAL jsonb_array_elements(s.lines) ln
   WHERE ln->>'code' IN ('44','95') AND coalesce(ln->>'quantity','0')~'^[0-9]+(\.[0-9]+)?$'
   GROUP BY 1) g
 JOIN employment_contract ec ON ec.tenant_id=p_tenant AND ec.legacy_legajo=g.source_legajo
 WHERE g.percent>0;
 RETURN jsonb_build_object('version','attendance-dedication-state.v1','period',p_period,'basisMonth',to_char(basis,'YYYY-MM'),
  'batches',batches,'fixed',fixed,'grhPrevious',grh,
  'canDecide',attendance_dedication_has_v1(p_membership,ARRAY['attendance.review']),
  'canTake',attendance_dedication_has_v1(p_membership,ARRAY['payroll.novelty.prepare']));
END $$;

-- Hugo envía sus decisiones del mes. Sólo puede haber un envío vivo (enviado o tomado) por mes.
CREATE OR REPLACE FUNCTION public.attendance_dedication_submit_v1(
 p_email text,p_session uuid,p_version integer,p_release text,p_tenant uuid,p_membership uuid,p_period text,p_rows jsonb,p_key uuid
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=public,pg_temp SET "TimeZone" TO 'UTC' AS $$
DECLARE ctx jsonb; existing uuid; batch uuid:=gen_random_uuid(); n integer; changed integer; bad integer;
BEGIN
 ctx:=attendance_gateway_assert_session_v1(p_email,p_session,p_version,p_release,p_tenant,p_membership);
 IF NOT attendance_dedication_has_v1(p_membership,ARRAY['attendance.review']) THEN RAISE EXCEPTION 'ATTENDANCE_CAPABILITY_REQUIRED';END IF;
 IF p_key IS NULL THEN RAISE EXCEPTION 'ATTENDANCE_DEDICATION_KEY_REQUIRED';END IF;
 SELECT id INTO existing FROM attendance_dedication_batch WHERE tenant_id=p_tenant AND idempotency_key=p_key;
 IF existing IS NOT NULL THEN RETURN jsonb_build_object('batchId',existing,'replayed',true);END IF;
 IF p_period IS NULL OR p_period!~'^20[0-9]{2}-(0[1-9]|1[0-2])$' THEN RAISE EXCEPTION 'ATTENDANCE_DEDICATION_QUERY_INVALID';END IF;
 IF jsonb_typeof(p_rows)<>'array' OR jsonb_array_length(p_rows) NOT BETWEEN 1 AND 5000 THEN RAISE EXCEPTION 'ATTENDANCE_DEDICATION_ROWS_INVALID';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('attendance-dedication:'||p_tenant||':'||p_period,0));
 IF EXISTS (SELECT 1 FROM attendance_dedication_batch b WHERE b.tenant_id=p_tenant AND b.period=p_period
   AND attendance_dedication_batch_state_v1(b.id) IN ('submitted','taken')) THEN
  RAISE EXCEPTION 'ATTENDANCE_DEDICATION_ALREADY_SENT';
 END IF;
 SELECT count(*) INTO bad FROM jsonb_array_elements(p_rows) r
 WHERE jsonb_typeof(r)<>'object' OR coalesce(r->>'contractId','')!~'^[0-9a-f-]{36}$'
  OR coalesce(r->>'decision','') NOT IN ('accept','previous','custom','none')
  OR (r->>'concept' IS NOT NULL AND r->>'concept' NOT IN ('44','95'))
  OR (r->>'percent' IS NOT NULL AND (jsonb_typeof(r->'percent')<>'number' OR (r->>'percent')::numeric NOT BETWEEN 0 AND 100))
  OR (r->>'concept' IS NULL)<>(r->>'percent' IS NULL) OR (r->>'concept'='95' AND (r->>'percent')::numeric<>100)
  OR (r->>'concept'='44' AND (r->>'percent')::numeric<=0)
  OR (r->'fixed' IS NOT NULL AND jsonb_typeof(r->'fixed')<>'boolean') OR length(coalesce(r->>'note',''))>200
  OR NOT EXISTS (SELECT 1 FROM employment_contract ec WHERE ec.id=(r->>'contractId')::uuid AND ec.tenant_id=p_tenant);
 IF bad>0 THEN RAISE EXCEPTION 'ATTENDANCE_DEDICATION_ROWS_INVALID';END IF;
 SELECT count(DISTINCT r->>'contractId'),count(*) FILTER (WHERE r->>'decision'<>'previous') INTO n,changed FROM jsonb_array_elements(p_rows) r;
 IF n<>jsonb_array_length(p_rows) THEN RAISE EXCEPTION 'ATTENDANCE_DEDICATION_ROWS_INVALID';END IF;
 INSERT INTO attendance_dedication_batch(id,tenant_id,period,people,changes,actor_membership_id,actor_session_id,actor_email,idempotency_key)
 VALUES (batch,p_tenant,p_period,n,changed,p_membership,p_session,lower(p_email),p_key);
 INSERT INTO attendance_dedication_decision(batch_id,tenant_id,contract_id,decision,concept,percent,fixed,note)
 SELECT batch,p_tenant,(r->>'contractId')::uuid,r->>'decision',r->>'concept',(r->>'percent')::numeric,coalesce((r->>'fixed')::boolean,false),nullif(btrim(r->>'note'),'')
 FROM jsonb_array_elements(p_rows) r;
 INSERT INTO attendance_dedication_batch_event(batch_id,tenant_id,state,actor_membership_id,actor_session_id,actor_email,idempotency_key)
 VALUES (batch,p_tenant,'submitted',p_membership,p_session,lower(p_email),p_key);
 RETURN jsonb_build_object('batchId',batch,'people',n,'changes',changed,'state','submitted','replayed',false);
END $$;

-- Retirar (Hugo, mientras no lo tomaron), tomar o devolver (Noelia).
CREATE OR REPLACE FUNCTION public.attendance_dedication_transition_v1(
 p_email text,p_session uuid,p_version integer,p_release text,p_tenant uuid,p_membership uuid,p_batch uuid,p_state text,p_note text,p_key uuid
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=public,pg_temp SET "TimeZone" TO 'UTC' AS $$
DECLARE ctx jsonb; current_state text; per text;
BEGIN
 ctx:=attendance_gateway_assert_session_v1(p_email,p_session,p_version,p_release,p_tenant,p_membership);
 IF p_key IS NULL THEN RAISE EXCEPTION 'ATTENDANCE_DEDICATION_KEY_REQUIRED';END IF;
 IF EXISTS (SELECT 1 FROM attendance_dedication_batch_event WHERE tenant_id=p_tenant AND idempotency_key=p_key) THEN
  RETURN jsonb_build_object('batchId',p_batch,'replayed',true,'state',attendance_dedication_batch_state_v1(p_batch));
 END IF;
 IF p_state NOT IN ('withdrawn','taken','returned') THEN RAISE EXCEPTION 'ATTENDANCE_DEDICATION_STATE_INVALID';END IF;
 IF p_state='withdrawn' AND NOT attendance_dedication_has_v1(p_membership,ARRAY['attendance.review']) THEN RAISE EXCEPTION 'ATTENDANCE_CAPABILITY_REQUIRED';END IF;
 IF p_state IN ('taken','returned') AND NOT attendance_dedication_has_v1(p_membership,ARRAY['payroll.novelty.prepare']) THEN RAISE EXCEPTION 'ATTENDANCE_CAPABILITY_REQUIRED';END IF;
 IF p_state='returned' AND length(btrim(coalesce(p_note,'')))<3 THEN RAISE EXCEPTION 'ATTENDANCE_DEDICATION_NOTE_REQUIRED';END IF;
 IF length(coalesce(p_note,''))>300 THEN RAISE EXCEPTION 'ATTENDANCE_DEDICATION_NOTE_REQUIRED';END IF;
 SELECT period INTO per FROM attendance_dedication_batch WHERE id=p_batch AND tenant_id=p_tenant;
 IF per IS NULL THEN RAISE EXCEPTION 'ATTENDANCE_DEDICATION_NOT_FOUND';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('attendance-dedication:'||p_tenant||':'||per,0));
 current_state:=attendance_dedication_batch_state_v1(p_batch);
 IF current_state<>'submitted' THEN RAISE EXCEPTION 'ATTENDANCE_DEDICATION_STATE_CONFLICT';END IF;
 INSERT INTO attendance_dedication_batch_event(batch_id,tenant_id,state,actor_membership_id,actor_session_id,actor_email,note,idempotency_key)
 VALUES (p_batch,p_tenant,p_state,p_membership,p_session,lower(p_email),nullif(btrim(p_note),''),p_key);
 RETURN jsonb_build_object('batchId',p_batch,'state',p_state,'replayed',false);
END $$;

REVOKE ALL ON FUNCTION public.attendance_dedication_state_v1(text,uuid,integer,text,uuid,uuid,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.attendance_dedication_submit_v1(text,uuid,integer,text,uuid,uuid,text,jsonb,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.attendance_dedication_transition_v1(text,uuid,integer,text,uuid,uuid,uuid,text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.attendance_dedication_state_v1(text,uuid,integer,text,uuid,uuid,text) TO municontrol_actions_runtime_app;
GRANT EXECUTE ON FUNCTION public.attendance_dedication_submit_v1(text,uuid,integer,text,uuid,uuid,text,jsonb,uuid) TO municontrol_actions_runtime_app;
GRANT EXECUTE ON FUNCTION public.attendance_dedication_transition_v1(text,uuid,integer,text,uuid,uuid,uuid,text,text,uuid) TO municontrol_actions_runtime_app;

-- La historia de 270 la lee quien decide (Hugo, attendance.review) o quien toma (Noelia), no sólo quien tiene attendance.read.
DO $h$ DECLARE src text; BEGIN
 src:=pg_get_functiondef('public.attendance_dedication_history_v1(text,uuid,integer,text,uuid,uuid,text)'::regprocedure);
 IF position('attendance_dedication_has_v1' IN src)>0 THEN RETURN; END IF;
 IF (length(src)-length(replace(src,'ctx:=attendance_gateway_assert_actor_v1(ctx,''attendance.read'');','')))/length('ctx:=attendance_gateway_assert_actor_v1(ctx,''attendance.read'');')<>1 THEN
  RAISE EXCEPTION 'M273_HISTORY_DRIFT';
 END IF;
 src:=replace(src,'ctx:=attendance_gateway_assert_actor_v1(ctx,''attendance.read'');',
  'IF NOT attendance_dedication_has_v1(p_membership,ARRAY[''attendance.review'',''attendance.read'',''payroll.novelty.prepare'']) THEN RAISE EXCEPTION ''ATTENDANCE_CAPABILITY_REQUIRED'';END IF;');
 EXECUTE src;
END $h$;

-- El análisis de Inicio (271/272) lee los hechos de GRH por la vista efectiva (096), que aplica la fuente publicada,
-- en lugar de la tabla de origen. Mismas columnas; sólo cambia de dónde se leen.
DO $analytics_effective$ DECLARE src text; n int; BEGIN
 src:=pg_get_functiondef('public.payroll_analytics_v1(text,uuid,integer,text,uuid,uuid)'::regprocedure);
 IF position('grh_effective_payroll_monthly_fact_v1' IN src)>0 THEN RETURN; END IF;
 n:=(length(src)-length(replace(src,'FROM payroll_monthly_fact f','')))/length('FROM payroll_monthly_fact f');
 IF n<>1 THEN RAISE EXCEPTION 'M273_ANALYTICS_DRIFT %',n; END IF;
 EXECUTE replace(src,'FROM payroll_monthly_fact f','FROM grh_effective_payroll_monthly_fact_v1 f');
END $analytics_effective$;

DO $v$ BEGIN
 IF (SELECT count(*) FROM pg_proc WHERE proname IN ('attendance_dedication_state_v1','attendance_dedication_submit_v1','attendance_dedication_transition_v1'))<>3
  OR position('attendance_dedication_has_v1' IN (SELECT prosrc FROM pg_proc WHERE proname='attendance_dedication_history_v1'))=0
  OR position('grh_effective_payroll_monthly_fact_v1' IN (SELECT prosrc FROM pg_proc WHERE proname='payroll_analytics_v1'))=0 THEN
  RAISE EXCEPTION 'M273_NOT_APPLIED';
 END IF;
END $v$;
