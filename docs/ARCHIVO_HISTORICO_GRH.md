# Archivo histórico de GRH (D9) · migración 314

Objetivo: que los recibos de GRH de meses pasados se consulten **dentro de MuniControl**, de sólo lectura y con
procedencia, para que el municipio no dependa del sistema viejo para mirar el pasado.

## Qué hay

- **Pantalla**: Liquidaciones → Consultas → «Archivo histórico de GRH» (`/nomina#archivo-grh`). Búsqueda por legajo y/o
  mes (mm/aaaa) y tipo; recibo con el aviso **«Fuente: GRH (histórico)»**, conceptos agrupados (haberes, descuentos,
  contribuciones, totales), cantidades e importes, encuadre de la liquidación (convenio, centro de costo, sector, lugar de
  pago), datos del legajo y «legajo a esa fecha» (historia de GRH). Imprimible. Funciona a 390 y 320 px.
- **Permisos**: consultar = los de recibos propios (`payroll.receipt.read`/nómina nominal); importar =
  `payroll.receipt.prepare`; aprobar = `payroll.receipt.approve` y **otra** persona (distinta membresía, persona y correo).
- **Auditoría**: cada búsqueda y cada recibo abierto deja registro (quién, legajo, mes, tipo, cuántos resultados). Quien
  aprueba recibos ve las últimas 50 consultas en la pantalla.
- **Inmutable**: siete tablas `grh_archive_*` con disparadores que frenan UPDATE, DELETE y TRUNCATE. Un solo archivo
  aprobado por municipio (índice único). No toca liquidaciones, recibos propios ni lotes de GRH.

## Importación única y verificable

1. Quien prepara recibos elige el respaldo `.sql.gz` en la pantalla. Se lee **en la computadora** (dos lecturas: la
   primera arma el manifiesto, la segunda sube). Al servidor van:
   - el **manifiesto**: huella SHA-256 del respaldo, fecha del respaldo, cantidades (recibos, líneas, legajos, meses,
     legajos con datos, historia, liquidaciones, conceptos), suma de importes en centavos, catálogo de conceptos,
     liquidaciones del respaldo (`histocal` + `totpago`) y la **huella de cada parte**;
   - las **partes** (≤ 1 MB, ≤ 2.000 recibos): cada una tiene que tener exactamente la huella declarada. Repetir una
     parte no cambia nada; si se corta, se vuelve a elegir el mismo respaldo y sigue donde quedó.
2. Otra persona revisa: cantidades, búsquedas de prueba sobre la importación todavía sin aprobar y, si quiere, la huella
   del mismo archivo. Al **aprobar**, el servidor vuelve a contar todo lo guardado y lo compara con el manifiesto; si algo
   no coincide o falta una parte, no se puede aprobar (`GRH_ARCHIVE_VERIFY_FAILED`).
3. Alternativa por consola (mismo armado): `node scripts/grh-archive-import.mjs --source=<respaldo.sql.gz|caché.sqlite>`
   mide sin subir; con `--api=https://<sitio>` y la sesión en `MC_COOKIE` sube por partes (`--max-parts=n` para hacerlo
   en tandas). La aprobación siempre es en la pantalla. El script nunca imprime datos de personas.

Datos que se guardan por recibo: legajo, año y mes **tal cual GRH**, tipo, fecha de pago, encuadre y las líneas
`[concepto, cantidad, importe]` en el orden de GRH. Por legajo: nombre, CUIL, documento, ingreso, egreso y encuadre al
respaldo. Historia: convenio, categoría, cargo, repartición y área por liquidación (sin la cuenta bancaria). Se quitan
sólo caracteres de control invisibles. Los años mal cargados en GRH se conservan y se cuentan aparte («año fuera de
rango»: sin 4 cifras, fuera de 01/2000 – mes siguiente al respaldo, o a más de un año de la fecha de pago).

