# F.931 · archivos para la Contaduría General de la Provincia (SIPRESS) (03/12/2026)

Qué hace MuniControl, de dónde sale cada campo y qué se verificó. Sin datos de personas: sólo estructura,
códigos de concepto, convenios y estadísticas de forma.

Actualizado el 3/12/2026 con lo que respondió la evidencia (carpeta real de agosto de 2026 de la oficina, respaldo de
GRH del 29/11/2026 y normas públicas). El nombre del archivo conserva «Casa de Gobierno» porque así llama la oficina
a esta entrega; el destinatario real es la Contaduría General de la Provincia.

## A quién va y cómo

- **Destinatario:** Contaduría General de la Provincia (Gobierno de Mendoza), por su sistema web **SIPRESS**
  (los acuses citan la Disposición N.º 2/2026 de la Contaduría General). El municipio **no presenta nada ante ARCA**:
  el formulario sale a nombre y CUIT del Gobierno de Mendoza.
- **Tres nóminas, tres acuses:** Agentes Municipales (Jurisdicción 42), Jardines Maternales (Jurisdicción 55) y
  Contratos de Locación.
- **Qué es el «Expo»:** lo que exporta el **aplicativo SICOSS de escritorio** con un formato de 57 campos definido
  por el usuario (463 posiciones, coma decimal, marcas T/F). Circuito de agosto de 2026: TXT de GRH (463 con punto)
  → importar en el aplicativo → retocar → imprimir el F.931 → exportar el «Expo» → subirlo a SIPRESS → acuse.
- **Qué controla SIPRESS:** compara lo que la oficina tipea de su planilla informativa («Anexo / Declarado») con lo
  que calcula del «Expo» («Determinados») y muestra la diferencia. En agosto las diferencias fueron de centavos.

## Paso a paso

1. **Cerrar el mes** en Liquidaciones → Cierres (mensual y suplementarias). Con algo sin cerrar no se genera nada.
2. **Liquidaciones → Preparación F.931**: elegir período, fecha prevista y los tipos de liquidación que entran (los
   mismos que se elegían en GRH) y tocar «Revisar cierres y pendientes». En el buscador del menú se llega con
   «sipress», «contaduría general», «casa de gobierno», «sicoss», «contratos de locación», «exportar 931» o «931».
3. **Completar lo que falte**: cónyuge (1/0) e hijos de cada legajo en Personas → Datos fiscales. La actividad sale
   del convenio. La pantalla lista legajo por legajo qué falta y se puede bajar esa lista en CSV.
4. **Dejar el diseño que viene elegido** («Expo» de 463 posiciones con coma: el que SIPRESS recibió y acusó), cargar
   el **tope de la imponible 1** del mes, dejar tildada la **regla de registros sin remuneración**, revisar la lista
   de **conceptos de aguinaldo** y tocar «Preparar archivos de exportación».
5. **Descargar** los TXT de Jurisdicción 42 y Jurisdicción 55 (y el General, que no se sube: es el control) y la
   **planilla de control**.
6. **Controlar antes de subir**: la planilla de control y la pantalla muestran lo que SIPRESS va a determinar con
   cada archivo (remunerativo, aportes y contribuciones) y qué legajos tocó cada regla. Tiene que coincidir, salvo
   centavos, con la planilla informativa del mes (Entregas de la oficina → Planilla informativa, hoja «CONTROL
   SIPRESS»). Cantidad de agentes de la planilla = registros de cada archivo.
7. **Imprimir el F.931 de cada nómina** desde el aplicativo SICOSS, como siempre: para eso se prepara también el
   diseño «463 con punto, como lo sacaba GRH» y se importa en el aplicativo con el formato de 57 campos.
8. **Contratos de Locación**: pegar la ficha de imputación del sistema contable (C.U.I.T, DETALLE, PAGOS) en
   «Contratos de Locación: la tercera nómina», revisar, confirmar el cotejo y bajar su «Expo».
9. **Subir las tres nóminas a SIPRESS**, una por vez, tipeando los totales de la planilla informativa. Guardar el
   **acuse** de cada una.
