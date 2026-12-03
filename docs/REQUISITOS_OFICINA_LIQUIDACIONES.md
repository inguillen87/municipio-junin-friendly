# Requisitos verificables de la oficina de Liquidación de Haberes (Junín)

Catálogo de aceptación y regresión de MuniControl. Cada requisito sale de lo que la oficina pidió por escrito (módulos),
de los audios de la liquidadora, de las actas y de las normas; cada uno tiene al menos una prueba que corre en cada
publicación (`npm test` → `node --test tests/*.test.js`, flujo «Complete unit tests» en cada push a `master` y en cada
pull request) o una prueba pendiente (`todo`) que explica qué falta para habilitarla.

La prueba `tests/acceptance-catalogo-cobertura.test.js` lee este archivo y falla si un requisito no tiene prueba ni
pendiente justificada, si una prueba citada no existe o si una prueba de aceptación cita un ID que no está acá.

**Este documento no tiene datos de personas.** Las cifras son normativas (actas, tasas, escalones) o cantidades.

## Cómo leer las fuentes

- **MOD-n p.x**: módulo n del pedido escrito de la liquidadora («1º-2º MODULO DATOS MUNI- REPORTES», «3º MODULO
  IMPORTACION DE NOVEDADES», …, «8º MODULO INFORMES»), página x del PDF, según el índice `documents.sqlite` del paquete
  privado de conocimiento del 03/12/2026.
- **Axx**: audio de la liquidadora (A01 … A42, del 4 al 25/11/2026), numerados como en el conocimiento de la oficina.
- **ACTA7**: Acta Paritaria N.º 007/2026 (02/11/2026). **NOTA-V2**: nota de autorización del 25/11/2026.
- **R1–R4**: entregas de coordinación del 03/12/2026 (evidencia del respaldo GRH del 29/11, sólo cantidades).
- Forma de citar pruebas: `archivo` :: `título exacto o su comienzo`. «Prueba nueva» = escrita para este catálogo;
  «Prueba existente» = ya estaba en el repositorio y cubre el requisito; «Pendiente (todo)» = no puede probarse todavía.

## Resumen

| Estado | Cantidad |
|---|---|
| Requisitos | 32 |
| Con prueba nueva (sola o junto a pruebas existentes) | 14 |
| Cubiertos sólo por pruebas existentes | 15 |
| Cubiertos en parte por pruebas existentes y con una pendiente | 2 |
| Sólo pendientes (`todo`) | 1 |

La prueba de cobertura recalcula esta tabla a partir de las secciones y falla si no coincide.

---

### REQ-001 — Convenios que se liquidan
- Enunciado: se liquidan los convenios 1, 2, 4, 5, 6, 7, 11, 12, 13 y 14. No se liquidan el 3 ni el 8 (sin agentes) ni el 9 y el 10 (obsoletos).
- Fuente: MOD-6 p.4–5 (6.3); A22; R1.
- Prueba nueva: `tests/acceptance-reglas-oficina.test.js` :: `REQ-001 convenios que se liquidan`
- Prueba existente: `tests/docentes-delta.test.js` :: `paquete docente: sólo convenios 5, 12, 13 y 14, con tratamiento para cada regla`

### REQ-002 — Bono 550 sólo a quien cumple la regla
- Enunciado: el bono no remunerativo de 240.000 (noviembre y diciembre de 2026) se paga en la segunda liquidación (tipo V de GRH) sólo a las clases 3-A a 13-I de la jurisdicción 42, con OSEP (601, 604, 682, 685) y 701 y sin 600 ni 703. La cantidad de legajos de la V no es el denominador del bono: en noviembre GRH tuvo 539 legajos en la V y 523 con 550.
- Fuente: ACTA7 punto 2; MOD-8 p.3; R2; R4.
- Prueba existente: `tests/diciembre-2026-compose.test.js` :: `bono 550 de diciembre en la 2.ª liquidación: 240.000 a clases 3-A..13-I, con OSEP y 701, sin 600 ni 703`

