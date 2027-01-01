-- 305 · Relojes: el tablero de marcaciones y la fuente de jornadas dejan de repetir trabajo sobre toda la historia.
-- En producción la página Relojes tarda ~10 s. Medido en laboratorio (PostgreSQL 17, datos sintéticos a escala:
-- 1.100 personas, 6 relojes, 3 meses, 154 mil registros recibidos, 171 mil fichadas; pm-10 con 99,7 mil filas de origen)
-- las dos funciones que la página llama al abrir recalculaban trabajo ya hecho:
-- 1) attendance_clock_dashboard_v3 y attendance_clock_workday_source_v2: el CTE «fingerprint» no estaba materializado y
--    «revision» lo usa 5 veces (substr(hash,1,8), (9,4), (14,3), (18,3), (21,12)). PostgreSQL copia la subconsulta en
--    cada uso: la huella de las 99,7 mil filas del punto (ordenarlas, armar su texto y md5) se calculaba 5 veces por
--    llamada. Ahora es AS MATERIALIZED: se calcula una vez. El texto que entra al md5/sha256 es el mismo.
-- 2) attendance_clock_workday_source_v2, confirmed_records: substring() sobre records_payload (comprimido) descomprimía
--    el lote entero por CADA registro de 40 bytes (92 mil veces). Ahora se descomprime una vez por lote
--    (records_payload||decode('','hex') son los mismos bytes) y se cortan los mismos 40 bytes.
-- 3) attendance_clock_workday_source_v2 ordenaba todo el origen dos veces (DISTINCT ON y GROUP BY ... count(DISTINCT))
--    aunque sólo las huellas repetidas pueden elegir una fila o tener versiones distintas. Ahora se buscan primero las
--    huellas repetidas (agrupación por hash) y sólo ésas se ordenan; las únicas pasan tal cual. Mismo conjunto de filas
--    (para una huella única DISTINCT ON devuelve esa fila; para una repetida, la misma primera por
--    priority,source_id,ordinal) y mismo resultado de conflicto (una huella que aparece una vez no puede tener dos
--    versiones). El orden interno de unique_rows no se observa: todo lo que sale de ahí se ordena por event_ref.
-- 4) Faltantes de proyección: la igualdad de huellas se evalúa con COLLATE "C" (misma igualdad para cualquier
--    intercalación determinística; ordena por bytes en el cruce por mezcla en vez de por idioma).
-- Sin cambios de firma, lenguaje, SECURITY DEFINER, volatilidad, search_path, dueño ni permisos (CREATE OR REPLACE con
-- el texto de pg_get_functiondef). Agujas de UNA línea (vale con fin de línea LF o CRLF) y reemplazos de una línea
-- (los números de línea de los mensajes de error no cambian). Si alguna aguja no aparece exactamente las veces
-- esperadas, RAISE y no se cambia nada. Las funciones que fijan la huella de éstas se actualizan en cadena (como 300-303).
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m305$
DECLARE
 -- [función, aguja exacta de UNA línea, reemplazo, veces que la aguja debe aparecer]
 edits text[][] := ARRAY[
  -- tablero: la huella de toda la historia se calculaba 5 veces (una por cada substr de «revision»)
  ['d3', $n$ fingerprint AS ($n$,
         $n$ fingerprint AS MATERIALIZED ( /* 305: una sola vez, no una por cada substr de revision */$n$, '1'],
  -- jornadas: lo mismo con su huella
  ['w2', $n$ ), fingerprint AS ($n$,
         $n$ ), fingerprint AS MATERIALIZED ( /* 305: una sola vez, no una por cada substr de revision */$n$, '1'],
  -- jornadas: cada registro de 40 bytes descomprimía el lote entero; ahora se descomprime una vez por lote
  ['w2', $n$  FROM receipts q CROSS JOIN LATERAL generate_series(0,q.record_count-1) AS record(position)$n$,
         $n$  FROM (SELECT device_id,record_count,records_payload||decode('','hex') AS records_payload FROM receipts OFFSET 0) q /* 305: descomprimido una vez por lote */ CROSS JOIN LATERAL generate_series(0,q.record_count-1) AS record(position)$n$, '1'],
  -- jornadas: sólo las huellas repetidas pueden tener versiones distintas o necesitar elegir una
  -- jornadas: la búsqueda de faltantes compara huellas hexadecimales; la igualdad es la misma en cualquier intercalación
  -- determinística, y ordenar con "C" evita la comparación por idioma en el cruce por mezcla
  ['w2', $n$  WHERE NOT EXISTS(SELECT 1 FROM source_rows r WHERE r.device_id=c.device_id AND r.raw_hash=c.raw_hash)$n$,
         $n$  WHERE NOT EXISTS(SELECT 1 FROM source_rows r WHERE r.device_id=c.device_id AND r.raw_hash=c.raw_hash COLLATE "C" /* 305: misma igualdad, orden por bytes */)$n$, '1'],
  ['w2', $n$  SELECT device_id,raw_hash FROM source_rows GROUP BY device_id,raw_hash$n$,
         $n$  SELECT device_id,raw_hash FROM source_rows WHERE (device_id,raw_hash) IN (SELECT device_id,raw_hash FROM repeated_hashes) GROUP BY device_id,raw_hash$n$, '1'],
  ['w2', $n$ ), source_conflicts AS MATERIALIZED ($n$,
         $n$ ), repeated_hashes AS MATERIALIZED ( /* 305: huellas que aparecen más de una vez en el origen */$n$||' '||
         $n$  SELECT device_id,raw_hash FROM source_rows GROUP BY device_id,raw_hash HAVING count(*)>1$n$||' '||
         $n$ ), source_conflicts AS MATERIALIZED ($n$, '1'],
  ['w2', $n$  SELECT DISTINCT ON(device_id,raw_hash) * FROM source_rows$n$,
         $n$  SELECT r.* FROM source_rows r WHERE NOT EXISTS(SELECT 1 FROM repeated_hashes h WHERE h.device_id=r.device_id AND h.raw_hash=r.raw_hash) UNION ALL /* 305: las huellas únicas no necesitan ordenarse */$n$||' '||
         $n$  SELECT * FROM (SELECT DISTINCT ON(device_id,raw_hash) * FROM source_rows WHERE (device_id,raw_hash) IN (SELECT device_id,raw_hash FROM repeated_hashes)$n$, '1'],
  ['w2', $n$  ORDER BY device_id,raw_hash,priority,source_id,ordinal$n$,
         $n$  ORDER BY device_id,raw_hash,priority,source_id,ordinal) first_of_repeated$n$, '1']];
 targets text[][] := ARRAY[
  ['d3','public.attendance_clock_dashboard_v3(text,uuid,integer,text,uuid,uuid,text,date,date,integer,integer,text,text,integer,uuid,text)'],
  ['w2','public.attendance_clock_workday_source_v2(text,uuid,integer,text,uuid,uuid,text,date,date,uuid)']];
 def text; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; i int; t int;
BEGIN
 FOR t IN 1..array_length(targets,1) LOOP
  IF to_regprocedure(targets[t][2]) IS NULL THEN RAISE EXCEPTION 'M305_FUNCTION_MISSING %',targets[t][2];END IF;
  IF position('305:' IN pg_get_functiondef(to_regprocedure(targets[t][2])))>0 THEN RAISE EXCEPTION 'M305_ALREADY_INSTALLED';END IF;
 END LOOP;
 FOR t IN 1..array_length(targets,1) LOOP
  SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before
  FROM pg_proc p WHERE p.oid=to_regprocedure(targets[t][2]);
  FOR i IN 1..array_length(edits,1) LOOP
   CONTINUE WHEN edits[i][1]<>targets[t][1];
   cnt:=(length(def)-length(replace(def,edits[i][2],'')))/length(edits[i][2]);
   IF cnt<>edits[i][4]::int THEN RAISE EXCEPTION 'M305_NEEDLE % en %: % veces (se esperaban %)',i,targets[t][2],cnt,edits[i][4];END IF;
   def:=replace(def,edits[i][2],edits[i][3]);
  END LOOP;
  EXECUTE def;
  SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(targets[t][2]);
  IF after=before THEN RAISE EXCEPTION 'M305_NOT_CHANGED %',targets[t][2];END IF;
  changed:=changed||jsonb_build_object(before,after);
 END LOOP;
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M305_PIN_CHAIN_TOO_LONG';END IF;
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
 RAISE NOTICE 'M305 tableros de relojes sin trabajo repetido: % funciones cambiadas',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m305$;
