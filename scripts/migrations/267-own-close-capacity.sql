-- 267 · El registro de cierres deja de tener un tope total de 64 MiB para toda la base.
-- Cada cierre guarda el cálculo íntegro de las personas que cierra (unos 0,2 MB por persona, dos veces: la foto y el
-- comprobante). La función que registra el cierre sumaba el tamaño de TODOS los cierres guardados y rechazaba el nuevo si
-- el total pasaba 64 MiB: el 28/11/2026 dos corridas del Personal Temporario (86 personas) ya ocupaban 39 MB y la
-- tercera (72 personas) se rechazó con «El conjunto completo supera la capacidad». Con ese tope no se podía cerrar ni
-- siquiera un mes completo del municipio.
-- Ahora el tope total es de 64 GiB (más de diez años de cierres mensuales completos). Se conservan sin cambios los demás
-- límites: el tamaño de cada cierre, el de la respuesta, y el máximo de 4000 cierres por municipio y fuente.
-- Cambia sólo el número del tope, en cada función de cierre donde aparece la suma total; las funciones que fijan la
-- huella de una función cambiada se actualizan en cadena, como en 264.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m267$
DECLARE
 anchor constant text := 'FROM public.own_payroll_close_event le)+octet_length(body::text)+octet_length(snapshot_value::text)+octet_length(receipt_value::text)>67108864';
 replacement constant text := 'FROM public.own_payroll_close_event le)+octet_length(body::text)+octet_length(snapshot_value::text)+octet_length(receipt_value::text)>68719476736';
 def text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int; total int := 0;
BEGIN
 FOR f IN SELECT p.oid,p.oid::regprocedure::text n,pg_get_functiondef(p.oid) d,encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') h
  FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.prokind='f' AND position(anchor IN p.prosrc)>0 LOOP
  cnt:=(length(f.d)-length(replace(f.d,anchor,'')))/length(anchor);
  IF cnt<>1 THEN RAISE EXCEPTION 'M267_NEEDLE: % veces en %',cnt,f.n;END IF;
  EXECUTE replace(f.d,anchor,replacement);
  SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=f.oid;
  changed:=changed||jsonb_build_object(f.h,after);total:=total+1;
  RAISE NOTICE 'M267 tope ampliado en %',f.n;
 END LOOP;
 IF total=0 THEN
  IF EXISTS(SELECT 1 FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND position(replacement IN p.prosrc)>0) THEN RAISE EXCEPTION 'M267_ALREADY_INSTALLED';END IF;
  RAISE EXCEPTION 'M267_NEEDLE_MISSING';
 END IF;
 -- Las funciones que fijan la huella de una cambiada se actualizan en cadena.
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M267_PIN_CHAIN_TOO_LONG';END IF;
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
 IF EXISTS(SELECT 1 FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND position(anchor IN p.prosrc)>0) THEN RAISE EXCEPTION 'M267_STILL_LIMITED';END IF;
 RAISE NOTICE 'M267 tope total de cierres ampliado: % funciones',total;
END
$m267$;
