# Arraigo municipal (97) y garantía provincial docente (195/199): del Excel a MuniControl

Pendiente D6 del check list. Hasta agosto de 2026 la oficina calculaba estos conceptos en Excel y los importaba en GRH
como novedad (formato 9 «RETRO», TXT de 18 posiciones: legajo 8 + importe 10). En GRH las fórmulas son `I[97]`,
`I[195]` e `I[199]`: la liquidación copia el importe de la novedad. **Este documento no tiene datos de personas**: sólo
fórmulas, valores normativos y cantidades.

## 1. Regla reconstruida (fórmulas de las celdas de las planillas de agosto de 2026)

### Garantía provincial (195), «LISTADO DE CLAUSULAS GTIA 195» (J55) y «LISTADO DE GARANTIAS PROV 195» (J42)

| Hoja | Bruto sujeto a garantía | Mínimo | Resultado |
|---|---|---|---|
| Jornadas simples y especiales (C5) | `E − F − G − H` = 993 − ítem aula 70 − adicional carrera 49 − adicionales docentes especiales 168 | del tramo de antigüedad («menos de 11», «12 a 16», «17 a 19», «20 a 23», «24 a 29»); con días: `mínimo / 30 × días` | `L = (J − I) × 0,81` |
| Jornadas completas y flotantes (C5) | `E − F − G` | igual (mismos mínimos que jornada simple) | `× 0,81` |
| Repartición 35 (C14) | `E − F` | `1.030.965,43 × horas / 18` (único) | `× 0,81` |
| J42 horas cátedra (C12, C13) | `E −− F` = **993 + ítem aula** | `mínimo × horas / 18` (único) | `× 0,81` |
| Cláusula 199 (C5) | — | — | las 4 personas con 20 años o más cobran la diferencia **entera** como 199 (remunerativo), sin 0,81 |

Hojas «TXT»: legajo e importe con dos decimales, sólo los positivos (los negativos no viajan). El 0,81 lleva la
diferencia bruta al neto (la garantía provincial es un «salario mínimo neto»); el 199 es remunerativo y paga sus aportes.

Mínimos de agosto de 2026 (DGE): 1.030.965,43 (0–11 años), 1.038.866,67 (12–16), 1.046.644,44 (20–23),
1.054.298,77 (24–29). La planilla usa 1.046.644,44 también para «17 a 19».

Con los recibos liquidados se ve que el bruto de la planilla **no lleva el arraigo provincial (90)** ni los retroactivos:
la planilla toma el 993 del borrador, antes de cargar el 90 y los retroactivos. MuniControl lo resta explícitamente.

### Incentivo de arraigo municipal (97), «INCENTIVO ARRAIGO 97 08.2026» (libro de SEOS de la DGE)

- `Q` (importe arraigo Dto. 1678, provincial, concepto 90) = `(L + M + O) × P / 100`: asignación de clase + estado docente + antigüedad × % provincial.
- `AN` (incentivo dedicación docente municipal) = `(L + M + O) × AM / 100`, con `AM` según `AL` (antigüedad municipal al 30/06/2026).
- `AO` (diferencia con SEOS) = `AN − Q` → hoja «97 TXT»: el 97 es `AO`.
- `AM` sigue la escala del incentivo de dedicación docente de la Ley 9598 / Decreto 328/2025, art. 10 (2 años 20 %, 3 → 25 %, … 9 → 55 %, 10 o más → 60 %, sobre asignación de clase, antigüedad y estado docente): 56 de 57 filas.
- Se paga por el segundo legajo de la persona (J42, repartición 40); la base está en su legajo de Jardines (J55).

## 2. Coincidencia con agosto de 2026 (sólo cantidades)

Comparación con la función de MuniControl sobre los recibos de GRH de agosto (respaldo del 29/11), scripts privados.

| | Legajos | Al centavo | Hasta 5 c (195) / 2 c (97) | Difieren en pesos | Por qué difieren |
|---|---|---|---|---|---|
| Garantía 195/199 contra lo liquidado | 166 | 64 | 95 | 7 | 2: horas de la planilla distintas de las del contrato (±2 hs semanales); 5: tramo de antigüedad que eligió la planilla distinto del que dice el porcentaje de antigüedad (45 % puesto en «12 a 16»; 65 % y 70 % en «menos de 11») |
| Arraigo 97 contra lo liquidado | 58 | 28 | 29 | 1 | cambió de porcentaje entre julio y agosto (se toma el del mes anterior) |
| Arraigo 97 contra el TXT | 58 | 22 | 34 | 2 | la anterior y 1 corregida a mano después de importar |

- Planilla contra TXT: 160 de 161 garantías y 57 de 57 arraigos idénticos; el ruido de centavos entre TXT y lo liquidado
  lo agrega GRH al importar o liquidar, no la planilla.