## Medición (laboratorio PG17, respaldo del 29/11/2026, sólo cantidades)

| | Caché sqlite (2025–2026) | Respaldo completo `.sql.gz` |
|---|---|---|
| Recibos | 34.378 | 219.189 |
| Líneas | 666.823 | 4.463.698 |
| Legajos con recibos | 1.007 | 2.129 |
| Meses distintos | 27 | 230 (regulares 03/2008 – 12/2026) |
| Recibos con año anómalo | 1 | 9 |
| Partes | 24 | 130 |
| Lectura 1 (armado del manifiesto) | 6,6 s | 81 s |
| Lectura 2 + subida al laboratorio | 17,6 s | 170 s |
| Aprobación (recuento del servidor) | 0,07 s | 0,7 s |
| Búsqueda / recibo | < 12 ms | < 12 ms |
| Espacio en la base | 32 MB | 196 MB |

En producción la subida pasa por la API (una solicitud por parte, Vercel) y puede tardar más; se puede cortar y retomar.

## Relevamiento: qué todavía consulta GRH «en vivo» (actualizado 03/12/2026, migración 315)

| Pantalla / servicio | Antes leía | Ahora (315) | Qué falta |
|---|---|---|---|
| Estructura (`structure`) | `grh_effective_employees_v1` y catálogos efectivos | **Panel «Estructura con fuente propia»** (`/api/internal-own-sources?resource=structure`): padrón propio (contratos MuniControl con su vigencia aprobada), catálogo de empleo aprobado, planta presupuestaria aprobada del año y encuadre presupuestario por mes (asignaciones aprobadas). Antes del corte: historia del legajo del archivo (legajos por mes, convenio y área). La página abre aunque GRH no responda. | Los cuadros viejos de la página (áreas/sectores/catálogos GRH) siguen leyendo GRH y quedan «sin datos» si no responde; el encuadre (convenio/sector) por mes usa el del contrato vigente, no su historia de cambios. |
| Ausentismo (`absence*`) | `grh_effective_absences_v1` | **Panel «Ausentismo con fuente propia»**: licencias propias aprobadas (solicitudes, días, personas y motivo; las confidenciales como «Reservada»), excepciones horarias vigentes y preparte (áreas de reloj aprobadas) por mes. Antes del corte: lo que el archivo tiene (legajos con recibo) con la aclaración de que **el archivo no trae novedades de ausencia** (no se muestra 0). Fuera del `<main>` que se oculta si GRH falla. | Ausencias de reloj: Personal debe decidir qué jornada sin marcación es ausencia; los cuadros viejos (motivos/sectores/personas GRH) siguen en GRH. |
| Licencias normativas (`leave*`) | Ingreso y eventos de GRH | **Panel «Licencias con fuente propia»**: legajos propios vigentes en el año, con fecha de ingreso (vigencia aprobada), saldos declarados aprobados y consumos propios desde el corte. Antes del corte: ingresos del archivo; **el archivo no trae consumos** (se dice). | El cálculo normativo (días que corresponden por antigüedad) sigue en la vista previa de GRH. |
| Padrón: «liquidable», «brecha», «último cierre» | Última corrida GRH | **Último cierre mensual propio vigente** (`own_payroll_close_event`, sin reabrir): panel «Estados del padrón con cierres propios» y, en el padrón propio (`nativeOnly`), los filtros `liquidable`/`gap`/`last_closed` y sus contadores. Sin cierre propio: 422 «Sin datos propios todavía: cerrá una liquidación mensual propia…» (nunca una lista vacía). | El padrón mixto (GRH + MuniControl, cuando hay lote GRH efectivo) sigue usando la corrida GRH en sus tarjetas; el panel propio está al lado y marcado. |
| Inicio, Calidad, Integración, Linaje, Comparar gestiones | Lote GRH efectivo único | sin cambios | Salida `nativeOnly` (hoy sólo la tienen `employees`/`employee`). |
| Liquidaciones incorporadas, reportes y comparador contra GRH | Respaldo incorporado | sin cambios | Siguen sirviendo; el archivo histórico es la consulta por recibo que no depende de ellos. |
| Vínculo certificado `FRIENDLY_GRH_*` | Exigido por casi todos los servicios | Las lecturas 315 **no piden lote GRH efectivo** (no tocan `grh_effective_*`), pero el acceso sigue pidiendo el vínculo certificado: los datos propios están atados a ese `source_binding_id`. | Admitir un vínculo de origen propio (dependencia estructural, no pide datos nuevos). |

