-- 302 · La recepción de fichadas busca por índice en vez de leer las tablas enteras por cada registro.
-- Medido en producción (02/12): attendance_pm10_record (105 mil filas) tuvo 103.260 lecturas completas y su clave
-- primaria (device_id, raw_sha256) CERO usos; attendance_identity_map 207.077 lecturas completas. Causa: las funciones
-- de recepción comparan una variable «text» con columnas «character(64)» (raw_sha256, raw_record_sha256,
-- identity_hmac_sha256, batch_key, event_sha256). PostgreSQL resuelve text = character(64) convirtiendo LA COLUMNA a
-- text, y así ningún índice sobre la columna sirve: cada registro recibido recorre la tabla entera (500 registros =
-- 500 recorridos de attendance_pm10_record, 500 de attendance_clock_snapshot_row y ~1.150 de attendance_identity_map).
-- Ahora: el valor buscado se convierte a character(64) —el tipo de la columna— y se usan los índices que YA existen
-- (para esto no se crea ninguno). El resultado es el mismo porque el valor buscado tiene siempre exactamente 64 caracteres
-- hexadecimales sin espacios:
--   rh  = encode(digest(rec,'sha256'),'hex')            -> 64 hex siempre
--   ih  = encode(hmac(...,key_bytes,'sha256'),'hex')    -> 64 hex siempre (sólo se consulta si el documento es válido)
--   p_body->>'batchId'                                  -> validado antes con ~ '^[a-f0-9]{64}$' (si no, PAYLOAD_INVALID)
--   lower(event->>'identityHmacSha256' / 'eventSha256') -> validados antes por attendance_gateway_event_valid_v1 con
--                                                          ~ '^[a-f0-9]{64}$' (si no, ATTENDANCE_EVENT_INVALID)
-- Para un valor de 64 caracteres sin espacios finales, «columna::text = valor» y «columna = valor::character(64)» dan
-- lo mismo para cualquier contenido de la columna (la conversión a text y la comparación character ignoran por igual
-- los espacios de relleno; no hay truncamiento porque el valor mide 64).
-- Funciones: attendance_pm10_receive_v1, attendance_zk40_receive_v1 (mismas 10 comparaciones cada una) y
-- attendance_gateway_ingest_v1 (3 comparaciones). No cambia ninguna otra línea. Las agujas son de una sola línea: el
-- parche no depende de si la función está guardada con fin de línea LF o CRLF.
-- Además, UN índice nuevo: attendance_canonical_punch (site_id, occurred_at DESC). La «última fichada por lugar» de
-- payroll_analytics_v1 —(SELECT max(p.occurred_at) FROM attendance_canonical_punch p WHERE p.site_id=s.id)— no tiene
-- índice que le sirva y recorre la tabla entera una vez POR CADA lugar; con el índice lee una sola entrada por lugar.
-- Un índice no cambia ningún resultado. Su creación bloquea las escrituras de attendance_canonical_punch hasta el
-- COMMIT de la transacción que instala este archivo (décimas de segundo para ~90 mil filas): instalar sin dejar la
-- transacción abierta.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
CREATE INDEX IF NOT EXISTS attendance_punch_site_time_idx ON public.attendance_canonical_punch (site_id, occurred_at DESC);
DO $m302$
DECLARE
 -- [función, aguja exacta, reemplazo, veces que la aguja debe aparecer]
 edits text[][] := ARRAY[
  ['recv', $n$sr.raw_record_sha256=rh)$n$,
           $n$sr.raw_record_sha256=rh::character(64))$n$, '1'],
  ['recv', $n$r.raw_sha256=rh)$n$,
           $n$r.raw_sha256=rh::character(64) /* 302: mismo tipo que la columna; usa la clave primaria */)$n$, '1'],
  ['recv', $n$m.identity_hmac_sha256=ih$n$,
           $n$m.identity_hmac_sha256=ih::character(64)$n$, '3'],
  ['recv', $n$batch_key=p_body->>'batchId'$n$,
           $n$batch_key=(p_body->>'batchId')::character(64)$n$, '5'],
  ['gw',   $n$identity_map.identity_hmac_sha256 = lower(event_value->>'identityHmacSha256')$n$,
           $n$identity_map.identity_hmac_sha256 = lower(event_value->>'identityHmacSha256')::character(64)$n$, '2'],
  ['gw',   $n$OR existing.event_sha256 = lower(event->>'eventSha256'))$n$,
           $n$OR existing.event_sha256 = lower(event->>'eventSha256')::character(64) /* 302: mismo tipo que la columna; usa el índice */)$n$, '1']];
 targets text[][] := ARRAY[
  ['recv','public.attendance_pm10_receive_v1(text,text,jsonb,text)'],
  ['recv','public.attendance_zk40_receive_v1(text,text,jsonb,text)'],
  ['gw',  'public.attendance_gateway_ingest_v1(text,text,text,text,jsonb,text)']];
 cols text[][] := ARRAY[
  ['attendance_pm10_record','raw_sha256'],['attendance_clock_snapshot_row','raw_record_sha256'],
  ['attendance_identity_map','identity_hmac_sha256'],['attendance_pm10_receipt','batch_key'],
  ['attendance_raw_event','event_sha256']];
 def text; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; i int; t int;
BEGIN
 FOR t IN 1..array_length(targets,1) LOOP
  IF to_regprocedure(targets[t][2]) IS NULL THEN RAISE EXCEPTION 'M302_FUNCTION_MISSING %',targets[t][2];END IF;
  IF position('302:' IN pg_get_functiondef(to_regprocedure(targets[t][2])))>0 THEN RAISE EXCEPTION 'M302_ALREADY_INSTALLED';END IF;
 END LOOP;
 -- La equivalencia vale sólo si las columnas son character(64): se comprueba antes de tocar nada.
 FOR i IN 1..array_length(cols,1) LOOP
  IF (SELECT format_type(a.atttypid,a.atttypmod) FROM pg_attribute a
      WHERE a.attrelid=to_regclass('public.'||cols[i][1]) AND a.attname=cols[i][2] AND NOT a.attisdropped)
     IS DISTINCT FROM 'character(64)' THEN RAISE EXCEPTION 'M302_COLUMN_TYPE %.%',cols[i][1],cols[i][2];END IF;
 END LOOP;
 FOR t IN 1..array_length(targets,1) LOOP
  SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before
  FROM pg_proc p WHERE p.oid=to_regprocedure(targets[t][2]);
  FOR i IN 1..array_length(edits,1) LOOP
   CONTINUE WHEN edits[i][1]<>targets[t][1];
   cnt:=(length(def)-length(replace(def,edits[i][2],'')))/length(edits[i][2]);
   IF cnt<>edits[i][4]::int THEN RAISE EXCEPTION 'M302_NEEDLE % en %: % veces (se esperaban %)',i,targets[t][2],cnt,edits[i][4];END IF;
   def:=replace(def,edits[i][2],edits[i][3]);
  END LOOP;
  EXECUTE def;
  SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(targets[t][2]);
  IF after=before THEN RAISE EXCEPTION 'M302_NOT_CHANGED %',targets[t][2];END IF;
  changed:=changed||jsonb_build_object(before,after);
 END LOOP;
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M302_PIN_CHAIN_TOO_LONG';END IF;
  FOR f IN SELECT p.oid,pg_get_functiondef(p.oid) d,encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') h
   FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.prokind='f'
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
 RAISE NOTICE 'M302 recepción de fichadas por índice: % funciones cambiadas',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m302$;
