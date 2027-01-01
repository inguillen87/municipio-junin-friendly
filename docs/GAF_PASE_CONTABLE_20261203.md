# Pase al sistema contable GAF (INSUARTE · INSUTACO · INSULEGA) — 03/12/2026

Qué genera MuniControl para Hacienda desde la imputación aprobada de un mes cerrado, de dónde sale cada campo, qué
se sabe del circuito actual y cómo dio el cotejo con agosto de 2026. Sin datos de personas: sólo estructura y
cantidades.

## Qué se sabe del circuito actual (fuentes)

- **Módulo 4 de la liquidadora** («Integración sueldo – GAF contable», 3 páginas con capturas). En GRH hay un menú
  «Integración GRH – GAF» con tres pantallas:
  - **ImsuTaco** («lo sacamos del GRH Web»): cada concepto por repartición que se liquida, con Período, Repartición,
    Concepto, Tipo concepto, Partida, Proveedor, Acreedor, Cuenta contable, Cpte. bancario, Mov. bancario, Acreedor
    neto e Indica neto.
  - **ImsuLega** («lo sacás del GRH base»): alta de cada legajo con su **institucional** (lugar de trabajo) y su
    **nomenclador** (función), con fecha desde/hasta y «todos los conceptos» o uno.
  - **ImsuArea**: vacía en el respaldo.
- **Módulo 7** (cierre): el cierre «es muy importante para la imputación, en GAF se llama INSUARTE».
- **Respaldo de GRH del 29/11/2026**: las tablas `imsutaco` (49.137 filas; 6.921 del año 2026), `imsulega`
  (2.407 filas, todas «todos los conceptos») e `imsuarea` (0). Los identificadores de partida, cuenta contable y
  banco son los de GAF.
- **Carpeta de agosto de 2026**: no tiene ningún archivo de imputación ni de GAF (342 archivos revisados).

Conclusión: **hoy GAF no recibe un archivo**; lee esas tablas de GRH y su proceso INSUARTE imputa el mes cerrado.
Para que la oficina deje de depender de GRH hace falta que Hacienda cargue lo que produce MuniControl. Por eso el
diseño de archivo es **propio y provisional** (versión `municontrol-gaf.v1`): lleva exactamente los campos de las
pantallas de GRH, con su nombre, para que Hacienda lo importe o diga qué formato necesita.

## Cómo se usa

1. Cerrar el mes (Liquidaciones → Cierres).
2. Contabilidad → **Imputación propia**: preparar la imputación del grupo cerrado con el año presupuestario; otra
   persona la revisa y la aprueba (esto ya existía).
3. Abrir la propuesta **aprobada** → sección «Distribución aprobada» → **Pase a GAF (sistema contable)** →
   «Preparar archivos para GAF». Se vuelve a pedir la imputación y se comprueba que sigue aprobada y vigente.
4. Descargar **INSUARTE**, **INSUTACO** e **INSULEGA**. Cada descarga vuelve a verificar la imputación; si se reabrió
   el cierre o cambió la fuente, no se descarga.
5. (Recomendado la primera vez) «Cotejar el INSUARTE con un archivo de referencia»: elegir un INSUARTE del mismo
   diseño armado desde GRH para el mismo mes. El cotejo se hace en la computadora (el archivo no se envía) y dice
   cuántos renglones son idénticos, cuántos difieren y por qué.

En el buscador del menú se llega con «gaf», «insuarte», «insutaco», «insulega», «partida», «hacienda».

## Los tres archivos (diseño `municontrol-gaf.v1`)

Texto Windows-1252, sin BOM, CRLF, campos separados por «;», primera línea con los nombres de campo, importes con
punto y dos decimales. Una referencia con «;», comillas o caracteres de control corta la generación (no se reemplaza).

| Archivo | Un renglón por | Campos |
|---|---|---|
| `INSUARTE MM.AAAA <tipo>.txt` | destino completo de un concepto: jurisdicción, convenio, repartición, concepto, destino contable, institucional y nomenclador | Periodo (AAAAMM), Tipo liquidacion, Ejercicio, Jurisdiccion, Convenio, Reparticion, Concepto, Tipo concepto (H haberes / R retenciones / A aportes patronales), Partida, Proveedor, Acreedor, Cuenta contable, Cuenta bancaria, Banco, Cpte bancario, Mov bancario, Acreedor neto, Indica neto (S/N), Institucional, Nomenclador, Legajos, Importe |
| `INSUTACO MM.AAAA <tipo>.txt` | destino anual aprobado que usa la liquidación (pantalla ImsuTaco) | Periodo (año), Jurisdiccion, Convenio, Reparticion, Concepto, Tipo concepto, Partida, Proveedor, Acreedor, Cuenta contable, Cpte bancario, Mov bancario, Acreedor neto, Indica neto, Vigencia desde, Vigencia hasta |
| `INSULEGA MM.AAAA <tipo>.txt` | asociación institucional de cada legajo liquidado (pantalla ImsuLega) | Legajo, Concepto (TODOS o código), Institucional, Nomenclador, Fecha desde, Fecha hasta |