### REQ-003 — Un legajo de la V sin bono no genera recibo con pago
- Enunciado: en la segunda liquidación, un legajo que sólo tiene los totalizadores 991–999 (en noviembre, 16 legajos en GRH) no recibe pago: el neto cero o negativo queda para revisión y no llega al archivo bancario.
- Fuente: R4; A29.
- Prueba nueva: `tests/acceptance-reglas-oficina.test.js` :: `REQ-003 legajo de la segunda liquidación sin bono`
- Prueba existente: `tests/own-bank-output.test.js` :: `saved precision is accepted only when every sub-cent digit is exactly zero`
- Prueba existente: `tests/own-bank-output-credicoop.test.js` :: `zero, negative, fractional cents and field overflow remain observed and are never rounded or dropped`

### REQ-004 — Garantía 196 resta el bono, sin doble descuento
- Enunciado: la garantía compara bruto + bono con el mínimo del acta (525.000 en noviembre, 535.000 en diciembre) y le resta el bono sólo a quien lo cobra; remunerativa y no bonificable.
- Fuente: ACTA7 punto 1; A08, A14, A15, A20; R1; R2.
- Prueba existente: `tests/diciembre-2026-compose.test.js` :: `programa: garantía con parámetros que resta el bono sólo a quien lo cobra, premios sin norma cerrados`

### REQ-005 — Contribución patronal por vigencias
- Enunciado: la tasa de la contribución jubilatoria (703) es un parámetro por período: 10,17 % hasta abril de 2026 y 10,753 % de mayo de 2026 a abril de 2027. No puede quedar escrita en la fórmula y un mes sin tasa aprobada no se calcula.
- Fuente: A24, A26, A28, A29.
- Prueba nueva: `tests/acceptance-reglas-oficina.test.js` :: `REQ-005 contribución patronal 703`
- Prueba existente: `tests/own-payroll-period-values.test.js` :: `diciembre sin valor se rechaza y tras aprobar su dato usa exactamente la misma fórmula y aprobación`
- Prueba existente: `tests/own-f931-export.test.js` :: `recálculo de SIPRESS con un ejemplo hecho a mano: 11 % y 13 %, 10,753 %, 6 % y 7 %, cortando en el centavo`

### REQ-006 — Corte de la tasa 703 del convenio 1 en abril de 2027
- Enunciado: en el convenio 1 la tasa de 10,753 % tiene vigencia hasta abril de 2027 (desde mayo de 2027, ≈11,336 % según Previsión).
- Fuente: A24, A26, A28.
- Prueba existente: `tests/diciembre-2026-compose.test.js` :: `703 con el corte de abril 2027 del convenio 1 y cita del 48 corregida`

### REQ-007 — OSEP 601 al 5 %
- Enunciado: la cuota OSEP 601 es el 5 % de 993 + 994 en todos los casos, salvo porcentaje informado por novedad.
- Fuente: A09; MOD-3 p.2 (3.3); Ley 4373, art. 21.
- Prueba nueva: `tests/acceptance-reglas-oficina.test.js` :: `REQ-007 OSEP 601`

### REQ-008 — OSEP 604 y 685 automáticos
- Enunciado: 604 (0,25 %) y 685 (0,75 %) son fórmula automática sobre 993 + 994, igual para todos los convenios; no se importan como novedad.
- Fuente: MOD-3 p.4–5 (3.3); A01.
- Prueba nueva: `tests/acceptance-reglas-oficina.test.js` :: `REQ-008 OSEP 604`

### REQ-009 — Presentismo 33/50/100
- Enunciado: una falta descuenta el 33 % del presentismo, dos faltas el 50 % y tres o más el 100 %.
- Fuente: A01; Ley 5811; nota de RR.HH. de agosto.
- Prueba nueva: `tests/acceptance-reglas-oficina.test.js` :: `REQ-009 presentismo`
- Prueba existente: `tests/own-area-presentismo107.test.js` :: `each declared whole day 101 adds exactly one unit to additional 107, capped at 3 with the confirmed scale`

