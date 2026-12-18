-- 323 · Padrón propio: un contrato inactivo sin fecha de fin ni baja aprobada ya no cuenta como activo.
-- Tras la 322, los 3 contratos con status inactive y sin fecha de fin quedaban con un intervalo abierto y el recuadro de
-- Personas decía 858 activos, mientras el Tablero (que mira el status) dice 855. Ahora esos contratos no tienen días
-- activos; los inactivos con fecha de fin o con baja aprobada conservan su historia. Sólo cambia own_source_contracts_v1
-- (no fijada en el certificado). Reemplazo exacto sobre el texto que dejó la 322; con otro texto corta sin cambiar nada.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m323$
DECLARE f1 constant regprocedure := 'public.own_source_contracts_v1(jsonb)'::regprocedure; src text; got text;
BEGIN
 IF (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc WHERE oid=f1)='36692e7a29f6f950206d132616960f90b2d6f75a240948201d9d8d12eb16535a' THEN RAISE EXCEPTION 'M323_ALREADY_INSTALLED'; END IF;
 IF (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc WHERE oid=f1) IS DISTINCT FROM '22bd4d79aac3212dcb310eb932995ebe8ca04296f28b7cf159ab9ef55ac87e8e' THEN RAISE EXCEPTION 'M323_UNEXPECTED_BEFORE'; END IF;
 src:=pg_get_functiondef(f1);
 IF (length(src)-length(replace(src,$a$   IF r.status='active' OR SQLERRM<>'NATIVE_EMPLOYMENT_LIFECYCLE_IDENTITY_CHANGED' THEN RAISE; END IF;
$a$,'')))/length($a$   IF r.status='active' OR SQLERRM<>'NATIVE_EMPLOYMENT_LIFECYCLE_IDENTITY_CHANGED' THEN RAISE; END IF;
$a$)<>1 THEN RAISE EXCEPTION 'M323_NEEDLE'; END IF;
 EXECUTE replace(src,$a$   IF r.status='active' OR SQLERRM<>'NATIVE_EMPLOYMENT_LIFECYCLE_IDENTITY_CHANGED' THEN RAISE; END IF;
$a$,$b$   IF r.status='active' OR SQLERRM<>'NATIVE_EMPLOYMENT_LIFECYCLE_IDENTITY_CHANGED' THEN RAISE; END IF;
   -- 323: inactivo sin fecha de fin ni baja aprobada: no cuenta como activo en ningún día (igual que el Tablero).
   IF r.end_date IS NULL AND NOT EXISTS(SELECT 1 FROM public.native_employment_lifecycle_review lr WHERE lr.contract_id=r.id AND lr.tenant_id=(ctx->>'tenantId')::uuid AND lr.source_binding_id=(ctx->>'sourceBindingId')::uuid AND lr.decision='approve') THEN intervals:='[]'::jsonb; RETURN NEXT; CONTINUE; END IF;
$b$);
 SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') INTO got FROM pg_proc WHERE oid=f1;
 IF got IS DISTINCT FROM '36692e7a29f6f950206d132616960f90b2d6f75a240948201d9d8d12eb16535a' THEN RAISE EXCEPTION 'M323_RESULT %',got; END IF;
 RAISE NOTICE 'M323: 1 función cambiada (inactivos sin fecha de fin no cuentan como activos)';
END $m323$;