10. **Documentación firmada**: planillas informativas y F.931 impresos, firmados y sellados, en un solo PDF para la
    Contaduría General. No consta por dónde viaja ese PDF (se deduce que por el mismo SIPRESS).

La primera vez conviene exportar también el «Expo» desde el aplicativo y compararlo con el de MuniControl: tienen el
mismo diseño, pero todavía no se subió a SIPRESS ningún archivo generado acá.

El mismo paso a paso está en la pantalla («Cómo se hace la presentación, paso a paso»).

## Qué es cada archivo

| Archivo (agosto 2026) | Qué es | Lo genera MuniControl |
|---|---|---|
| `F.931 GENERAL / JUR.42 / JUR.55 MM.AAAA.TXT` | Salida de GRH (acción programada `Reporte931V41`): 463 posiciones + CRLF, Windows-1252, sin BOM, importes con **punto**. Es el insumo que se importa en el aplicativo SICOSS. | Sí: diseño `grh-463.2026-08` |
| `Expo Agentes Municipales … JUR.42` y `Expo Jardines Maternales … JUR.55` | Lo que exporta el aplicativo SICOSS después de importar el TXT de GRH y retocarlo. Mismas 463 posiciones y campos; importes con **coma**, marcas T/F. **Son los que se suben a SIPRESS y tienen acuse.** | Sí: diseño `aplicativo-463.2026-08`, con la regla de registros sin remuneración y el tope |
| `Expo Contratos de Locación` | Mismo diseño «Expo», otra población: los contratados de la ficha de imputación del sistema contable municipal. Códigos fijos: actividad 913, tipo de empresa 3, modalidad 008, sin cónyuge ni hijos, convencionado «no». | **Sí, desde la planilla pegada** (`assets/own-f931-contratos.js`): MuniControl no guarda a los contratados |
| `TOTAL GENERAL CASA DE GOBIERNO.xlsx` | Planilla informativa de liquidación (General, 42 y 55). Sus totales se tipean en SIPRESS como «Anexo». | Sí, en Entregas de la oficina (`assets/own-manual-casa-gobierno.js`) |

## Diseños disponibles (registro versionado en `assets/own-f931-export-layout.js`)

| Identificador | Ancho | Importes | Base | Estado |
|---|---|---|---|---|
| `aplicativo-463.2026-08` | 463 | coma siempre; marcas T/F | Tres «Expo» reales con acuse (853 + 147 registros se leen con el diseño) | **El que se presenta, para cualquier período** |
| `grh-463.2026-08` | 463 | punto; ceros sin punto; blancos | Tres archivos reales de GRH (1.644 registros) | Observado; ida y vuelta byte a byte. Insumo para el aplicativo SICOSS |
| `sicoss-499.v47-5` | 499 | como GRH | Manual oficial V47.5 (60 campos) | Opción explícita, sin respaldo: ningún archivo de 499 fue aceptado por SIPRESS |
| `aplicativo-499.v47-5` | 499 | como «Expo» | Manual oficial V47.5 con escritura «Expo» | Ídem |

**Por qué 463 y no 499.** El de 463 es el diseño estándar de importación de SICOSS **hasta el campo 57** (seguro
colectivo de vida obligatorio). Los campos 58, 59 y 60 se agregaron después, al final, y llevan el registro a 499.
El aplicativo con el que se presentó agosto (imprime «V 4700») aceptó el de 463 porque sus formatos de importación y
exportación los define el usuario. El respaldo de GRH del 29/11/2026 seguía con un solo reporte de 463. Hasta el
3/12/2026 la pantalla sugería 499 desde el período 2026-12: **esa regla se quitó porque no tenía respaldo**. Lo que
cerraría el punto: un «Expo» y su acuse de noviembre de 2026 (los tiene la Subdirección de Liquidación).

Diferencia 463 → 499: los campos 1 a 57 no cambian de posición ni de largo; se agregan **58 Importe detracción
Ley 27.430 (464–475)**, **59 Incremento salarial / asignación no remunerativa Dec. 438/2023 (476–487)** y
**60 Remuneración imponible 11 (488–499)**. GRH nunca los escribió: MuniControl los pone en cero sólo si quien
descarga lo confirma en pantalla, y lo deja escrito en la planilla de control.