### REQ-010 — Sin redondeo del neto
- Enunciado: en el sector público el neto no se redondea: el ajuste de redondeo es cero y el neto conserva sus centavos.
- Fuente: A04, A07.
- Prueba nueva: `tests/acceptance-reglas-oficina.test.js` :: `REQ-010 sin redondeo del neto`
- Prueba nueva: `tests/acceptance-reglas-oficina.test.js` :: `REQ-010 el neto conserva sus centavos`
- Prueba existente: `tests/own-bank-output.test.js` :: `large exact cents do not pass through floating point or scientific notation`

### REQ-011 — Exportación OSEP de 206 posiciones
- Enunciado: el TXT de OSEP sale «idem GRH»: 206 bytes por registro, Windows-1252, CRLF; los mismos datos dan los mismos bytes.
- Fuente: MOD-1/2 p.2 (punto 5); A02, A03, A42.
- Prueba nueva: `tests/acceptance-formatos-huella.test.js` :: `REQ-011 OSEP`
- Prueba existente: `tests/payroll-osep-206-generator.test.js` :: `genera 206 bytes + CRLF en windows-1252 y relee sin pérdida`
- Prueba existente: `tests/own-osep-report.test.js` :: `complete 61-row source produces 61 full 206-byte records with exact field controls`

### REQ-012 — Exportación Seguro Mutual de 121 posiciones
- Enunciado: el archivo del Seguro Mutual sale «idem GRH»: catorce columnas, 121 bytes, Windows-1252, CRLF.
- Fuente: MOD-1/2 p.2 (punto 6); A03, A42.
- Prueba nueva: `tests/acceptance-formatos-huella.test.js` :: `REQ-012 Seguro Mutual`
- Prueba existente: `tests/payroll-agency-fixed-layouts.test.js` :: `Seguro Mutual 121: las catorce columnas suman 121 y coinciden con la definición de GRH`
- Prueba existente: `tests/payroll-agency-fixed-layouts.test.js` :: `Seguro Mutual 121: renglón posición por posición, CRLF, Windows-1252 y totales de control`

### REQ-013 — F.931 / SICOSS de 463 posiciones en tres archivos
- Enunciado: el TXT del 931 sale como el de GRH: 463 posiciones, tres archivos por mes (General, J42 y J55), un registro por CUIL.
- Fuente: MOD-1/2 p.2 (punto 9); A03.
- Prueba existente: `tests/own-f931-export.test.js` :: `archivos General, 42 y 55: un registro por CUIL, 463 bytes + CRLF, sin BOM, y estructura aceptada por el prevalidador`
- Prueba existente: `tests/own-f931-export.test.js` :: `el diseño que se presenta es el «Expo» de 463 con coma para cualquier período`

### REQ-014 — Acreditación Banco Nación
- Enunciado: archivo de acreditación de haberes del Banco Nación de 200 posiciones, por jurisdicción (42 y 55).
- Fuente: MOD-1/2 p.2 (puntos 1 y 3); A11.
- Prueba nueva: `tests/acceptance-formatos-huella.test.js` :: `REQ-014 Banco Nación`
- Prueba existente: `tests/own-bank-output.test.js` :: `complete approved native source: all pages and search preserve every literal payment`
- Prueba existente: `tests/own-bank-output.test.js` :: `42 and 55 are explicitly separated from captured original jurisdiction; whole review and CSV stay complete`

### REQ-015 — Acreditación Credicoop J42 y J55
- Enunciado: TXT de acreditación Credicoop por jurisdicción, con el formato de la carpeta de agosto.
- Fuente: MOD-1/2 p.2 (punto 2); A11.
- Prueba existente: `tests/own-bank-output-credicoop.test.js` :: `Credicoop profile is declared, versioned and never substitutes the old SIU bank code`
- Prueba existente: `tests/own-bank-output-credicoop.test.js` :: `42 and 55 use the original closed jurisdiction; changing it invalidates the fingerprint`

