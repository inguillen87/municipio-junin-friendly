-- 312 · Abrir el maestro salarial y las reglas de cálculo deja de tardar minutos.
-- Síntoma (03/12): «Consultar maestro propio» tardaba ~1 min, «Preparar diciembre 2026» ~2 min en «Leyendo el maestro y
-- el programa…» y «Reglas de cálculo» también demoraba. El navegador bajaba el maestro de a una página de 256 KiB, en serie
-- (más de 50 páginas), y CADA página volvía a armar en SQL la consulta completa (catálogo + todas las propuestas con sus
-- definiciones, ~14 MB), a convertirla en texto y a calcular su SHA256, sólo para devolver 256 KiB. Medido en laboratorio
-- con el maestro rev18 (2.659 definiciones) y 7 propuestas: 54 páginas x ~0,55 s de SQL cada una.
-- Además, la lectura del programa armaba en SQL TODAS las propuestas con su programa entero (~69 MB con 8 propuestas del
-- programa de producción de 1.573 reglas), las mandaba a Node y Node se quedaba sólo con las pendientes y las 3
-- decisiones más recientes (recentProposals en lib/internal-own-payroll-program.js).
-- Esta migración AGREGA tres funciones y no cambia ninguna existente (las lecturas anteriores siguen disponibles; el
-- servidor usa las nuevas si están y vuelve a las anteriores si no):
--  · native_salary_bootstrap_shared_v1(p): copia textual de native_salary_bootstrap_v1 que toma el bloqueo de LECTURA
--    compartido (native_salary_read_lock_candidate_v1, el mismo que usan otras lecturas) en lugar del exclusivo. Una
--    escritura del maestro sigue excluyendo a las lecturas y viceversa; dos lecturas ya no se excluyen entre sí, así que
--    el navegador puede pedir varias páginas a la vez sin chocar. Mismo documento, byte a byte.
--  · native_salary_stream_v2(p,page,snapshot): el mismo documento, la misma huella (SHA256 de los mismos bytes) y la misma
--    verificación por página (autorización completa y huella de la consulta completa), en páginas de 2 MiB en base64
--    (~2,7 MB por respuesta, debajo del límite de 4 MiB) en lugar de 256 KiB en hexadecimal: 8 veces menos páginas,
--    8 veces menos reconstrucciones del documento.
--  · own_program_bootstrap_recent_v1(p,recent_decided,with_pending): copia textual de own_program_bootstrap_v1 que arma
--    sólo las propuestas que Node conserva: las pendientes (si with_pending) y las recent_decided decisiones más recientes
--    (mismo orden de selección que recentProposals: fecha de la propuesta descendente, a igualdad el orden original).
--    Mismo bloqueo, mismas funciones, mismos campos y mismo orden del arreglo. («current» = (0,false): sin propuestas.)
-- No escribe datos ni concede permisos nuevos: cada función nueva tiene el dueño y los permisos de la que reemplaza.
-- Guarda: si ya está instalada, M312_ALREADY_INSTALLED. Agujas exactas que deben aparecer una sola vez (LF o CRLF da igual).
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $prerequisite$
BEGIN
 IF to_regprocedure('public.native_salary_stream_v2(jsonb,integer,text)') IS NOT NULL
 OR to_regprocedure('public.native_salary_bootstrap_shared_v1(jsonb)') IS NOT NULL
 OR to_regprocedure('public.own_program_bootstrap_recent_v1(jsonb,integer,boolean)') IS NOT NULL
 THEN RAISE EXCEPTION 'M312_ALREADY_INSTALLED' USING ERRCODE='P0001';END IF;
 IF to_regprocedure('public.native_salary_bootstrap_v1(jsonb)') IS NULL
 OR to_regprocedure('public.native_salary_stream_v1(jsonb,integer,text)') IS NULL
 OR to_regprocedure('public.native_salary_read_lock_candidate_v1(jsonb)') IS NULL
 OR to_regprocedure('public.own_program_bootstrap_v1(jsonb)') IS NULL
 OR to_regprocedure('public.own_program_proposal_v1(jsonb,own_payroll_program_event)') IS NULL
 OR to_regprocedure('public.digest(bytea,text)') IS NULL
 THEN RAISE EXCEPTION 'M312_PREREQUISITE' USING ERRCODE='P0001';END IF;
END
$prerequisite$;
DO $m312$
DECLARE
 -- [función de origen, aguja exacta, reemplazo, veces que la aguja debe aparecer]
 edits text[][] := ARRAY[
  ['public.native_salary_bootstrap_v1(jsonb)', $n$CREATE OR REPLACE FUNCTION public.native_salary_bootstrap_v1(p jsonb)$n$,
   $n$CREATE FUNCTION public.native_salary_bootstrap_shared_v1(p jsonb)$n$, '1'],
  ['public.native_salary_bootstrap_v1(jsonb)', $n$PERFORM public.native_salary_lock_v1(ctx);$n$,
   $n$PERFORM public.native_salary_read_lock_candidate_v1(ctx) /* 312: bloqueo de lectura compartido */;$n$, '1'],
  ['public.own_program_bootstrap_v1(jsonb)', $n$CREATE OR REPLACE FUNCTION public.own_program_bootstrap_v1(p jsonb)$n$,
   $n$CREATE FUNCTION public.own_program_bootstrap_recent_v1(p jsonb, recent_decided integer, with_pending boolean)$n$, '1'],
  ['public.own_program_bootstrap_v1(jsonb)', $n$ AND e.command='propose';$n$,
   $n$ AND e.command='propose'
  /* 312: sólo las propuestas que la lectura conserva: pendientes y las decisiones más recientes */
  AND((with_pending AND NOT EXISTS(SELECT 1 FROM public.own_payroll_program_event d WHERE d.proposal_id=e.id))
   OR e.id IN(SELECT x.id FROM public.own_payroll_program_event x WHERE x.tenant_id=(ctx->>'tenantId')::uuid AND x.source_binding_id=(ctx->>'sourceBindingId')::uuid AND x.command='propose'
    AND EXISTS(SELECT 1 FROM public.own_payroll_program_event d WHERE d.proposal_id=x.id) ORDER BY x.recorded_at DESC,x.id LIMIT greatest(coalesce(recent_decided,0),0)));$n$, '1']];
 sources text[] := ARRAY['public.native_salary_bootstrap_v1(jsonb)','public.own_program_bootstrap_v1(jsonb)'];
 src text; def text; i integer; n integer;
