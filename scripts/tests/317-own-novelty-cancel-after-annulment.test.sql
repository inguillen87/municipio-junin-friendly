-- Ensayo de la 317 en una base LOCAL de laboratorio (copia con funciones y tablas sintéticas, la 317 ya instalada).
-- Sólo datos SINTÉTICOS. Ejecuta el own_novelty_command_v1 instalado (cancelación) con contexto, bloqueos, vista y
-- recibo reemplazados por versiones mínimas DENTRO de la transacción; todo termina en ROLLBACK.
-- Uso: psql -h 127.0.0.1 -p <puerto> -d <base t317...> -f scripts/tests/317-own-novelty-cancel-after-annulment.test.sql
\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
 IF inet_server_addr() IS DISTINCT FROM '127.0.0.1'::inet OR current_database() NOT LIKE 't317%' THEN RAISE EXCEPTION 'T317_LOCAL_LAB_REQUIRED';END IF;
 IF position('/* 317:' IN (SELECT prosrc FROM pg_proc WHERE oid='public.own_novelty_command_v1(jsonb,jsonb,uuid)'::regprocedure))=0 THEN RAISE EXCEPTION 'T317_MIGRATION_REQUIRED';END IF;
END $$;
SET LOCAL lock_timeout='3s';
-- Contexto sintético fijo: un municipio, una fuente, una persona que preparó el lote.
CREATE OR REPLACE FUNCTION public.own_novelty_context_v1(p jsonb,cap text DEFAULT NULL) RETURNS jsonb LANGUAGE sql AS
$f$ SELECT '{"tenantId":"00000000-0000-4000-8000-000000000317","sourceBindingId":"00000000-0000-4000-8000-000000000318","membershipId":"00000000-0000-4000-8000-000000000319","actorPersonId":"00000000-0000-4000-8000-000000000320","actorEmail":"sintetico@example.invalid"}'::jsonb $f$;
CREATE OR REPLACE FUNCTION public.own_run_lock_v1(ctx jsonb) RETURNS void LANGUAGE sql AS $f$ SELECT $f$;
CREATE OR REPLACE FUNCTION public.own_novelty_lock_v1(ctx jsonb) RETURNS void LANGUAGE sql AS $f$ SELECT $f$;
CREATE OR REPLACE FUNCTION public.own_novelty_view_v1(ctx jsonb,snapshot_value jsonb,selected uuid[] DEFAULT NULL) RETURNS jsonb LANGUAGE sql AS $f$ SELECT snapshot_value $f$;
CREATE OR REPLACE FUNCTION public.own_novelty_receipt_v1(e public.own_payroll_novelty_event,replayed boolean) RETURNS jsonb LANGUAGE sql AS $f$ SELECT '{"t317":"cancelled"}'::jsonb $f$;
CREATE OR REPLACE FUNCTION public.own_novelty_current_v1(ctx jsonb) RETURNS SETOF public.own_payroll_novelty_event LANGUAGE sql AS
$f$ SELECT DISTINCT ON(batch_id) * FROM public.own_payroll_novelty_event WHERE tenant_id=(ctx->>'tenantId')::uuid AND source_binding_id=(ctx->>'sourceBindingId')::uuid ORDER BY batch_id,revision DESC $f$;

-- Lote aprobado B (revisión 2) y dos capturas: C1 y C2 incluyen B; C3 no.
INSERT INTO public.own_payroll_novelty_event(tenant_id,source_binding_id,batch_id,revision,command,status,period_month,payroll_type,content_sha256,actor_membership_id,actor_person_id,actor_email,actor_session_id,actor_session_version,release_sha,request_key,request_sha256,body,snapshot)
SELECT '00000000-0000-4000-8000-000000000317','00000000-0000-4000-8000-000000000318','00000000-0000-4000-8000-0000000000b1',r,cmd,st,'2026-11-01','monthly',repeat('a',64),
 '00000000-0000-4000-8000-000000000319','00000000-0000-4000-8000-000000000320','sintetico@example.invalid',gen_random_uuid(),1,repeat('0',40),gen_random_uuid(),repeat('b',64),'{}',
 jsonb_build_object('version','own-payroll-novelty-batch.v1','id','00000000-0000-4000-8000-0000000000b1','revision',r,'status',st,'rows','[]'::jsonb,'approvals','[]'::jsonb,'decidedBy',null,
  'preparedBy',jsonb_build_object('membershipId','00000000-0000-4000-8000-000000000319','personId','00000000-0000-4000-8000-000000000320'))
