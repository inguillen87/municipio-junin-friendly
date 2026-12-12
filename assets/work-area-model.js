// Presentation only. Roles, access decisions and data remain server-owned.
export const WORK_AREAS = Object.freeze([
  ['personas','Personas y RRHH','RH'], ['asistencia','Tiempo y asistencia','AS'],
  ['liquidaciones','Liquidaciones','LI'], ['hacienda','Hacienda','HA'],
  ['juridica','Jurídica y Legislativa','JL'], ['control','Reportes y control','CO'], ['sistema','Sistema y ayuda','SI'],
].map(([id,label,code])=>Object.freeze({id,label,code})));
const FILE_AREA = Object.freeze({
  'juridica-registro.html':'juridica',
  'internal-legal-matters.html':'juridica','internal-legal-expedients.html':'juridica','internal-legal-followups.html':'juridica',
  'internal-legal-contracts.html':'juridica','internal-legal-contract-obligations.html':'juridica','internal-legal-contract-agenda.html':'juridica',
  'internal-legal-norm-relations.html':'juridica','internal-legal-coordination.html':'juridica','internal-legal-alert-center.html':'juridica',
  'internal-legal-case-documents.html':'juridica','internal-legal-case-actions.html':'juridica',
  'internal-dashboard.html':'personas','centro-acciones.html':'personas',
  'estructura.html':'personas','licencias-control.html':'personas',
  'relojes-marcaciones.html':'asistencia','fuentes-tiempo.html':'asistencia','catalogo-tiempo.html':'asistencia',
  'ausentismo-control.html':'asistencia','control-horario-readiness.html':'asistencia',
  'control-horario-homologacion.html':'asistencia',
  'nomina-control.html':'liquidaciones','novedades-nomina.html':'liquidaciones',
  'presupuesto-control.html':'hacienda','integracion-datos.html':'control',
  'gestion-comparativa.html':'control','calidad-operativa.html':'control',
  'reportes-rrhh.html':'control','calidad-datos.html':'control',
  'friendly-dashboard.html':'control','tablero-intendente.html':'control','datos-personales.html':'control',
  'administracion-plataforma.html':'sistema','asistente.html':'sistema',
  'modulos.html':'sistema','centro-ayuda.html':'sistema','seguridad-cuenta.html':'sistema',
});
// Pantallas jurídicas que se publican con su nombre de archivo (sin ruta corta): el menú las reconoce por ese nombre.
export function directPageRoute(href, baseHref) {
  try {
    const base = new URL(baseHref || 'https://municontrol.invalid/'), url = new URL(href, base);
    if (url.origin !== base.origin) return null;
    const match = /^\/([a-z0-9-]+\.html)$/.exec(url.pathname);
    return match && FILE_AREA[match[1]] ? Object.freeze({file: match[1], path: url.pathname, search: url.search, hash: url.hash}) : null;
  } catch { return null; }
}
export function classifyWorkItem({view='',file=''}={}) {
  if(view==='inicio')return 'inicio';
  if(view==='legajos')return 'personas';
  if(view==='calidad')return 'control';
  return FILE_AREA[file]||null;
}
export const normalizeMenuText=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
export function matchesMenuQuery(text,query){const value=normalizeMenuText(text);return normalizeMenuText(query).split(' ').filter(Boolean).every(term=>value.includes(term));}

