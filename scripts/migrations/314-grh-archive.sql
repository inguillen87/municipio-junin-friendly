-- 314 · Archivo histórico de GRH: los recibos de GRH (desde 03/2008) quedan consultables DENTRO de MuniControl, de
-- sólo lectura y con procedencia, para que el municipio no dependa del sistema viejo para consultar meses pasados.
-- Importación única y verificable:
--  1. Quien prepara recibos (payroll.receipt.prepare) elige el respaldo de GRH (.sql.gz) en el navegador. El archivo se
--     lee en la computadora; al servidor va un MANIFIESTO (huella SHA-256 del respaldo, cantidades declaradas, suma de
--     importes en centavos, catálogo de conceptos, liquidaciones del respaldo y la huella de cada parte) y después las
--     PARTES (legajos, historia del legajo y recibos con sus líneas), una por solicitud. Cada parte debe tener
--     exactamente la huella que declaró el manifiesto; repetir una parte idéntica no cambia nada.
--  2. OTRA persona (payroll.receipt.approve; distinta membresía, persona y correo) aprueba o rechaza. Al aprobar, el
--     servidor vuelve a contar lo guardado (recibos, líneas, legajos, meses, suma de importes, legajos e historia) y lo
--     compara con el manifiesto: si algo no coincide no se puede aprobar. Hay un solo archivo aprobado por municipio.
--  3. Leer (payroll.receipt.read como los recibos propios) deja SIEMPRE un registro de auditoría: quién, qué buscó
--     (legajo, período, tipo) y cuántos resultados vio. Antes de aprobar, sólo quien importa o aprueba puede mirar.
-- Todo es inmutable (UPDATE, DELETE y TRUNCATE frenan). No toca liquidaciones, recibos propios ni lotes de GRH.
-- Sin datos en el instalador: los DATOS se cargan desde la pantalla «Archivo histórico de GRH».
-- Sin BEGIN/COMMIT: el instalador de producción la envuelve en una transacción.
DO $m314$ BEGIN
 IF to_regclass('public.grh_archive_import') IS NOT NULL THEN RAISE EXCEPTION 'M314_ALREADY_INSTALLED';END IF;
 IF EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname LIKE 'grh_archive_%') THEN RAISE EXCEPTION 'M314_OBJECT_CONFLICT';END IF;
 IF to_regprocedure('public.own_receipt_context_v1(jsonb,text)') IS NULL OR to_regprocedure('public.action_center_context_has_capability(jsonb,text)') IS NULL
  OR to_regclass('public.person_identity') IS NULL THEN RAISE EXCEPTION 'M314_PREREQUISITE';END IF;
