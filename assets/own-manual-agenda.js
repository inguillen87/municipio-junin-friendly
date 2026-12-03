// «Agenda del mes» de la oficina de Liquidación de Haberes: día por día qué se produce, con qué, a quién va y cuándo vence.
//
// Reconstruida del mes real de agosto de 2026 (fechas de los archivos de la carpeta de la oficina, acuses, comprobantes
// y el registro de importaciones de GRH). Sólo hechos institucionales: ninguna persona, importe ni cuenta.
// Los días son los de agosto de 2026 (se pagó el 27); cada etapa dice además cómo se ubica respecto del día de pago,
// que es lo que se repite todos los meses. Lo «deducido» no está escrito en ningún archivo: es la lectura más razonable.
// De acá salen la ayuda de la pantalla «Entregas de la oficina» y docs/OFICINA_LIQUIDACIONES_AGENDA_MENSUAL.md
// (la prueba exige que el documento sea exactamente ownManualAgendaMarkdown()). Puro: sin red ni DOM.
const item=(what,tool,to,deadline,where=null)=>Object.freeze({what,tool,to,deadline,where});
const stage=(days,title,rule,items)=>Object.freeze({days,title,rule,items:Object.freeze(items)});

export const OWN_MANUAL_AGENDA_BASIS='Agosto de 2026 (día de pago: 27). Los días son firmes; lo marcado «deducido» no consta en ningún documento.';
export const OWN_MANUAL_AGENDA=Object.freeze([
 stage('1 al 3','Arranque del mes','Primeros días hábiles',[
  item('ART: declaración de la nómina y la masa salarial del mes anterior (plantilla «extra-SUSS»)','Excel y la web de la aseguradora','Provincia ART','Día 3: es a mes vencido. Guardar el comprobante de presentación que devuelve la web','Liquidaciones → ART Provincia'),
  item('Liquidaciones sueltas de «otros conceptos», si las hay: informe, planilla y recibo','Sistema de liquidación','Expediente y agente','Cuando se piden',null),
 ]),
 stage('4 al 14','Entran las novedades','Hasta el día 14: después no se importó nada más hasta el mes siguiente',[
  item('Novedades de afiliados de OSEP (archivo de 185 posiciones)','Importación, una vez por cada formato de OSEP','Entrada: lo manda OSEP','Llega el día 4; puede venir una segunda tanda con correcciones cerca del 11','Liquidaciones → Cargar novedades'),
  item('Resolución de primas del Seguro Mutual','Se actualizan a mano los importes de los conceptos 606, 607 y 612','Entrada: la manda la Caja de Seguro Mutual','Principio de mes, cuando cambian',null),
  item('Archivos de descuento de cada entidad (mutuales, gremios, seguros, IPV, club)','Cada original se convierte al formato de importación y se importa el mismo día','Entrada: cada entidad','Del 4 al 14. Cotejar cantidad de registros e importe con el remito, si la entidad lo manda','Liquidaciones → Cargar novedades'),
  item('Parte de novedades: altas, bajas, cambios de clase, suspensiones, horas cátedra','Word de Recursos Humanos; se carga a mano','Entrada: Recursos Humanos (nota al Intendente)','Del 6 al 12. Se reemite entero cada vez que cambia: vale la última versión antes del corte',null),
  item('Presentismo: a quién descontarle y qué porcentaje','Nota de Recursos Humanos; se carga la cantidad del concepto 144','Entrada: Recursos Humanos (nota a Liquidación)','Del 7 al 12. Docentes primero; después la general','Entregas de la oficina → Presentismo (ayuda)'),
  item('Garantía provincial (concepto 195; 199 con 20 años o más en Jardines)','MuniControl la calcula en la liquidación con los mínimos garantizados del mes (parámetro del maestro); antes Excel → TXT de 18 posiciones','Entrada propia: la oficina carga el mínimo de la DGE cuando cambia','Antes de calcular la mensual (J55 el día 10 para la preliquidación de SEOS)','Liquidaciones → Arraigo y garantía docentes'),
  item('Arraigo municipal (concepto 97)','MuniControl arma el lote de novedades del segundo legajo (J42, repartición 40) desde el cierre de la J55; antes Excel → TXT de 18 posiciones','Entrada propia: la calcula MuniControl y la aprueba otra persona','Después de cerrar la J55 (día 13)','Liquidaciones → Arraigo y garantía docentes'),
  item('Mayor dedicación y full time','Planilla Excel de cada Secretaría → TXT de 13 posiciones → importación','Entrada: Secretarías de Servicios, Obras, Gobierno y Hacienda','Del 12 al 18. Lo que llega después del 14 se carga igual, como excepción',null),
 ]),
 stage('10 al 14','Preliquidación de Jardines para SEOS','Antes de liquidar la mensual',[
  item('Preliquidación: Jardines liquidado en borrador, resumen de conceptos de la J55, libro de la DGE y planillas previas por repartición','Sistema de liquidación y Excel de la DGE','Dirección General de Escuelas – SEOS / Educación Privada','Entre el 10 y el 14','Entregas de la oficina → SEOS'),
 ]),
 stage('11 al 14','Liquidación adicional (bono), si la hay','Archivos de banco dos días hábiles antes de su pago',[
  item('Liquidar e imprimir resúmenes, informe y planillas por repartición','Sistema de liquidación','Expediente de pago','Tres días antes del pago del bono',null),
  item('Archivos de banco del bono, en el orden de siempre: Credicoop, transferencias varias, Banco Nación, Santander, planilla de control y zip','Sistema de liquidación, plantilla de Santander, Excel','Cada banco; el zip, a Tesorería (deducido)','Dos días hábiles antes del pago. Si se corrige un archivo, dejar rastro de cuál se envió','Liquidaciones → Archivo del banco'),
  item('Archivo de acreditaciones para el Tribunal de Cuentas, por cada liquidación','Sistema de liquidación','H. Tribunal de Cuentas de Mendoza','Se saca al acreditar; la rendición vence a los dos meses (ver «Vencen después»)',null),
  item('Recibos del bono','Sistema de liquidación','Agentes','Día de pago del bono',null),
 ]),
 stage('18 al 21','Últimas novedades y revisiones antes de cerrar','La semana anterior al cierre',[
  item('Mayor dedicación y full time que faltaban','Excel → TXT → importación','Entrada: Secretarías','Día 18',null),
  item('Embargos: planilla de cálculo de los alimentarios (una hoja por persona) y listados «de familia» y «comercial»','Excel y Word. El alimentario (670) se liquida por fuera del sistema: el importe se calcula acá y se carga como novedad','Carga del concepto 670; después, expediente de Cajas','Días 19 y 20','Entregas de la oficina → Embargos'),
  item('Revisión de descuentos contra el 45 %','Excel, con el remunerativo (993) y las retenciones (996) de la liquidación en borrador','Uso interno de la oficina','Días 20 y 21, antes de cerrar. Es una revisión manual: casi nunca termina en recorte','Entregas de la oficina → Revisión del 45 %'),
 ]),
 stage('24','Cierre de la mensual','Tres días hábiles antes del pago',[
  item('Resúmenes de conceptos (general, por jurisdicción, por tipo y «todas las liquidaciones»)','Sistema de liquidación','Expediente de sueldos y expediente de Cajas','Día del cierre','Liquidaciones → Reporte del mes'),
  item('Informes y planillas de liquidación por repartición','Sistema de liquidación','Expediente de pago; las de Jardines, además a SEOS','Día del cierre','Liquidaciones → Reporte del mes'),
  item('Control de jurisdicción (neto por repartición)','Excel','Uso interno','Día del cierre',null),
  item('Credicoop (acreditación y control, por jurisdicción) y transferencias varias (las dos jurisdicciones juntas)','Sistema de liquidación','Banco Credicoop, por su Banca Internet (deducido)','Día del cierre o el siguiente','Liquidaciones → Archivo del banco'),
 ]),
 stage('25','Bancos, descuentos y expedientes','Dos días hábiles antes del pago',[
  item('F.931 de las tres salidas (general, J42 y J55) con 463 posiciones y punto decimal','Sistema de liquidación','Insumo del aplicativo SICOSS','Antes del día de pago','Liquidaciones → F.931 del mes'),
  item('Banco Nación: un archivo por jurisdicción (el primero del día lleva envío 1; el segundo, envío 2), con la fecha de pago en la cabecera','Herramienta de la oficina','Banco de la Nación Argentina','Dos días hábiles antes del pago. No consta el canal ni la constancia: los tiene Tesorería','Liquidaciones → Archivo del banco'),
  item('Santander: la plantilla del banco completada, por jurisdicción','Plantilla Excel del banco','Banco Santander','Mismo día','Liquidaciones → Archivo del banco'),
  item('Planilla de control general (una hoja por banco y jurisdicción) y zip de acreditación','Excel y zip','Tesorería (deducido); las hojas de Jardines se firman y van a SEOS','Mismo día','Liquidaciones → Archivo del banco'),
  item('Descuentos por entidad: listado por concepto y TXT de 76 posiciones','Sistema de liquidación','Cada entidad','El día siguiente al cierre. No consta por dónde viaja cada archivo','Liquidaciones → Archivos para entidades'),
  item('Nota de canon a mutuales y detalle de lo retenido','Word y Excel','Intendente, con pase a Contaduría, por expediente','Mismo día','Entregas de la oficina → Cajas y canon'),
  item('Apertura de cuatro expedientes: canon de mutuales, Cajas J42, Cajas J55 y pago de ART','Sistema municipal de expedientes','Contaduría y Tesorería','Mismo día',null),
 ]),
 stage('26','OSEP, Seguro Mutual, Cajas y ART','El día anterior al pago',[
  item('OSEP: archivo de lo liquidado (agentes municipales y jardines) y planilla de control','Sistema de liquidación y Excel','OSEP','Después del cierre. La J42 no se transfiere: se retiene de la coparticipación; la J55 la transfiere Tesorería a fin de mes','Liquidaciones → Archivos para entidades'),
  item('Seguro Mutual: archivo de la J42 y de la J55 y planilla de control','Sistema de liquidación y Excel','Caja de Seguro Mutual de Mendoza','Después del cierre','Liquidaciones → Archivos para entidades'),
  item('Cajas asistenciales J55: pedido de pago de retenciones y contribuciones','Excel','Contaduría → Tesorería, por expediente','Tiene que estar antes del último día hábil del mes','Entregas de la oficina → Cajas y canon'),
  item('Embargos: listados 609 y 670, tasas municipales (640) y listado de CBU','Sistema de liquidación y Excel','Expediente de Cajas → Tesorería, que hace una transferencia por embargo desde Banco Nación','Con el expediente de Cajas','Entregas de la oficina → Embargos'),
  item('ART del mes: planilla resumen, planilla por grupo, nota de pago y planilla nominal','Excel, Word y sistema de liquidación','Intendente (firma Hacienda) → Tesorería, por expediente','Con el expediente de ART. El pago es a fin del mes siguiente','Entregas de la oficina → ART'),
 ]),
 stage('27','Día de pago','Día de pago',[
  item('Recibos de sueldo (un PDF con todos; llevan la fecha de pago)','Sistema de liquidación','Agentes','Primera hora','Liquidaciones → Recibos de sueldo'),
  item('Notas de rendición y de coparticipación para SEOS y declaración jurada de descargo','Word y Excel','Dirección de Educación Privada – DGE','Se arma el día de pago; se cierra el 1 del mes siguiente','Entregas de la oficina → SEOS'),
  item('F.931 de Jardines (J55): importar en el aplicativo SICOSS, imprimir el F.931, exportar el «Expo», subirlo a SIPRESS','Aplicativo SICOSS y SIPRESS','Contaduría General de la Provincia','Día de pago. Guardar el acuse de recepción','Liquidaciones → F.931 del mes'),
  item('Cajas asistenciales J42','Excel','Contaduría → Tesorería, por expediente','Día de pago','Entregas de la oficina → Cajas y canon'),
  item('Planilla informativa de liquidación de haberes (hojas 42-55, 42 y 55): sus totales se tipean en SIPRESS como «Anexo»','Excel','Contaduría General de la Provincia','Antes de subir la J42','Entregas de la oficina → Planilla informativa'),
  item('F.931 de Agentes Municipales (J42): F.931 impreso, «Expo», subida a SIPRESS','Aplicativo SICOSS y SIPRESS','Contaduría General de la Provincia','Día de pago. Guardar el acuse de recepción','Liquidaciones → F.931 del mes'),
 ]),
 stage('28','Contratos de locación y documentación firmada','El día siguiente al pago',[
  item('Planilla de contratos de locación (CUIT, nombre y pagos del mes)','Ficha de imputación del sistema contable municipal','Insumo','Día siguiente al pago',null),
  item('F.931 de Contratos de Locación: F.931 impreso, «Expo», subida a SIPRESS','Aplicativo SICOSS y SIPRESS','Contaduría General de la Provincia','Día siguiente al pago. Guardar el acuse (sólo controla el remunerativo)','Liquidaciones → F.931 del mes → Contratos de Locación'),
  item('Boleto de ingreso del aporte estatal de SEOS','Rentas / Tesorería','Rendición de Jardines','Cuando llega el aporte',null),
  item('Documentación firmada del mes: planillas informativas y F.931 impresos, firmados y sellados, en un solo PDF','Impresión, firma y escaneo','Contaduría General de la Provincia (deducido: por SIPRESS)','Al terminar las tres nóminas',null),
 ]),
 stage('31','Pago de retenciones','Último día hábil del mes',[
  item('Transferencias de retenciones: OSEP y Seguro Mutual de Jardines y cada entidad, con el número de expediente de Cajas','Banca Internet de Credicoop','OSEP, Caja de Seguro Mutual y entidades. Lo hace Tesorería','Último día hábil del mes',null),
  item('Boleto del canon de cada entidad','Sistema de Rentas','Entidades y archivo','Con el pago',null),
 ]),
 stage('1 del mes siguiente','Archivo y rendición','Primer día hábil del mes siguiente',[
  item('Comprobantes de pago por entidad, de OSEP y de Seguro Mutual: escanear y archivar junto a cada archivo enviado','Escáner','Archivo de la oficina','Al recibirlos',null),
  item('Rendición de Jardines: nota, declaración jurada de descargo, boleto de ingreso, declaración de cargos, planillas, acreditaciones firmadas, comprobantes, F.931 de la J55, planilla informativa y acuse de SIPRESS','Se arma, se firma y se escanea','Dirección de Educación Privada – Dirección General de Escuelas','Se cierra el 1 del mes siguiente. Pedir copia con sello de recepción','Entregas de la oficina → SEOS'),
  item('Empieza el mes nuevo: novedades de OSEP','Importación','Entrada','Día 1',null),
 ]),
 stage('Sin día fijo','Vencen después','Plazos que no caen en el mes',[
  item('Rendición mensual de sueldos al Tribunal de Cuentas: acreditaciones, totales de haberes (también en papel firmado), consulta de personal y contratos','Sistema de liquidación','H. Tribunal de Cuentas de Mendoza (Acuerdo 2988, t.o. 6222, arts. 19 y 29)','Último día hábil del segundo mes siguiente (lo de agosto vence a fin de octubre). No consta qué presenta hoy el municipio ni por dónde: lo sabe Contaduría',null),
  item('Pago de la ART del mes','Transferencia de Tesorería','Provincia ART','Fin del mes siguiente. Guardar comprobante y certificado de retención',null),
 ]),
]);

