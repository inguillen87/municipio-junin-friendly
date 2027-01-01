-- 303 · La verificación de cada corrida deja de copiar todo el documento por cada nodo para buscar números mal escritos.
-- own_run_official_result_check_v1 comprueba que ningún número de la entrada ni del resultado tenga decimales o
-- exponentes (2.0 no es 2 para la huella). Lo hacía con jsonb_path_query(doc,'lax $.**') filtrando en SQL: esa forma
-- devuelve a SQL una copia de CADA subárbol del documento (la raíz entera, cada arreglo, cada objeto…), o sea trabajo
-- proporcional a tamaño × profundidad. Medido en laboratorio con una corrida de tamaño real: 44,6 s de los 67,6 s que
-- tarda verificar UNA corrida; un mes tiene 8 a 10 corridas y por eso la revisión de recibos de todo el mes pasaba los
-- 5 minutos en producción aun con la 301.
-- Ahora el filtro va dentro de la misma consulta de ruta: 'strict $.** ? (@.type() == "number")' devuelve sólo los
-- números (cada uno una vez). Es el mismo conjunto de números que antes quedaba después de jsonb_typeof(x)='number'
-- (comprobado sobre documentos reales de laboratorio y casos de borde: escalares, arreglos y objetos vacíos, null,
-- anidados, decimales, exponentes, negativos, repetidos), así que la condición da el mismo verdadero/falso y la
-- misma excepción OWN_RUN_OFFICIAL_NUMERIC_ENCODING_INVALID. Por documento: 55 s -> 0,12 s en la misma máquina.
-- No cambian firma, lenguaje, SECURITY DEFINER, volatilidad, search_path, dueño ni permisos. Las funciones que fijan la
-- huella de esta función se actualizan en cadena, como en 300 y 301.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m303$
DECLARE
 fn constant text := 'public.own_run_official_result_check_v1(jsonb,jsonb)';
  pairs text[][] := ARRAY[
   [$a$jsonb_path_query(input_value,'lax $.**') x WHERE jsonb_typeof(x)='number' AND x::text$a$,
    $b$jsonb_path_query(input_value,'strict $.** ? (@.type() == "number")') x WHERE /* 303 */ x::text$b$],
   [$a$jsonb_path_query(result_value,'lax $.**') x WHERE jsonb_typeof(x)='number' AND x::text$a$,
    $b$jsonb_path_query(result_value,'strict $.** ? (@.type() == "number")') x WHERE /* 303 */ x::text$b$]];
  def text; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; i int;
BEGIN
 IF to_regprocedure(fn) IS NULL THEN RAISE EXCEPTION 'M303_FUNCTION_MISSING';END IF;
 SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 IF position('/* 303 */' IN def)>0 THEN RAISE EXCEPTION 'M303_ALREADY_INSTALLED';END IF;
 FOR i IN 1..array_length(pairs,1) LOOP
  cnt:=(length(def)-length(replace(def,pairs[i][1],'')))/length(pairs[i][1]);
  IF cnt<>1 THEN RAISE EXCEPTION 'M303_NEEDLE %: % veces',i,cnt;END IF;
  def:=replace(def,pairs[i][1],pairs[i][2]);
 END LOOP;
 EXECUTE def;
 SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 changed:=changed||jsonb_build_object(before,after);
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M303_PIN_CHAIN_TOO_LONG';END IF;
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
 RAISE NOTICE 'M303 verificación de corrida sin copiar el documento por nodo: % funciones cambiadas',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m303$;
