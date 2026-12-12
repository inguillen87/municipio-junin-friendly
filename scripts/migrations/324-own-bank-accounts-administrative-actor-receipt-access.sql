-- 324 · Cuentas bancarias: quien prepara o revisa se identifica igual que en el cálculo de sueldos, y la cuenta del
-- propietario de la plataforma puede preparar y aprobar recibos.
--
-- 1) Cuentas bancarias. Hasta ahora proponer o revisar exigía un contrato de empleo vigente vinculado a la cuenta. El
--    cálculo, la confirmación y los recibos ya admiten la identidad administrativa verificada
--    (native_salary_administrative_context_v1): la persona registrada de la cuenta, sin inventar ningún contrato. Las
--    cuentas bancarias pasan a usar la misma regla. Se mantiene todo lo demás: la capacidad
--    payroll.parameter.prepare / approve, y que la revisión la haga otra persona (otra membresía, otra persona y otro
--    correo). Cambian 5 funciones por reemplazo exacto sobre el texto de producción (huellas de prosrc previas fijas);
--    ninguna está fijada en el certificado. Con otro texto corta con M324_UNEXPECTED_BEFORE sin cambiar nada.
-- 2) Recibos. La membresía PLATFORM_OWNER_OPERATIVO_INTEGRAL (única activa) recibe payroll.receipt.prepare y
--    payroll.receipt.approve como permisos explícitos con motivo, igual que la cuenta de Liquidaciones. La aprobación
--    sigue exigiendo a otra persona; se vuelve a validar la separación de funciones.
-- Ningún dato de sueldos, cuentas ni recibos cambia. No crea contratos ni identidades.
-- Archivo sin BEGIN/COMMIT: se instala dentro de una única transacción revisada.
DO $m324$
DECLARE
 fns constant text[] := ARRAY['public.own_bank_accounts_bootstrap_v1(jsonb)','public.own_bank_accounts_detail_v1(jsonb,uuid)',
  'public.own_bank_accounts_attempt_v1(jsonb,uuid)','public.own_bank_accounts_command_v1(jsonb,jsonb,uuid)',
  'public.own_bank_accounts_summary_v1(jsonb,public.own_bank_account_event)'];
 shas constant text[] := ARRAY['d8b98d89ea49952df7ae18db441b9928774e3ae73452aeb93c91216bfef9e349','a9b23e24a0ba534cf2ca534e2020db04f0202f5228c0a53a5538de7dedd6152c',
  'fde206f054b5da486b3e1389b2dd9494e76ceaada46bd001739ee6151e8ccd48','7a8fb3873a4e92760233066653f295fea32bd6fd5b35657fdef01803810acd49',
  'ce9d9388e77cf923c1089a37a88f181c267a582952f3b438dd67ebe4e7e1dd13'];
 ctx_old constant text := $a$ctx:=public.native_salary_context_v1(p);$a$;
 ctx_new constant text := $a$ctx:=public.native_salary_administrative_context_v1(p);/* 324 */$a$;
 emp_old constant text := $a$ctx->>'employmentContractId' IS NOT NULL$a$;
 emp_new constant text := $a$coalesce((ctx->>'parameterActorVerified')::boolean,false)/* 324 */$a$;
 cmd_old constant text := $a$IF ctx->>'actorPersonId' IS NULL OR ctx->>'employmentContractId' IS NULL THEN$a$;
 cmd_new constant text := $a$IF ctx->>'actorPersonId' IS NULL OR NOT coalesce((ctx->>'parameterActorVerified')::boolean,false)/* 324 */ THEN$a$;
 -- apariciones esperadas por función: [ctx, emp, cmd]
 want constant int[][] := ARRAY[[1,2,0],[1,0,0],[1,0,0],[1,0,1],[0,1,0]];
 f regprocedure; src text; i int; n int; owner_m public.tenant_membership; k text;
 cnt constant text := 'SELECT (length($1)-length(replace($1,$2,'''')))/length($2)';
BEGIN
 IF position('/* 324' IN (SELECT prosrc FROM pg_proc WHERE oid='public.own_bank_accounts_command_v1(jsonb,jsonb,uuid)'::regprocedure))>0 THEN RAISE EXCEPTION 'M324_ALREADY_INSTALLED'; END IF;
 FOR i IN 1..5 LOOP
  f:=fns[i]::regprocedure;
  IF (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc WHERE oid=f) IS DISTINCT FROM shas[i] THEN RAISE EXCEPTION 'M324_UNEXPECTED_BEFORE %',fns[i]; END IF;
  src:=pg_get_functiondef(f);
  EXECUTE cnt INTO n USING src,ctx_old; IF n<>want[i][1] THEN RAISE EXCEPTION 'M324_NEEDLE ctx % %',fns[i],n; END IF;
  -- el texto del comando contiene también emp_old: se cuenta y reemplaza primero el comando.
  EXECUTE cnt INTO n USING src,cmd_old; IF n<>want[i][3] THEN RAISE EXCEPTION 'M324_NEEDLE cmd % %',fns[i],n; END IF;
  src:=replace(replace(src,cmd_old,cmd_new),ctx_old,ctx_new);
  EXECUTE cnt INTO n USING src,emp_old; IF n<>want[i][2] THEN RAISE EXCEPTION 'M324_NEEDLE emp % %',fns[i],n; END IF;
  src:=replace(src,emp_old,emp_new);
  EXECUTE src;
  IF position('employmentContractId' IN (SELECT prosrc FROM pg_proc WHERE oid=f))>0 THEN RAISE EXCEPTION 'M324_RESULT %',fns[i]; END IF;
 END LOOP;

 SELECT * INTO STRICT owner_m FROM public.tenant_membership WHERE role_key='PLATFORM_OWNER_OPERATIVO_INTEGRAL' AND status='active';
 FOREACH k IN ARRAY ARRAY['payroll.receipt.prepare','payroll.receipt.approve'] LOOP
  IF EXISTS(SELECT 1 FROM public.tenant_membership_capability_override WHERE membership_id=owner_m.id AND capability_key=k) THEN RAISE EXCEPTION 'M324_OVERRIDE_EXISTS %',k; END IF;
  INSERT INTO public.tenant_membership_capability_override(membership_id,capability_key,allow_override,deny_override,reason,granted_by_user_email)
  VALUES(owner_m.id,k,true,false,'324: el propietario de la plataforma prepara y aprueba recibos; la aprobación sigue exigiendo otra persona.',owner_m.user_email);
 END LOOP;
 PERFORM public.tenant_iam_assert_no_sod_conflict(owner_m.id);
 IF (SELECT count(*) FROM public.tenant_iam_effective_capabilities(owner_m.id) e WHERE e.capability_key IN('payroll.receipt.prepare','payroll.receipt.approve'))<>2 THEN RAISE EXCEPTION 'M324_ACCESS_RESULT'; END IF;
 RAISE NOTICE 'M324: 5 funciones de cuentas bancarias con identidad administrativa; 2 permisos de recibos para el propietario';
END $m324$;