/** Reglas prácticas que salen del calendario. */
export const OWN_MANUAL_AGENDA_RULES=Object.freeze([
 'Las novedades entran hasta el 14. Lo que llega tarde se carga igual, pero es la excepción.',
 'Los archivos de banco se arman dos días hábiles antes del pago.',
 'El orden del día de bancos es siempre el mismo: Credicoop, transferencias varias, Banco Nación, Santander, planilla de control y zip.',
 'A la Contaduría General (SIPRESS) se presenta el mismo día del pago y el siguiente, una nómina por vez, cada una con su acuse. Cada presentación lleva de 10 a 20 minutos.',
 'Las retenciones se pagan el último día hábil del mes: el expediente de Cajas tiene que estar armado dos o tres días antes.',
 'En el sistema anterior todas las liquidaciones del mes llevan la fecha del último día del mes, se paguen cuando se paguen. La fecha de pago es otra y va en recibos y bancos.',
 'Lo que viene de otra área se reemite entero cuando cambia: trabajar siempre con la última versión.',
 'La carpeta del mes es el archivo: por cada entrega se guarda el insumo original, el convertido, lo enviado, el acuse y el comprobante de pago.',
]);
/** Constancias que conviene guardar siempre y hoy no están en la carpeta. */
export const OWN_MANUAL_AGENDA_RECEIPTS=Object.freeze([
 'Banco Nación, Credicoop y Santander: constancia de carga del lote y fecha real de acreditación.',
 'OSEP y Caja de Seguro Mutual: constancia de recepción del archivo.',
 'Tribunal de Cuentas: constancia de la presentación mensual.',
 'Entidades: a quién y por dónde se manda cada archivo (hoy sólo queda el comprobante del pago).',
 'SEOS: copia de la declaración jurada con el sello de recepción.',
]);
/** Quién hace qué, por función (nunca por nombre). */
export const OWN_MANUAL_AGENDA_ROLES=Object.freeze([
 ['Subdirección de Liquidación','liquidación, bancos, Contaduría General (SIPRESS), ART, SEOS, Cajas y notas'],
 ['Puesto de descuentos','archivos de entidades, OSEP, Seguro Mutual, embargos alimentarios y revisión del 45 %'],
 ['Recursos Humanos','parte de novedades y notas de presentismo'],
 ['Secretarías (Servicios, Obras, Gobierno y Hacienda)','planillas de mayor dedicación y full time'],
 ['Tesorería','transferencias, boletos de ingreso y canon'],
]);

