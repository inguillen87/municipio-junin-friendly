# F.931 · archivos de exportación para Casa de Gobierno / Tribunal de Cuentas (03/12/2026)

Qué hace MuniControl, de dónde sale cada campo y qué se verificó. Sin datos de personas: sólo estructura,
códigos de concepto, convenios y estadísticas de forma.

## Paso a paso: qué archivo, con qué versión, a quién se manda

1. **Cerrar el mes** en Liquidaciones → Cierres (mensual y suplementarias). Con algo sin cerrar no se genera nada.
2. **Liquidaciones → Preparación F.931**: elegir período, fecha prevista y los tipos de liquidación que entran (los
   mismos que se elegían en GRH) y tocar «Revisar cierres y pendientes». En el buscador del menú se llega con
   «casa de gobierno», «tribunal», «sicoss», «exportar 931» o «931».
3. **Completar lo que falte**: cónyuge (1/0) e hijos de cada legajo en Personas → Datos fiscales. La actividad sale
   del convenio. La pantalla lista legajo por legajo qué falta y se puede bajar esa lista en CSV.
4. **Elegir el diseño** y tocar «Preparar archivos de exportación»:
   - *463 posiciones con coma decimal*: **es el que se envió en agosto de 2026** (archivos «Expo», con acuse).
   - *463 posiciones como GRH (punto)*: el que generaba GRH; sirve para comparar con GRH o para importarlo en el
     aplicativo de ARCA como se hacía.
   - *499 posiciones (manual oficial V47.5), con punto o con coma*: sólo si Casa de Gobierno confirma que pide la
     versión nueva. Pide confirmar que los campos 58, 59 y 60 van en cero.
   Por defecto la pantalla sugiere el de GRH hasta noviembre de 2026 y el de 499 desde el período 2026-12 o
   presentaciones desde el 01/12/2026 (la regla de versión que ya tenía el sistema).
5. **Descargar** los TXT de Jurisdicción 42 y Jurisdicción 55 (y el General, que no se manda: es el control) y la
   **planilla de control** (CSV con cantidad de registros, totales por campo, huella de cada archivo y avisos).
6. **Controlar**: los totales de la planilla de control tienen que coincidir con la planilla informativa de
   liquidación del mes (remunerativos no docentes = campo 13 de actividad 019; docentes = actividad 076; cantidad de
   agentes = registros).
7. **Retoques que se hacían a mano en el aplicativo de ARCA** (decidir con Casa de Gobierno si siguen): registros sin
   remuneración (en agosto: situación 13, sin convenio, o quitados) y tope de la imponible 1 de los sueldos más altos
   (la pantalla permite informar el tope en los diseños con coma).
8. **Enviar a Casa de Gobierno** los archivos de la 42 y de la 55, más el de **Contratos de Locación, que MuniControl
   no genera** (se sigue armando aparte desde la planilla de contratos). Guardar el acuse de cada uno. El municipio
   no presenta nada ante ARCA: presenta la Provincia.

El mismo paso a paso está en la pantalla («Cómo se hace el envío, paso a paso»). **No se sabe por qué canal se envía**
(web, correo, soporte): no figura en el material recibido.

## Qué es cada archivo

| Archivo (agosto 2026) | Qué es | Lo genera MuniControl |
|---|---|---|
| `F.931 GENERAL / JUR.42 / JUR.55 MM.AAAA.TXT` | Salida de GRH (acción programada `Reporte931V41`): 463 posiciones + CRLF, Windows-1252, sin BOM, importes con **punto**. Es el archivo que se importaba en el aplicativo de ARCA. | Sí: diseño `grh-463.2026-08` |
| `Expo Agentes Municipales … JUR.42` y `Expo Jardines Maternales … JUR.55` | Lo que devuelve el aplicativo de ARCA al exportar la nómina después de importar el TXT de GRH y retocarlo. Mismas 463 posiciones y campos; importes con **coma**, marcas T/F. **Son los que se envían y tienen acuse.** | Sí: diseño `aplicativo-463.2026-08` (sin los retoques manuales) |
| `Expo Contratos de Locación` | Mismo diseño «Expo», pero otra población (actividad 913, tipo de empresa 3, sin cónyuge ni hijos). No sale de GRH ni de la nómina: se arma desde la planilla de contratos. | **No**: MuniControl no tiene esos contratos |
| `TOTAL GENERAL CASA DE GOBIERNO.xlsx` | Planilla informativa de liquidación (General, 42 y 55): cantidad de agentes, remunerativos de docentes y no docentes, aportes y contribuciones. | No (la planilla de control de MuniControl da los totales para cotejarla) |