El manual oficial publicado (https://serviciossegsoc.afip.gob.ar/djproforma/app/ayuda/Manual.pdf) es el de la
versión 47.5. El manual no dice separador decimal ni relleno. El manual del aplicativo SICOSS remite a la ventana
«Formatos de importación y exportación» del propio aplicativo.

Para agregar una versión: una definición más en `F931_EXPORT_LAYOUTS` (campos, forma de los importes, perfiles) y
sus pruebas. El generador, la planilla de control y la pantalla no se tocan. El diseño que viene elegido lo fija
`F931_PRESENTED_LAYOUT_ID`.

## Reglas que salieron de la evidencia

### Registros sin remuneración (opción visible, activada por defecto en los diseños «Expo»)

Regla observada cruzando los «Expo» de agosto de 2026 con los TXT de GRH:

| Caso | Qué se hace | Evidencia |
|---|---|---|
| Sin ningún haber en todo el mes | Se informa con **situación 13**, **situación de revista 1 = 13** y **convencionado «no»**. El resto del registro no cambia | 11 de 11 en la J42 (los 11 con 13 / 13 / F; ninguno cobra por la J55) |
| Cero en esta nómina, con haber en la otra | **Se quita** de la nómina donde tiene cero | 1 de 1 en la J55 (cobra por la J42) |

El aplicativo SICOSS no admite un activo (situación 01) con remuneración cero. La planilla de control lista los
legajos de cada rama. La regla se puede destildar; el diseño de GRH no la tiene (escribe activos en cero, como GRH).
Sin caso observado: un docente sin haberes en todo el mes (se informa con 13 y conserva el 0,01 fijo de las imponibles
5 y 9, como lo escribe GRH). En la muestra los 11 quedaron al final del archivo; acá siguen el orden por nombre.

### Tope de la imponible 1 (parámetro oficial del mes, sin importe cargado)

Lo aplica el **aplicativo SICOSS**, no la oficina ni GRH: la Remuneración 1 es el mínimo entre la base imponible
máxima vigente y el remunerativo. Es un dato oficial que cambia con cada movilidad. MuniControl no trae ningún
importe: quien descarga lo copia de la tabla de topes del aplicativo o de la resolución de movilidad vigente. Se
aplica sólo a la imponible 1 de los no docentes (actividad 019) en los diseños «Expo». Sin tope cargado la imponible 1
queda igual al total y la planilla de control y la pantalla lo avisan. No se pudo cotejar el importe usado en agosto
contra la resolución de ese mes.

### Conceptos de aguinaldo (lista configurable)

| Concepto | Nombre en GRH | Uso | En MuniControl |
|---|---|---|---|
| 3 | Sueldo anual complementario | Todas las liquidaciones de aguinaldo, 2011 a 2026 | Activo |
| 203 | SAC retro | Todos los años hasta 2026 | Activo |
| 2 | 1.º SAC 2.º pago 2020 | Sólo 2020 (el código se reutilizó en 2011-2012) | Disponible, apagado |
| 292 | Retro may – 1.º SAC | Sólo 2019 | Disponible, apagado |
| 295 | Retro 1.º SAC 2023 | 2018 y 2023 | Disponible, apagado |
| 403 | SAC proporcional | Sólo 2014 | Disponible, apagado |

La lista elegida queda escrita en la planilla de control. No se pudo comprobar si el programa de GRH sumaba los
cuatro históricos al campo SAC (lo cerraría el F.931 de GRH de un mes con el 295).

### Lo que SIPRESS recalcula (control antes de subir)

Fórmulas deducidas de los acuses de agosto de 2026 (`assets/own-f931-sipress.js`):

| Renglón del acuse | Cómo lo determina SIPRESS | Contra qué renglón de la planilla informativa |
|---|---|---|
| Rem | Suma del campo 13 de todos los registros | Subtotal de remunerativos |
| Ap S.S. | **11 %** de la imponible 1 (campo 14) de los no docentes (019) **+ 13 %** de la remuneración total de los docentes (076) | Subtotal de aportes jubilatorios (no docentes + docentes + 2 % docentes) |
| Cont S.S. | **10,753 %** de la remuneración total | Contribuciones jubilatorias |
| No rem | No sale del «Expo»: es el declarado | No remunerativos |
| Ap Osep s/NR · Cont Osep s/NR | **6 %** y **7 %** del no remunerativo declarado | «O.S.E.P. no remunerativo» (aporte y contribución) |

- **SIPRESS corta en el centavo** sobre el total de la nómina: así coinciden aportes y contribuciones de la J42 y la
  J55 (4 de 4); redondeando al centavo más cercano coincide 1 de 4. (RESPUESTAS.md dice «al centavo» sin indicar el
  redondeo: se verificó en esta tarea contra los acuses.) En OSEP sobre no remunerativo la muestra no distingue.
- En Contratos de Locación sólo controla el remunerativo.
- Los porcentajes salen de un acuse, no de una norma publicada: están como parámetros en el módulo.

### Contratos de Locación

La nómina sale de la **ficha de imputación** de la partida de locaciones del sistema contable municipal (hoja
`fichaImputacion`: N.º, C.U.I.T, DETALLE, PAGOS y fila «Total»). En agosto se tipeó a mano en el aplicativo: 147
contratados, con un CUIT, un importe y una condición/modalidad mal tipeados. MuniControl arma el «Expo» desde la
planilla pegada: valida el dígito verificador del CUIT, repetidos, importes y que la suma cierre con la fila «Total»,
y exige confirmar el cotejo antes de descargar. Códigos, del «Expo» con acuse (147 registros): actividad 913, tipo
de empresa 3, situación 01, condición 01, modalidad 008, sin cónyuge ni hijos, convencionado «no»; remuneración total
= imponibles 1, 2 y 3 = sueldo; **imponibles 5 y 9 con 0,01 fijo** (147 de 147; HALLAZGOS decía «con importe»: se
sigue el archivo); el resto de los importes en cero. Validación privada: desde la planilla real salen los 147
registros; 91 idénticos byte a byte al «Expo» real y el resto difiere sólo por el tipeo manual (53 nombres, 1 importe,
1 CUIT, 1 condición/modalidad). No se sabe qué significa 913 ni «3» en las tablas del aplicativo: se escribe lo aceptado.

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
  (lo aplica el aplicativo SICOSS): en los diseños «Expo» quien descarga informa el tope oficial del mes; si no, queda
  igual al total y se avisa.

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

Conceptos 2, 292, 295 y 403: son aguinaldo por nombre y por uso histórico; están disponibles en la lista de la
pantalla, apagados (ver «Conceptos de aguinaldo»).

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
| Tope de la imponible 1 (42) | 4 | Sólo el 14 (remuneración imponible 1). Las demás imponibles siguen iguales al total | Son exactamente los 4 registros de actividad 019 cuyo total supera un mismo importe; los 4 llevan ese importe en la imponible 1. Es el tope de la base imponible, aplicado en el aplicativo; GRH no topea | **Lo ofrece como parámetro oficial del mes**: campo «Tope de la remuneración imponible 1» en los diseños con coma. Informándolo, los 4 salen idénticos (731 de 742). Sin informarlo, la imponible 1 = total, como GRH. Queda escrito en la planilla de control (importe del tope y registros alcanzados por archivo) |
| Registros sin remuneración (42) | 11 | 5 (situación: 01 → 13), 30 (situación de revista 1: 01 → 13) y 43 (convencionado: sí → no) en los 11; además 2 (nombre) en 6, 3 (cónyuge) en 9 y 4 (hijos) en 5. Quedaron al final del archivo, fuera del orden alfabético | Se volvieron a cargar a mano en el aplicativo como situación 13; por eso cambian también nombre, cónyuge o hijos, sin regla | **Lo hace con la regla de registros sin remuneración** (activada por defecto): situación 13, revista 1 = 13 y convencionado «no». No reproduce los cambios de nombre, cónyuge o hijos (tipeo) ni los manda al final |
| Registro sin remuneración (55) | 1 | No está en el «Expo» | Se quitó a mano (por eso 111 y no 112) | **Lo hace con la misma regla**: se quita de la nómina donde tiene cero porque cobra por la otra |
| Importes corregidos (55) | 1 | 13, 21, 22, 36, 44 y 49 (total, imponibles 2, 3, 6 y 7 y sueldo; es docente). El SAC no cambia | Se cargó a mano un total menor que el de GRH. La planilla «Total General» de la 55 coincide con el valor corregido | **No lo hace ni lo ofrece**: es una corrección de liquidación. En MuniControl corresponde corregir la liquidación y volver a cerrar, no el archivo |

Conclusión (actualizada): de los 16 registros no idénticos (15 de la 42 y 1 de la 55), 4 se reproducen con el tope;
los 11 registros en cero de la 42 y el que se quitó de la 55 se reproducen con la regla de registros sin remuneración
(en situación, revista y convencionado; los cambios de nombre, cónyuge o hijos de esos 11 son de tipeo y no se
reproducen); y 1 es una corrección manual de importes que no debe automatizarse.

## Lo que bloquea un archivo (nunca se completa con ceros)

CUIL inválido o repetido entre personas; nombre con caracteres fuera de Windows-1252; cierre sin jurisdicción;
convenio sin actividad definida; falta de un 993 único, o importes negativos o con fracciones de centavo; cónyuge o
hijos sin cargar, desactualizados o no interpretables en Datos fiscales; actividad documentada distinta de la del
convenio; liquidaciones del período sin cerrar; campos 58–60 sin confirmar en los diseños de 499. Cada bloqueo se
lista por legajo con el lugar donde se corrige, y frena sólo los archivos donde esa persona tiene que estar.

## Qué no se sabe todavía

- **Qué pide hoy SIPRESS.** No hay evidencia de que haya cambiado después de agosto de 2026; lo cierra un «Expo» y su
  acuse de noviembre (Subdirección de Liquidación) o la Disposición 2/2026 completa (Contaduría General).
- **Un «Expo» generado por MuniControl subido a SIPRESS**, y un mes cerrado en MuniControl contra el mismo mes de GRH.
  La validación de agosto usó datos de liquidación de GRH, no cierres propios.
- **Importe del tope de cada mes**: lo carga quien descarga; MuniControl no lo guarda por período.
- **Regla exacta de hijos** de GRH (la aproximada explica 95 %) y la del General cuando dos legajos difieren (30 de 31).
- **Reparto del aporte jubilatorio entre docentes y no docentes** en la planilla informativa: SIPRESS sólo controla el total.
- **Por dónde viaja la documentación firmada** y qué significan «G» (tipo de empresa), 008 y 913 en las tablas del aplicativo.
- **Segunda rama de la regla de ceros** (se quita quien cobra por la otra nómina): un solo caso observado.

## Lo que NO se hizo de los hallazgos de esta área

- **Guardar en MuniControl el acuse, el número de acuse y si fue original o rectificativa** (hallazgos F10 y T3):
  necesita almacenamiento en el servidor; la pantalla sólo descarga.
- **Tope cargado por período con su fuente en el servidor** (F5): hoy es un campo de la pantalla.

## Pruebas

- `tests/own-f931-export.test.js`: diseño, ida y vuelta, propiedades de importes y Windows-1252, población, bloqueos,
  planilla de control, lectura de a una; diseño por defecto sin regla de fecha; regla de registros sin remuneración;
  tope con aviso; lista de aguinaldo; recálculo de SIPRESS con ejemplos hechos a mano; «Expo» de Contratos.
- `scripts/verify-own-f931-export-browser.mjs`: descarga real en Chromium con datos sintéticos, sin build
  (`PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers node scripts/verify-own-f931-export-browser.mjs`).
- El precontrol físico del laboratorio (`assets/payroll-f931-prevalidator.js`, `assets/payroll-f931-workbench.js`,
  `contracts/payroll-f931-evidence.v1.json`) sigue sin interpretar campos, pero sus textos dicen qué está resuelto
  en Preparación F.931 y qué falta (`decodedElsewhere.requirementStatus` en el contrato).
