-- 283 · Reglas propias: el tope de almacenamiento de propuestas pasa de 32 MiB a 512 MiB por municipio (y de 256 MiB a 2 GiB en total).
-- Cada propuesta guarda el programa completo y su base (más de 2 MB con todos los convenios); con 21 eventos el municipio
-- ya usa 30,9 MB y la propuesta de los convenios 2, 7 y 11 se rechazaba con OWN_PROGRAM_LIMIT. El presupuesto general
-- de la base es 10 GiB (281). Solo cambia public.municipal_owner_program_command_core_v1; huellas en cadena como en 261 y 282.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m283$
DECLARE
 fn constant text := 'public.municipal_owner_program_command_core_v1(jsonb,jsonb,uuid,text,jsonb)';
 needles constant text[] := ARRAY['>33554432 THEN RAISE EXCEPTION ''OWN_PROGRAM_LIMIT''','>268435456 OR'];
 replacements constant text[] := ARRAY['>536870912 THEN RAISE EXCEPTION ''OWN_PROGRAM_LIMIT''','>2147483648 OR'];
 def text; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; i int;
BEGIN
 SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 IF def IS NULL THEN RAISE EXCEPTION 'M283_FUNCTION_MISSING';END IF;
 IF position('>536870912 THEN' IN def)>0 THEN RAISE EXCEPTION 'M283_ALREADY_INSTALLED';END IF;
 FOR i IN 1..2 LOOP
  cnt:=(length(def)-length(replace(def,needles[i],'')))/length(needles[i]);
  IF cnt<>1 THEN RAISE EXCEPTION 'M283_NEEDLE_%: % veces',i,cnt;END IF;
  def:=replace(def,needles[i],replacements[i]);
 END LOOP;
 EXECUTE def;
 SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 changed:=jsonb_build_object(before,after);
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M283_PIN_CHAIN_TOO_LONG';END IF;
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
 RAISE NOTICE 'M283 tope de propuestas 512 MiB; huellas actualizadas: %',(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m283$;
