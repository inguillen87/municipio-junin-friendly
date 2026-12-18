-- 308 · Reglas propias: proponer un programa que supera 4 MiB, enviándolo por partes.
-- Síntoma (03/12, producción): «Preparar diciembre 2026», paso 2, termina con «La solicitud supera el límite permitido.».
-- El programa vigente (1.573 reglas, 1.799 entradas) más el paquete de diciembre supera los 4 MiB que admiten la API
-- (OWN_PROGRAM_MAX_BYTES), la función de comando (octet_length(body::text)>4194304) y la restricción de la tabla
-- own_payroll_program_event (122). Además Vercel no acepta un cuerpo de más de ~4,5 MB en una sola solicitud.
-- No existía otro camino: todas las pantallas (Reglas de cálculo, Habilitar docentes, Preparar diciembre) mandaban el
-- programa completo en un único POST.
-- Ahora:
--  · own_payroll_program_part guarda, por quien prepara, las partes del texto JSON del comando (hasta 16 partes de hasta
--    1 Mi caracteres). Se borran solas a las 48 h; tope de 96 MiB por municipio.
--  · own_program_part_put_v1 registra una parte (idempotente: la misma parte repetida no cambia nada; otra distinta con
--    la misma referencia se rechaza). own_program_part_take_v1 devuelve el texto completo sólo si están todas las partes
--    y la huella SHA-256 del texto coincide. La API valida ese texto igual que un envío directo y llama al MISMO
--    own_program_command_v1: misma validación, misma idempotencia, misma aprobación por otra persona.
--  · El tope del cuerpo de una propuesta pasa de 4 MiB a 32 MiB (función núcleo y restricción de la tabla). Las capturas
--    de corridas ya admiten 32 MiB por entrada (285). Huellas en cadena como en 261, 282 y 283.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m308$
DECLARE
 fn constant text := 'public.municipal_owner_program_command_core_v1(jsonb,jsonb,uuid,text,jsonb)';
 needle constant text := 'OR octet_length(body::text)>4194304 OR body->>''scopeVersion''';
 replacement constant text := 'OR octet_length(body::text)>33554432 OR body->>''scopeVersion''';
 def text; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; con text;
BEGIN
 IF to_regclass('public.own_payroll_program_part') IS NOT NULL THEN RAISE EXCEPTION 'M308_ALREADY_INSTALLED';END IF;
 IF to_regclass('public.own_payroll_program_event') IS NULL OR to_regprocedure('public.native_salary_administrative_context_v1(jsonb)') IS NULL
  OR to_regprocedure('public.action_center_context_has_capability(jsonb,text)') IS NULL OR to_regprocedure('public.own_program_command_v1(jsonb,jsonb,uuid)') IS NULL
 THEN RAISE EXCEPTION 'M308_PREREQUISITE';END IF;
 -- 1) Función núcleo: el cuerpo de la propuesta admite 32 MiB.
 SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 IF def IS NULL THEN RAISE EXCEPTION 'M308_FUNCTION_MISSING';END IF;
 cnt:=(length(def)-length(replace(def,needle,'')))/length(needle);
 IF cnt<>1 THEN RAISE EXCEPTION 'M308_NEEDLE: % veces',cnt;END IF;
 def:=replace(def,needle,replacement);
 EXECUTE def;
 SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 changed:=jsonb_build_object(before,after);
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M308_PIN_CHAIN_TOO_LONG';END IF;
  FOR f IN SELECT p.oid,pg_get_functiondef(p.oid) d,encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') h
   FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prokind='f'
    AND EXISTS(SELECT 1 FROM jsonb_object_keys(changed) o WHERE position(o IN p.prosrc)>0) LOOP
   def:=f.d;
   FOR k IN SELECT jsonb_object_keys(changed) LOOP def:=replace(def,k,changed->>k);END LOOP;
   EXECUTE def;
   SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=f.oid;
   IF after IS DISTINCT FROM f.h THEN changed:=changed||jsonb_build_object(f.h,after);END IF;
   touched:=touched+1;
  END LOOP;
  EXIT WHEN touched=0;
 END LOOP;
 -- 2) Restricción de la tabla: exactamente una con el tope de 4 MiB sobre body.
 SELECT string_agg(c.conname,',') ,count(*) INTO con,cnt FROM pg_constraint c
  WHERE c.conrelid='public.own_payroll_program_event'::regclass AND c.contype='c' AND position('octet_length((body)::text) <= 4194304' IN pg_get_constraintdef(c.oid))>0;
 IF cnt<>1 THEN RAISE EXCEPTION 'M308_BODY_CONSTRAINT: % restricciones',cnt;END IF;
 EXECUTE format('ALTER TABLE public.own_payroll_program_event DROP CONSTRAINT %I',con);
 ALTER TABLE public.own_payroll_program_event ADD CONSTRAINT own_payroll_program_event_body_check CHECK(jsonb_typeof(body)='object' AND octet_length(body::text)<=33554432);
 RAISE NOTICE 'M308 propuesta hasta 32 MiB; huellas actualizadas: %',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m308$;