El municipio **no presenta** el F.931: entrega estos archivos a Casa de Gobierno y la Provincia presenta el global.

## Diseños disponibles (registro versionado en `assets/own-f931-export-layout.js`)

| Identificador | Ancho | Importes | Base | Estado |
|---|---|---|---|---|
| `grh-463.2026-08` | 463 | punto; ceros sin punto; blancos | Tres archivos reales de GRH (1.644 registros) | Observado; ida y vuelta byte a byte |
| `aplicativo-463.2026-08` | 463 | coma siempre; marcas T/F | Tres «Expo» reales (853 + 147 registros se leen con el diseño) | Observado |
| `sicoss-499.v47-5` | 499 | como GRH | Manual oficial V47.5 (60 campos) | Sólo manual: sin archivo aceptado para comparar |
| `aplicativo-499.v47-5` | 499 | como «Expo» | Manual oficial V47.5 con escritura «Expo» | Sólo manual: sin archivo aceptado para comparar |

Diferencia 463 → 499: los campos 1 a 57 no cambian de posición ni de largo; se agregan **58 Importe detracción
Ley 27.430 (464–475)**, **59 Incremento salarial / asignación no remunerativa Dec. 438/2023 (476–487)** y
**60 Remuneración imponible 11 (488–499)**. GRH nunca los escribió: MuniControl los pone en cero sólo si quien
descarga lo confirma en pantalla, y lo deja escrito en la planilla de control.