### REQ-016 — Transferencias varias
- Enunciado: «Credicoop otros», llamado «Transferencias varias», en Excel y TXT igual que GRH.
- Fuente: MOD-1/2 p.2 (punto 4).
- Prueba existente: `tests/own-bank-output-transfers-var.test.js` :: `VAR167 keeps every declared-channel receipt of the complete approved emission, ordered by legajo like the office file`
- Prueba existente: `tests/own-bank-output-transfers-var.test.js` :: `office rule: without any declared channel, every approved account outside Nación, Santander and Credicoop goes to VAR167`
- Prueba existente: `tests/own-bank-output-transfers-var.test.js` :: `observed ten-position cents reject zero, negatives, fractional cents and overflow with no rounding`

### REQ-017 — Archivo de pago Santander
- Enunciado: un archivo de pago por banco, incluido Santander.
- Fuente: MOD-1/2 p.2 (punto 1); A11.
- Prueba existente: `tests/own-bank-output-office.test.js` :: `Santander: the bank template sheets and titles, and one typed row per approved Santander account of the jurisdiction`
- Prueba existente: `tests/own-bank-output-office.test.js` :: `Santander: reading the workbook and building it again gives identical bytes; amounts are exact numbers`
- Prueba existente: `tests/own-bank-output-office.test.js` :: `Santander: 42 and 55 are separate complete workbooks; a missing account, a pending channel or a repeated CBU blocks the file`
- Prueba existente: `tests/own-bank-output-office-period.test.js` :: `Santander, Tribunal de Cuentas y planilla general: el mes en partes da los mismos archivos`
- Nota: la planilla sigue la muestra de la oficina de agosto de 2026 (hojas, títulos y tipo de cada celda de «Pagos»); la comparación con esa muestra se hizo fuera del repositorio y sólo con cantidades (ver `docs/SALIDA_BANCARIA_PROPIA_20261009.md`). Queda por confirmar con el banco que acepte un libro generado sin las instrucciones ni los logos de su plantilla.

### REQ-018 — Planillas de sueldos: J42 con una firma y J55 con dos
- Enunciado: las planillas por repartición salen separadas por jurisdicción; las de la J42 llevan la firma de Liquidación y las de la J55 además la de la coordinadora de Jardines Maternales.
- Fuente: MOD-8 p.5–6 (8.2.3).
- Prueba existente: `tests/own-payroll-planilla-layout.test.js` :: `cada grupo empieza en su página y cierra con sus totales exactos; el total general sólo si hay más de un grupo`
- Prueba existente: `tests/own-payroll-receipt-planilla.test.js` :: `actual portrait PDF retains each full employee/concept, J42/J55 and group totals`

### REQ-019 — Nombre del área que firma las planillas
- Enunciado: el módulo dice «mi firma» (la liquidadora, Liquidación de Haberes y Tesorería); el producto imprime «Firma digital pendiente de Contaduría». Hay que confirmar el rótulo.
- Fuente: MOD-8 p.5–6; NOTA-V2.
- Pendiente (todo): `tests/acceptance-pendientes.test.js` :: `REQ-019 rótulo de la firma de las planillas`
- Habilita: decisión escrita de la oficina sobre el nombre del área; después, fijar el texto en la prueba de la planilla.