## Fuentes propias con corte explícito (315)

- **Corte**: evento inmutable `own_source_cutover_event` (primer día de un mes, motivo de 10–500 caracteres, actor, sesión);
  vale el último. Lo declara quien tiene `payroll.calculation.close`, desde cualquiera de los cuatro paneles («Declarar la
  fecha de corte»; sugiere el mes del primer cierre propio). Repetir la misma clave no cambia nada; reusar la clave con
  otros datos falla (`OWN_SOURCE_IDEMPOTENCY_REUSE`).
- **Regla de procedencia**: los meses anteriores al corte salen del archivo histórico aprobado (bloque «Fuente: GRH
  (histórico)», borde dorado); desde el corte, de MuniControl (bloque «Fuente: MuniControl», borde azul). Nunca se suman
  ni se mezclan en una misma cifra. Sin corte declarado no se usa el archivo y se dice.
- **Sin dato propio**: cada lectura devuelve `missing` con el texto «Sin datos propios todavía: cargá…» (padrón, catálogo,
  planta, cargos, licencias, saldos, preparte, cierre). Una cifra faltante se muestra con texto, nunca como 0; un mes
  sin registros en el archivo dice «Sin registros en el archivo para ese mes».
- **Permisos**: los mismos que la pantalla GRH equivalente (`workforce.structure.read`, `absence.analytics.read`,
  `leave.policy.read`, `workforce.employee.read`). Sólo cantidades agregadas: no exponen nombres ni legajos. Las lecturas
  agregadas del archivo no generan registro en `grh_archive_read_audit` (que es para búsquedas y recibos nominales).
- **API**: `GET /api/internal-own-sources?resource=structure&from=aaaa-mm&to=aaaa-mm&year=aaaa | absence&from&to |
  leave&year | roster | cutover&screen=…`; `POST {cutoverOn,reason,requestKey}`. Rango de 1 a 36 meses. En pantalla los
  meses se escriben mm/aaaa y las fechas se muestran dd/mm/aaaa (hora de Mendoza) aunque el navegador esté en inglés.
- **Pruebas**: `tests/own-sources.test.js` (9), `tests/native-current-directory.test.js` (padrón propio con y sin
  cierre), laboratorio PG17 con sustitutos y datos sintéticos (fuera del repo), `scripts/verify-own-sources-browser.mjs`
  (70 comprobaciones: las cuatro páginas reales con GRH caído, procedencia, vacíos sin cero, declaración del corte, 390 y
  320 px). Las respuestas del navegador son las reales de la 315 en el laboratorio (`tests/fixtures/own-sources-synthetic.json`).
- **Instalación**: requiere la 314. `INSTALAR-315-PRODUCCION.cmd` + `m315-prod-<fecha>.sql` (una transacción, atestación
  antes y después, segunda ejecución `M315_ALREADY_INSTALLED`). **Instalar antes de desplegar el código**: el padrón propio
  llama a `own_source_last_close_v1`. No trae datos ni declara el corte.

## Producción

- Instalador: `INSTALAR-314-PRODUCCION.cmd` + `m314-prod-<fecha>.sql` (una transacción, atestación del cálculo antes y
  después, segunda ejecución `M314_ALREADY_INSTALLED`). **No trae datos.**
- Los datos los carga una persona habilitada desde la pantalla y los aprueba otra.