// Atajos del buscador: palabras que usa la gente (931, banco, aguinaldo, recibo…) → la pantalla exacta.
// Sólo navegan: cada pantalla sigue pidiendo sus propios permisos.
export const MENU_SHORTCUTS = Object.freeze([
  ['F.931 del mes (MuniControl)', '/nomina#f931', 'f931 931 afip arca sicoss declaracion jurada aportes contribuciones seguridad social casa de gobierno tribunal de cuentas exportar expo sipress contaduria general de la provincia contratos de locacion'],
  ['Archivo del banco (MuniControl)', '/nomina#banco', 'banco bna nacion credicoop acreditacion transferencia txt cbu pagar pago sueldos deposito salida bancaria'],
  ['Archivos para entidades: mutuales, sindicatos y seguros', '/nomina#archivos-entidades', 'entidad entidades mutual mutuales sindicato sindicatos gremio gremios seguro seguros descuento descuentos cuota txt 76 posiciones ipv club osep exportar exportacion cierre propio'],
  ['Recibos de sueldo (MuniControl)', '/nomina#recibos', 'recibo recibos boleta comprobante sueldo haberes emitir'],
  ['Reporte del mes (MuniControl)', '/nomina#reportes', 'reporte reportes informe planilla excel pdf totales liquidacion mes'],
  ['Mi cuenta y seguridad', '/seguridad', 'cuenta perfil seguridad contraseña clave password segundo factor doble factor authenticator autenticador authy codigo verificacion qr mfa sesiones'],
  ['Cerrar el mes', '/nomina#cierre', 'cerrar cierre mes periodo firme reabrir convenio convenios todos los convenios mes entero'],
  ['Confirmar o anular una liquidación', '/nomina#decisiones', 'confirmar anular deshacer liquidacion convenio convenios corrida corridas aprobar calculo'],
  ['Calcular sueldos', '/nomina#calculo', 'calcular liquidar liquidacion sueldo sueldos haberes convenio'],
  ['Confirmar o anular', '/nomina#decisiones', 'confirmar anular corregir error persona'],
  ['Preparar el mes siguiente', '/nomina#resumen', 'mes nuevo siguiente preparar copiar diciembre enero antiguedad jornada condiciones'],
  ['Aprobar todo lo del mes', '/novedades-nomina.html#aprobar', 'aprobar aprobacion pendientes autorizar revisar aprobar todo'],
  ['Aguinaldo', '/novedades-nomina.html#aguinaldo', 'aguinaldo sac medio aguinaldo junio diciembre'],
  ['Convenios docentes y correcciones', '/novedades-nomina.html#docentes', 'docentes docente jardines maternales horas catedra orquestas convenio 5 12 13 14 seguro mutual 606'],
  ['Arraigo y garantía docentes', '/novedades-nomina.html#arraigo-garantia', 'arraigo garantia 97 195 199 minimo garantizado incentivo docentes jardines dge'],
  ['Convivencia con GRH (redondeo)', '/novedades-nomina.html#convivencia-grh', 'convivencia grh redondeo centavos precision simple igual a grh paralelo'],
  ['Cargar novedades', '/novedades-nomina.html', 'novedad novedades horas extra descuento inasistencia falta presentismo ausencia sindicato planilla'],
  ['Antigüedad salarial', '/nomina#antiguedad', 'antiguedad anos ingreso'],
  ['Reglas de cálculo', '/nomina#reglas', 'reglas formulas calculo programa conceptos'],
  ['Maestro salarial (importes)', '/nomina#parametros', 'maestro sueldo basico escala importes categorias valores'],
  ['Cajas y conciliación de documentos', '/nomina#conciliacion', 'caja cajas conciliar conciliacion documentos control retenciones'],
  ['ART Provincia', '/nomina#art', 'art aseguradora riesgos trabajo provincia dias trabajados'],
  ['Asientos de nómina', '/nomina#asientos', 'asiento asientos contable contabilidad imputacion libro diario'],
  ['Pase a GAF (imputación contable)', '/nomina#imputacion', 'gaf insuarte insutaco insulega imsutaco imsulega partida partidas hacienda contaduria sistema contable pase contable imputacion'],
  ['Cuentas bancarias del personal', '/nomina#cuentas', 'cuenta cuentas cbu caja de ahorro bancaria bancarias'],
  ['Bajas y altas desde GRH (sincronizar el padrón)', '/personal?sincronizar=grh#legajos', 'bajas baja dar de baja sincronizar sincronizacion grh padron egreso egresos respaldo altas faltantes corregir alta historica'],
  ['Personas y legajos', '/personal', 'legajo legajos persona personas alta baja empleado empleados agente agentes padron ficha ingreso egreso'],
  ['Relojes y marcaciones', '/relojes', 'reloj relojes fichada fichadas marcacion marcaciones asistencia presentismo horario'],
  ['Licencias', '/licencias', 'licencia licencias vacaciones enfermedad permiso'],
  ['Ausentismo', '/ausentismo', 'ausentismo ausencias inasistencias faltas'],
  ['Usuarios, roles y permisos', '/administracion', 'usuario usuarios rol roles permiso permisos invitar cuenta cuentas acceso administrador'],
  ['Manual y ayuda', '/ayuda', 'manual ayuda tutorial instructivo guia como se hace'],
  ['OSEP y Seguro Mutual: archivos del mes (MuniControl)', '/nomina#osep-seguro', 'osep obra social seguro mutual caja de seguro arraigo garantia garantía mayores mayor dedicacion full full time 206 121 txt archivo mensual cierre propio'],
  ['Entregas de la oficina: embargos, revisión del 45 %, cajas, ART, planilla informativa y SEOS', '/nomina#entregas-oficina', 'entregas oficina planilla planillas nota notas embargo embargos alimentario alimentarios comercial judicial juzgado cuota alimentaria cbu 609 670 tope 45 excedido excedidos cajas asistenciales canon ordenanza tarifaria galeno resumen art masa salarial alicuota casa de gobierno planilla informativa total general tesoreria contaduria seos preliquidacion rendicion jardines maternales ddjj declaracion jurada cargos aporte estatal dge educacion privada agenda del mes calendario presentismo arraigo garantia destinatarios'],
  ['Simulador de paritaria: costo de un aumento', '/nomina#simulador-paritaria', 'paritaria paritarias aumento aumentos simulador simular simulacion costo escala basico bono garantia gremio sindicato acuerdo salarial porcentaje contribuciones patronales aguinaldo presupuesto cuanto cuesta'],
  ['Tablero del Intendente', '/tablero', 'tablero intendente intendencia conduccion gestion gasto personal costo planta activos altas bajas ausentismo relojes presupuesto resumen ejecutivo indicadores'],
  ['Alertas: datos faltantes, relojes, vencimientos y pendientes', '/tablero#alertas', 'alertas alerta avisos aviso faltan datos faltantes relojes sin marcas vencimientos vence vencen pendientes atrasados demorados horas extra umbral umbrales'],
  ['Registro normativo: ordenanzas, decretos y resoluciones', '/juridica', 'registro normativo norma normas normativa ordenanza ordenanzas decreto decretos resolucion resoluciones digesto concejo deliberante ejecutivo boletin oficial ley leyes articulo articulos juridica legislativa legal'],
  ['Revisión documental de normas', '/juridica?revision=documental', 'revision documental fichas incompletas sin articulos sin fechas sin temas sin resumen proyecto calidad registro normativo norma normas digesto'],
  ['Asuntos jurídicos (mesa de revisión)', '/internal-legal-matters.html', 'asunto asuntos juridico juridicos juridica mesa de revision dictamen dictamenes observaciones asesoria letrada legal consulta'],
  ['Expedientes jurídicos: carátula, documentos y pases', '/internal-legal-expedients.html', 'expediente expedientes caratula pase pases providencia providencias actuacion actuaciones dictamen dictamenes informe juridica mesa de entradas'],
  ['Agenda de seguimientos de normas', '/internal-legal-followups.html', 'seguimiento seguimientos agenda tarea tareas vencimiento vencimientos vencido vencidos proxima actuacion responsable norma ordenanza decreto resolucion'],
  ['Contratos y convenios', '/internal-legal-contracts.html', 'contrato contratos convenio convenios locacion partes cuit objeto importe adjudicacion juridica'],
  ['Obligaciones contractuales: entregas, pagos y garantías', '/internal-legal-contract-obligations.html', 'obligacion obligaciones contractual contractuales entrega entregas hito hitos garantia garantias contrato contratos'],
  ['Agenda contractual: vencimientos de contratos', '/internal-legal-contract-agenda.html', 'agenda contractual vencimiento vencimientos vence vencen vencido vencidos contrato contratos obligaciones plazo plazos'],
  ['Relaciones entre normas: modifica, deroga, reglamenta', '/internal-legal-norm-relations.html', 'relacion relaciones norma normas modifica deroga derogacion reglamenta prorroga cita complementa vigencia ordenanza decreto resolucion digesto'],
  ['Coordinación: responsable y próxima actuación', '/internal-legal-coordination.html', 'coordinacion responsable proxima actuacion seguimiento seguimientos asignar juridica'],
  ['Centro de alertas jurídicas', '/internal-legal-alert-center.html', 'alertas juridicas alerta vencimiento vencimientos vencido vencidos asunto asuntos contrato contratos seguimiento seguimientos dictamen juridica legal'],
  ['Documentos del expediente: planillas por repartición, informes, resumen y listado por concepto', '/nomina#documentos-expediente', 'documentos expediente planilla de liquidacion planillas liquidacion sueldos reparticion reparticiones rep informe de liquidacion informes folio resumen de conceptos liquidados estadistica de conceptos listado por concepto liquidaciones por concepto costo salarial salario familiar retenciones contribuciones neto a pagar firma zip jurisdiccion imprimir impresion'],
].map(([label, href, keywords]) => Object.freeze({label, href, keywords})));
export function menuShortcuts(query, limit = 6) {
  const q = normalizeMenuText(query); if (!q) return [];
  // Primero los atajos cuyo título contiene lo que se escribió tal cual («osep», «seguro mutual»); después, el orden de la lista.
  const found = MENU_SHORTCUTS.filter(s => matchesMenuQuery(s.label + ' ' + s.keywords, q)), titled = s => normalizeMenuText(s.label).includes(q);
  const ranked = [...found.filter(titled), ...found.filter(s => !titled(s))];
  // Un número solo es un legajo: «Abrir ficha del legajo N» (después de los atajos que lo nombran, como «931»).
  const legajo = /^\s*(?:legajo\s+)?0*([1-9]\d{0,8})\s*$/i.exec(String(query ?? ''));
  if (legajo) { const open = Object.freeze({label: 'Abrir ficha del legajo ' + legajo[1], href: '/personal?legajo=' + legajo[1], keywords: ''}); if (ranked.length) ranked.splice(Math.min(ranked.length, 1), 0, open); else ranked.unshift(open); }
  return ranked.slice(0, limit);
}