### REQ-020 — El cierre conserva el histórico y anular nunca borra
- Enunciado: cierre, anulación, corridas, novedades, recibos y programa son eventos de sólo agregar; ninguna migración los modifica, vacía ni borra; la anulación es un evento nuevo y un mes cerrado no se anula por partes.
- Fuente: MOD-7 p.1 (7.1) y p.3 (7.3); MOD-5 p.4 (5.5).
- Prueba nueva: `tests/acceptance-historial-inmutable.test.js` :: `REQ-020 cierre, anulación, corridas, novedades, recibos y programa son eventos`
- Prueba nueva: `tests/acceptance-historial-inmutable.test.js` :: `REQ-020 ninguna migración quita esas protecciones`
- Prueba nueva: `tests/acceptance-historial-inmutable.test.js` :: `REQ-020 la anulación se registra como evento nuevo`
- Prueba existente: `tests/own-payroll-annulment.test.js` :: `totales conservan centavos exactos y resultado inmutable después de anular`
- Prueba existente: `tests/own-payroll-annulment.test.js` :: `un cierre o falta de revisión independiente bloquea todo el alcance, sin saltear un legajo`
- Prueba existente: `tests/own-payroll-close.historical.test.js` :: `reapertura y reintento no reemplazan cuerpo ni clave originales`

### REQ-021 — Reimportar novedades no duplica
- Enunciado: volver a importar el mismo archivo de novedades, o reintentar el guardado, no suma dos veces ni omite renglones: los duplicados se informan y se rechazan enteros.
- Fuente: MOD-3 p.1; MOD-5 p.2; informe del cierre de noviembre.
- Prueba existente: `tests/grh-import-intake.test.js` :: `duplicate target legajo is not silently summed or omitted`
- Prueba existente: `tests/grh-import-client-model.test.js` :: `a write attempt preserves the same immutable body and key`
- Prueba existente: `tests/payroll-novelty-legajo-list-057.test.js` :: `duplicados propios y contra lote se explican juntos sin quitar ninguno`
- Prueba existente: `tests/payroll-novelty-txt.test.js` :: `canonical aliases are detected as duplicates, not counted twice`
- Pendiente (todo): `tests/acceptance-pendientes.test.js` :: `REQ-021 reimportar el mismo archivo de novedades de GRH`
- Habilita: terminar la importación de novedades de GRH y agregar la prueba de extremo a extremo contra la base del laboratorio (importar dos veces el mismo mes y contar renglones guardados).

### REQ-022 — Declaración familiar inexistente no es «sin cargas»
- Enunciado: un legajo sin declaración familiar aprobada no se calcula como si no tuviera cargas; una declaración válida con cero cargas sí se calcula. En noviembre faltaba la declaración de 270 de 270 docentes.
- Fuente: informe del cierre de noviembre; A32.
- Prueba existente: `tests/own-payroll-family-consumer.test.js` :: `explicitly declared zeros are retained for every field rather than treated as missing`
- Prueba existente: `tests/own-payroll-family-consumer.test.js` :: `a missing approved declaration is blocked even when every source field could be absent`
- Pendiente (todo): `tests/acceptance-pendientes.test.js` :: `REQ-022 importar la declaración familiar de GRH`
- Habilita: terminar la importación de familia de GRH y probar que un legajo sin declaración en el origen queda «sin declarar».

### REQ-023 — Aguinaldo
- Enunciado: base = mejor mes del semestre de (993 + 169 + 195) menos retroactivos, sumando todas las liquidaciones cerradas del mes salvo la V; días = básico − 100 − 101 − 108, hasta 180; importe = base / 360 × días.
- Fuente: A05; MOD-8 p.3; Ley 23.041, art. 1.
- Prueba existente: `tests/sac-prepare-model.test.js` :: `D1: base = 993 + 169 + 195 − retroactivos del acumulador 2 de GRH, para todos los convenios`
- Prueba existente: `tests/sac-prepare-model.test.js` :: `D1: el mes suma todas sus liquidaciones (mensual + suplementaria) y no usa la del bono`
- Prueba existente: `tests/sac-prepare-model.test.js` :: `D2: días = básico − 100 − 101 − 108 (acumulador 6 de GRH), hasta 180`
- Prueba existente: `tests/sac-prepare-model.test.js` :: `D3: una persona en dos cierres propios del mismo mes se suma, no se rechaza`