// ── Presentismo (concepto 144) ───────────────────────────────────────────────────────────────────
// Regla observada en agosto de 2026 con los 106 legajos de la nota general de Recursos Humanos contra la liquidación:
// la nota trae «porcentaje a descontar» y en el sistema se carga como CANTIDAD del concepto 144 (10 % de una base de
// conceptos, por convenio). Coincide en 102 de 106; las 4 excepciones parecen altas o bajas a mitad de mes.
export const OWN_MANUAL_PRESENTISMO=Object.freeze({concept:'144',source:'Nota de Recursos Humanos a Liquidación de Haberes (una para docentes y una general), con legajo y porcentaje a descontar',
 rows:Object.freeze([
  Object.freeze({note:'No figura en la nota',discount:0,quantity:30,meaning:'Cobra el presentismo entero'}),
  Object.freeze({note:'33 %',discount:33,quantity:29,meaning:'Se le descuenta un tercio'}),
  Object.freeze({note:'50 %',discount:50,quantity:28,meaning:'Se le descuenta la mitad'}),
  Object.freeze({note:'100 %',discount:100,quantity:null,meaning:'No se le carga el concepto 144: no cobra presentismo'}),
 ])});
/** Porcentaje de la nota → cantidad del concepto 144 (null = sin concepto). Otro porcentaje no existe en la nota: se rechaza. */
export function presentismoQuantity(discount){
 const row=OWN_MANUAL_PRESENTISMO.rows.find(r=>r.discount===Number(String(discount).replace('%','').trim()));
 if(!row||String(discount).trim()==='')throw Object.assign(Error('La nota de presentismo sólo trae 33 %, 50 % o 100 % (o no figura).'),{code:'OWN_MANUAL_PRESENTISMO_INVALID'});
 return row.quantity;
}

