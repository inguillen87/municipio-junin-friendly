# Bajas y altas desde GRH (sincronizar el padrón) — 311

Pantalla: Personas › «Bajas y altas desde GRH» (`/personal?sincronizar=grh#legajos`; atajos del buscador «bajas»,
«sincronizar GRH»). Lote en Aprobaciones y en «Aprobar todo».

## Qué hace
1. Quien prepara elige el respaldo de GRH (`.sql.gz` o `.sql` del volcado de MariaDB, o una planilla `.csv` con
   `LEGA_12` y `FEGR_12`). El archivo **se lee en el navegador**: de la tabla `legajo` toma legajo, ingreso y egreso
   (`FEGR_12`); de `calculo`, el último mes con liquidación mensual (`TIPO_31 = M`, mes de `FECA_31`). La fecha del
   respaldo sale de la línea final del volcado («Dump completed on…»). Al servidor van sólo legajo, fecha y motivo.
2. Compara con el padrón propio activo (sólo legajos con período abierto y sin movimiento pendiente):
   - **Egreso en GRH** → baja con último día = día anterior al egreso.
   - **Sin egreso, sin liquidaciones en los últimos 12 meses, con alguna antes** → baja con último día = fin del último
     mes liquidado.
   - **Sin egreso y sin ninguna liquidación en todo el respaldo** → «Corregir alta histórica» (retira del padrón
     activo sin fecha de egreso).
   - Cobró hace poco pero no el último mes del respaldo → sólo aviso.
   - En GRH (sin egreso y liquidado el último mes) y no en el padrón propio → aviso de alta faltante.
   - El último mes es el último liquidado hasta el mes del respaldo (GRH puede tener meses posteriores preliquidados).
3. Todo viene tildado; «Preparar todo (N)» arma **un lote**. Motivos fijos, sin texto libre:
   «Egreso registrado en GRH (respaldo dd/mm/aaaa)» o «Sin liquidaciones en GRH desde mm/aaaa (respaldo dd/mm/aaaa)».
4. Otra persona decide con «Aprobar todo» o «Rechazar todo». Cada movimiento se decide con la función de revisión de la
   ficha (`native_employment_lifecycle_review_v2`, `native_employment_void_review_v1`): mismas comprobaciones. Lo que
   cambió desde que se preparó queda «no aplicado» y se informa; el resto se aplica.

## Dos personas
- El lote se rechaza si quien decide comparte membresía, correo **o persona** con quien preparó (sin la excepción de
  operador único). Además vale la regla de cada revisión existente.
- Cada movimiento queda como la misma propuesta de la ficha, a nombre de quien preparó.

## Quién puede preparar
- «Proponer cambios de legajo» y, además, una de dos: vínculo con un legajo vigente del padrón (como en la ficha) o la
  capacidad nueva **«Preparar bajas desde GRH sin legajo vigente»** (`employee.lifecycle.batch.prepare`, privilegiada,
  sin asignar a nadie al instalar). Sin legajo vigente la persona de auditoría sale del vínculo administrativo, con la
  misma regla que «Corregir alta histórica» (contrato de GRH publicado o del padrón propio, vigente o no). Sin persona
  vinculada no se prepara: toda propuesta nombra a una persona.
- Aprobar sigue pidiendo «Aprobar cambios de legajo» y legajo vigente, como en la ficha.
- Por qué la ficha exige legajo vigente: la tabla de propuestas guarda la persona autora (no nula) y la regla de dos
  personas compara personas. El lote conserva eso y sólo amplía de dónde sale la persona de quien prepara.

## Corrección de alta con cálculo propio
`native_employment_void_dependencies_v1` bloquea la corrección si el contrato figura en **cualquier** cálculo propio,
confirmado o no (busca en capturas y resultados sin mirar el estado). Para no borrar ni contradecir ese registro, el
lote prepara en su lugar una **baja** con último día = día anterior al primer mes del respaldo, con el motivo fijo
«…; tiene cálculo propio: baja en lugar de corrección de alta». Lo mismo si el contrato no es una adopción (la
corrección sólo admite adopciones).

## Base de datos (311)
Sólo objetos nuevos: `native_employment_sync_batch`, `native_employment_sync_decision` (inmutables), la capacidad y las
funciones `native_employment_sync_*`. No cambia funciones ni tablas existentes (la atestación no se toca). Instalador:
`m311-prod-20261203.sql` + `INSTALAR-311-PRODUCCION.cmd` (una transacción; segunda ejecución → `M311_ALREADY_INSTALLED`).

## Pruebas
`tests/grh-roster-sync.test.js`; navegador: `node scripts/verify-grh-roster-sync-browser.mjs` (navegador en inglés,
fechas dd/mm/aaaa).