### REQ-024 — Antigüedad recalculada al 31/12
- Enunciado: los años de antigüedad se recalculan al 31 de diciembre (fracción de seis meses según decida Liquidación) y se pagan desde enero; lo que más controla la oficina en el reporte de variables es la antigüedad.
- Fuente: MOD-8 p.1 (8.1.1).
- Prueba existente: `tests/own-seniority-year-end.test.js` :: `enero: lo aprobado en diciembre + 1 para quien ingresó antes del año; altas del año desde el ingreso`
- Prueba existente: `tests/own-seniority-year-end.test.js` :: `fracción de seis meses: «ge» (GRH) suma un año con 6 meses justos; «gt» (texto de la ley) no`

### REQ-025 — Escala de diciembre del Acta 007/2026
- Enunciado: básico 3-A de diciembre según el acta y el resto de las clases por el coeficiente del Acta Paritaria Provincial N.º 20.
- Fuente: ACTA7 punto 1; A23.
- Prueba existente: `tests/diciembre-2026-compose.test.js` :: `escala de diciembre: 3-A 402.642,71 y cada clase = 3-A × coeficiente del Acta Provincial 20, igual a la planilla`

### REQ-026 — La segunda liquidación tiene nombre propio
- Enunciado: el tipo V de GRH es «VACACIONES (BONO NO REMUNERATIVO)»; en MuniControl se muestra como segunda liquidación del bono sin confundirla con vacaciones reales.
- Fuente: MOD-8 p.3; R3 punto 1.
- Prueba nueva: `tests/acceptance-reglas-oficina.test.js` :: `REQ-026 la segunda liquidación`

### REQ-027 — Eliminación masiva de novedades sin perder historia
- Enunciado: las novedades cargadas por error (código, tipo de liquidación o mes) se anulan con motivo, sin borrar los valores originales.
- Fuente: MOD-5 p.4 (5.5).
- Prueba existente: `tests/internal-payroll-fixed-novelties.test.js` :: `annulment and review demand exact version and explicit reason without removing original values`
- Prueba existente: `tests/own-novelty-cancel-before-confirm-sql.test.js` :: `la cancelación sólo cambia la condición de uso y los bloqueos que toma`

### REQ-028 — Novedades fijas con vigencia abierta
- Enunciado: la responsabilidad jerárquica (80) se carga con alta y sin fin práctico (GRH usa 31/12/2050); MuniControl la guarda como vigencia abierta, sin inventar la fecha.
- Fuente: MOD-5 p.3 (5.4).
- Prueba existente: `tests/internal-payroll-fixed-novelties.test.js` :: `permanent proposal preserves explicit zero, null and open civil end without 2050 or concept rules`

### REQ-029 — El cierre cubre a toda la población sin duplicar
- Enunciado: el cierre del mes reúne todas las corridas y páginas sin contar dos veces a un legajo; una selección parcial no pasa por cierre completo.
- Fuente: MOD-7 p.3 (7.3); MOD-8 (informe de liquidación, primera hoja del expediente).
- Prueba existente: `tests/own-payroll-close.historical.test.js` :: `cierre reúne todas las páginas y corridas sin sumar dos veces el mismo legajo`
- Prueba existente: `tests/own-payroll-close.historical.test.js` :: `selección parcial conserva cobertura explícita y no representa cierre completo`

### REQ-030 — Reporte ART con sueldo = 993 + 995
- Enunciado: Excel nuevo con todos los agentes liquidados del mes: documento, CUIL, nombre, sexo, días trabajados y sueldo = 993 + 995.
- Fuente: MOD-1/2 p.2 (punto 7); A02.
- Prueba existente: `tests/own-art-report.test.js` :: `Excel has the five requested nominal columns, exact cent texts, full census and source provenance without macros or formulas`
- Prueba existente: `tests/own-art-report.test.js` :: `missing days, sex and 995 remain explicit; no 30 or zero defaults and no partial download`
- Prueba existente: `tests/own-art-report.test.js` :: `selected liquidation types sum salary components while counting worked days once`

