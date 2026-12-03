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

## Relevamiento: qué todavía consulta GRH «en vivo» (03/12/2026)

| Pantalla / servicio | Hoy lee | Qué falta para funcionar con MuniControl + archivo |
|---|---|---|
| Estructura (`structure`) | `grh_effective_employees_v1` y catálogos efectivos | Contar desde contratos propios vigentes y el catálogo de encuadres propio |
| Ausentismo (`absence*`) | `grh_effective_absences_v1` | Licencias propias aprobadas + ausencias de relojes; decisión de Personal sobre qué es ausencia |
| Licencias normativas (`leave*`) | Ingreso y eventos de GRH | Ingreso del contrato propio y consumos de licencias propias |
| Inicio, Calidad, Integración, Linaje, Comparar gestiones | Lote GRH efectivo único | Salida `nativeOnly` (hoy sólo la tienen `employees`/`employee`) |
| Padrón: «liquidable», «brecha», «último cierre» | Última corrida GRH | Último cierre propio |
| Liquidaciones incorporadas, reportes y comparador contra GRH | Respaldo incorporado | Siguen sirviendo; el archivo histórico es la consulta por recibo que no depende de ellos |
| Vínculo certificado `FRIENDLY_GRH_*` y lote efectivo | Exigido por casi todos los servicios | Admitir un vínculo de origen propio (dependencia estructural, no pide datos nuevos) |

El archivo histórico resuelve la **consulta de recibos pasados**. Estructura, Ausentismo y Licencias necesitan
reescribir sus lecturas sobre datos propios (no sobre el archivo): quedan como trabajo aparte.

## Producción

- Instalador: `INSTALAR-314-PRODUCCION.cmd` + `m314-prod-<fecha>.sql` (una transacción, atestación del cálculo antes y
  después, segunda ejecución `M314_ALREADY_INSTALLED`). **No trae datos.**
- Los datos los carga una persona habilitada desde la pantalla y los aprueba otra.
