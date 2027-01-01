# Redondeo como GRH: modo de convivencia con GRH; se apaga al dejar GRH

**Decisión (Marcelo, 03/12/2026):** mientras la municipalidad liquide en paralelo con GRH, MuniControl guarda cada importe
de concepto como lo guarda GRH, para que conceptos, descuentos y neto den igual al centavo. Al dejar GRH se apaga y se
vuelve a los centavos exactos.

**Este documento no tiene datos de personas**: sólo reglas, ejemplos sintéticos y cantidades.

## Qué hace GRH

GRH calcula cada fórmula, la lleva a centavos y la **guarda en precisión simple** (número de 32 bits), escrita con los
dígitos mínimos que la identifican (`assets/grh-single-precision.js`). Por debajo de $131.072 eso conserva todos los
centavos; por encima, los valores posibles van de a 1/64, 1/32, 1/16… de peso. Ejemplos del concepto 48 (antigüedad,
base 684.847,4106 × 2 % × años):

| Años | Exacto | A centavos | Lo que guarda GRH |
|---|---|---|---|
| 40 | 547.877,92848 | 547.877,93 | **547.877,94** |
| 21 | 287.635,91245 | 287.635,91 | **287.635,90** |

No es otra fórmula: el 48 de GRH en C7 y C11 es exactamente `precisión simple(redondeo a centavos(A[88] × L[97] × 0,02 × L[27]))`
(noviembre de 2026: 8 de 8 en C7 y 8 de 8 en C11). Lo que se guarda es lo que después usan los totales y los
descuentos (600, 601, 701, 703…), y por eso el centavo se arrastra al neto.

## Qué hace MuniControl con el modo

- Modo de redondeo de la regla `{"precision": 2, "mode": "grh_single_precision"}` (sólo precisión 2). Se versiona como
  cualquier regla (vigencia por mes) y es **por convenio**. El modo por defecto sigue siendo el exacto actual (`half_up`).
- Motor (`assets/own-payroll-exact.js`, `assets/own-payroll-engine.js`): primero a centavos (mitad alejada del cero) y
  después el valor guardado en precisión simple. Ese importe guardado es el valor del concepto: lo ven las referencias y
  los acumuladores, y es la evidencia de la fila (como en GRH, no hay otro valor «exacto»).
- Sólo se aplica a reglas de **concepto** en pesos. Los auxiliares (totales 993, 994, 996, 990, 998…) siguen exactos:
  suman los importes guardados, como exige la verificación del cierre oficial.
- No se admite dentro de una fórmula (nodo «redondear»): sólo en el resultado de la regla.
- Servidor: migración **310** (`scripts/migrations/310-own-program-grh-single-precision.sql`) admite el modo en tres
  validaciones (redondeo de reglas, política municipal de redondeo de la 192 y filas de un total oficial) y actualiza en
  cadena las huellas del certificado del cálculo. Sin el modo, todo da igual que antes. (La 309 la usa la firma del recibo.)

## Encender y apagar

Pantalla: Novedades → **«Convivencia con GRH (redondeo)»** (`/novedades-nomina.html#convivencia-grh`, también en el
buscador del menú).

1. Elegir el mes (por defecto **2026-11**) y tocar «Proponer la convivencia con GRH». La pantalla lee el programa
   vigente, cambia el redondeo de todas las reglas de concepto en pesos con `half_up` de los convenios **1, 2, 4, 5, 6,
   7, 11, 12, 13 y 14** (`assets/grh-coexistence-compose.js`) y manda la propuesta. Si el programa completo supera un
   envío, va **por partes** (308, `assets/own-program-proposal-parts.js`): nadie escribe ni pega texto.
   - Una regla que empieza en ese mes o después cambia su redondeo; una que empezó antes se cierra en el mes anterior
     y sigue en una copia desde ese mes, con la misma fórmula y el mismo tratamiento de período parcial.
2. Otra persona la aprueba en «Aprobar todo».
3. **Al dejar GRH**: elegir el primer mes sin GRH y tocar «Proponer apagarla». Las reglas con el modo se cierran en el
   mes anterior y siguen con `half_up` desde ese mes. Otra persona lo aprueba.

Orden en producción: instalar la 310 (lo hace Marcelo o Codex con `INSTALAR-310-PRODUCCION.cmd`), después proponer y
aprobar el programa. Sin la 310 el servidor rechaza la propuesta (validación del redondeo de las reglas).

## Medición con noviembre de 2026 (datos privados, sólo cantidades)

Antes = filas de MuniControl de producción; después = mismas filas con el modo, recalculando 993/994 y los descuentos y
contribuciones que dependen de ellos. Comparación contra la mensual de GRH.

| Convenio | Personas | Iguales en todo, antes → después | 48 | 600 | 601 | 604 | 701 | 703 | Neto igual, antes → después |
|---|---|---|---|---|---|---|---|---|---|
| C2 | 22 | 0 → 10 | 11 → 22 | 3 → 18 | 11 → 18 | 21 → 21 | 4 → 13 | 7 → 19 | 8 → 15 |
| C7 | 10 | 0 → 8 | 3 → 8 (de 8) | 3 → 10 | 5 → 9 | 10 → 10 | 4 → 10 | 6 → 9 | 2 → 9 |
| C11 | 12 | 1 → 8 | 8 → 8 (de 8) | 6 → 12 | 9 → 9 | 12 → 12 | 10 → 11 | 7 → 12 | 4 → 9 |

Lo que queda distinto son descuentos y contribuciones sobre bases grandes: GRH también **multiplica** en precisión
simple (no sólo guarda), y eso no se imita. Con el 993 llevado también a precisión simple antes de multiplicar los
resultados empeoran (C2 3, C7 1 y C11 1 iguales), así que no se hace.

C1, C4 y C6 tienen el mismo desvío en el 48: con la base que dejó GRH, 35/75, 117/133 y 177/270 iguales con el exacto
contra 71/75, 118/133 y 233/270 con el modo. La medición completa de esos convenios requiere sus filas de producción.
