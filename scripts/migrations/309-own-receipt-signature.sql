-- 309 · Firma del recibo oficial: firmante municipal (aclaración y cargo) e imagen escaneada de su firma ológrafa.
-- Una persona con permiso de preparar recibos sube la propuesta; OTRA persona con permiso de aprobar recibos la aprueba
-- o la rechaza (distinta membresía, persona y correo). Sólo la última aprobada y no revocada está vigente. Con firma
-- vigente el recibo sale como «Recibo oficial» con la firma impresa y un sello de control; sin firma vigente sigue
-- saliendo como copia para revisión. No es firma digital (Ley 25.506): el campo `kind` deja lugar para ella, pero esta
-- migración sólo admite 'scanned_holograph'. Registro inmutable; no toca recibos ya emitidos ni sus huellas.
-- Sin BEGIN/COMMIT: el instalador de producción la envuelve en una transacción.
DO $m309$ BEGIN
 IF to_regclass('public.own_receipt_signature_event') IS NOT NULL THEN RAISE EXCEPTION 'M309_ALREADY_INSTALLED';END IF;
 IF EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname LIKE 'own_receipt_signature_%') THEN RAISE EXCEPTION 'M309_OBJECT_CONFLICT';END IF;
 IF to_regprocedure('public.own_receipt_context_v1(jsonb,text)') IS NULL OR to_regprocedure('public.action_center_context_has_capability(jsonb,text)') IS NULL
  OR to_regprocedure('public.native_salary_serialized_v1(jsonb)') IS NULL OR to_regprocedure('public.digest(bytea,text)') IS NULL
  OR to_regprocedure('public.own_program_text_v1(jsonb,integer,integer)') IS NULL OR to_regprocedure('public.own_program_exact_v1(jsonb,text[])') IS NULL
  OR to_regclass('public.person_identity') IS NULL THEN RAISE EXCEPTION 'M309_PREREQUISITE';END IF;
END $m309$;
CREATE TABLE public.own_receipt_signature_event(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),tenant_id uuid NOT NULL,
 proposal_id uuid REFERENCES public.own_receipt_signature_event(id),command text NOT NULL CHECK(command IN('propose','approve','reject','revoke')),
 body jsonb NOT NULL CHECK(jsonb_typeof(body)='object' AND octet_length(body::text)<=360000),
 revision integer NOT NULL CHECK(revision BETWEEN 0 AND 100000),
 actor_membership_id uuid NOT NULL,actor_person_id uuid NOT NULL REFERENCES public.person_identity(id),actor_email text NOT NULL CHECK(actor_email=lower(actor_email)),
 actor_session_id uuid NOT NULL,actor_session_version integer NOT NULL CHECK(actor_session_version>0),release_sha text NOT NULL CHECK(release_sha~'^[a-f0-9]{40}$'),actor_label text NOT NULL,
 request_key uuid NOT NULL CHECK(request_key::text~'^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'),request_sha256 text NOT NULL CHECK(request_sha256~'^[a-f0-9]{64}$'),
 receipt jsonb NOT NULL,recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((command IN('propose','revoke'))=(proposal_id IS NULL)),UNIQUE(tenant_id,actor_membership_id,request_key)
);
-- Una sola decisión por propuesta; una sola aprobación o revocación por revisión del municipio.
CREATE UNIQUE INDEX own_receipt_signature_decision ON public.own_receipt_signature_event(proposal_id) WHERE command IN('approve','reject');
CREATE UNIQUE INDEX own_receipt_signature_revision ON public.own_receipt_signature_event(tenant_id,revision) WHERE command IN('approve','revoke');
ALTER TABLE public.own_receipt_signature_event ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.own_receipt_signature_event FROM PUBLIC;
CREATE FUNCTION public.own_receipt_signature_immutable_v1() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$ BEGIN RAISE EXCEPTION 'OWN_RECEIPT_SIGNATURE_IMMUTABLE';END $$;
CREATE TRIGGER own_receipt_signature_immutable BEFORE UPDATE OR DELETE ON public.own_receipt_signature_event FOR EACH ROW EXECUTE FUNCTION public.own_receipt_signature_immutable_v1();
CREATE TRIGGER own_receipt_signature_no_truncate BEFORE TRUNCATE ON public.own_receipt_signature_event FOR EACH STATEMENT EXECUTE FUNCTION public.own_receipt_signature_immutable_v1();
-- Huella del cuerpo con el mismo serializador canónico que verifica el navegador.
CREATE FUNCTION public.own_receipt_signature_hash_v1(v jsonb) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT encode(public.digest(public.native_salary_serialized_v1(v),'sha256'),'hex')
$$;
-- Imagen: JPEG (FFD8…FFD9) de 1 a 196.608 bytes, base64 canónico, huella SHA-256 declarada y medidas declaradas.
CREATE FUNCTION public.own_receipt_signature_image_ok_v1(i jsonb) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE b bytea;
BEGIN
 IF NOT public.own_program_exact_v1(i,ARRAY['mimeType','dataBase64','sha256','width','height']) OR i->>'mimeType' IS DISTINCT FROM 'image/jpeg'
  OR jsonb_typeof(i->'dataBase64') IS DISTINCT FROM 'string' OR jsonb_typeof(i->'sha256') IS DISTINCT FROM 'string' OR i->>'sha256'!~'^[a-f0-9]{64}$'
  OR jsonb_typeof(i->'width') IS DISTINCT FROM 'number' OR jsonb_typeof(i->'height') IS DISTINCT FROM 'number'
  OR (i->>'width')!~'^[0-9]{1,4}$' OR (i->>'height')!~'^[0-9]{1,4}$' OR (i->>'width')::integer NOT BETWEEN 16 AND 4000 OR (i->>'height')::integer NOT BETWEEN 16 AND 4000
  OR length(i->>'dataBase64')>262144 OR i->>'dataBase64'!~'^[A-Za-z0-9+/]+={0,2}$' OR length(i->>'dataBase64')%4<>0 THEN RETURN false;END IF;
 b:=decode(i->>'dataBase64','base64');
 RETURN octet_length(b) BETWEEN 4 AND 196608 AND substring(b FROM 1 FOR 2)='\xffd8'::bytea AND substring(b FROM octet_length(b)-1 FOR 2)='\xffd9'::bytea
  AND replace(encode(b,'base64'),E'\n','')=i->>'dataBase64' AND encode(public.digest(b,'sha256'),'hex')=i->>'sha256';
 EXCEPTION WHEN others THEN RETURN false;