// ── Arraigo (97) y Garantía (195): son ENTRADAS a la liquidación; ahora las calcula MuniControl ─────────────────────
// (assets/arraigo-garantia-compose.js). Acá queda cómo se arman y de dónde venían.
export const OWN_MANUAL_INPUT_FILES=Object.freeze([
 Object.freeze({concept:'195',title:'Garantía provincial (195)',
  how:'Por cada docente: bruto sujeto a garantía = remunerativo (993) − ítem aula (70) − adicional por carrera (49) − adicionales docentes especiales (168) − arraigo (90) − garantía remunerativa (199) − retroactivos. Se compara con el mínimo garantizado provincial del mes: en Jardines, el del tramo de antigüedad × días trabajados ÷ 30; en horas cátedra, mínimo × horas ÷ 18. La garantía es la diferencia × 0,81. En Jardines, con 20 años o más, la diferencia entera se paga como 199 (remunerativo). La planilla de la J42 suma el ítem aula en lugar de restarlo: MuniControl la reproduce y queda a confirmar.',
  files:'Hasta agosto de 2026, dos archivos TXT de 18 posiciones con el mismo nombre (195 + mes + año): el de Jardines (J55), que se hacía el día 10 para la preliquidación de SEOS, y el de la J42, del día 13. Si hace falta corregir a alguien, la novedad 195 o 199 del mes sigue mandando sobre el cálculo.',
  missing:'Ya no se arma en Excel: Novedades → «Arraigo y garantía docentes» propone en el maestro los mínimos del mes (por tramo de antigüedad) y el coeficiente, y después el programa con la garantía calculada en los convenios 5, 12, 13 y 14. Cada paso lo aprueba otra persona. Cuando la DGE cambia el mínimo hay que cargar el mes nuevo: sin mínimo aprobado para el mes la liquidación se detiene, no supone cero.'}),
 Object.freeze({concept:'97',title:'Arraigo municipal (97)',
  how:'(Asignación de clase 1 + estado docente 19 + antigüedad 47 del legajo de Jardines) × porcentaje municipal ÷ 100 − arraigo provincial 90 (Dto. 1678 del libro de SEOS). El porcentaje sigue la escala de la Ley 9598 (2 años 20 %, +5 % por año, 60 % desde los 10) con la antigüedad municipal. Se paga por la repartición 40 de la J42: son los segundos legajos de las docentes de Jardines, por donde el municipio paga con fondos propios lo que SEOS no cubre.',
  files:'Hasta agosto de 2026, un archivo TXT de 18 posiciones (legajo e importe), el día 13.',
  missing:'Ya no se arma en Excel: con la J55 cerrada, Novedades → «Arraigo y garantía docentes» calcula el lote del 97 con el porcentaje del mes anterior (o la escala si no lo hay) y avisa cuando no coinciden para que la oficina elija; otra persona aprueba el lote. La repartición 40 no es personal distinto: en ART, F.931 y cantidad de agentes esas docentes se cuentan una sola vez por persona.'}),
]);