END $m314$;
-- Una importación: procedencia del respaldo y manifiesto declarado. concepts = {código:[descripción,tipo,grupo]};
-- runs = [[año,mes,tipo,fechaPago,cerrada,{totales de GRH}]] (histocal + totpago, tal cual el respaldo).
CREATE TABLE public.grh_archive_import(
 id uuid PRIMARY KEY,tenant_id uuid NOT NULL,
 source_sha256 text NOT NULL CHECK(source_sha256~'^[a-f0-9]{64}$'),source_name text NOT NULL CHECK(length(source_name) BETWEEN 1 AND 200),
 source_kind text NOT NULL CHECK(source_kind IN('sql_gz','sqlite_cache')),source_completed_on date,source_database text CHECK(length(source_database)<=80),
 company_code text NOT NULL CHECK(company_code~'^[0-9A-Za-z]{1,10}$'),
 manifest jsonb NOT NULL CHECK(jsonb_typeof(manifest)='object'),manifest_sha256 text NOT NULL CHECK(manifest_sha256~'^[a-f0-9]{64}$'),
 concepts jsonb NOT NULL CHECK(jsonb_typeof(concepts)='object'),runs jsonb NOT NULL CHECK(jsonb_typeof(runs)='array'),
 part_count integer NOT NULL CHECK(part_count BETWEEN 1 AND 5000),
 actor_membership_id uuid NOT NULL,actor_person_id uuid NOT NULL,actor_email text NOT NULL CHECK(actor_email=lower(actor_email)),actor_label text NOT NULL,
 release_sha text,recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX grh_archive_import_tenant ON public.grh_archive_import(tenant_id,recorded_at DESC);
CREATE TABLE public.grh_archive_part(
 import_id uuid NOT NULL REFERENCES public.grh_archive_import(id),seq integer NOT NULL CHECK(seq>=0),
 kind text NOT NULL CHECK(kind IN('employees','history','receipts')),row_count integer NOT NULL CHECK(row_count BETWEEN 1 AND 20000),
 line_count integer NOT NULL CHECK(line_count>=0),amount_cents numeric NOT NULL,sha256 text NOT NULL CHECK(sha256~'^[a-f0-9]{64}$'),
 actor_membership_id uuid NOT NULL,recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(import_id,seq)
);
CREATE TABLE public.grh_archive_decision(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),import_id uuid NOT NULL UNIQUE REFERENCES public.grh_archive_import(id),tenant_id uuid NOT NULL,
 command text NOT NULL CHECK(command IN('approve','reject')),verification jsonb NOT NULL,
 actor_membership_id uuid NOT NULL,actor_person_id uuid NOT NULL,actor_email text NOT NULL,actor_label text NOT NULL,release_sha text,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
-- Importación ÚNICA: un solo archivo aprobado por municipio.
CREATE UNIQUE INDEX grh_archive_decision_one_approved ON public.grh_archive_decision(tenant_id) WHERE command='approve';
-- Datos del legajo al momento del respaldo (nombre, CUIL, documento, ingreso, egreso, encuadre).
CREATE TABLE public.grh_archive_employee(
 import_id uuid NOT NULL REFERENCES public.grh_archive_import(id),legajo integer NOT NULL CHECK(legajo>=0),
 data jsonb NOT NULL CHECK(jsonb_typeof(data)='object' AND octet_length(data::text)<=4000),PRIMARY KEY(import_id,legajo)
);
-- Historia del legajo por liquidación (histolegajo): convenio, categoría, cargo, repartición y área a cada fecha.
CREATE TABLE public.grh_archive_history(
 import_id uuid NOT NULL REFERENCES public.grh_archive_import(id),source_id text NOT NULL CHECK(length(source_id) BETWEEN 1 AND 20),
 legajo integer NOT NULL CHECK(legajo>=0),grh_year text NOT NULL CHECK(grh_year~'^[0-9]{1,4}$'),grh_month smallint NOT NULL CHECK(grh_month BETWEEN 1 AND 12),
 period text NOT NULL CHECK(period~'^[0-9]{4}-(0[1-9]|1[0-2])$'),run_type text NOT NULL CHECK(run_type~'^[A-Z]$'),paid_on date,
 data jsonb NOT NULL CHECK(jsonb_typeof(data)='object' AND octet_length(data::text)<=4000),PRIMARY KEY(import_id,source_id)
);
CREATE INDEX grh_archive_history_legajo ON public.grh_archive_history(import_id,legajo,period);
-- Un recibo de GRH: legajo, período (año y mes tal cual GRH), tipo y fecha de pago; encuadre de la liquidación
-- (convenio, centro de costo, sector, lugar de pago) y las líneas [[concepto,cantidad,importe],…] en el orden de GRH.
CREATE TABLE public.grh_archive_receipt(
 import_id uuid NOT NULL REFERENCES public.grh_archive_import(id),legajo integer NOT NULL CHECK(legajo>=0),
 grh_year text NOT NULL CHECK(grh_year~'^[0-9]{1,4}$'),grh_month smallint NOT NULL CHECK(grh_month BETWEEN 1 AND 12),
 period text NOT NULL CHECK(period~'^[0-9]{4}-(0[1-9]|1[0-2])$'),run_type text NOT NULL CHECK(run_type~'^[A-Z]$'),paid_on date NOT NULL,
 agreement text,cost_center text,sector text,pay_place text,
 line_count integer NOT NULL CHECK(line_count BETWEEN 1 AND 1000),amount_cents numeric NOT NULL,net_payable numeric,
 lines jsonb NOT NULL CHECK(jsonb_typeof(lines)='array'),
 PRIMARY KEY(import_id,legajo,grh_year,grh_month,run_type,paid_on)
);
CREATE INDEX grh_archive_receipt_period ON public.grh_archive_receipt(import_id,period,run_type);
-- Auditoría de lecturas: cada búsqueda y cada recibo abierto.
CREATE TABLE public.grh_archive_read_audit(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,import_id uuid NOT NULL REFERENCES public.grh_archive_import(id),
 kind text NOT NULL CHECK(kind IN('search','receipt')),legajo integer,period text,run_type text,result_count integer NOT NULL,
 actor_membership_id uuid NOT NULL,actor_person_id uuid,actor_email text NOT NULL,actor_label text NOT NULL,recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX grh_archive_read_audit_tenant ON public.grh_archive_read_audit(tenant_id,recorded_at DESC);
CREATE FUNCTION public.grh_archive_immutable_v1() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$ BEGIN RAISE EXCEPTION 'GRH_ARCHIVE_IMMUTABLE';END $$;
DO $immutable$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['grh_archive_import','grh_archive_part','grh_archive_decision','grh_archive_employee','grh_archive_history','grh_archive_receipt','grh_archive_read_audit'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC',t);
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.grh_archive_immutable_v1()',t||'_immutable',t);
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON public.%I FOR EACH STATEMENT EXECUTE FUNCTION public.grh_archive_immutable_v1()',t||'_no_truncate',t);
 END LOOP;
END $immutable$;
-- Contexto: lectura como los recibos propios; importar = preparar recibos; decidir = aprobar recibos.
CREATE FUNCTION public.grh_archive_context_v1(p jsonb,op text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE ctx jsonb;
BEGIN
 IF op NOT IN('read','prepare','approve') THEN RAISE EXCEPTION 'GRH_ARCHIVE_INPUT_INVALID';END IF;
 BEGIN ctx:=public.own_receipt_context_v1(p,op);
 EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'OWN_RECEIPT_FORBIDDEN%' THEN RAISE EXCEPTION 'GRH_ARCHIVE_FORBIDDEN';END IF;RAISE;END;
 IF op<>'read' AND ctx->>'actorPersonId' IS NULL THEN RAISE EXCEPTION 'GRH_ARCHIVE_IDENTITY_REQUIRED';END IF;
 RETURN ctx;
END $$;
CREATE FUNCTION public.grh_archive_can_v1(ctx jsonb,cap text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT ctx->>'actorPersonId' IS NOT NULL AND coalesce(public.action_center_context_has_capability(ctx,cap),false)
$$;
-- Texto acotado sin controles (o nulo cuando se admite).
CREATE FUNCTION public.grh_archive_text_ok_v1(v jsonb,hi integer,nullable boolean) RETURNS boolean LANGUAGE sql IMMUTABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT CASE WHEN v IS NULL OR jsonb_typeof(v)='null' THEN nullable ELSE jsonb_typeof(v)='string' AND length(v#>>'{}')<=hi AND (v#>>'{}')!~'[[:cntrl:]]' END
$$;
CREATE FUNCTION public.grh_archive_day_ok_v1(v jsonb,nullable boolean) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN
 IF v IS NULL OR jsonb_typeof(v)='null' THEN RETURN nullable;END IF;
 IF jsonb_typeof(v)<>'string' OR v#>>'{}'!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RETURN false;END IF;
 RETURN to_char((v#>>'{}')::date,'YYYY-MM-DD')=v#>>'{}';
 EXCEPTION WHEN others THEN RETURN false;
END $$;
-- Objeto de datos plano: claves permitidas y valores texto (o nulo).
CREATE FUNCTION public.grh_archive_data_ok_v1(v jsonb,keys text[]) RETURNS boolean LANGUAGE sql IMMUTABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT jsonb_typeof(v)='object' AND NOT EXISTS(SELECT 1 FROM jsonb_each(v) e WHERE NOT(e.key=ANY(keys)) OR NOT public.grh_archive_text_ok_v1(e.value,300,true))
$$;
-- Un recibo: [legajo,año,mes,tipo,fechaPago,convenio,centroCosto,sector,lugarPago,[[concepto,cantidad,importe],…]].
CREATE FUNCTION public.grh_archive_receipt_ok_v1(r jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT coalesce(jsonb_typeof(r)='array' AND jsonb_array_length(r)=10 AND jsonb_typeof(r->0)='string' AND r->>0~'^[0-9]{1,9}$'
  AND jsonb_typeof(r->1)='string' AND r->>1~'^[0-9]{1,4}$' AND jsonb_typeof(r->2)='string' AND r->>2~'^([1-9]|1[0-2])$'
  AND jsonb_typeof(r->3)='string' AND r->>3~'^[A-Z]$' AND public.grh_archive_day_ok_v1(r->4,false)
  AND public.grh_archive_text_ok_v1(r->5,20,true) AND public.grh_archive_text_ok_v1(r->6,20,true) AND public.grh_archive_text_ok_v1(r->7,20,true) AND public.grh_archive_text_ok_v1(r->8,20,true)
  AND jsonb_typeof(r->9)='array' AND jsonb_array_length(r->9) BETWEEN 1 AND 1000
  AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(r->9) l WHERE NOT(jsonb_typeof(l)='array' AND jsonb_array_length(l)=3
   AND jsonb_typeof(l->0)='string' AND l->>0~'^[0-9A-Za-z]{1,10}$' AND jsonb_typeof(l->1)='string' AND l->>1~'^-?[0-9]{1,12}(\.[0-9]{1,4})?$'
   AND jsonb_typeof(l->2)='string' AND l->>2~'^-?[0-9]{1,13}\.[0-9]{2}$')),false)
$$;
CREATE FUNCTION public.grh_archive_hash_v1(v text) RETURNS text LANGUAGE sql IMMUTABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT encode(sha256(convert_to(v,'UTF8')),'hex')
$$;
CREATE FUNCTION public.grh_archive_lock_v1(tid uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN IF NOT pg_try_advisory_xact_lock(hashtextextended('grh-archive:v1:'||tid::text,0)) THEN RAISE EXCEPTION 'GRH_ARCHIVE_BUSY';END IF;END $$;
-- Recuento de lo guardado (para aprobar) en los mismos términos del manifiesto.
CREATE FUNCTION public.grh_archive_recount_v1(iid uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 -- Meses «regulares»: año de 4 cifras, entre 01/2000 y el mes siguiente al respaldo, a no más de un año de la fecha de pago.
 SELECT jsonb_build_object('receipts',r.n,'lines',r.lines,'amountCents',r.cents::text,'legajos',r.legajos,'months',r.months,'firstPeriod',r.first_period,'lastPeriod',r.last_period,
  'regularFirstPeriod',r.regular_first,'regularLastPeriod',r.regular_last,'anomalousPeriods',r.n-r.regular_n,
  'employees',(SELECT count(*) FROM public.grh_archive_employee WHERE import_id=iid),'history',(SELECT count(*) FROM public.grh_archive_history WHERE import_id=iid),
  'parts',(SELECT count(*) FROM public.grh_archive_part WHERE import_id=iid))
 FROM(SELECT count(*) n,coalesce(sum(line_count),0) lines,coalesce(sum(amount_cents),0) cents,count(DISTINCT legajo) legajos,count(DISTINCT period) months,min(period) first_period,max(period) last_period,
  min(period) FILTER(WHERE ok) regular_first,max(period) FILTER(WHERE ok) regular_last,count(*) FILTER(WHERE ok) regular_n
  FROM(SELECT x.*,length(x.grh_year)=4 AND x.period BETWEEN '2000-01' AND coalesce(to_char(i.source_completed_on+interval '1 month','YYYY-MM'),'2099-12') AND abs(x.grh_year::integer-extract(year FROM x.paid_on)::integer)<=1 ok
   FROM public.grh_archive_receipt x JOIN public.grh_archive_import i ON i.id=x.import_id WHERE x.import_id=iid) y) r
$$;
-- Estado de una importación para la pantalla.
CREATE FUNCTION public.grh_archive_summary_v1(ctx jsonb,i public.grh_archive_import) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE d public.grh_archive_decision;received integer;seqs jsonb;state text;
BEGIN
 SELECT * INTO d FROM public.grh_archive_decision WHERE import_id=i.id;
 SELECT count(*),coalesce(jsonb_agg(seq ORDER BY seq),'[]') INTO received,seqs FROM public.grh_archive_part WHERE import_id=i.id;
 state:=CASE WHEN d.command='approve' THEN 'approved' WHEN d.command='reject' THEN 'rejected' WHEN received<i.part_count THEN 'uploading' ELSE 'ready' END;
 RETURN jsonb_build_object('id',i.id,'state',state,'source',jsonb_build_object('sha256',i.source_sha256,'name',i.source_name,'kind',i.source_kind,'completedOn',i.source_completed_on,'database',i.source_database,'company',i.company_code),
  'manifest',i.manifest - 'parts','manifestSha256',i.manifest_sha256,'partCount',i.part_count,'partsReceived',received,'receivedSeqs',CASE WHEN state='uploading' THEN seqs ELSE '[]'::jsonb END,
  'importedBy',i.actor_label,'importedAt',i.recorded_at,'mine',i.actor_membership_id=(ctx->>'membershipId')::uuid,
  'canUpload',state='uploading' AND i.actor_membership_id=(ctx->>'membershipId')::uuid AND public.grh_archive_can_v1(ctx,'payroll.receipt.prepare'),
  'canReview',state='ready' AND public.grh_archive_can_v1(ctx,'payroll.receipt.approve') AND i.actor_membership_id<>(ctx->>'membershipId')::uuid AND i.actor_person_id<>(ctx->>'actorPersonId')::uuid AND i.actor_email<>ctx->>'actorEmail',
  'decision',CASE WHEN d.id IS NULL THEN NULL ELSE jsonb_build_object('command',d.command,'by',d.actor_label,'at',d.recorded_at,'verification',d.verification) END);
END $$;
-- Pantalla: importaciones, archivo vigente, permisos y últimas lecturas (estas sólo para quien aprueba).
CREATE FUNCTION public.grh_archive_status_v1(p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE ctx jsonb:=public.grh_archive_context_v1(p,'read');tid uuid:=(ctx->>'tenantId')::uuid;imports jsonb;active uuid;reads jsonb:='[]';
BEGIN
 SELECT coalesce(jsonb_agg(public.grh_archive_summary_v1(ctx,i) ORDER BY i.recorded_at DESC),'[]') INTO imports FROM public.grh_archive_import i WHERE i.tenant_id=tid;
 SELECT import_id INTO active FROM public.grh_archive_decision WHERE tenant_id=tid AND command='approve';
 IF public.grh_archive_can_v1(ctx,'payroll.receipt.approve') THEN
  SELECT coalesce(jsonb_agg(jsonb_build_object('kind',a.kind,'legajo',a.legajo,'period',a.period,'runType',a.run_type,'results',a.result_count,'by',a.actor_label,'at',a.recorded_at) ORDER BY a.recorded_at DESC),'[]') INTO reads
  FROM(SELECT * FROM public.grh_archive_read_audit WHERE tenant_id=tid ORDER BY recorded_at DESC LIMIT 50) a;
 END IF;
 RETURN jsonb_build_object('version','grh-archive-status.v1','activeImportId',active,'imports',imports,'recentReads',reads,
  'readCount',(SELECT count(*) FROM public.grh_archive_read_audit WHERE tenant_id=tid),
  'permissions',jsonb_build_object('canImport',public.grh_archive_can_v1(ctx,'payroll.receipt.prepare'),'canReview',public.grh_archive_can_v1(ctx,'payroll.receipt.approve')));
END $$;
-- Inicio de una importación: procedencia + manifiesto + catálogo de conceptos + liquidaciones del respaldo.
CREATE FUNCTION public.grh_archive_start_v1(p jsonb,body jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE ctx jsonb;tid uuid;m jsonb:=body->'manifest';s jsonb:=body->'source';prior public.grh_archive_import;iid uuid;msha text;n integer;
BEGIN
 IF jsonb_typeof(body) IS DISTINCT FROM 'object' OR (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(body) k)<>ARRAY['concepts','manifest','runs','source','version']
  OR body->>'version' IS DISTINCT FROM 'grh-archive.v1' OR jsonb_typeof(s) IS DISTINCT FROM 'object' OR jsonb_typeof(m) IS DISTINCT FROM 'object'
  OR (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(s) k)<>ARRAY['company','completedOn','database','kind','name','sha256']
  OR s->>'sha256' IS NULL OR s->>'sha256'!~'^[a-f0-9]{64}$' OR NOT public.grh_archive_text_ok_v1(s->'name',200,false) OR length(s->>'name')<1 OR coalesce(s->>'kind' IN('sql_gz','sqlite_cache'),false) IS NOT TRUE
  OR NOT public.grh_archive_day_ok_v1(s->'completedOn',true) OR NOT public.grh_archive_text_ok_v1(s->'database',80,true) OR coalesce(s->>'company'~'^[0-9A-Za-z]{1,10}$',false) IS NOT TRUE
  OR (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(m) k)<>ARRAY['amountCents','anomalousPeriods','concepts','employees','firstPeriod','history','lastPeriod','legajos','lines','mixedEncuadre','months','parts','receipts','regularFirstPeriod','regularLastPeriod','runs','version']
  OR m->>'version' IS DISTINCT FROM 'grh-archive-manifest.v1' OR jsonb_typeof(m->'amountCents')<>'string' OR m->>'amountCents'!~'^-?[0-9]{1,20}$'
  OR EXISTS(SELECT 1 FROM unnest(ARRAY['receipts','lines','legajos','months','employees','history','runs','concepts','anomalousPeriods','mixedEncuadre']) k WHERE jsonb_typeof(m->k)<>'number' OR (m->>k)!~'^[0-9]{1,9}$')
  OR coalesce(m->>'firstPeriod'~'^[0-9]{4}-(0[1-9]|1[0-2])$' AND m->>'lastPeriod'~'^[0-9]{4}-(0[1-9]|1[0-2])$',false) IS NOT TRUE
  OR jsonb_typeof(m->'regularFirstPeriod') NOT IN('string','null') OR jsonb_typeof(m->'regularLastPeriod') NOT IN('string','null') OR m->>'regularFirstPeriod'!~'^20[0-9]{2}-(0[1-9]|1[0-2])$' OR m->>'regularLastPeriod'!~'^20[0-9]{2}-(0[1-9]|1[0-2])$'
  OR jsonb_typeof(m->'parts')<>'array' OR jsonb_array_length(m->'parts') NOT BETWEEN 1 AND 5000
  OR EXISTS(SELECT 1 FROM jsonb_array_elements(m->'parts') x WHERE NOT(jsonb_typeof(x)='array' AND jsonb_array_length(x)=3 AND coalesce(x->>0 IN('employees','history','receipts'),false)
   AND jsonb_typeof(x->1)='number' AND (x->>1)~'^[0-9]{1,5}$' AND (x->>1)::integer BETWEEN 1 AND 20000 AND jsonb_typeof(x->2)='string' AND x->>2~'^[a-f0-9]{64}$'))
  OR jsonb_typeof(body->'concepts')<>'object' OR (SELECT count(*) FROM jsonb_object_keys(body->'concepts'))>5000
  OR EXISTS(SELECT 1 FROM jsonb_each(body->'concepts') c WHERE c.key!~'^[0-9A-Za-z]{1,10}$' OR NOT(jsonb_typeof(c.value)='array' AND jsonb_array_length(c.value)=3
   AND public.grh_archive_text_ok_v1(c.value->0,120,true) AND public.grh_archive_text_ok_v1(c.value->1,4,true) AND public.grh_archive_text_ok_v1(c.value->2,10,true)))
  OR jsonb_typeof(body->'runs')<>'array' OR jsonb_array_length(body->'runs')>20000
  OR EXISTS(SELECT 1 FROM jsonb_array_elements(body->'runs') r WHERE NOT(jsonb_typeof(r)='array' AND jsonb_array_length(r)=6 AND r->>0~'^[0-9]{1,4}$' AND r->>1~'^([1-9]|1[0-2])$' AND r->>2~'^[A-Z]$'
   AND public.grh_archive_day_ok_v1(r->3,true) AND public.grh_archive_text_ok_v1(r->4,4,true) AND public.grh_archive_data_ok_v1(r->5,ARRAY['taxable','exempt','deductions','net','employer','legajos','records'])))
  OR (m->>'concepts')::integer<>(SELECT count(*) FROM jsonb_object_keys(body->'concepts')) OR (m->>'runs')::integer<>jsonb_array_length(body->'runs')
  OR (m->>'receipts')::integer<>coalesce((SELECT sum((x->>1)::integer) FROM jsonb_array_elements(m->'parts') x WHERE x->>0='receipts'),0)
  OR (m->>'employees')::integer<>coalesce((SELECT sum((x->>1)::integer) FROM jsonb_array_elements(m->'parts') x WHERE x->>0='employees'),0)
  OR (m->>'history')::integer<>coalesce((SELECT sum((x->>1)::integer) FROM jsonb_array_elements(m->'parts') x WHERE x->>0='history'),0)
  OR (m->>'receipts')::integer<1 OR octet_length(body::text)>3145728
 THEN RAISE EXCEPTION 'GRH_ARCHIVE_INPUT_INVALID';END IF;
 ctx:=public.grh_archive_context_v1(p,'prepare');tid:=(ctx->>'tenantId')::uuid;
 PERFORM public.grh_archive_lock_v1(tid);msha:=public.grh_archive_hash_v1(m::text);
 IF EXISTS(SELECT 1 FROM public.grh_archive_decision WHERE tenant_id=tid AND command='approve') THEN RAISE EXCEPTION 'GRH_ARCHIVE_ALREADY_APPROVED';END IF;
 SELECT i.* INTO prior FROM public.grh_archive_import i WHERE i.tenant_id=tid AND i.source_sha256=s->>'sha256' AND NOT EXISTS(SELECT 1 FROM public.grh_archive_decision d WHERE d.import_id=i.id AND d.command='reject');
 IF FOUND THEN
  -- La misma persona retoma la misma importación (mismo manifiesto): se devuelve la existente.
  IF prior.actor_membership_id=(ctx->>'membershipId')::uuid AND prior.manifest_sha256=msha THEN RETURN jsonb_build_object('version','grh-archive-start.v1','importId',prior.id,'resumed',true,'summary',public.grh_archive_summary_v1(ctx,prior));END IF;
  RAISE EXCEPTION 'GRH_ARCHIVE_IN_PROGRESS';
 END IF;
 SELECT count(*) INTO n FROM public.grh_archive_import WHERE tenant_id=tid;IF n>=5 THEN RAISE EXCEPTION 'GRH_ARCHIVE_LIMIT';END IF;
 IF EXISTS(SELECT 1 FROM public.grh_archive_import i WHERE i.tenant_id=tid AND NOT EXISTS(SELECT 1 FROM public.grh_archive_decision d WHERE d.import_id=i.id)) THEN RAISE EXCEPTION 'GRH_ARCHIVE_IN_PROGRESS';END IF;
 iid:=gen_random_uuid();
 INSERT INTO public.grh_archive_import(id,tenant_id,source_sha256,source_name,source_kind,source_completed_on,source_database,company_code,manifest,manifest_sha256,concepts,runs,part_count,actor_membership_id,actor_person_id,actor_email,actor_label,release_sha)
 VALUES(iid,tid,s->>'sha256',s->>'name',s->>'kind',(s->>'completedOn')::date,s->>'database',s->>'company',m,msha,body->'concepts',body->'runs',jsonb_array_length(m->'parts'),
  (ctx->>'membershipId')::uuid,(ctx->>'actorPersonId')::uuid,ctx->>'actorEmail',coalesce(nullif(ctx->>'actorLabel',''),'Autoridad municipal'),p->>'releaseSha');
 SELECT * INTO prior FROM public.grh_archive_import WHERE id=iid;
 RETURN jsonb_build_object('version','grh-archive-start.v1','importId',iid,'resumed',false,'summary',public.grh_archive_summary_v1(ctx,prior));
END $$;
-- Una parte: el texto JSON exacto cuya huella declaró el manifiesto. Repetir la misma parte no cambia nada.
CREATE FUNCTION public.grh_archive_part_v1(p jsonb,iid uuid,part_seq integer,data text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE ctx jsonb;i public.grh_archive_import;declared jsonb;kind text;sha text;rows_value jsonb;n integer;bad integer;lines_n integer:=0;cents numeric:=0;prior public.grh_archive_part;
BEGIN
 IF iid IS NULL OR part_seq IS NULL OR part_seq<0 OR data IS NULL OR octet_length(data)>3145728 THEN RAISE EXCEPTION 'GRH_ARCHIVE_INPUT_INVALID';END IF;
 ctx:=public.grh_archive_context_v1(p,'prepare');
 SELECT * INTO i FROM public.grh_archive_import WHERE id=iid AND tenant_id=(ctx->>'tenantId')::uuid;IF NOT FOUND THEN RAISE EXCEPTION 'GRH_ARCHIVE_NOT_FOUND';END IF;
 IF i.actor_membership_id<>(ctx->>'membershipId')::uuid THEN RAISE EXCEPTION 'GRH_ARCHIVE_FORBIDDEN';END IF;
 IF EXISTS(SELECT 1 FROM public.grh_archive_decision WHERE import_id=iid) THEN RAISE EXCEPTION 'GRH_ARCHIVE_DECIDED';END IF;
 declared:=i.manifest->'parts'->part_seq;IF declared IS NULL THEN RAISE EXCEPTION 'GRH_ARCHIVE_INPUT_INVALID';END IF;
 kind:=declared->>0;sha:=public.grh_archive_hash_v1(data);
 IF sha<>declared->>2 THEN RAISE EXCEPTION 'GRH_ARCHIVE_PART_MISMATCH';END IF;
 SELECT * INTO prior FROM public.grh_archive_part WHERE import_id=iid AND seq=part_seq;
 IF FOUND THEN RETURN jsonb_build_object('version','grh-archive-part.v1','importId',iid,'seq',part_seq,'rows',prior.row_count,'replayed',true);END IF;
 BEGIN rows_value:=data::jsonb;EXCEPTION WHEN others THEN RAISE EXCEPTION 'GRH_ARCHIVE_INPUT_INVALID';END;
 IF jsonb_typeof(rows_value)<>'array' THEN RAISE EXCEPTION 'GRH_ARCHIVE_INPUT_INVALID';END IF;
 n:=jsonb_array_length(rows_value);IF n<>(declared->>1)::integer THEN RAISE EXCEPTION 'GRH_ARCHIVE_PART_MISMATCH';END IF;
 IF kind='receipts' THEN
  SELECT count(*) INTO bad FROM jsonb_array_elements(rows_value) r WHERE NOT public.grh_archive_receipt_ok_v1(r);
  IF bad>0 THEN RAISE EXCEPTION 'GRH_ARCHIVE_INPUT_INVALID';END IF;
  INSERT INTO public.grh_archive_receipt(import_id,legajo,grh_year,grh_month,period,run_type,paid_on,agreement,cost_center,sector,pay_place,line_count,amount_cents,net_payable,lines)
  SELECT iid,(r->>0)::integer,r->>1,(r->>2)::smallint,lpad(r->>1,4,'0')||'-'||lpad(r->>2,2,'0'),r->>3,(r->>4)::date,r->>5,r->>6,r->>7,r->>8,jsonb_array_length(r->9),
   (SELECT sum(((l->>2)::numeric*100)::bigint) FROM jsonb_array_elements(r->9) l),
   (SELECT (l->>2)::numeric FROM jsonb_array_elements(r->9) l WHERE l->>0='999' LIMIT 1),r->9
  FROM jsonb_array_elements(rows_value) r;
  SELECT coalesce(sum(jsonb_array_length(r->9)),0),coalesce(sum((SELECT sum(((l->>2)::numeric*100)::bigint) FROM jsonb_array_elements(r->9) l)),0) INTO lines_n,cents FROM jsonb_array_elements(rows_value) r;
 ELSIF kind='employees' THEN
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(rows_value) r WHERE NOT(jsonb_typeof(r)='array' AND jsonb_array_length(r)=2 AND jsonb_typeof(r->0)='string' AND r->>0~'^[0-9]{1,9}$'
   AND public.grh_archive_data_ok_v1(r->1,ARRAY['name','cuil','documentNumber','entryDate','exitDate','agreement','category','sector','costCenter']))) THEN RAISE EXCEPTION 'GRH_ARCHIVE_INPUT_INVALID';END IF;
  INSERT INTO public.grh_archive_employee(import_id,legajo,data) SELECT iid,(r->>0)::integer,r->1 FROM jsonb_array_elements(rows_value) r;
 ELSE
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(rows_value) r WHERE NOT(jsonb_typeof(r)='array' AND jsonb_array_length(r)=7 AND jsonb_typeof(r->0)='string' AND r->>0~'^[0-9A-Za-z-]{1,20}$'
   AND jsonb_typeof(r->1)='string' AND r->>1~'^[0-9]{1,9}$' AND jsonb_typeof(r->2)='string' AND r->>2~'^[0-9]{1,4}$' AND jsonb_typeof(r->3)='string' AND r->>3~'^([1-9]|1[0-2])$'
   AND jsonb_typeof(r->4)='string' AND r->>4~'^[A-Z]$' AND public.grh_archive_day_ok_v1(r->5,true)
   AND public.grh_archive_data_ok_v1(r->6,ARRAY['agreementId','agreement','category','position','budgetStructure','budgetDetail','distributionId','distribution','area','name']))) THEN RAISE EXCEPTION 'GRH_ARCHIVE_INPUT_INVALID';END IF;
  INSERT INTO public.grh_archive_history(import_id,source_id,legajo,grh_year,grh_month,period,run_type,paid_on,data)
  SELECT iid,r->>0,(r->>1)::integer,r->>2,(r->>3)::smallint,lpad(r->>2,4,'0')||'-'||lpad(r->>3,2,'0'),r->>4,(r->>5)::date,r->6 FROM jsonb_array_elements(rows_value) r;
 END IF;
 INSERT INTO public.grh_archive_part(import_id,seq,kind,row_count,line_count,amount_cents,sha256,actor_membership_id) VALUES(iid,part_seq,kind,n,lines_n,cents,sha,(ctx->>'membershipId')::uuid);
 RETURN jsonb_build_object('version','grh-archive-part.v1','importId',iid,'seq',part_seq,'rows',n,'replayed',false);
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'GRH_ARCHIVE_DUPLICATE_ROW';
END $$;
-- Decisión independiente. Aprobar exige partes completas y que el recuento del servidor coincida con el manifiesto.
CREATE FUNCTION public.grh_archive_decide_v1(p jsonb,iid uuid,cmd text,source_sha text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE ctx jsonb;i public.grh_archive_import;counted jsonb;expected jsonb;ok boolean;missing integer;bad_parts integer;
BEGIN
 IF iid IS NULL OR coalesce(cmd IN('approve','reject'),false) IS NOT TRUE OR coalesce(source_sha~'^[a-f0-9]{64}$',false) IS NOT TRUE THEN RAISE EXCEPTION 'GRH_ARCHIVE_INPUT_INVALID';END IF;
 ctx:=public.grh_archive_context_v1(p,'approve');PERFORM public.grh_archive_lock_v1((ctx->>'tenantId')::uuid);
 SELECT * INTO i FROM public.grh_archive_import WHERE id=iid AND tenant_id=(ctx->>'tenantId')::uuid;IF NOT FOUND THEN RAISE EXCEPTION 'GRH_ARCHIVE_NOT_FOUND';END IF;
 IF i.source_sha256<>source_sha THEN RAISE EXCEPTION 'GRH_ARCHIVE_STATE_CHANGED';END IF;
 IF EXISTS(SELECT 1 FROM public.grh_archive_decision WHERE import_id=iid) THEN RAISE EXCEPTION 'GRH_ARCHIVE_DECIDED';END IF;
 IF i.actor_membership_id=(ctx->>'membershipId')::uuid OR i.actor_person_id=(ctx->>'actorPersonId')::uuid OR i.actor_email=ctx->>'actorEmail' THEN RAISE EXCEPTION 'GRH_ARCHIVE_INDEPENDENT_REQUIRED';END IF;
 SELECT i.part_count-count(*) INTO missing FROM public.grh_archive_part WHERE import_id=iid;
 SELECT count(*) INTO bad_parts FROM public.grh_archive_part x WHERE x.import_id=iid AND x.sha256 IS DISTINCT FROM i.manifest->'parts'->x.seq->>2;
 counted:=public.grh_archive_recount_v1(iid);
 expected:=jsonb_build_object('receipts',i.manifest->'receipts','lines',i.manifest->'lines','amountCents',i.manifest->'amountCents','legajos',i.manifest->'legajos','months',i.manifest->'months',
  'firstPeriod',i.manifest->'firstPeriod','lastPeriod',i.manifest->'lastPeriod','regularFirstPeriod',i.manifest->'regularFirstPeriod','regularLastPeriod',i.manifest->'regularLastPeriod','anomalousPeriods',i.manifest->'anomalousPeriods','employees',i.manifest->'employees','history',i.manifest->'history','parts',i.part_count);
 ok:=missing=0 AND bad_parts=0 AND counted=expected;
 IF cmd='approve' AND NOT ok THEN RAISE EXCEPTION 'GRH_ARCHIVE_VERIFY_FAILED';END IF;
 INSERT INTO public.grh_archive_decision(import_id,tenant_id,command,verification,actor_membership_id,actor_person_id,actor_email,actor_label,release_sha)
 VALUES(iid,i.tenant_id,cmd,jsonb_build_object('matches',ok,'counted',counted,'expected',expected,'missingParts',missing),(ctx->>'membershipId')::uuid,(ctx->>'actorPersonId')::uuid,ctx->>'actorEmail',coalesce(nullif(ctx->>'actorLabel',''),'Autoridad municipal'),p->>'releaseSha');
 SELECT * INTO i FROM public.grh_archive_import WHERE id=iid;
 RETURN jsonb_build_object('version','grh-archive-decision.v1','importId',iid,'command',cmd,'matches',ok,'summary',public.grh_archive_summary_v1(ctx,i));
END $$;
-- Qué importación se lee: la aprobada; una sin decidir sólo para quien la importó o puede aprobarla (para revisarla).
CREATE FUNCTION public.grh_archive_readable_v1(ctx jsonb,iid uuid) RETURNS public.grh_archive_import LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE i public.grh_archive_import;d public.grh_archive_decision;
BEGIN
 IF iid IS NULL THEN SELECT import_id INTO iid FROM public.grh_archive_decision WHERE tenant_id=(ctx->>'tenantId')::uuid AND command='approve';IF iid IS NULL THEN RAISE EXCEPTION 'GRH_ARCHIVE_NOT_APPROVED';END IF;END IF;
 SELECT * INTO i FROM public.grh_archive_import WHERE id=iid AND tenant_id=(ctx->>'tenantId')::uuid;IF NOT FOUND THEN RAISE EXCEPTION 'GRH_ARCHIVE_NOT_FOUND';END IF;
 SELECT * INTO d FROM public.grh_archive_decision WHERE import_id=iid;
 IF d.command='approve' THEN RETURN i;END IF;
 IF d.command IS NULL AND(i.actor_membership_id=(ctx->>'membershipId')::uuid AND public.grh_archive_can_v1(ctx,'payroll.receipt.prepare') OR public.grh_archive_can_v1(ctx,'payroll.receipt.approve')) THEN RETURN i;END IF;
 RAISE EXCEPTION 'GRH_ARCHIVE_NOT_APPROVED';
END $$;
CREATE FUNCTION public.grh_archive_provenance_v1(i public.grh_archive_import) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT jsonb_build_object('label','Fuente: GRH (histórico)','importId',i.id,'sourceSha256',i.source_sha256,'sourceName',i.source_name,'sourceCompletedOn',i.source_completed_on,'company',i.company_code,
  'importedBy',i.actor_label,'importedAt',i.recorded_at,'approved',d.command='approve','approvedBy',CASE WHEN d.command='approve' THEN d.actor_label END,'approvedAt',CASE WHEN d.command='approve' THEN d.recorded_at END)
 FROM(SELECT i.id) x LEFT JOIN public.grh_archive_decision d ON d.import_id=i.id
$$;
CREATE FUNCTION public.grh_archive_audit_v1(ctx jsonb,iid uuid,kind text,legajo_value integer,period_value text,type_value text,results integer) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 INSERT INTO public.grh_archive_read_audit(tenant_id,import_id,kind,legajo,period,run_type,result_count,actor_membership_id,actor_person_id,actor_email,actor_label)
 VALUES((ctx->>'tenantId')::uuid,iid,kind,legajo_value,period_value,type_value,results,(ctx->>'membershipId')::uuid,(ctx->>'actorPersonId')::uuid,coalesce(ctx->>'actorEmail',''),coalesce(nullif(ctx->>'actorLabel',''),'Autoridad municipal'))
$$;
-- Búsqueda por legajo y/o período (aaaa-mm) y/o tipo: hasta 200 recibos por página, más recientes primero.
CREATE FUNCTION public.grh_archive_search_v1(p jsonb,iid uuid,legajo_value integer,period_value text,type_value text,page_value integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE ctx jsonb:=public.grh_archive_context_v1(p,'read');i public.grh_archive_import;items jsonb;total integer;
BEGIN
 IF legajo_value IS NULL AND period_value IS NULL OR legajo_value<0 OR period_value!~'^[0-9]{4}-(0[1-9]|1[0-2])$' OR type_value!~'^[A-Z]$' OR coalesce(page_value,0) NOT BETWEEN 0 AND 10000 THEN RAISE EXCEPTION 'GRH_ARCHIVE_INPUT_INVALID';END IF;
 i:=public.grh_archive_readable_v1(ctx,iid);
 SELECT count(*) INTO total FROM public.grh_archive_receipt r WHERE r.import_id=i.id AND(legajo_value IS NULL OR r.legajo=legajo_value) AND(period_value IS NULL OR r.period=period_value) AND(type_value IS NULL OR r.run_type=type_value);
 SELECT coalesce(jsonb_agg(jsonb_build_object('legajo',x.legajo,'name',e.data->>'name','period',x.period,'year',x.grh_year,'month',x.grh_month,'runType',x.run_type,'paidOn',x.paid_on,'agreement',x.agreement,'lines',x.line_count,'netPayable',x.net_payable::text) ORDER BY x.period DESC,x.paid_on DESC,x.run_type,x.legajo),'[]') INTO items
 FROM(SELECT * FROM public.grh_archive_receipt r WHERE r.import_id=i.id AND(legajo_value IS NULL OR r.legajo=legajo_value) AND(period_value IS NULL OR r.period=period_value) AND(type_value IS NULL OR r.run_type=type_value)
  ORDER BY r.period DESC,r.paid_on DESC,r.run_type,r.legajo LIMIT 200 OFFSET 200*coalesce(page_value,0)) x LEFT JOIN public.grh_archive_employee e ON e.import_id=i.id AND e.legajo=x.legajo;
 PERFORM public.grh_archive_audit_v1(ctx,i.id,'search',legajo_value,period_value,type_value,jsonb_array_length(items));
 RETURN jsonb_build_object('version','grh-archive-search.v1','provenance',public.grh_archive_provenance_v1(i),'total',total,'page',coalesce(page_value,0),'pageSize',200,'items',items,
  'employee',CASE WHEN legajo_value IS NULL THEN NULL ELSE (SELECT data FROM public.grh_archive_employee WHERE import_id=i.id AND legajo=legajo_value) END);
END $$;
-- Recibo histórico completo: líneas con descripción del concepto, legajo a esa fecha y procedencia.
CREATE FUNCTION public.grh_archive_receipt_v1(p jsonb,iid uuid,legajo_value integer,year_value text,month_value integer,type_value text,paid_value date) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE ctx jsonb:=public.grh_archive_context_v1(p,'read');i public.grh_archive_import;r public.grh_archive_receipt;h public.grh_archive_history;lines jsonb;run jsonb;
BEGIN
 IF legajo_value IS NULL OR legajo_value<0 OR coalesce(year_value~'^[0-9]{1,4}$',false) IS NOT TRUE OR coalesce(month_value BETWEEN 1 AND 12,false) IS NOT TRUE OR coalesce(type_value~'^[A-Z]$',false) IS NOT TRUE OR paid_value IS NULL THEN RAISE EXCEPTION 'GRH_ARCHIVE_INPUT_INVALID';END IF;
 i:=public.grh_archive_readable_v1(ctx,iid);
 SELECT * INTO r FROM public.grh_archive_receipt WHERE import_id=i.id AND legajo=legajo_value AND grh_year=year_value AND grh_month=month_value AND run_type=type_value AND paid_on=paid_value;
 IF NOT FOUND THEN RAISE EXCEPTION 'GRH_ARCHIVE_NOT_FOUND';END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('code',l->>0,'name',i.concepts->(l->>0)->>0,'type',i.concepts->(l->>0)->>1,'group',i.concepts->(l->>0)->>2,'quantity',l->>1,'amount',l->>2) ORDER BY o),'[]') INTO lines
 FROM jsonb_array_elements(r.lines) WITH ORDINALITY t(l,o);
 SELECT * INTO h FROM public.grh_archive_history WHERE import_id=i.id AND legajo=legajo_value AND(period<r.period OR period=r.period AND coalesce(paid_on,r.paid_on)<=r.paid_on) ORDER BY period DESC,paid_on DESC NULLS LAST LIMIT 1;
 SELECT x INTO run FROM jsonb_array_elements(i.runs) x WHERE x->>0=r.grh_year AND (x->>1)::integer=r.grh_month AND x->>2=r.run_type AND x->>3=to_char(r.paid_on,'YYYY-MM-DD') LIMIT 1;
 PERFORM public.grh_archive_audit_v1(ctx,i.id,'receipt',legajo_value,r.period,type_value,1);
 RETURN jsonb_build_object('version','grh-archive-receipt.v1','provenance',public.grh_archive_provenance_v1(i),
  'receipt',jsonb_build_object('legajo',r.legajo,'period',r.period,'year',r.grh_year,'month',r.grh_month,'runType',r.run_type,'paidOn',r.paid_on,'agreement',r.agreement,'costCenter',r.cost_center,'sector',r.sector,'payPlace',r.pay_place,'lineCount',r.line_count,'netPayable',r.net_payable::text,'lines',lines),
  'employee',(SELECT data FROM public.grh_archive_employee WHERE import_id=i.id AND legajo=legajo_value),
  'atDate',CASE WHEN h.source_id IS NULL THEN NULL ELSE jsonb_build_object('period',h.period,'runType',h.run_type,'paidOn',h.paid_on,'data',h.data) END,
  'run',CASE WHEN run IS NULL THEN NULL ELSE jsonb_build_object('closed',run->>4,'totals',run->5) END);
END $$;
DO $grants$
DECLARE f text;
BEGIN
 FOREACH f IN ARRAY ARRAY['public.grh_archive_status_v1(jsonb)','public.grh_archive_start_v1(jsonb,jsonb)','public.grh_archive_part_v1(jsonb,uuid,integer,text)','public.grh_archive_decide_v1(jsonb,uuid,text,text)',
  'public.grh_archive_search_v1(jsonb,uuid,integer,text,text,integer)','public.grh_archive_receipt_v1(jsonb,uuid,integer,text,integer,text,date)'] LOOP
  EXECUTE 'REVOKE ALL ON FUNCTION '||f||' FROM PUBLIC';
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='municontrol_actions_runtime_app') THEN EXECUTE 'GRANT EXECUTE ON FUNCTION '||f||' TO municontrol_actions_runtime_app';END IF;
 END LOOP;
 FOREACH f IN ARRAY ARRAY['public.grh_archive_immutable_v1()','public.grh_archive_context_v1(jsonb,text)','public.grh_archive_can_v1(jsonb,text)','public.grh_archive_text_ok_v1(jsonb,integer,boolean)','public.grh_archive_day_ok_v1(jsonb,boolean)',
  'public.grh_archive_data_ok_v1(jsonb,text[])','public.grh_archive_receipt_ok_v1(jsonb)','public.grh_archive_hash_v1(text)','public.grh_archive_lock_v1(uuid)','public.grh_archive_recount_v1(uuid)',
  'public.grh_archive_summary_v1(jsonb,public.grh_archive_import)','public.grh_archive_readable_v1(jsonb,uuid)','public.grh_archive_provenance_v1(public.grh_archive_import)',
  'public.grh_archive_audit_v1(jsonb,uuid,text,integer,text,text,integer)'] LOOP
  EXECUTE 'REVOKE ALL ON FUNCTION '||f||' FROM PUBLIC';
 END LOOP;
END $grants$;
