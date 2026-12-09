-- 322 · Dos lecturas que se caían enteras por un solo caso.
-- 1) Personas › «Estados del padrón con cierres propios» (y Estructura/Ausentismo con fuente propia) leen los contratos con
--    own_source_contracts_v1. Un contrato dado de baja (status inactive) ya no tiene sujeto vigente y su lectura lanzaba
--    NATIVE_EMPLOYMENT_LIFECYCLE_IDENTITY_CHANGED: con 3 bajas aprobadas el recuadro mostraba «No se pudo leer la fuente
--    propia». Ahora, sólo para contratos inactivos y sólo ese error, los intervalos salen igual que en
--    native_employment_lifecycle_state_v1 (última baja aprobada, o las fechas del contrato). Un contrato activo con
--    cualquier error sigue cortando la lectura.
-- 2) Contabilidad › own_accounting_sources_v1 rechazaba con ACCOUNTING_LIMIT porque el catálogo salarial ya tiene más de
--    1.000 conceptos vigentes (1.513 en diciembre de 2026). El tope de conceptos pasa a 5.000; el resto de los topes y el de
--    tamaño (8 MB) quedan igual.
-- Reemplazos exactos sobre el texto probado (huellas de prosrc previa y resultante fijas); con otro texto corta con
-- M322_UNEXPECTED_BEFORE sin cambiar nada. Ninguna de las dos funciones está fijada en el certificado ni la nombra otra
-- función por su huella. Ningún dato guardado cambia. No crea funciones ni concede permisos.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m322$
DECLARE
 f1 constant regprocedure := 'public.own_source_contracts_v1(jsonb)'::regprocedure;
 f2 constant regprocedure := 'public.own_accounting_sources_v1(jsonb)'::regprocedure;
 src text; got text;
BEGIN
 IF (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc WHERE oid=f1)='22bd4d79aac3212dcb310eb932995ebe8ca04296f28b7cf159ab9ef55ac87e8e'
  AND (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc WHERE oid=f2)='2f31e96aaa107f2dcc4cec8eb3315267bb2901c5cd87d0c3955dddc06500a89e' THEN RAISE EXCEPTION 'M322_ALREADY_INSTALLED'; END IF;
 IF (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc WHERE oid=f1) IS DISTINCT FROM '2ec99d5833da00c3ba8ed16685667f1c378532807ddcadb37617462249e00f1e'
  OR (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc WHERE oid=f2) IS DISTINCT FROM '9d6beb5d7b14fc281798e1198d3816942ffe00e50be937af27153b00e5dc99ee' THEN RAISE EXCEPTION 'M322_UNEXPECTED_BEFORE'; END IF;
 IF to_regprocedure('public.native_employment_lifecycle_intervals_v1(jsonb)') IS NULL THEN RAISE EXCEPTION 'M322_PREREQUISITE'; END IF;
 IF EXISTS(SELECT 1 FROM pg_proc x WHERE x.pronamespace='public'::regnamespace AND (position('2ec99d5833da00c3ba8ed16685667f1c378532807ddcadb37617462249e00f1e' IN x.prosrc)>0 OR position('9d6beb5d7b14fc281798e1198d3816942ffe00e50be937af27153b00e5dc99ee' IN x.prosrc)>0)) THEN RAISE EXCEPTION 'M322_PINNED'; END IF;

 src:=pg_get_functiondef(f1);
 IF (length(src)-length(replace(src,$a1$SELECT c.id,c.agreement_code,$a1$,'')))/length($a1$SELECT c.id,c.agreement_code,$a1$)<>1 OR (length(src)-length(replace(src,$a2$  intervals:=coalesce(public.native_employment_lifecycle_state_v1(ctx,r.id,public.native_employment_lifecycle_subject_v1(ctx,r.id))->'intervals','[]');$a2$,'')))/length($a2$  intervals:=coalesce(public.native_employment_lifecycle_state_v1(ctx,r.id,public.native_employment_lifecycle_subject_v1(ctx,r.id))->'intervals','[]');$a2$)<>1 THEN RAISE EXCEPTION 'M322_NEEDLE 1'; END IF;
 EXECUTE replace(replace(src,$a1$SELECT c.id,c.agreement_code,$a1$,$b1$SELECT c.id,c.status,c.start_date,c.end_date,c.agreement_code,$b1$),$a2$  intervals:=coalesce(public.native_employment_lifecycle_state_v1(ctx,r.id,public.native_employment_lifecycle_subject_v1(ctx,r.id))->'intervals','[]');$a2$,$b2$  BEGIN
   intervals:=coalesce(public.native_employment_lifecycle_state_v1(ctx,r.id,public.native_employment_lifecycle_subject_v1(ctx,r.id))->'intervals','[]');
  EXCEPTION WHEN OTHERS THEN
   -- 322: un contrato dado de baja (inactive) ya no tiene sujeto vigente; sus intervalos salen igual que en
   -- native_employment_lifecycle_state_v1 (la última baja aprobada o sus fechas), para no voltear el conteo entero.
   IF r.status='active' OR SQLERRM<>'NATIVE_EMPLOYMENT_LIFECYCLE_IDENTITY_CHANGED' THEN RAISE; END IF;
   intervals:=public.native_employment_lifecycle_intervals_v1(coalesce((SELECT lr.after_contract->'intervals' FROM public.native_employment_lifecycle_review lr
    WHERE lr.contract_id=r.id AND lr.tenant_id=(ctx->>'tenantId')::uuid AND lr.source_binding_id=(ctx->>'sourceBindingId')::uuid AND lr.decision='approve' ORDER BY lr.revision DESC LIMIT 1),
    jsonb_build_array(jsonb_build_object('startDate',to_char(r.start_date,'YYYY-MM-DD'),'endDate',to_char(r.end_date,'YYYY-MM-DD')))));
  END;$b2$);
 SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') INTO got FROM pg_proc WHERE oid=f1;
 IF got IS DISTINCT FROM '22bd4d79aac3212dcb310eb932995ebe8ca04296f28b7cf159ab9ef55ac87e8e' THEN RAISE EXCEPTION 'M322_RESULT 1 %',got; END IF;

 src:=pg_get_functiondef(f2);
 IF (length(src)-length(replace(src,$a3$jsonb_array_length(result->'concepts')>1000$a3$,'')))/length($a3$jsonb_array_length(result->'concepts')>1000$a3$)<>1 THEN RAISE EXCEPTION 'M322_NEEDLE 2'; END IF;
 EXECUTE replace(src,$a3$jsonb_array_length(result->'concepts')>1000$a3$,$b3$jsonb_array_length(result->'concepts')>5000$b3$);
 SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') INTO got FROM pg_proc WHERE oid=f2;
 IF got IS DISTINCT FROM '2f31e96aaa107f2dcc4cec8eb3315267bb2901c5cd87d0c3955dddc06500a89e' THEN RAISE EXCEPTION 'M322_RESULT 2 %',got; END IF;
 RAISE NOTICE 'M322: 2 funciones cambiadas (bajas en el padrón; tope de conceptos contables 5000)';
END $m322$;
