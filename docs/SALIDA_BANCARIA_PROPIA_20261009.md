# Salida bancaria propia

En Nómina → Salida bancaria (`/nomina#banco`), el operador consulta una emisión conservada, declara su perfil BNA y revisa todas las filas. El TXT requiere emisión aprobada, cierres vigentes, registro propio coincidente y cuentas de una revisión aprobada. No usa el lector bancario GRH ni un respaldo mensual.

REP-03 del módulo 2 exige separar J42/J55. Cada descarga expresa contiene todos los recibos de la jurisdicción elegida, y muestra su cantidad y la de la otra jurisdicción. Se prepara el segundo TXT por separado, con su perfil y número de envío declarados. La revisión y el CSV conservan toda la emisión. La jurisdicción proviene de cada participación original del cierre v2, cotejada por huella, contrato, corrida, versión y neto; no del padrón actual. Un cierre v1 o un dato no informado bloquea la separación completa, con observaciones visibles. No se modifica un cierre anterior ni se asigna una jurisdicción por inferencia.

El [instructivo oficial BNA GT](https://www.bna.com.ar/Downloads/InstructivoDisenoDeArchivoPagosGT.pdf), consultado el 09/10/2026, define cabecera, detalles y fin de archivo de 200 posiciones, importes individuales de diez dígitos con dos decimales y total de quince. Se generan bytes ASCII compatibles con ANSI, rellenos y CRLF final. El detalle emplea CUIL, clase fiscal 1/tipo02 y el tratamiento de préstamos expresamente declarado (0000/0003).

No se infieren calendario bancario, convenio, secuencia diaria, moneda ni clase de haberes a partir del tipo de liquidación. La moneda es una declaración de esta exportación: las capturas salariales existentes no contienen un código monetario. No se convierten netos. Una fecha de pago ya declarada en la emisión debe coincidir. Los netos se convierten mecánicamente a centavos con enteros exactos; cualquier fracción no nula por debajo del centavo bloquea el TXT.

Cada recibo conserva su propio detalle. Los CBU repetidos se señalan y bloquean el TXT hasta una decisión expresa del operador que confirme pagos separados aceptables para el banco. No se consolidan contratos ni se omiten netos cero, negativos, cuentas ausentes, monedas distintas o filas fuera de capacidad. Las búsquedas y páginas sólo afectan la presentación. El CSV de control conserva todas las observaciones, datos literales y referencias al registro, cierre, corrida, emisión, revisión bancaria y perfil completo. Es privado; protege texto frente a fórmulas de planillas y conserva identificadores largos y ceros.

Cambios de perfil, jurisdicción, emisión o período invalidan la revisión. Ocultar página, cambiar tarea, cerrar sesión o retirar permisos elimina datos y confirmación. Antes de cada descarga se vuelven a consultar emisión, todos sus cierres originales, cuentas y sesión; un cambio elimina los bytes. Se reutilizan permisos y APIs publicados, sin otra tabla, migración, guardado o almacenamiento del navegador.

Generar y descargar no acredita presentación, firma, aceptación bancaria o pago. La revisión con el convenio municipal real y las demás salidas fiscales/bancarias siguen siendo requisitos de M2. El objetivo completo de MuniControl permanece pendiente.

## Paridad con los archivos que manda la oficina (03/12/2026)

La pantalla **Salida bancaria** arma ahora, desde la misma emisión aprobada y las mismas cuentas aprobadas, todo lo que la oficina de liquidaciones manda cada mes. Los diseños se tomaron de las entregas de agosto de 2026 y de las definiciones de reportes de GRH; cada uno tiene un armador y un lector inversos en `assets/own-bank-output-layouts.js` (leer un archivo y volver a armarlo da los mismos bytes).

| Salida | Archivo | Diseño | Qué falta confirmar |
|---|---|---|---|
| Banco Nación · «Igual al que manda hoy la oficina» | `GT_PAGOS-AAAA-MM-jNN-…txt`, 200 posiciones, ASCII, CRLF | Referencia `legajo + mes + año + letra` completada con ceros a la derecha; `296` en 72–74; `000` + DNI en 75–85; orden por legajo; fecha de acreditación en la cabecera; convenio de 10 dígitos | Significado de `296`; si el banco espera la fecha de acreditación o la de compensación; letras de tipo distintas de `M` y `V`; si exige el nombre `GT_PAGOS.txt` |
| Banco Nación · «Instructivo público del banco» | `haberes-propios-bna-…txt` | Sin cambios (CUIL, `102`, envío + orden) | Cuál de las dos variantes exige el banco |
| Credicoop | `BANCARIZADOS ACREDITACION MM.AAAA- CREDICOOP JUR.NN.TXT` (30) y `BANCARIZADOS CONTROL …TXT` (66, Windows-1252) | Reporte «BANCARIZACION» de GRH; el control corta el nombre en 25 | Qué significan los tipos de cuenta `1`/`2`; si el banco pide el control |
| Transferencias varias | `TRANSFERENCIAS VARIAS MM.AAAA.TXT` (167, Windows-1252) | Reporte «CREDICOP OTROS» de GRH | Comparar la primera vez con el del mes anterior |
| Santander | `ACREDITACION SANTANDER MM.AAAA- JUR.NN.xlsx` | Plantilla del banco V2.9: cinco hojas, títulos y tipos de celda de «Pagos» | Si el banco acepta un libro generado, sin las instrucciones ni los logos de su plantilla |
| Tribunal de Cuentas (HTC) | `HTC MM.AAAA- ACREDITACION.txt` (78, con `\|`) | Reporte «HTC - Acreditacion Bancaria» de GRH | Quién lo recibe y cada cuánto; faltan «HTC - Total Haberes» y «HTC - Personal» |
| Planilla de control general | `PLANILLA CONTROL GENERAL MM.AAAA.xlsx` | Resumen + una hoja por banco y jurisdicción con subtotales por repartición | — |

**A qué archivo va cada recibo** (`assets/own-bank-output-routing.js`): entidad del CBU de la cuenta aprobada y vigente — `011` caja de ahorro → Banco Nación; `191` → Credicoop; `072` → Santander; cualquier otro banco → Transferencias varias. Un canal declarado y aprobado en la cuenta manda sobre esa regla. Sin cuenta aprobada no hay archivo: el recibo aparece en «Sin archivo» de la planilla general y frena los archivos de pago.

Las constantes observadas cuyo significado no está confirmado son valores nombrados (`BNA_GT_LAYOUTS`, `CREDICOOP_OFFICE`, `HTC_OFFICE`, `SANTANDER_TEMPLATE`) y la hoja «Control y procedencia» del Excel de Banco Nación dice cuáles son. Transferencias varias dejó de salir rotulado «revisión»: lleva la leyenda «Mismo diseño que usa hoy la oficina; la primera vez comparalo con el del mes anterior». Nada de esto acredita aceptación bancaria.

Verificación en navegador con datos inventados: `node scripts/verify-own-bank-office-outputs-ui.mjs --assets=source --output=verification/<carpeta-nueva>`.

### Comparación con las entregas de agosto de 2026

Se cargaron en memoria los datos de las entregas reales (mensual y bono) dentro de una emisión propia de ensayo y se corrieron los armadores del panel, sin copiar ningún dato al repositorio:

- **Banco Nación (diseño de la oficina)**: los tres GT_PAGOS salen byte a byte iguales (cabecera, 760 pagos y totales).
- **Transferencias varias**: los dos archivos salen byte a byte iguales. Incluyen algunas cuentas de Credicoop que la oficina paga por transferencia: en MuniControl esas cuentas necesitan el canal «Transferencias varias» declarado y aprobado; sin él van al archivo de Credicoop.
- **Credicoop 30 y 66**: los mismos renglones, byte a byte. El orden coincide en el archivo de J55 y difiere en los otros dos: GRH no ordena esa consulta y MuniControl ordena por legajo.
- **Tribunal de Cuentas**: 203 de 213 renglones iguales; los otros 10 difieren sólo en ceros a la izquierda del número de cuenta Credicoop, que GRH guarda a veces con ceros y a veces sin ellos. El orden tampoco está definido en GRH.
- **Santander**: mismas filas, valores y tipos de celda. Dos nombres de GRH empiezan con un espacio que MuniControl no admite, y una fila de la planilla del bono no está en orden alfabético.
- **Planilla de control general**: cantidad y total de cada archivo iguales a los de las entregas.

Con el mes emitido en partes («Mes entero»), las mismas salidas se arman con todas las emisiones vigentes del período; la prueba `tests/own-bank-output-office-period.test.js` (en la rama que une las dos funciones) verifica que dan los mismos bytes que una emisión única.