FROM (VALUES (1,'prepare','draft'),(2,'approve','approved')) v(r,cmd,st);
INSERT INTO public.own_payroll_run_capture(id,tenant_id,source_binding_id,actor_membership_id,actor_person_id,actor_email,actor_session_id,actor_session_version,release_sha,request_key,body,body_sha256,algorithm_sha256,payload,payload_sha256)
SELECT id,'00000000-0000-4000-8000-000000000317','00000000-0000-4000-8000-000000000318','00000000-0000-4000-8000-000000000319','00000000-0000-4000-8000-000000000320','sintetico@example.invalid',gen_random_uuid(),1,repeat('0',40),gen_random_uuid(),
 '{"period":"2026-11","liquidationType":"monthly"}',repeat('c',64),repeat('d',64),jsonb_build_object('monthly',jsonb_build_object('nativeBatches',batches)),repeat('e',64)
FROM (VALUES ('00000000-0000-4000-8000-0000000000c1'::uuid,'[{"id":"00000000-0000-4000-8000-0000000000b1"}]'::jsonb),
             ('00000000-0000-4000-8000-0000000000c2'::uuid,'[{"id":"00000000-0000-4000-8000-0000000000b0"},{"id":"00000000-0000-4000-8000-0000000000b1"}]'::jsonb),
             ('00000000-0000-4000-8000-0000000000c3'::uuid,'[{"id":"00000000-0000-4000-8000-0000000000b0"}]'::jsonb)) v(id,batches);

-- Un evento de liquidación sintético: captura, comando y cambios [[contrato, estado, versión], ...].
CREATE FUNCTION pg_temp.t317_event(capture uuid,cmd text,changes jsonb) RETURNS void LANGUAGE sql AS $f$
 INSERT INTO public.own_payroll_liquidation_event(tenant_id,source_binding_id,capture_id,command,actor_membership_id,actor_person_id,actor_email,actor_label,actor_session_id,actor_session_version,release_sha,request_key,body,body_sha256,changes,receipt)
 SELECT '00000000-0000-4000-8000-000000000317','00000000-0000-4000-8000-000000000318',capture,cmd,gen_random_uuid(),gen_random_uuid(),'otra@example.invalid','Sintético',gen_random_uuid(),1,repeat('0',40),gen_random_uuid(),'{}',repeat('f',64),
  (SELECT jsonb_agg(jsonb_build_object('contractId',x->>0,'state',x->>1,'version',(x->>2)::integer,'liquidationVersion',1)) FROM jsonb_array_elements(changes) x),'{}' $f$;
-- Prepara los eventos del caso, intenta cancelar B con el comando instalado y deshace todo: devuelve 'cancelled' o el error.
CREATE FUNCTION pg_temp.t317_case(events jsonb) RETURNS text LANGUAGE plpgsql AS $f$
DECLARE ev jsonb;r jsonb;BEGIN
 BEGIN
  FOR ev IN SELECT value FROM jsonb_array_elements(events) LOOP PERFORM pg_temp.t317_event((ev->>0)::uuid,ev->>1,ev->2);END LOOP;
  r:=public.own_novelty_command_v1(jsonb_build_object('actorSessionId',gen_random_uuid(),'actorSessionVersion',1,'releaseSha',repeat('0',40)),jsonb_build_object('command','cancel','batchId','00000000-0000-4000-8000-0000000000b1','expectedRevision',2,'reasonReference','ref:'||gen_random_uuid(),'reviewConfirmed',true),gen_random_uuid());
  RAISE EXCEPTION 'T317_DONE %',r->>'t317';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM LIKE 'T317_DONE %' THEN RETURN substr(SQLERRM,11);END IF;RETURN SQLERRM;
 END;END $f$;

DO $$
DECLARE c1 text:='00000000-0000-4000-8000-0000000000c1';c2 text:='00000000-0000-4000-8000-0000000000c2';c3 text:='00000000-0000-4000-8000-0000000000c3';
 k1 text:='00000000-0000-4000-8000-00000000a001';k2 text:='00000000-0000-4000-8000-00000000a002';k3 text:='00000000-0000-4000-8000-00000000a003';
 t record;got text;failures int:=0;