El manual oficial publicado (https://serviciossegsoc.afip.gob.ar/djproforma/app/ayuda/Manual.pdf) sigue siendo el de
la versión 47.5; no se encontró un diseño público de la versión 48. El manual no dice separador decimal ni relleno.
El manual del aplicativo SICOSS 37 no trae la tabla de importación (remite a la ventana «Formatos de importación y
exportación» del propio aplicativo) y sólo indica que los importes vacíos van como `0,00`. No se pudo fijar a qué
número de versión corresponde exactamente el diseño de 463: es el diseño oficial anterior al campo de la detracción.

Para agregar una versión: una definición más en `F931_EXPORT_LAYOUTS` (campos, forma de los importes, perfiles,
`defaultFrom`) y sus pruebas. El generador, la planilla de control y la pantalla no se tocan.

## Campo por campo

| N.º | Campo | Desde | Hasta | Largo | Escritura GRH (punto) | Escritura «Expo» (coma) | Origen en MuniControl | Valor fijo GRH / Expo | Cómo se completa |
|---|---|---|---|---|---|---|---|---|---|
| 1 | CUIL | 1 | 11 | 11 | dígitos, ceros a la izquierda | dígitos, ceros a la izquierda | Identidad propia del legajo |  | CUIL de la persona. 11 dígitos, sin guiones. |
| 2 | Apellido y nombre | 12 | 41 | 30 | texto, espacios a la derecha | texto, espacios a la derecha | Identidad propia del legajo |  | Apellido y nombre en mayúsculas, cortado a 30 posiciones. |
| 3 | Cónyuge | 42 | 42 | 1 | dígitos, ceros a la izquierda | marca T/F | Datos fiscales (legajo y período) |  | Cónyuge: 1 = sí, 0 = no. GRH escribía 0 sólo si el estado civil era soltero/a y 1 en cualquier otro caso. Muestra: 1 en 69 % de General. |
| 4 | Cantidad de hijos | 43 | 44 | 2 | dígitos, ceros a la izquierda | dígitos, ceros a la izquierda | Datos fiscales (legajo y período) |  | Cantidad de hijos, dos dígitos. GRH contaba, aproximadamente, los hijos cargados en el legajo sin baja y menores de 18 años (esa regla explica 95 % de los registros de agosto de 2026; la regla exacta de GRH no se conoce). Muestra: de 00 a 05. |
| 5 | Código de situación | 45 | 46 | 2 | dígitos, ceros a la izquierda | dígitos, ceros a la izquierda | Constante | `01` / `01` | Situación. GRH escribe siempre 01. |
| 6 | Código de condición | 47 | 48 | 2 | dígitos, ceros a la izquierda | dígitos, ceros a la izquierda | Constante | `01` / `01` | Condición. GRH escribe siempre 01. |
| 7 | Código de actividad | 49 | 51 | 3 | dígitos, ceros a la izquierda | dígitos, ceros a la izquierda | Convenio conservado en el cierre |  | Actividad según el convenio conservado en el cierre: 076 para los convenios docentes (5, 12, 13 y 14) y 019 para el resto, como GRH. |
| 8 | Código de zona | 52 | 53 | 2 | dígitos, ceros a la izquierda | dígitos, ceros a la izquierda | Constante | `49` / `49` | Zona. GRH escribe siempre 49. |
| 9 | Porcentaje de aporte adicional SS | 54 | 58 | 5 | dígitos, ceros a la izquierda | texto, espacios a la derecha | Constante | `00000` / `00,00` | Porcentaje de aporte adicional. GRH escribe siempre 00000 (sin separador). |
| 10 | Código de modalidad de contratación | 59 | 61 | 3 | dígitos, ceros a la izquierda | dígitos, ceros a la izquierda | Constante | `008` / `008` | Modalidad de contratación. GRH escribe siempre 008. |
| 11 | Código de obra social | 62 | 67 | 6 | dígitos, ceros a la izquierda | dígitos, ceros a la izquierda | Constante | `000000` / `000000` | Obra social. GRH escribe siempre 000000. |
| 12 | Cantidad de adherentes | 68 | 69 | 2 | dígitos, ceros a la izquierda | dígitos, ceros a la izquierda | Constante | `00` / `00` | Adherentes. GRH escribe siempre 00. |
| 13 | Remuneración total | 70 | 81 | 12 | importe; 9 enteros + punto + 2 decimales | importe; 9 enteros + coma + 2 decimales | Cierres propios |  | Remuneración total: concepto 993 (total de haberes sujetos) de todas las liquidaciones elegidas del mes, como GRH. |
| 14 | Remuneración imponible 1 | 82 | 93 | 12 | importe; según actividad | importe; según actividad | Regla por actividad |  | Remuneración imponible 1. |
| 15 | Asignaciones familiares pagadas | 94 | 102 | 9 | importe; ceros sin punto | importe; 6 enteros + coma + 2 decimales | Constante | cero / cero | Asignaciones familiares pagadas. GRH escribe siempre ceros. |
| 16 | Importe aporte voluntario | 103 | 111 | 9 | importe; ceros sin punto | importe; 6 enteros + coma + 2 decimales | Constante | cero / cero | Aporte voluntario. GRH escribe siempre ceros. |
| 17 | Importe adicional OS | 112 | 120 | 9 | importe; ceros sin punto | importe; 6 enteros + coma + 2 decimales | Constante | cero / cero | Adicional de obra social. GRH escribe siempre ceros. |
| 18 | Importe excedentes aportes SS | 121 | 129 | 9 | importe; ceros sin punto | importe; 6 enteros + coma + 2 decimales | Constante | cero / cero | Excedentes de aportes de seguridad social. GRH escribe siempre ceros. |
| 19 | Importe excedentes aportes OS | 130 | 138 | 9 | importe; ceros sin punto | importe; 6 enteros + coma + 2 decimales | Constante | cero / cero | Excedentes de aportes de obra social. GRH escribe siempre ceros. |
| 20 | Provincia localidad | 139 | 188 | 50 | texto, espacios a la derecha | texto, espacios a la derecha | Constante | `MENDOZA    , Resto de la Provincia` / `Mendoza` | Provincia y localidad. GRH escribe siempre el mismo texto de zona. |
| 21 | Remuneración imponible 2 | 189 | 200 | 12 | importe; según actividad | importe; según actividad | Regla por actividad |  | Remuneración imponible 2. |
| 22 | Remuneración imponible 3 | 201 | 212 | 12 | importe; según actividad | importe; según actividad | Regla por actividad |  | Remuneración imponible 3. |
| 23 | Remuneración imponible 4 | 213 | 224 | 12 | importe; según actividad | importe; según actividad | Regla por actividad |  | Remuneración imponible 4. |
| 24 | Código de siniestrado | 225 | 226 | 2 | dígitos, ceros a la izquierda | dígitos, ceros a la izquierda | Constante | `00` / `00` | Siniestrado. GRH escribe siempre 00. |
| 25 | Marca de corresponde reducción | 227 | 227 | 1 | dígitos, ceros a la izquierda | marca T/F | Constante | `0` / `F` | Marca de reducción. GRH escribe siempre 0. |
| 26 | Capital de recomposición LRT | 228 | 236 | 9 | importe; ceros sin punto | importe; 6 enteros + coma + 2 decimales | Constante | cero / cero | Capital de recomposición LRT. GRH escribe siempre ceros. |
| 27 | Tipo de empresa | 237 | 237 | 1 | un carácter | un carácter | Constante | `G` / `G` | Tipo de empresa. GRH escribe siempre G. |
| 28 | Aporte adicional de obra social | 238 | 246 | 9 | importe; espacios | importe; 6 enteros + coma + 2 decimales | Constante | cero / cero | Aporte adicional de obra social. GRH lo deja siempre en blanco. |
| 29 | Régimen | 247 | 247 | 1 | dígitos, ceros a la izquierda | dígitos, ceros a la izquierda | Constante | `1` / `1` | Régimen. GRH escribe siempre 1. |
| 30 | Situación de revista 1 | 248 | 249 | 2 | dígitos, ceros a la izquierda | dígitos, ceros a la izquierda | Constante | `01` / `01` | Situación de revista 1. GRH escribe siempre 01. |
| 31 | Día de inicio situación de revista 1 | 250 | 251 | 2 | dígitos, ceros a la izquierda | dígitos, ceros a la izquierda | Constante | `01` / `01` | Día de inicio de la situación de revista 1. GRH escribe siempre 01. |
| 32 | Situación de revista 2 | 252 | 253 | 2 | espacios | dígitos, ceros a la izquierda | Constante | (blanco) / `01` | Situación de revista 2. GRH la deja siempre en blanco. |
| 33 | Día de inicio situación de revista 2 | 254 | 255 | 2 | espacios | dígitos, ceros a la izquierda | Constante | (blanco) / `00` | Día de inicio de la situación de revista 2. GRH lo deja siempre en blanco. |
| 34 | Situación de revista 3 | 256 | 257 | 2 | espacios | dígitos, ceros a la izquierda | Constante | (blanco) / `01` | Situación de revista 3. GRH la deja siempre en blanco. |
| 35 | Día de inicio situación de revista 3 | 258 | 259 | 2 | espacios | dígitos, ceros a la izquierda | Constante | (blanco) / `00` | Día de inicio de la situación de revista 3. GRH lo deja siempre en blanco. |
| 36 | Sueldo | 260 | 271 | 12 | importe; 9 enteros + punto + 2 decimales | importe; 9 enteros + coma + 2 decimales | Cierres propios |  | Sueldo: remuneración total menos SAC. |
| 37 | SAC | 272 | 283 | 12 | importe; 9 enteros + punto + 2 decimales | importe; 9 enteros + coma + 2 decimales | Cierres propios |  | SAC: conceptos 3 (aguinaldo) y 203 (SAC retroactivo) incluidos en la remuneración total. |
| 38 | Horas extras | 284 | 295 | 12 | importe; espacios | importe; 9 enteros + coma + 2 decimales | Constante | cero / cero | Horas extras. GRH lo deja siempre en blanco. |
| 39 | Zona desfavorable | 296 | 307 | 12 | importe; espacios | importe; 9 enteros + coma + 2 decimales | Constante | cero / cero | Zona desfavorable. GRH lo deja siempre en blanco. |
| 40 | Vacaciones | 308 | 319 | 12 | importe; espacios | importe; 9 enteros + coma + 2 decimales | Constante | cero / cero | Vacaciones. GRH lo deja siempre en blanco. |
| 41 | Cantidad de días trabajados | 320 | 328 | 9 | dígitos, ceros a la izquierda | dígitos, ceros a la izquierda | Constante | `000000030` / `000000030` | Días trabajados. GRH escribe siempre 000000030. |
| 42 | Remuneración imponible 5 | 329 | 340 | 12 | importe; según actividad | importe; según actividad | Regla por actividad |  | Remuneración imponible 5. |
| 43 | Trabajador convencionado (0-No 1-Sí) | 341 | 341 | 1 | dígitos, ceros a la izquierda | marca T/F | Constante | `1` / `T` | Trabajador convencionado. GRH escribe siempre 1. |
| 44 | Remuneración imponible 6 | 342 | 353 | 12 | importe; según actividad | importe; según actividad | Regla por actividad |  | Remuneración imponible 6. |
| 45 | Tipo de operación | 354 | 354 | 1 | dígitos, ceros a la izquierda | dígitos, ceros a la izquierda | Constante | `0` / `0` | Tipo de operación. GRH escribe siempre 0. |
| 46 | Adicionales | 355 | 366 | 12 | importe; ceros sin punto | importe; 9 enteros + coma + 2 decimales | Constante | cero / cero | Adicionales. GRH escribe siempre ceros. |
| 47 | Premios | 367 | 378 | 12 | importe; ceros sin punto | importe; 9 enteros + coma + 2 decimales | Constante | cero / cero | Premios. GRH escribe siempre ceros. |
| 48 | Rem. Dto. 788/05 / Remuneración 8 | 379 | 390 | 12 | importe; según actividad | importe; según actividad | Regla por actividad |  | Remuneración Dto. 788/05 (remuneración 8). |
| 49 | Remuneración imponible 7 | 391 | 402 | 12 | importe; según actividad | importe; según actividad | Regla por actividad |  | Remuneración imponible 7. |
| 50 | Cantidad de horas extras | 403 | 405 | 3 | dígitos, ceros a la izquierda | dígitos, ceros a la izquierda | Constante | `000` / `000` | Cantidad de horas extras. GRH escribe siempre 000. |
| 51 | Conceptos no remunerativos | 406 | 417 | 12 | importe; ceros sin punto | importe; 9 enteros + coma + 2 decimales | Constante | cero / cero | Conceptos no remunerativos. GRH escribe siempre ceros. |
| 52 | Maternidad / Art. 13 - Ley 27.674 | 418 | 429 | 12 | importe; ceros sin punto | importe; 9 enteros + coma + 2 decimales | Constante | cero / cero | Maternidad. GRH escribe siempre ceros. |
| 53 | Rectificación de remuneración | 430 | 438 | 9 | importe; ceros sin punto | importe; 6 enteros + coma + 2 decimales | Constante | cero / cero | Rectificación de remuneración. GRH escribe siempre ceros. |
| 54 | Remuneración imponible 9 | 439 | 450 | 12 | importe; según actividad | importe; según actividad | Regla por actividad |  | Remuneración imponible 9. |
| 55 | Contribución tarea diferencial % | 451 | 459 | 9 | importe; ceros sin punto | importe; 6 enteros + coma + 2 decimales | Constante | cero / cero | Contribución tarea diferencial. GRH escribe siempre ceros. |
| 56 | Horas trabajadas | 460 | 462 | 3 | dígitos, ceros a la izquierda | dígitos, ceros a la izquierda | Constante | `000` / `000` | Horas trabajadas. GRH escribe siempre 000. |
| 57 | Seguro colectivo de vida obligatorio | 463 | 463 | 1 | dígitos, ceros a la izquierda | marca T/F | Constante | `0` / `F` | Seguro colectivo de vida obligatorio. GRH escribe siempre 0. |
| 58 | Importe detracción Ley 27430 | 464 | 475 | 12 | no existe | no existe (499: coma) | Confirmación de quien descarga |  | Importe a detraer Ley 27.430. No existe en el archivo de GRH. Se escribe en cero sólo con confirmación expresa. |
| 59 | Incremento salarial / Asignación no remunerativa Dec. 438/2023 | 476 | 487 | 12 | no existe | no existe (499: coma) | Confirmación de quien descarga |  | Incremento salarial / asignación no remunerativa Dec. 438/2023. No existe en el archivo de GRH. Se escribe en cero sólo con confirmación expresa. |
| 60 | Remuneración imponible 11 | 488 | 499 | 12 | no existe | no existe (499: coma) | Confirmación de quien descarga |  | Remuneración imponible 11. No existe en el archivo de GRH. Se escribe en cero sólo con confirmación expresa. |


Reglas por actividad (`F931_GRH_ACTIVITY_PROFILES`), sin excepciones en 1.644 registros:

- **019 · no docentes**: imponibles 1, 2, 3, 4, 5, 8 (Dto. 788/05) y 9 = remuneración total; imponibles 6 y 7 en cero.
- **076 · docentes**: imponibles 2, 3, 6 y 7 = remuneración total; imponibles 1, 4 y 8 en cero; imponibles 5 y 9 con
  `0,01` fijo, también cuando la remuneración es cero.
- GRH no aplica topes. En los «Expo» de agosto la imponible 1 de los cuatro sueldos más altos venía con un mismo tope
  (puesto en el aplicativo): en los diseños «Expo» quien descarga puede informar el tope; si no, queda igual al total.

## Reglas de GRH comprobadas con su respaldo (29/11/2026)

El F.931 de GRH no está definido en tablas (las `asci*` están vacías): es la acción programada `Reporte931V41`.
Las reglas se dedujeron regenerando agosto de 2026 desde las tablas de liquidación de GRH y comparando con los archivos:

| Dato | Regla de GRH | Coincidencia en agosto 2026 | En MuniControl |
|---|---|---|---|
| Remuneración total (13) | Concepto **993** «Total de haberes sujetos», sumando todos los tipos de liquidación del mes | 854 de 854 legajos | Concepto 993 de cada cierre propio (misma lectura que ART) |
| SAC (37) | Conceptos **3** «Sueldo anual complementario» y **203** «SAC retro» | 854 de 854 (los 3 casos con importe eran del 203) | Conceptos 3 y 203 remunerativos del cierre; en una liquidación de tipo Aguinaldo, todo su 993 |
| Sueldo (36) | Remuneración total − SAC | 1.644 de 1.644 registros | Igual |
| Actividad (7) | Código de actividad del legajo, que coincide con su convenio: **5, 12, 13 y 14 → 076**; **1, 2, 3, 4, 6, 7, 8, 9, 10 y 11 → 019** | 854 de 854, y todos los legajos activos del respaldo | Convenio conservado en el cierre (`F931_GRH_ACTIVITY_BY_AGREEMENT`) |
| Cónyuge (3) | 0 sólo si el estado civil es soltero/a; 1 en cualquier otro caso (no mira si hay cónyuge cargado) | 854 de 854 | Datos fiscales, campo 3 |
| Hijos (4) | Aproximadamente: hijos del legajo sin baja y menores de 18 | 815 de 854 con datos de noviembre (regla exacta desconocida) | Datos fiscales, campo 4 |
| Jurisdicción | Repartición del legajo (sin mezclas) | 854 de 854 | Jurisdicción 42/55 conservada en el cierre |
| Nombre (2) | Nombre de la persona tal como está cargado, 30 posiciones | 854 de 854 | Nombre de la identidad propia, en mayúsculas, 30 posiciones |

Conceptos con «SAC» en el nombre que **no** se pudieron comprobar (sin importes en agosto): 2, 292, 295 y 403. Hoy no
se cuentan como SAC.

## Población y orden

- **42 y 55**: un registro por persona con liquidación cerrada en esa jurisdicción, también con remuneración cero
  (GRH: 742 y 112 = 854 legajos, un registro por legajo; ningún CUIL repetido). MuniControl suma los contratos de una
  misma persona dentro de la jurisdicción (caso que no aparece en agosto).
- **General**: unión de 42 y 55. Quien está en una sola lleva el mismo registro byte a byte (678 + 48); quien está en
  las dos (64) lleva un registro con los importes sumados.
- **Hijos en General** cuando los dos legajos difieren (31 casos, siempre uno en cero): GRH lleva el mayor en 30 y el
  cero en 1; ninguna regla probada explica los 31. MuniControl usa el mayor y lo avisa en la planilla de control.
- **Actividades distintas en cada jurisdicción** (1 caso, con remuneración sólo en una): rige la que tiene
  remuneración. Con remuneración en las dos, MuniControl bloquea el General de esa persona (caso sin antecedente).
- **Orden**: por apellido y nombre sin distinguir acentos ni Ñ de N (los tres archivos, 100 % de los pares).
- **Totales**: General = 42 + 55 en remuneración total. Planilla «Total General», hoja 42: remunerativos no docentes
  = suma del campo 13 de actividad 019; docentes = suma de actividad 076; cantidad de agentes = registros.

## Qué diferencia los «Expo» enviados del TXT de GRH (los 15 + 1 registros no idénticos)

Los «Expo» llevan las mismas personas que el TXT de GRH (la 42: las mismas 742; la 55: 111 de 112) y los mismos
datos reescritos con coma y marcas T/F. Comparando campo por campo el «Expo» real con el que genera MuniControl
desde las filas de GRH:

| Archivo | Registros | Idénticos sin tope | Idénticos informando el tope | No idénticos |
|---|---|---|---|---|
| Jurisdicción 42 | 742 | 727 | 731 | 11 (todos con remuneración cero) |
| Jurisdicción 55 | 111 (GRH: 112) | 110 | 110 | 1 (más 1 registro quitado) |

Cuáles son y qué campos cambian:

| Grupo | Cuántos | Campos que difieren | Qué pasó | Qué hace MuniControl |
|---|---|---|---|---|
| Tope de la imponible 1 (42) | 4 | Sólo el 14 (remuneración imponible 1). Las demás imponibles siguen iguales al total | Son exactamente los 4 registros de actividad 019 cuyo total supera un mismo importe; los 4 llevan ese importe en la imponible 1. Es el tope de la base imponible, aplicado en el aplicativo; GRH no topea | **Lo ofrece, optativo**: campo «Tope de la remuneración imponible 1» en los diseños con coma. Informándolo, los 4 salen idénticos (731 de 742). Sin informarlo, la imponible 1 = total, como GRH. Queda escrito en la planilla de control (importe del tope y registros alcanzados por archivo) |
| Registros sin remuneración (42) | 11 | 5 (situación: 01 → 13), 30 (situación de revista 1: 01 → 13) y 43 (convencionado: sí → no) en los 11; además 2 (nombre) en 6, 3 (cónyuge) en 9 y 4 (hijos) en 5. Quedaron al final del archivo, fuera del orden alfabético | Se volvieron a cargar a mano en el aplicativo como situación 13; por eso cambian también nombre, cónyuge o hijos, sin regla | **No lo hace**: avisa en pantalla y en la planilla de control cuántos registros en cero lleva cada archivo. No se ofrece como opción porque la 42 y la 55 se trataron distinto (ver abajo) y los cambios de nombre, cónyuge e hijos no siguen una regla |
| Registro sin remuneración (55) | 1 | No está en el «Expo» | Se quitó a mano (por eso 111 y no 112) | **No lo hace**: mismo aviso |
| Importes corregidos (55) | 1 | 13, 21, 22, 36, 44 y 49 (total, imponibles 2, 3, 6 y 7 y sueldo; es docente). El SAC no cambia | Se cargó a mano un total menor que el de GRH. La planilla «Total General» de la 55 coincide con el valor corregido | **No lo hace ni lo ofrece**: es una corrección de liquidación. En MuniControl corresponde corregir la liquidación y volver a cerrar, no el archivo |

Conclusión: de los 16 registros no idénticos (15 de la 42 y 1 de la 55), 4 se reproducen con el tope optativo; 11
(los registros en cero de la 42, más el que se quitó de la 55) dependen de una decisión que el municipio tiene que
confirmar con Casa de Gobierno (¿situación 13, se quitan, o van como salen?), y 1 es una corrección manual de
importes que no debe automatizarse. Cuando esa decisión esté tomada, el tratamiento de los registros en cero se
puede agregar como una opción más, visible en la planilla de control igual que el tope.

## Lo que bloquea un archivo (nunca se completa con ceros)

CUIL inválido o repetido entre personas; nombre con caracteres fuera de Windows-1252; cierre sin jurisdicción;
convenio sin actividad definida; falta de un 993 único, o importes negativos o con fracciones de centavo; cónyuge o
hijos sin cargar, desactualizados o no interpretables en Datos fiscales; actividad documentada distinta de la del
convenio; liquidaciones del período sin cerrar; campos 58–60 sin confirmar en los diseños de 499. Cada bloqueo se
lista por legajo con el lugar donde se corrige, y frena sólo los archivos donde esa persona tiene que estar.

## Qué no se sabe todavía

- **Número de versión de SICOSS del diseño de 463 posiciones.** GRH lo llama «V41» (acción `Reporte931V41`); el
  diseño coincide con los primeros 57 campos del manual V47.5, es decir, es el diseño oficial anterior al campo 58
  (detracción Ley 27.430). Los manuales del aplicativo consultados no publican la tabla de importación, así que el
  número exacto no se pudo fijar. No cambia el archivo: el identificador interno `grh-463.2026-08` nombra lo observado.
- **Si Casa de Gobierno espera hoy el diseño nuevo.** Se informó que «cambió el formato y la versión» después de
  agosto de 2026, pero no hay un archivo del formato nuevo. Los diseños de 499 siguen el manual oficial V47.5 y no
  se compararon con ningún archivo aceptado; tampoco se sabe si se pide punto o coma ni qué va en los campos 58 a 60.
- **Un mes cerrado en MuniControl contra el mismo mes de GRH.** La validación de agosto usó datos de liquidación de
  GRH, no cierres propios.
- **Regla exacta de hijos** de GRH (la aproximada explica 95 %) y la del General cuando dos legajos difieren (30 de 31).
- **Canal de envío**, nombres de archivo esperados y dónde se guarda el acuse.

## Qué tiene que confirmar la oficina

1. Qué versión pide hoy Casa de Gobierno: ¿463 o 499 posiciones?, ¿importes con punto o con coma?, ¿qué va en los
   campos 58, 59 y 60? Lo ideal es un archivo ya aceptado con el formato nuevo.
2. Archivos F.931 de un mes ya cerrado en MuniControl (los TXT de GRH y los «Expo» enviados) para la comparación final.
3. Registros sin remuneración: ¿situación 13 y sin convenio, se quitan, o van como salen?
4. Tope de la imponible 1: ¿lo aplica el municipio o Casa de Gobierno? Si es el municipio, el importe vigente de cada mes.
5. Cónyuge e hijos: si se cargan legajo por legajo en Datos fiscales o hace falta una carga masiva; y si «cónyuge»
   sigue la regla de GRH (1 para quien no es soltero).
6. Hijos en el General cuando los dos legajos de una persona difieren: ¿el mayor?
7. Conceptos 2, 292, 295 y 403: ¿cuentan como SAC?
8. Contratos de Locación: ¿se quiere que MuniControl arme ese archivo?
9. Por qué canal se envía, con qué nombres de archivo y dónde se guarda el acuse.

## Pruebas

- `tests/own-f931-export.test.js`: diseño, ida y vuelta, propiedades de importes y Windows-1252, población, bloqueos,
  planilla de control, lectura de a una.
- `scripts/verify-own-f931-export-browser.mjs`: descarga real en Chromium con datos sintéticos, sin build
  (`PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers node scripts/verify-own-f931-export-browser.mjs`).
- El precontrol físico del laboratorio (`assets/payroll-f931-prevalidator.js`, `assets/payroll-f931-workbench.js`,
  `contracts/payroll-f931-evidence.v1.json`) sigue sin interpretar campos, pero sus textos dicen qué está resuelto
  en Preparación F.931 y qué falta (`decodedElsewhere.requirementStatus` en el contrato).