BEGIN
 FOREACH src IN ARRAY sources LOOP
  def:=replace(pg_get_functiondef(src::regprocedure),E'\r\n',E'\n');
  FOR i IN 1..array_length(edits,1) LOOP
   CONTINUE WHEN edits[i][1]<>src;
   n:=(length(def)-length(replace(def,edits[i][2],'')))/length(edits[i][2]);
   IF n<>edits[i][4]::integer THEN RAISE EXCEPTION 'M312_NEEDLE % en %: aparece % veces',i,src,n;END IF;
   def:=replace(def,edits[i][2],edits[i][3]);
  END LOOP;
  EXECUTE def;
 END LOOP;
END
$m312$;
CREATE FUNCTION public.native_salary_stream_v2(p jsonb, page integer, snapshot text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET "TimeZone" TO 'UTC' AS $$
DECLARE value jsonb;payload bytea;fingerprint text;size integer;pages integer;
BEGIN
 IF page IS NULL OR page<0 OR page>=32 OR snapshot IS NOT NULL AND snapshot!~'^[a-f0-9]{64}$' OR page>0 AND snapshot IS NULL THEN RAISE EXCEPTION 'NATIVE_SALARY_INPUT_INVALID';END IF;
 -- Igual que native_salary_stream_v1: cada página repite la autorización completa y la huella de la consulta completa;
 -- una huella nunca concede acceso. Sólo cambian el bloqueo (compartido entre lecturas) y el tamaño/codificación de página.
 value:=public.native_salary_bootstrap_shared_v1(p);payload:=convert_to(value::text,'UTF8');size:=octet_length(payload);
 IF size>67108864 THEN RAISE EXCEPTION 'NATIVE_SALARY_LIMIT';END IF;
 fingerprint:=encode(public.digest(payload,'sha256'),'hex');pages:=(size+2097151)/2097152;
 IF snapshot IS NOT NULL AND snapshot<>fingerprint THEN RAISE EXCEPTION 'NATIVE_SALARY_SNAPSHOT_CHANGED';END IF;
 IF page>=pages THEN RAISE EXCEPTION 'NATIVE_SALARY_INPUT_INVALID';END IF;
 RETURN jsonb_build_object('version','native-salary-stream.v2','scopeVersion',value->>'scopeVersion','snapshotSha256',fingerprint,'totalBytes',size,'pageBytes',2097152,'pageCount',pages,'pageIndex',page,
  'base64',translate(encode(substring(payload FROM page*2097152+1 FOR 2097152),'base64'),E'\n',''));
END $$;
-- Permisos: cada función nueva queda con el mismo dueño y exactamente los mismos permisos de ejecución que la lectura
-- de la que sale (ni más ni menos). Si el dueño no coincide, no se instala nada.
DO $m312_acl$
DECLARE pairs text[][] := ARRAY[
  ['public.native_salary_bootstrap_v1(jsonb)','public.native_salary_bootstrap_shared_v1(jsonb)'],
  ['public.native_salary_stream_v1(jsonb,integer,text)','public.native_salary_stream_v2(jsonb,integer,text)'],
  ['public.own_program_bootstrap_v1(jsonb)','public.own_program_bootstrap_recent_v1(jsonb,integer,boolean)']];
 i integer; g record;
BEGIN
 FOR i IN 1..array_length(pairs,1) LOOP
  IF (SELECT proowner FROM pg_proc WHERE oid=pairs[i][1]::regprocedure) IS DISTINCT FROM (SELECT proowner FROM pg_proc WHERE oid=pairs[i][2]::regprocedure) THEN RAISE EXCEPTION 'M312_OWNER %',pairs[i][2];END IF;
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',pairs[i][2]);
  FOR g IN SELECT a.grantee FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
   WHERE p.oid=pairs[i][1]::regprocedure AND a.privilege_type='EXECUTE' AND a.grantee<>p.proowner LOOP
   IF g.grantee=0 THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO PUBLIC',pairs[i][2]);
   ELSE EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO %I',pairs[i][2],pg_get_userbyid(g.grantee));END IF;
  END LOOP;
  IF (SELECT array_agg(a.grantee::text||':'||a.privilege_type||':'||a.is_grantable ORDER BY a.grantee::text||':'||a.privilege_type||':'||a.is_grantable) FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid=pairs[i][1]::regprocedure)
   IS DISTINCT FROM (SELECT array_agg(a.grantee::text||':'||a.privilege_type||':'||a.is_grantable ORDER BY a.grantee::text||':'||a.privilege_type||':'||a.is_grantable) FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE p.oid=pairs[i][2]::regprocedure)
  THEN RAISE EXCEPTION 'M312_ACL %',pairs[i][2];END IF;
 END LOOP;
END
$m312_acl$;
