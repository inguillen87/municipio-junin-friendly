-- 330 · Reabrir un cierre por tanda, sin leer el mes entero.
-- Con todo el mes cerrado, el detalle del cierre de diciembre (829 personas) supera la capacidad y el de una corrida
-- (264) no sirve para reabrir: deja afuera a las personas ya cerradas. Resultado: no había forma de reabrir una tanda
-- para corregir a alguien. Ahora el detalle y la decisión se pueden pedir para UN grupo cerrado: el padrón se reduce a
-- las personas de ese grupo (siguen cerradas en él). Mismas verificaciones, mismo motivo, mismo registro, misma regla
-- de dos personas (quien preparó una liquidación del grupo no lo puede reabrir).
--  · own_close_detail_group_v1(p,período,tipo,grupo,completo) y own_close_command_group_v1(p,cuerpo,clave,grupo,completo):
--    fijan el grupo para esta transacción y llaman a las funciones de siempre.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m330$
DECLARE
 fn constant text := 'public.own_close_detail_capacity_core_v2(jsonb,text,text,integer)';
 anchor constant text := '  IF jsonb_array_length(roster)=0 THEN RAISE EXCEPTION ''OWN_CLOSE_SELECTION_INVALID'';END IF;
 END IF;';
 addition constant text := '  IF jsonb_array_length(roster)=0 THEN RAISE EXCEPTION ''OWN_CLOSE_SELECTION_INVALID'';END IF;
 END IF;
 -- 330: reapertura por grupo. Sólo las personas que hoy están cerradas en ese grupo.
 IF coalesce(current_setting(''municontrol.own_close_group'',true),'''')<>'''' THEN
  IF current_setting(''municontrol.own_close_group'',true)!~''^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'' THEN RAISE EXCEPTION ''OWN_CLOSE_INPUT_INVALID'';END IF;
  IF coalesce(current_setting(''municontrol.own_close_run'',true),'''')<>'''' THEN RAISE EXCEPTION ''OWN_CLOSE_INPUT_INVALID'';END IF;
  roster:=(SELECT coalesce(jsonb_agg(x.value ORDER BY x.ordinality),''[]''::jsonb) FROM jsonb_array_elements(roster) WITH ORDINALITY x(value,ordinality)
   WHERE closed_gid->>(x.value->>''contractId'')=current_setting(''municontrol.own_close_group'',true));
  IF jsonb_array_length(roster)=0 THEN RAISE EXCEPTION ''OWN_CLOSE_SELECTION_INVALID'';END IF;
 END IF;';
 def text; before text; after text; changed jsonb := '{}'::jsonb; f record; k text; pass int := 0; touched int; cnt int;
BEGIN
 IF to_regprocedure(fn) IS NULL THEN RAISE EXCEPTION 'M330_CLOSE_DETAIL_MISSING';END IF;
 IF to_regprocedure('public.own_close_detail_run_v1(jsonb,text,text,uuid,boolean)') IS NULL THEN RAISE EXCEPTION 'M330_REQUIRES_264';END IF;
 IF to_regprocedure('public.own_close_detail_group_v1(jsonb,text,text,uuid,boolean)') IS NOT NULL THEN RAISE EXCEPTION 'M330_ALREADY_INSTALLED';END IF;
 SELECT pg_get_functiondef(p.oid),encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO def,before FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 IF position('municontrol.own_close_group' IN def)>0 THEN RAISE EXCEPTION 'M330_ALREADY_INSTALLED';END IF;
 cnt:=(length(def)-length(replace(def,anchor,'')))/length(anchor);
 IF cnt<>1 THEN RAISE EXCEPTION 'M330_NEEDLE: % veces en %',cnt,fn;END IF;
 EXECUTE replace(def,anchor,addition);
 SELECT encode(sha256(convert_to(p.prosrc,'UTF8')),'hex') INTO after FROM pg_proc p WHERE p.oid=to_regprocedure(fn);
 changed:=changed||jsonb_build_object(before,after);
 -- Las funciones que fijan la huella de la que cambió se actualizan en cadena, como en 264 y 286.
 LOOP
  pass:=pass+1; touched:=0;
  IF pass>12 THEN RAISE EXCEPTION 'M330_PIN_CHAIN_TOO_LONG';END IF;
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
 EXECUTE $f$CREATE FUNCTION public.own_close_detail_group_v1(p jsonb,period_value text,type_value text,group_id uuid,full_json boolean) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','public','pg_temp' SET "TimeZone" TO 'UTC' AS $b$
  BEGIN IF group_id IS NULL OR full_json IS NULL THEN RAISE EXCEPTION 'OWN_CLOSE_INPUT_INVALID';END IF;
   PERFORM set_config('municontrol.own_close_group',group_id::text,true);
   IF full_json AND to_regprocedure('public.own_close_detail_full_v1(jsonb,text,text)') IS NOT NULL THEN RETURN public.own_close_detail_full_v1(p,period_value,type_value);END IF;
   RETURN public.own_close_detail_v1(p,period_value,type_value);END $b$$f$;
 EXECUTE $f$CREATE FUNCTION public.own_close_command_group_v1(p jsonb,body jsonb,key uuid,group_id uuid,full_json boolean) RETURNS jsonb
  LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','public','pg_temp' SET "TimeZone" TO 'UTC' AS $b$
  BEGIN IF group_id IS NULL OR full_json IS NULL THEN RAISE EXCEPTION 'OWN_CLOSE_INPUT_INVALID';END IF;
   -- Sólo para reabrir ese mismo grupo: cerrar sigue siendo por corrida o por mes.
   IF body->>'command' IS DISTINCT FROM 'reopen' OR body->>'groupId' IS DISTINCT FROM group_id::text THEN RAISE EXCEPTION 'OWN_CLOSE_INPUT_INVALID';END IF;
   PERFORM set_config('municontrol.own_close_group',group_id::text,true);
   IF full_json AND to_regprocedure('public.own_close_command_full_v1(jsonb,jsonb,uuid)') IS NOT NULL THEN RETURN public.own_close_command_full_v1(p,body,key);END IF;
   RETURN public.own_close_command_v1(p,body,key);END $b$$f$;
 REVOKE ALL ON FUNCTION public.own_close_detail_group_v1(jsonb,text,text,uuid,boolean) FROM PUBLIC;
 REVOKE ALL ON FUNCTION public.own_close_command_group_v1(jsonb,jsonb,uuid,uuid,boolean) FROM PUBLIC;
 GRANT EXECUTE ON FUNCTION public.own_close_detail_group_v1(jsonb,text,text,uuid,boolean),public.own_close_command_group_v1(jsonb,jsonb,uuid,uuid,boolean) TO municontrol_actions_runtime_app;
 RAISE NOTICE 'M330 reapertura por grupo en %: % huellas',fn,(SELECT count(*) FROM jsonb_object_keys(changed));
END
$m330$;
SELECT 'M330 reapertura por tanda: instalado' AS result;