CREATE TABLE public.own_payroll_program_part(
 upload_id uuid NOT NULL CHECK(upload_id::text~'^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'),
 part_index integer NOT NULL,part_count integer NOT NULL CHECK(part_count BETWEEN 2 AND 16 AND part_index BETWEEN 0 AND part_count-1),
 tenant_id uuid NOT NULL,source_binding_id uuid NOT NULL,actor_membership_id uuid NOT NULL,
 total_sha256 text NOT NULL CHECK(total_sha256~'^[a-f0-9]{64}$'),
 content text NOT NULL CHECK(length(content) BETWEEN 1 AND 1048576 AND octet_length(content)<=4194304),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(upload_id,part_index),
 FOREIGN KEY(tenant_id,source_binding_id) REFERENCES public.platform_tenant_source_binding(tenant_id,id)
);
CREATE INDEX own_payroll_program_part_recorded ON public.own_payroll_program_part(recorded_at);
REVOKE ALL ON TABLE public.own_payroll_program_part FROM PUBLIC;
-- Contexto y permiso: los mismos que own_program_command_v1 exige para proponer.
CREATE FUNCTION public.own_program_part_context_v1(p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET "TimeZone" TO 'UTC' AS $$
DECLARE ctx jsonb;
BEGIN
 ctx:=public.native_salary_administrative_context_v1(p);
 IF NOT public.action_center_context_has_capability(ctx,'payroll.parameter.prepare') THEN RAISE EXCEPTION 'OWN_PROGRAM_FORBIDDEN';END IF;
 IF ctx->>'actorPersonId' IS NULL OR NOT coalesce((ctx->>'parameterActorVerified')::boolean,false) OR ctx->>'membershipId' IS NULL THEN RAISE EXCEPTION 'OWN_PROGRAM_EMPLOYMENT_REQUIRED';END IF;
 RETURN ctx;
END $$;
CREATE FUNCTION public.own_program_part_put_v1(p jsonb,upload uuid,idx integer,total integer,sha text,chunk text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET "TimeZone" TO 'UTC' AS $$
DECLARE ctx jsonb;r public.own_payroll_program_part;received integer;
BEGIN
 ctx:=public.own_program_part_context_v1(p);
 IF upload IS NULL OR upload::text!~'^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$' OR total IS NULL OR total NOT BETWEEN 2 AND 16
  OR idx IS NULL OR idx NOT BETWEEN 0 AND total-1 OR sha IS NULL OR sha!~'^[a-f0-9]{64}$'
  OR chunk IS NULL OR length(chunk) NOT BETWEEN 1 AND 1048576 OR octet_length(chunk)>4194304 THEN RAISE EXCEPTION 'OWN_PROGRAM_INPUT_INVALID';END IF;
 DELETE FROM public.own_payroll_program_part WHERE recorded_at<clock_timestamp()-interval '48 hours';
 IF (SELECT coalesce(sum(octet_length(x.content)),0) FROM public.own_payroll_program_part x WHERE x.tenant_id=(ctx->>'tenantId')::uuid)+octet_length(chunk)>100663296 THEN RAISE EXCEPTION 'OWN_PROGRAM_LIMIT';END IF;
 INSERT INTO public.own_payroll_program_part(upload_id,part_index,part_count,tenant_id,source_binding_id,actor_membership_id,total_sha256,content)
 VALUES(upload,idx,total,(ctx->>'tenantId')::uuid,(ctx->>'sourceBindingId')::uuid,(ctx->>'membershipId')::uuid,sha,chunk)
 ON CONFLICT ON CONSTRAINT own_payroll_program_part_pkey DO NOTHING;
 SELECT * INTO r FROM public.own_payroll_program_part x WHERE x.upload_id=upload AND x.part_index=idx;
 IF r.tenant_id IS DISTINCT FROM (ctx->>'tenantId')::uuid OR r.source_binding_id IS DISTINCT FROM (ctx->>'sourceBindingId')::uuid OR r.actor_membership_id IS DISTINCT FROM (ctx->>'membershipId')::uuid
  OR r.part_count IS DISTINCT FROM total OR r.total_sha256 IS DISTINCT FROM sha OR r.content IS DISTINCT FROM chunk
 THEN RAISE EXCEPTION 'OWN_PROGRAM_IDEMPOTENCY_REUSE';END IF;
 SELECT count(*) INTO received FROM public.own_payroll_program_part x WHERE x.upload_id=upload AND x.actor_membership_id=(ctx->>'membershipId')::uuid;
 RETURN jsonb_build_object('version','own-program-part.v1','uploadId',upload,'index',idx,'count',total,'received',received);
END $$;
-- Texto completo, sólo si están todas las partes de la misma persona, ámbito y huella. No decide ni escribe.
CREATE FUNCTION public.own_program_part_take_v1(p jsonb,upload uuid,total integer,sha text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET "TimeZone" TO 'UTC' AS $$
DECLARE ctx jsonb;n integer;value text;
BEGIN
 ctx:=public.own_program_part_context_v1(p);
 IF upload IS NULL OR total IS NULL OR total NOT BETWEEN 2 AND 16 OR sha IS NULL OR sha!~'^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'OWN_PROGRAM_INPUT_INVALID';END IF;
 SELECT count(*),string_agg(x.content,'' ORDER BY x.part_index) INTO n,value FROM public.own_payroll_program_part x
  WHERE x.upload_id=upload AND x.tenant_id=(ctx->>'tenantId')::uuid AND x.source_binding_id=(ctx->>'sourceBindingId')::uuid AND x.actor_membership_id=(ctx->>'membershipId')::uuid
   AND x.part_count=total AND x.total_sha256=sha;
 IF n<>total OR EXISTS(SELECT 1 FROM public.own_payroll_program_part x WHERE x.upload_id=upload AND (x.part_count<>total OR x.total_sha256<>sha OR x.actor_membership_id<>(ctx->>'membershipId')::uuid))
 THEN RAISE EXCEPTION 'OWN_PROGRAM_PARTS_INCOMPLETE';END IF;
 IF encode(sha256(convert_to(value,'UTF8')),'hex')<>sha THEN RAISE EXCEPTION 'OWN_PROGRAM_PARTS_INCOMPLETE';END IF;
 RETURN value;
END $$;
REVOKE ALL ON FUNCTION public.own_program_part_context_v1(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.own_program_part_put_v1(jsonb,uuid,integer,integer,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.own_program_part_take_v1(jsonb,uuid,integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.own_program_part_put_v1(jsonb,uuid,integer,integer,text,text) TO municontrol_actions_runtime_app;
GRANT EXECUTE ON FUNCTION public.own_program_part_take_v1(jsonb,uuid,integer,text) TO municontrol_actions_runtime_app;