const cell=text=>String(text??'—').replaceAll('|','\\|');
/** El documento completo en Markdown (docs/OFICINA_LIQUIDACIONES_AGENDA_MENSUAL.md). */
export function ownManualAgendaMarkdown(){
 const out=['# Oficina de Liquidaciones · agenda del mes','',
  'Día por día: qué se produce, con qué herramienta, a quién va y cuándo vence. Sirve para que una persona nueva pueda llevar el mes.',
  'Sólo hechos institucionales: sin personas, importes ni cuentas.','',
  '**Base:** '+OWN_MANUAL_AGENDA_BASIS+' La misma agenda está en la pantalla Liquidaciones → Reportes → Entregas de la oficina → «Agenda del mes».',
  'Este archivo se genera desde `assets/own-manual-agenda.js` (`ownManualAgendaMarkdown()`); no se edita a mano.','',
  '## Quién hace qué','',...OWN_MANUAL_AGENDA_ROLES.map(([role,tasks])=>'- **'+role+':** '+tasks+'.'),'',
  '## El mes en una tabla','','| Días (agosto de 2026) | Etapa | Cuándo cae |','|---|---|---|',...OWN_MANUAL_AGENDA.map(s=>'| '+cell(s.days)+' | '+cell(s.title)+' | '+cell(s.rule)+' |'),'','## Día por día',''];
 for(const s of OWN_MANUAL_AGENDA){
  out.push('### '+(/^\d/.test(s.days)?'Día '+s.days:s.days)+' · '+s.title,'','*'+s.rule+'.*','','| Qué se produce | Con qué | A quién va | Plazo y constancia | Dónde está en MuniControl |','|---|---|---|---|---|');
  for(const i of s.items)out.push('| '+[i.what,i.tool,i.to,i.deadline,i.where].map(cell).join(' | ')+' |');
  out.push('');
 }
 out.push('## Reglas prácticas','',...OWN_MANUAL_AGENDA_RULES.map((rule,n)=>(n+1)+'. '+rule),'',
  '## Constancias que conviene guardar siempre (y hoy no están en la carpeta)','',...OWN_MANUAL_AGENDA_RECEIPTS.map((line,n)=>(n+1)+'. '+line),'',
  '## Presentismo (concepto '+OWN_MANUAL_PRESENTISMO.concept+')','',OWN_MANUAL_PRESENTISMO.source+'. En el sistema se carga como cantidad del concepto:','','| En la nota | Cantidad del concepto 144 | Qué significa |','|---|---|---|',
  ...OWN_MANUAL_PRESENTISMO.rows.map(r=>'| '+r.note+' | '+(r.quantity===null?'no se carga':r.quantity)+' | '+r.meaning+' |'),'',
  'Quien no figura en la nota tiene que cobrar el presentismo entero: conviene controlarlo después de liquidar. Regla comprobada en agosto de 2026 (102 de 106 legajos de la nota general).','',
  '## Arraigo y garantía: son entradas, no salidas','');
 for(const f of OWN_MANUAL_INPUT_FILES)out.push('### '+f.title,'','- **Cómo se calcula:** '+f.how,'- **Qué archivo se importa:** '+f.files,'- **En MuniControl:** '+f.missing,'');
 return out.join('\n');
}