Los datos salen de la **imputación aprobada** (`own_payroll_imputation_event`) y de las **asociaciones contables
aprobadas** (Asociaciones contables, SQL 147/150): nada se deduce ni se completa. Antes de escribir, la suma de los
renglones de cada naturaleza (haberes remunerativos, no remunerativos, retenciones y contribuciones) tiene que ser
igual a lo imputado con destino y a lo conservado por el cierre; si no, no hay archivo. Cada archivo se relee con el
mismo diseño antes de entregarlo.

**Versiones.** `assets/own-gaf-export-layout.js` es el registro de diseños (`GAF_EXPORT_LAYOUTS`; el que viene
elegido lo fija `GAF_PRESENTED_LAYOUT_ID`). Cuando Hacienda defina su formato de importación se agrega otra versión
(campos, separador, codificación, encabezado) y sus pruebas; el generador (`assets/own-gaf-export-model.js`), el
cotejo y la pantalla (`assets/own-gaf-export-panel.js`) no cambian.

## Cotejo con agosto de 2026 (chequeo privado, sólo cantidades)

No existe un INSUARTE de agosto para comparar, así que la referencia se armó **de forma independiente** con lo que
GAF lee de GRH: cada renglón de `calculo` de agosto de 2026 (mensual) con su destino de `imsutaco` (concepto ×
repartición, año 2026) y el institucional y nomenclador de `imsulega` vigentes al 31/08, agrupado por repartición,
concepto, institucional y nomenclador. Del lado de MuniControl se cargaron los mismos importes en una imputación
propia sintética (en memoria), con las asociaciones convertidas desde `imsutaco`/`imsulega`; corrieron el repartidor
real de la imputación, el generador real, se escribió el archivo, se releyó y se cotejó. Script privado (no está en
el repositorio porque lee el respaldo): `perf/gaf-firma/priv/check-gaf-agosto.mjs`.

| Medida | Cantidad |
|---|---|
| Renglones de cálculo de agosto (mensual) | 21.653 (854 legajos, 28 reparticiones) |
| Referencia GRH: renglones de imputación | 4.553 |
| MuniControl: conceptos imputados · renglones INSUARTE / INSUTACO / INSULEGA | 7.004 · 2.533 / 503 / 842 |
| Conciliación por naturaleza (4 de 4) | Sí |
| Claves cotejadas MuniControl / referencia | 2.239 / 4.553 |
| **Idénticas** (importe, legajos, partida, proveedor, cuenta, datos bancarios, indica neto) | **2.230** |
| **Difieren** | **2.323** |

Por qué difieren:

| Motivo | Claves | Explicación |
|---|---|---|
| Sólo en GRH: retenciones y otros conceptos **sin partida** | 1.906 | En `imsutaco` 2026, 2.766 de 6.921 filas no tienen partida (1.686 son retenciones «R»; 2.442 sí tienen cuenta contable). Las retenciones se imputan a una cuenta contable, no a una partida de gasto. **MuniControl exige partida en toda asociación** (SQL 147), así que hoy esos conceptos no pueden aprobarse: 6.131 renglones de cálculo de agosto quedaron afuera. |
| Sólo en GRH: totales 997/998 (neto) | 408 | GRH imputa el neto (998, con «acreedor neto» e «indica neto») en algunas reparticiones. En MuniControl el neto no es un concepto: no hay renglón de neto. |
| Tipo de concepto distinto | 9 | 13 renglones de cálculo cuyo tipo en `imsutaco` (H/R/A) no coincide con la naturaleza del concepto. Importes, partidas y legajos coinciden. |
| Importe distinto | 0 | — |

Además: 243 filas repetidas para la misma clave concepto × repartición en `imsutaco` 2026 (se usó la primera) y
6.926 renglones de totales 990–999 sin destino (no se imputan en ningún lado).

**Lo que falta para la paridad completa** (decisiones de Hacienda, no de programación a ciegas):

1. Admitir en Asociaciones contables un destino **con cuenta contable y sin partida** para las retenciones (cambio en
   SQL 147/148 y su pantalla). Con eso entrarían las 1.906 claves.
2. Definir si GAF necesita un **renglón de neto** (998) por repartición con su acreedor neto y cuenta bancaria, o si
   lo toma de la orden de pago. Si lo necesita, se agrega al generador como renglón calculado (remunerativo + no
   remunerativo − retenciones) con el destino «indica neto».
3. Que Hacienda confirme el formato de importación (o acepte el `municontrol-gaf.v1`).

## Verificación

- `node --test tests/own-gaf-export.test.js` (diseño, conciliación, sólo aprobada y vigente, centavos grandes y
  negativos, separador prohibido, cotejo por motivo).
- `node scripts/verify-own-gaf-export-browser.mjs` (navegador, 13 comprobaciones: tres descargas que se releen,
  verificación antes de cada descarga, cotejo local, corte si se reabre el cierre, propuesta pendiente sin pase).
- Chequeo privado de agosto: ver la tabla de arriba.