### REQ-031 — Garantía provincial docente (195/199) calculada como la planilla de la oficina
- Enunciado: en los convenios 5, 12, 13 y 14 la garantía provincial se calcula en MuniControl y no se importa: bruto sujeto a garantía = remunerativos del mes sin ítem aula (70), adicional carrera (49), adicionales docentes especiales (168), arraigo (90, 97, 98), 199 ni retroactivos (200–299); mínimo garantizado del mes (parámetro del maestro con vigencia, por tramo de antigüedad en el convenio 5 y único en horas cátedra) × días / 30 o × horas semanales / 18; 195 = (mínimo − bruto) × 0,81 (coeficiente, parámetro), sólo si es positivo. En el convenio 5, con 20 años o más, la diferencia entera va al 199 (cláusula 199). La planilla de la J42 suma el ítem aula (`=E−−F`) y MuniControl la reproduce como opción declarada, a confirmar con la oficina. La novedad 195/199 del mes, si se carga, manda. Agosto de 2026 con datos de GRH: 159 de 166 legajos al centavo o a menos de 5 centavos; 7 difieren por horas (2) y por el tramo de antigüedad que eligió la planilla (5).
- Fuente: planillas `LISTADO DE GARANTIAS PROV 195 08.2026.xlsx` (J42) y `LISTADO DE CLAUSULAS GTIA 195 08.2026.xlsx` (J55: jornadas, flotantes, repartición 35, cláusula 199); entrega de la oficina «Arraigo y garantía» (`assets/own-manual-agenda.js`); garantía salarial docente de la DGE; `docs/ARRAIGO_GARANTIA_DECISION.md`.
- Prueba nueva: `tests/acceptance-arraigo-garantia.test.js` :: `REQ-031 garantía provincial docente: MuniControl da lo mismo que las planillas 195 de la oficina`
- Prueba existente: `tests/arraigo-garantia-compose.test.js` :: `garantía: el programa compuesto es válido en todas sus vigencias, sin ciclos, y noviembre no cambia`
- Prueba existente: `tests/arraigo-garantia-compose.test.js` :: `garantía: sin mínimo aprobado para el mes la regla no supone cero`

### REQ-032 — Arraigo municipal (97) desde el cierre de la J55, sin Excel
- Enunciado: el 97 se carga como lote de novedades del segundo legajo (J42, repartición 40) de cada docente de Jardines: (asignación de clase 1 + estado docente 19 + antigüedad 47 del legajo J55) × porcentaje municipal / 100 − arraigo provincial 90, al centavo, sólo si es positivo. El porcentaje es el que resulta del mes anterior; sin mes anterior, la escala de la Ley 9598 / Decreto 328 (2 años 20 %, +5 % por año, 60 % desde los 10) con la antigüedad municipal del padrón; si los dos no coinciden la oficina elige. Sin segundo legajo, o con más de uno, no hay renglón y se avisa. Agosto de 2026 con datos de GRH: 57 de 58 legajos al centavo (28) o a 1–2 centavos (29) de lo liquidado; 1 cambió de porcentaje en el mes.
- Fuente: libro `INCENTIVO ARRAIGO 97 08.2026.xls` (columnas «antigüedad municipalidad», «%», «incentivo dedicación docente municipal», «diferencia con SEOS»); Ley 9598 y Decreto 328/2025 (escala del incentivo de dedicación docente); `docs/ARRAIGO_GARANTIA_DECISION.md`.
- Prueba nueva: `tests/acceptance-arraigo-garantia.test.js` :: `REQ-032 arraigo municipal: el lote 97 da lo mismo que el libro de la oficina`
- Prueba existente: `tests/arraigo-garantia-compose.test.js` :: `arraigo: (1 + 19 + 47) × % − 90 al centavo; el % del mes anterior manda y se avisa si la escala dice otro`
- Prueba existente: `tests/arraigo-garantia-compose.test.js` :: `arraigo: une el legajo de Jardines con el segundo legajo J42 de la misma persona y toma el % del mes anterior`