BEGIN
 FOR t IN SELECT * FROM (VALUES
  ('sin liquidaciones: se cancela','[]','cancelled'),
  ('confirmada: se rechaza',jsonb_build_array(jsonb_build_array(c1,'confirm',jsonb_build_array(jsonb_build_array(k1,'confirmed',1),jsonb_build_array(k2,'confirmed',1))))::text,'OWN_NOVELTY_IN_USE'),
  ('confirmada y anulada entera: se cancela',jsonb_build_array(
    jsonb_build_array(c1,'confirm',jsonb_build_array(jsonb_build_array(k1,'confirmed',1),jsonb_build_array(k2,'confirmed',1))),
    jsonb_build_array(c1,'annul',jsonb_build_array(jsonb_build_array(k1,'annulled',2),jsonb_build_array(k2,'annulled',2))))::text,'cancelled'),
  ('anulada en dos eventos (por grupo): se cancela',jsonb_build_array(
    jsonb_build_array(c1,'confirm',jsonb_build_array(jsonb_build_array(k1,'confirmed',1),jsonb_build_array(k2,'confirmed',1))),
    jsonb_build_array(c1,'annul',jsonb_build_array(jsonb_build_array(k2,'annulled',2))),
    jsonb_build_array(c1,'annul',jsonb_build_array(jsonb_build_array(k1,'annulled',2))))::text,'cancelled'),
  ('anulación parcial, otro contrato sigue confirmado: se rechaza',jsonb_build_array(
    jsonb_build_array(c1,'confirm',jsonb_build_array(jsonb_build_array(k1,'confirmed',1),jsonb_build_array(k2,'confirmed',1))),
    jsonb_build_array(c1,'annul',jsonb_build_array(jsonb_build_array(k1,'annulled',2))))::text,'OWN_NOVELTY_IN_USE'),
  ('confirmación parcial anulada y otro contrato confirmado después: se rechaza',jsonb_build_array(
    jsonb_build_array(c1,'confirm',jsonb_build_array(jsonb_build_array(k1,'confirmed',1))),
    jsonb_build_array(c1,'annul',jsonb_build_array(jsonb_build_array(k1,'annulled',2))),
    jsonb_build_array(c1,'confirm',jsonb_build_array(jsonb_build_array(k2,'confirmed',1))))::text,'OWN_NOVELTY_IN_USE'),
  ('anulada en C1 pero confirmada en otra captura C2 con el lote: se rechaza',jsonb_build_array(
    jsonb_build_array(c1,'confirm',jsonb_build_array(jsonb_build_array(k1,'confirmed',1))),
    jsonb_build_array(c1,'annul',jsonb_build_array(jsonb_build_array(k1,'annulled',2))),
    jsonb_build_array(c2,'confirm',jsonb_build_array(jsonb_build_array(k3,'confirmed',1))))::text,'OWN_NOVELTY_IN_USE'),
  ('sólo descartes de calculadas: se cancela',jsonb_build_array(
    jsonb_build_array(c1,'cancel',jsonb_build_array(jsonb_build_array(k1,'cancelled',1),jsonb_build_array(k2,'cancelled',1))))::text,'cancelled'),
  ('confirmada en una captura SIN el lote: se cancela',jsonb_build_array(
    jsonb_build_array(c3,'confirm',jsonb_build_array(jsonb_build_array(k1,'confirmed',1))))::text,'cancelled'),
  ('estado desconocido cuenta como vigente: se rechaza',jsonb_build_array(
    jsonb_build_array(c1,'confirm',jsonb_build_array(jsonb_build_array(k1,'closed',1))))::text,'OWN_NOVELTY_IN_USE')
 ) v(name,events,expected) LOOP
  got:=pg_temp.t317_case(t.events::jsonb);
  RAISE NOTICE '% · % → %',CASE WHEN got=t.expected THEN 'OK  ' ELSE 'FALLA' END,t.name,got;
  IF got IS DISTINCT FROM t.expected THEN failures:=failures+1;END IF;
 END LOOP;
 IF failures>0 THEN RAISE EXCEPTION 'T317_FAILED %',failures;END IF;
 RAISE NOTICE 'T317: todos los casos dieron lo esperado';
END $$;
ROLLBACK;