- Con la regla «como está escrita» (restar el ítem aula también en la J42) difieren 73 de 166: la J42 entera.
- El 97 con la antigüedad municipal del padrón (fecha de ingreso del segundo legajo) acierta el porcentaje en 42 de 57:
  la oficina lleva esa antigüedad a mano. Por eso se usa el porcentaje del mes anterior (56 de 57 igual al de agosto).
- 2 legajos de la repartición 35 dan diferencia negativa: no cobran (igual que en la planilla).

## 3. Decisión

**Garantía 195/199: reglas del programa propio** con parámetros versionados en el maestro (como la garantía 196 de
diciembre). Desde el mes que elija la oficina, en los convenios 5, 12, 13 y 14:

- Auxiliares nuevos: `800195001` bruto sujeto a garantía (miembros del 993 del convenio sin 70, 49, 168, 90, 97, 98,
  199 ni 200–299; en la J42 se suma el 70), `800195002` mínimo proporcional, `800195003` diferencia.
- Parámetros del maestro (vigencia por mes, `onMissing: error`): `900195001`–`900195005` mínimo por tramo (C5; los
  convenios de horas cátedra usan sólo el `900195001`), `900195010` coeficiente neto (0,81).
- `195 = diferencia × coeficiente` si la diferencia es positiva; en C5, con 20 años o más, `199 = diferencia` y 195 = 0.
- Si el mes trae la novedad 195/199 (el TXT de siempre), manda la novedad: sirve para correr en paralelo y para corregir.
- El 129 (mayor dedicación) del convenio 5 queda fuera de la base porque su fórmula usa el 199 (sería un ciclo); en
  agosto nadie con garantía cobraba 129.

**Arraigo 97: generador del lote de novedades**, no regla: el importe se calcula con el recibo de **otro contrato** (el
de Jardines) y el motor calcula cada contrato por separado. Con la J55 cerrada, el generador arma el lote del segundo
legajo (J42, convenio 5, misma persona por CUIL) y lo deja pendiente de aprobación.

- `97 = round((1 + 19 + 47) × % / 100) − 90`, sólo positivos. `%` = el que resulta del mes anterior
  (`(97 + 90) / (1 + 19 + 47)`); sin mes anterior, la escala con los años del padrón; si no coinciden, la oficina elige.
- Sin segundo legajo activo, o con más de uno, no hay renglón y se avisa.

**Sin migración**: usa las fuentes de entradas existentes (`auxiliary_parameter`, `monthly_presence`/`monthly_amount`,
`employment_fact`, `working_time_fact`, `monthly_quantity`) y el circuito de propuestas del maestro, del programa y de
lotes de novedades.

Pantalla: Novedades → «Arraigo y garantía docentes» (`/novedades-nomina.html#arraigo-garantia`, también en el
buscador del menú). Código: `assets/arraigo-garantia-compose.js` (funciones puras) y `assets/arraigo-garantia-panel.js`.
Pruebas: `tests/arraigo-garantia-compose.test.js` y `tests/acceptance-arraigo-garantia.test.js` (REQ-031 y REQ-032).

## 4. A confirmar con la oficina

1. **J42 suma el ítem aula** (`=+E2--F2`). La entrega de la oficina dice «bruto − ítem aula» y la hoja de Jardines
   resta. MuniControl reproduce la planilla (opción `itemAula: 'suma'` en `GARANTIA_POLICY`); cambiarla a `'resta'`
   sube la garantía de la J42 en 2 × ítem aula × 0,81 por persona.
2. **Mínimo único en horas cátedra** (J42 y repartición 35) aunque haya docentes con más antigüedad.
3. **Tramo «17 a 19»** con el mínimo de «20 a 23», y **30 años o más** (la planilla llega a «24 a 29»): se usa el tramo 5.
4. **Cláusula 199**: la noticia oficial habla de garantía «parcialmente remunerativa» desde 20 años; la planilla paga
   la diferencia entera como 199.
5. **Antigüedad municipal del arraigo**: el libro la toma «al 30/06»; el padrón no la refleja en 15 de 57 casos.
6. Los mínimos de cada mes los informa la DGE (no se publican desglosados por tramo en las fuentes abiertas
   consultadas): hay que cargarlos en la pantalla cuando cambian.

Fuentes normativas: Ley 9598 y Decreto 328/2025 (incentivo de dedicación docente, escala del art. 10; Sitio Andino,
27/02/2025); garantía salarial docente — «Salario Mínimo Neto Provincial Docente Garantizado», proporcional en horas
cátedra (Gobierno de Mendoza y Sitio Andino, paritarias 2024–2026).