END $$;
CREATE FUNCTION public.own_receipt_signature_lock_v1(ctx jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
BEGIN IF NOT pg_try_advisory_xact_lock(hashtextextended('own-receipt-signature:v1:'||(ctx->>'tenantId'),0)) THEN RAISE EXCEPTION 'OWN_RECEIPT_SIGNATURE_BUSY';END IF;END $$;
CREATE FUNCTION public.own_receipt_signature_revision_v1(tid uuid) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
 SELECT coalesce(max(revision),0) FROM public.own_receipt_signature_event WHERE tenant_id=tid AND command IN('approve','revoke')
$$;
-- Firma vigente: la última aprobación, salvo que después se haya revocado. with_image agrega la imagen (base64).
CREATE FUNCTION public.own_receipt_signature_current_v1(tid uuid,with_image boolean) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE d public.own_receipt_signature_event;p public.own_receipt_signature_event;rev integer:=public.own_receipt_signature_revision_v1(tid);
BEGIN
 SELECT * INTO d FROM public.own_receipt_signature_event WHERE tenant_id=tid AND command IN('approve','revoke') ORDER BY revision DESC LIMIT 1;
 IF d.id IS NULL OR d.command='revoke' THEN RETURN jsonb_build_object('revision',rev,'state','none','signature',NULL,'revokedAt',d.recorded_at,'revokedBy',CASE WHEN d.id IS NULL THEN NULL ELSE d.actor_label END);END IF;
 SELECT * INTO p FROM public.own_receipt_signature_event WHERE id=d.proposal_id;
 RETURN jsonb_build_object('revision',rev,'state','active','revokedAt',NULL,'revokedBy',NULL,'signature',jsonb_build_object('proposalId',p.id,'approvalId',d.id,'kind',p.body->>'kind','signerName',p.body->>'signerName','signerRole',p.body->>'signerRole',
  'imageSha256',p.body#>>'{image,sha256}','width',(p.body#>>'{image,width}')::integer,'height',(p.body#>>'{image,height}')::integer,'authorLabel',p.actor_label,'proposedAt',p.recorded_at,'approvedBy',d.actor_label,'approvedAt',d.recorded_at,'requestSha256',p.request_sha256)
  ||CASE WHEN with_image THEN jsonb_build_object('image',p.body->'image') ELSE '{}'::jsonb END);
END $$;
CREATE FUNCTION public.own_receipt_signature_summary_v1(ctx jsonb,e public.own_receipt_signature_event) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE d public.own_receipt_signature_event;independent boolean;
BEGIN
 SELECT * INTO d FROM public.own_receipt_signature_event WHERE proposal_id=e.id AND command IN('approve','reject');
 independent:=coalesce(public.action_center_context_has_capability(ctx,'payroll.receipt.approve') AND e.actor_membership_id<>(ctx->>'membershipId')::uuid AND e.actor_person_id<>(ctx->>'actorPersonId')::uuid AND e.actor_email<>ctx->>'actorEmail',false);
 RETURN jsonb_build_object('id',e.id,'requestSha256',e.request_sha256,'kind',e.body->>'kind','signerName',e.body->>'signerName','signerRole',e.body->>'signerRole','imageSha256',e.body#>>'{image,sha256}','width',(e.body#>>'{image,width}')::integer,'height',(e.body#>>'{image,height}')::integer,
  'reason',e.body->>'reason','baseRevision',(e.body->>'baseRevision')::integer,'createdAt',e.recorded_at,'authorLabel',e.actor_label,'canReview',d.id IS NULL AND independent,
  'status',CASE d.command WHEN 'approve' THEN 'approved' WHEN 'reject' THEN 'rejected' ELSE 'pending' END,
  'decision',CASE WHEN d.id IS NULL THEN NULL ELSE jsonb_build_object('command',d.command,'reason',d.body->>'reason','actorLabel',d.actor_label,'recordedAt',d.recorded_at,'revision',d.revision) END);
END $$;
-- Lectura de la oficina (preparar o aprobar recibos): firma vigente sin imagen y todas las propuestas.
CREATE FUNCTION public.own_receipt_signature_bootstrap_v1(p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE ctx jsonb;proposals jsonb;
BEGIN
 ctx:=public.own_receipt_context_v1(p,'read');
 IF NOT(public.action_center_context_has_capability(ctx,'payroll.receipt.prepare') OR public.action_center_context_has_capability(ctx,'payroll.receipt.approve')) THEN RAISE EXCEPTION 'OWN_RECEIPT_SIGNATURE_FORBIDDEN';END IF;
 SELECT coalesce(jsonb_agg(public.own_receipt_signature_summary_v1(ctx,e) ORDER BY e.recorded_at DESC,e.id),'[]') INTO proposals FROM public.own_receipt_signature_event e WHERE e.tenant_id=(ctx->>'tenantId')::uuid AND e.command='propose';
 RETURN jsonb_build_object('version','own-receipt-signature.v1','current',public.own_receipt_signature_current_v1((ctx->>'tenantId')::uuid,false),'proposals',proposals,
  'permissions',jsonb_build_object('canPropose',ctx->>'actorPersonId' IS NOT NULL AND public.action_center_context_has_capability(ctx,'payroll.receipt.prepare'),'canReview',ctx->>'actorPersonId' IS NOT NULL AND public.action_center_context_has_capability(ctx,'payroll.receipt.approve')),
  'digitalSignature','not_available');
END $$;
-- Propuesta completa con su imagen, para que la otra persona la vea antes de decidir.
CREATE FUNCTION public.own_receipt_signature_detail_v1(p jsonb,pid uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE ctx jsonb;e public.own_receipt_signature_event;
BEGIN
 ctx:=public.own_receipt_context_v1(p,'read');
 IF NOT(public.action_center_context_has_capability(ctx,'payroll.receipt.prepare') OR public.action_center_context_has_capability(ctx,'payroll.receipt.approve')) THEN RAISE EXCEPTION 'OWN_RECEIPT_SIGNATURE_FORBIDDEN';END IF;
 SELECT * INTO e FROM public.own_receipt_signature_event WHERE id=pid AND command='propose' AND tenant_id=(ctx->>'tenantId')::uuid;IF NOT FOUND THEN RAISE EXCEPTION 'OWN_RECEIPT_SIGNATURE_NOT_FOUND';END IF;
 RETURN jsonb_build_object('version','own-receipt-signature.v1','proposal',public.own_receipt_signature_summary_v1(ctx,e),'body',e.body,'currentRevision',public.own_receipt_signature_revision_v1(e.tenant_id));
END $$;
-- Firma vigente CON imagen para imprimir recibos: la oficina (lectura de recibos) o el agente (mis recibos).
CREATE FUNCTION public.own_receipt_signature_official_v1(p jsonb,mode text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE ctx jsonb;
BEGIN
 IF mode NOT IN('read','self') THEN RAISE EXCEPTION 'OWN_RECEIPT_SIGNATURE_INPUT_INVALID';END IF;
 ctx:=public.own_receipt_context_v1(p,mode);
 RETURN jsonb_build_object('version','own-receipt-signature.v1','current',public.own_receipt_signature_current_v1((ctx->>'tenantId')::uuid,true));
END $$;
CREATE FUNCTION public.own_receipt_signature_attempt_v1(p jsonb,key uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE ctx jsonb;e public.own_receipt_signature_event;
BEGIN
 ctx:=public.own_receipt_context_v1(p,'read');
 SELECT * INTO e FROM public.own_receipt_signature_event WHERE tenant_id=(ctx->>'tenantId')::uuid AND actor_membership_id=(ctx->>'membershipId')::uuid AND request_key=key;
 IF NOT FOUND THEN RAISE EXCEPTION 'OWN_RECEIPT_SIGNATURE_NOT_FOUND';END IF;
 IF e.actor_person_id IS DISTINCT FROM (ctx->>'actorPersonId')::uuid OR e.actor_email IS DISTINCT FROM ctx->>'actorEmail' THEN RAISE EXCEPTION 'OWN_RECEIPT_SIGNATURE_FORBIDDEN';END IF;
 RETURN e.receipt||jsonb_build_object('replayed',true);
END $$;
CREATE FUNCTION public.own_receipt_signature_command_v1(p jsonb,body_value jsonb,key uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET timezone='UTC' AS $$
DECLARE ctx jsonb;cmd text:=body_value->>'command';prior public.own_receipt_signature_event;proposal public.own_receipt_signature_event;fingerprint text;rev integer;eid uuid:=gen_random_uuid();receipt_value jsonb;tid uuid;
BEGIN
 IF key IS NULL OR key::text!~'^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$' OR jsonb_typeof(body_value) IS DISTINCT FROM 'object' OR octet_length(body_value::text)>360000 OR coalesce(cmd IN('propose','approve','reject','revoke'),false) IS NOT TRUE THEN RAISE EXCEPTION 'OWN_RECEIPT_SIGNATURE_INPUT_INVALID';END IF;
 IF cmd='propose' AND(NOT public.own_program_exact_v1(body_value,ARRAY['version','command','kind','signerName','signerRole','image','baseRevision','reason','reviewConfirmed']) OR body_value->>'kind' IS DISTINCT FROM 'scanned_holograph'
   OR NOT public.own_program_text_v1(body_value->'signerName',3,120) OR NOT public.own_program_text_v1(body_value->'signerRole',3,120) OR NOT public.own_receipt_signature_image_ok_v1(body_value->'image'))
  OR cmd IN('approve','reject') AND(NOT public.own_program_exact_v1(body_value,ARRAY['version','command','proposalId','proposalSha256','baseRevision','reason','reviewConfirmed']) OR jsonb_typeof(body_value->'proposalId') IS DISTINCT FROM 'string' OR body_value->>'proposalId'!~'^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' OR jsonb_typeof(body_value->'proposalSha256') IS DISTINCT FROM 'string' OR body_value->>'proposalSha256'!~'^[a-f0-9]{64}$')
  OR cmd='revoke' AND NOT public.own_program_exact_v1(body_value,ARRAY['version','command','baseRevision','reason','reviewConfirmed'])
  OR body_value->>'version' IS DISTINCT FROM 'own-receipt-signature.v1' OR NOT public.own_program_text_v1(body_value->'reason',10,1000) OR body_value->'reviewConfirmed' IS DISTINCT FROM 'true'::jsonb
  OR jsonb_typeof(body_value->'baseRevision') IS DISTINCT FROM 'number' OR (body_value->>'baseRevision')!~'^[0-9]{1,6}$' THEN RAISE EXCEPTION 'OWN_RECEIPT_SIGNATURE_INPUT_INVALID';END IF;
 ctx:=public.own_receipt_context_v1(p,CASE cmd WHEN 'propose' THEN 'prepare' ELSE 'approve' END);tid:=(ctx->>'tenantId')::uuid;
 IF ctx->>'actorPersonId' IS NULL THEN RAISE EXCEPTION 'OWN_RECEIPT_SIGNATURE_IDENTITY_REQUIRED';END IF;
 PERFORM public.own_receipt_signature_lock_v1(ctx);fingerprint:=public.own_receipt_signature_hash_v1(body_value);
 SELECT * INTO prior FROM public.own_receipt_signature_event WHERE tenant_id=tid AND actor_membership_id=(ctx->>'membershipId')::uuid AND request_key=key;
 IF FOUND THEN IF prior.request_sha256<>fingerprint OR prior.body<>body_value THEN RAISE EXCEPTION 'OWN_RECEIPT_SIGNATURE_IDEMPOTENCY_REUSE';END IF;RETURN public.own_receipt_signature_attempt_v1(p,key);END IF;
 rev:=public.own_receipt_signature_revision_v1(tid);
 IF (body_value->>'baseRevision')::integer<>rev THEN RAISE EXCEPTION 'OWN_RECEIPT_SIGNATURE_STATE_CHANGED';END IF;
 IF cmd='propose' THEN
  IF (SELECT count(*) FROM public.own_receipt_signature_event WHERE tenant_id=tid AND command='propose')>=200 THEN RAISE EXCEPTION 'OWN_RECEIPT_SIGNATURE_LIMIT';END IF;
 ELSIF cmd IN('approve','reject') THEN
  SELECT * INTO proposal FROM public.own_receipt_signature_event WHERE id=(body_value->>'proposalId')::uuid AND tenant_id=tid AND command='propose';
  IF NOT FOUND THEN RAISE EXCEPTION 'OWN_RECEIPT_SIGNATURE_NOT_FOUND';END IF;
  IF proposal.request_sha256<>body_value->>'proposalSha256' THEN RAISE EXCEPTION 'OWN_RECEIPT_SIGNATURE_STATE_CHANGED';END IF;
  IF EXISTS(SELECT 1 FROM public.own_receipt_signature_event WHERE proposal_id=proposal.id AND command IN('approve','reject')) THEN RAISE EXCEPTION 'OWN_RECEIPT_SIGNATURE_DECIDED';END IF;
  IF proposal.actor_membership_id=(ctx->>'membershipId')::uuid OR proposal.actor_person_id=(ctx->>'actorPersonId')::uuid OR proposal.actor_email=ctx->>'actorEmail' THEN RAISE EXCEPTION 'OWN_RECEIPT_SIGNATURE_INDEPENDENT_REQUIRED';END IF;
 ELSIF public.own_receipt_signature_current_v1(tid,false)->>'state'<>'active' THEN RAISE EXCEPTION 'OWN_RECEIPT_SIGNATURE_STATE_CHANGED';
 END IF;
 IF cmd IN('approve','revoke') THEN rev:=rev+1;END IF;
 receipt_value:=jsonb_build_object('version','own-receipt-signature.v1','eventId',eid,'proposalId',CASE WHEN cmd='propose' THEN eid WHEN cmd='revoke' THEN NULL ELSE proposal.id END,'requestKey',key,'requestSha256',fingerprint,'command',cmd,
  'status',CASE cmd WHEN 'propose' THEN 'pending' WHEN 'approve' THEN 'approved' WHEN 'reject' THEN 'rejected' ELSE 'revoked' END,'revision',rev,'replayed',false);
 INSERT INTO public.own_receipt_signature_event(id,tenant_id,proposal_id,command,body,revision,actor_membership_id,actor_person_id,actor_email,actor_session_id,actor_session_version,release_sha,actor_label,request_key,request_sha256,receipt)
 VALUES(eid,tid,CASE WHEN cmd IN('approve','reject') THEN proposal.id END,cmd,body_value,rev,(ctx->>'membershipId')::uuid,(ctx->>'actorPersonId')::uuid,ctx->>'actorEmail',(p->>'actorSessionId')::uuid,(p->>'actorSessionVersion')::integer,p->>'releaseSha',coalesce(nullif(ctx->>'actorLabel',''),'Autoridad municipal'),key,fingerprint,receipt_value);
 RETURN receipt_value;
END $$;
DO $grants$
DECLARE f text;
BEGIN
 FOREACH f IN ARRAY ARRAY['public.own_receipt_signature_bootstrap_v1(jsonb)','public.own_receipt_signature_detail_v1(jsonb,uuid)','public.own_receipt_signature_official_v1(jsonb,text)','public.own_receipt_signature_attempt_v1(jsonb,uuid)','public.own_receipt_signature_command_v1(jsonb,jsonb,uuid)'] LOOP
  EXECUTE 'REVOKE ALL ON FUNCTION '||f||' FROM PUBLIC';
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='municontrol_actions_runtime_app') THEN EXECUTE 'GRANT EXECUTE ON FUNCTION '||f||' TO municontrol_actions_runtime_app';END IF;
 END LOOP;
 FOREACH f IN ARRAY ARRAY['public.own_receipt_signature_immutable_v1()','public.own_receipt_signature_hash_v1(jsonb)','public.own_receipt_signature_image_ok_v1(jsonb)','public.own_receipt_signature_lock_v1(jsonb)','public.own_receipt_signature_revision_v1(uuid)','public.own_receipt_signature_current_v1(uuid,boolean)','public.own_receipt_signature_summary_v1(jsonb,public.own_receipt_signature_event)'] LOOP
  EXECUTE 'REVOKE ALL ON FUNCTION '||f||' FROM PUBLIC';
 END LOOP;
END $grants$;
