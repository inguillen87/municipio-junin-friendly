import {mountOwnPeriodFiscalFacts} from './own-fiscal-facts-panel.js';
import {mountOwnPeriodParticipation} from './own-period-participation-panel.js';
import {mountOwnPeriodArtDays} from './own-art-days-panel.js';
import {mountOwnArtReport} from './own-art-report-panel.js';
import {mountOwnF931Preparation} from './own-f931-preparation-panel.js';
import {mountOwnAgencyFiles} from './own-agency-files-panel.js';
import { mountParameterTask } from './payroll-parameters-loader.js';
import { mountPayrollComparison } from './payroll-comparison.js';
import {taskWorkspace,toolDetails} from './task-workspace.js';
import {mountMonthNextStep} from './month-next-step.js';
import {mountSourceReports} from './payroll-source-reports.js';
import {mountOwnPayrollRun} from './own-payroll-run-panel.js';
import {mountOwnPayrollProgram} from './own-payroll-program-panel.js';
import {mountOwnPayrollLiquidation} from './own-payroll-liquidation-panel.js';
import {mountOwnPayrollAnnulment} from './own-payroll-annulment-panel.js';
import {mountOwnPayrollClose} from './own-payroll-close-panel.js';
import {mountOwnPayrollReports} from './own-payroll-report-panel.js';
import {mountOwnPayrollPlanillas} from './own-payroll-receipt-planilla-panel.js';
import {mountOwnPayrollReceipts} from './own-payroll-receipt-panel.js';import {mountOwnReceiptSignature} from './own-receipt-signature-panel.js';
import {mountOwnPayrollComparison} from './own-payroll-comparison-panel.js';
import {mountOwnGrhComparisonPanel} from './own-grh-comparison-panel.js';
import {mountOwnPayrollAccounting} from './own-payroll-accounting-panel.js';
import {mountOwnBankAccounts} from './own-bank-accounts-panel.js';
import {mountOwnSalarySeniority} from './own-salary-seniority-panel.js';
import {mountOwnContractWorkingTime} from './own-contract-working-time-panel.js';
import {mountOwnAgreementWorkingTime} from './own-agreement-working-time-panel.js';
import {mountOwnContractSalaryConditions} from './own-contract-salary-conditions-panel.js';
import {mountOwnContractFamilyPayrollFacts} from './own-contract-family-payroll-facts-panel.js';
import {mountOwnPeriodClassification} from './own-period-classification-panel.js';
import {mountOwnBankOutput} from './own-bank-output-panel.js';
import {mountOwnPayrollImputation} from './own-payroll-imputation-panel.js';
import {mountOwnPayrollJournal} from './own-payroll-journal-panel.js';
import {mountOwnPayrollReconciliation} from './own-payroll-reconciliation-panel.js';
import {mountOwnCajasControl} from './own-cajas-panel.js';
import {mountOwnPayrollSummary} from './own-payroll-summary-panel.js';
import {mountApprovalsInbox} from './approvals-inbox.js';
import {mountQuickApprovals} from './approvals-quick.js';
import {mountMonthPrepare,mountMonthStatus} from './month-prepare.js';
import {mountBatchCalc} from './payroll-batch-calc.js';
import {mountOwnManualDeliveries} from './own-manual-deliveries-panel.js';
import {mountOwnOfficeDocs} from './own-office-docs-panel.js';
import {PAGE_PRIVACY_EVENT,pageWithdrawn} from './page-privacy.js';
import {mountParitariaSimulator} from './paritaria-sim-panel.js';
import {mountGrhArchive} from './grh-archive-panel.js';
import {mountTaskGrid} from './task-grid.js';
// Sidebar menu (liquidaciones-menu.js adopts the workspace navigation): one accordion per process, a null label is a
// standalone task, and the order inside each section is the visual order. Anular período precedes Confirmar y anular;
// confirmation and annulment rules are untouched. Every task id below must be a workspace group.
const PAYROLL_TASK_SECTIONS=Object.freeze([{label:null,tasks:['resumen']},{label:'2 · Familia y datos del mes',tasks:['familia','participacion','dias-art']},{label:'3 · Calcular',tasks:['calculo']},{label:'4 · Confirmar',tasks:['anulacion','decisiones']},{label:'5 · Cerrar y recibos',tasks:['cierre','recibos','reportes','paritaria','comparar']},{label:'6 · Banco y archivos',tasks:['banco','f931','osep-seguro','art','datos-fiscales','cuentas']},{label:'Consultas',tasks:['archivo-grh']},{label:'Configuración avanzada',tasks:['parametros','reglas','encuadre','condiciones','antiguedad','jornada','horas-convenio','contabilidad','imputacion','asientos','conciliacion','correcciones','historial','migracion']}]);
function start(){const host=document.getElementById('mainContent');if(!host||host.dataset.taskNavigation)return;host.dataset.taskNavigation='true';document.body.classList.add('payroll-nav-ready');
 const pick=id=>document.getElementById(id)?.closest('section.section');
 const report=document.createElement('div'),ownReport=document.createElement('div'),planillas=document.createElement('div'),sourceReport=document.createElement('div');
 const incorporatedReportEntry=document.createElement('section');incorporatedReportEntry.className='rc-source';incorporatedReportEntry.dataset.payrollIncorporatedReports='true';incorporatedReportEntry.setAttribute('aria-labelledby','incorporatedPayrollReportsTitle');incorporatedReportEntry.innerHTML='<h2 id="incorporatedPayrollReportsTitle">Reportes de liquidaciones incorporadas</h2><p>Reuní liquidaciones del mismo período y descargá su resumen en PDF o Excel.</p><div class="rc-downloads"><a class="rc-button" href="/reportes#resumen-mensual">Abrir resumen mensual</a></div><p>Se conservan los importes incorporados; no se ejecuta un cálculo nuevo. Los informes de cierres y emisiones propios se consultan debajo.</p>';
 mountOwnPayrollReports(ownReport);mountOwnPayrollPlanillas(planillas);mountSourceReports(sourceReport);report.append(incorporatedReportEntry,ownReport,planillas,toolDetails(sourceReport,'Consultar liquidaciones incorporadas desde respaldos'));
 // «Entregas de la oficina» (embargos, tope del 45 %, cajas, ART, Casa de Gobierno): al pie de Reportes, con ancla #entregas-oficina. No lee nada hasta que alguien busca un mes.
 const deliveries=document.createElement('div');mountOwnManualDeliveries(deliveries);report.append(deliveries);
 // «Documentos del expediente» (planilla por repartición, informe, resumen y listado por concepto): debajo, con ancla #documentos-expediente. No lee nada hasta que alguien busca un mes.
 const officeDocs=document.createElement('div');mountOwnOfficeDocs(officeDocs);report.append(officeDocs);
 // «Simulador de paritaria»: tarea propia (botón grande arriba), con ancla #simulador-paritaria. Sólo lee al pedirlo y no guarda nada.
 const paritaria=document.createElement('div');mountParitariaSimulator(paritaria);
 const comparison=document.createElement('div'),ownComparison=document.createElement('div'),grhComparison=document.createElement('div'),sourceComparison=document.createElement('div');mountOwnPayrollComparison(ownComparison);mountOwnGrhComparisonPanel(grhComparison);mountPayrollComparison(sourceComparison);comparison.append(ownComparison,toolDetails(grhComparison,'Comparar MuniControl contra GRH por legajo'),toolDetails(sourceComparison,'Comparar liquidaciones incorporadas desde respaldos'));
 let workspace,calculationPanel,decisionsPanel,fiscalFactsPanel,f931Panel;
 const calculation=document.createElement('div');
 // «Liquidar un convenio» es la forma de trabajo diaria. El cálculo detallado anterior queda plegado debajo, para casos
 // especiales: no consulta nada ni muestra avisos viejos hasta que alguien lo abre.
 const calculationTool=toolDetails(calculation,'Cálculo detallado (pantalla anterior, para casos especiales)');calculationTool.classList.add('own-run-tool');calculationTool.id='calculo-detallado';
 calculationPanel=mountOwnPayrollRun(calculation,{shown:()=>calculationTool.open,onReview:context=>decisionsPanel.queueConsult(context)&&(decisionsTool.open=true,workspace.activate('decisiones',true))});
 calculationTool.addEventListener('toggle',()=>{if(!calculationTool.open)calculationPanel.hide();else if(workspaceHost.dataset.activeTask==='calculo')calculationPanel.show();});
 const openCalculation=()=>{calculationTool.open=true;return true;};
 // «Calcular un convenio completo» va primero en Calcular: es el camino corto para calcular, confirmar y anular.
 const batch=document.createElement('section');mountBatchCalc(batch);
 const decisions=document.createElement('div');decisionsPanel=mountOwnPayrollLiquidation(decisions,{onCalculate:context=>calculationPanel.queuePreparation(context)&&openCalculation()&&workspace.activate('calculo',true)});
 // Bandeja «Pendientes de aprobación» at the top of Resumen (read-only; links to each module's own review).
 const approvals=document.createElement('section');mountApprovalsInbox(approvals);
 const summary=document.createElement('div');mountOwnPayrollSummary(summary,{onReview:context=>decisionsPanel.queueConsult(context)&&(decisionsTool.open=true,workspace.activate('decisiones',true)),onTask:id=>workspace.activate(id,true)});
 // The cycle comes first; the approvals bandeja sits right under it, before the list of calculated runs.
 const quick=document.createElement('section');summary.querySelector('[data-own-summary-slot]')?.append(quick);mountQuickApprovals(quick);const stat=document.createElement('section');quick.before(stat);mountMonthStatus(stat);const prep=document.createElement('section');quick.after(prep);mountMonthPrepare(prep);
 summary.querySelector('[data-own-summary-slot]')?.append(approvals);
 const annulment=document.createElement('div');mountOwnPayrollAnnulment(annulment,{onCalculate:context=>calculationPanel.queuePreparation(context)&&openCalculation()&&workspace.activate('calculo',true)});
 const close=document.createElement('div');mountOwnPayrollClose(close);
 // «Reabrir algo ya cerrado» desde la tarjeta: abre Cerrar liquidación con el mes y el tipo, consulta y deja elegida la reapertura.
 batch.addEventListener('mc:reopen',event=>{const {period,liquidationType}=event.detail||{};workspace.activate('cierre',true);closeTool.open=true;
  const set=(sel,value)=>{const input=close.querySelector(sel);if(input&&value&&[...(input.options??[{value}])].some(o=>o.value===value)){input.value=value;input.dispatchEvent(new Event('change',{bubbles:true}));}};
  set('[data-close-period]',period);set('[data-close-type]',liquidationType);
  const consult=close.querySelector('[data-close-consult]');if(consult&&!consult.disabled)consult.click();
  let tries=0;const pick=()=>{const command=close.querySelector('[data-close-command]');if(command&&!close.querySelector('[data-close-fields]')?.disabled){command.value='reopen';command.dispatchEvent(new Event('change',{bubbles:true}));command.focus();return;}if(++tries<40)setTimeout(pick,250);};pick();});
 // «Archivo histórico de GRH»: recibos de GRH de meses pasados, de sólo lectura (migración 314). Lee al abrir la tarea.
 const grhArchive=document.createElement('div');const grhArchivePanel=mountGrhArchive(grhArchive);
 const receipts=document.createElement('div');mountOwnPayrollReceipts(receipts);mountOwnReceiptSignature(receipts);
 const program=document.createElement('div');mountOwnPayrollProgram(program);
 const accounting=document.createElement('div');mountOwnPayrollAccounting(accounting);
 const bankAccounts=document.createElement('div');mountOwnBankAccounts(bankAccounts);
 const participation=document.createElement('div');mountOwnPeriodParticipation(participation);
 const artDays=document.createElement('div');mountOwnPeriodArtDays(artDays);
 const art=document.createElement('div');mountOwnArtReport(art);
 const fiscalFacts=document.createElement('div');fiscalFactsPanel=mountOwnPeriodFiscalFacts(fiscalFacts,{onReturn:context=>f931Panel.queueReview(context)&&workspace.activate('f931',true)});
 const f931=document.createElement('div');f931Panel=mountOwnF931Preparation(f931,{onCorrect:context=>fiscalFactsPanel.queueCorrection(context)&&workspace.activate('datos-fiscales',true)});
 // Archivos que la oficina manda a OSEP y al Seguro Mutual desde un mes cerrado en MuniControl (sólo descarga).
 const agencyFiles=document.createElement('div');mountOwnAgencyFiles(agencyFiles);
 const seniority=document.createElement('div');mountOwnSalarySeniority(seniority);
 const workingTime=document.createElement('div');mountOwnContractWorkingTime(workingTime);
 const agreementTime=document.createElement('div');mountOwnAgreementWorkingTime(agreementTime);
 const salaryConditions=document.createElement('div');mountOwnContractSalaryConditions(salaryConditions);
 const familyFacts=document.createElement('div');mountOwnContractFamilyPayrollFacts(familyFacts);
 const periodClassification=document.createElement('div');mountOwnPeriodClassification(periodClassification);
 const bankOutput=document.createElement('div');mountOwnBankOutput(bankOutput);
 const imputation=document.createElement('div');mountOwnPayrollImputation(imputation);
 const journal=document.createElement('div');mountOwnPayrollJournal(journal);
 const reconciliation=document.createElement('div'),reconciliationDocuments=document.createElement('div'),cajas=document.createElement('div');
 mountOwnPayrollReconciliation(reconciliationDocuments);mountOwnCajasControl(cajas);reconciliation.append(reconciliationDocuments,cajas);
 const formula=pick('formulaLabTitle');const advancedFormula=formula?toolDetails(formula,'Herramienta avanzada · análisis técnico de fórmulas'):null;const parameters=document.createElement('div');mountParameterTask(parameters,{tools:advancedFormula});
 const heading=host.querySelector('.page-head');const actions=document.createElement('div');actions.className='rc-downloads';actions.innerHTML='<a class="rc-button" href="novedades-nomina.html">Cargar novedades</a><a class="rc-button secondary" href="reportes-rrhh.html#certificados-escolares" data-requires-all-capability="workforce.employee.read">Hijos y certificados</a><a class="rc-button secondary" href="reportes-rrhh.html">Centro de reportes</a><a class="rc-button secondary" href="internal-dashboard.html#legajos">Buscar un legajo</a>';heading?.append(actions);
 const migration=document.createElement('div');migration.innerHTML='<header class="rc-panel-head"><h2>Migración y controles externos</h2><p>Herramientas del circuito anterior. Para generar reportes con los datos ya incorporados, usá la pestaña Reportes.</p></header>';
 for(const [id,title]of [['sourcePreviewTitle','Analizar fuente mensual externa'],['postCloseTitle','Comparar extractos externos 701 / 703'],['controlImportTitle','Fuentes agregadas y revisión'],['artReportTitle','Control ART desde archivo de transición'],['bankDiagnosticTitle','Validar formato bancario'],['healthDiagnosticTitle','Validar formatos de salud'],['monthlyClosePrecheckTitle','Comparar paquete mensual externo']]){const n=pick(id);if(n)migration.append(toolDetails(n,title))}
 const workspaceHost=document.createElement('div');workspaceHost.id='payrollTaskWorkspace';const footer=host.querySelector(':scope > footer');host.insertBefore(workspaceHost,footer);const publicationNotice=host.querySelector(':scope > .notice');
 const incorporatedRuns=pick('runsTitle');if(incorporatedRuns){incorporatedRuns.classList.add('own-summary-reference');document.getElementById('runsTitle').textContent='Resumen del respaldo incorporado';incorporatedRuns.querySelector('.section-index').textContent='REFERENCIA HISTÓRICA · FUENTE INCORPORADA';incorporatedRuns.querySelector('.section-head p').textContent='Meses y estados de la fuente incorporada. No acreditan un cálculo propio guardado en MuniControl.';for(const label of incorporatedRuns.querySelectorAll('.run-kicker'))label.textContent='Respaldo · '+label.textContent.toLocaleLowerCase('es-AR');}
 const incorporatedSummary=document.createElement('div');const referenceReconciliation=pick('reconciliationTitle');if(referenceReconciliation)incorporatedSummary.append(referenceReconciliation);
 // «Confirmar y anular» usa el mismo asistente por convenio que «Calcular», ya en su pestaña Confirmar: se elige mes y convenio
 // y aparece sólo lo último calculado de ese convenio, con su neto. La lista de todas las corridas por fecha (decenas de
 // botones iguales que nadie distinguía) queda plegada para casos especiales.
 const confirmHost=document.createElement('div');confirmHost.className='mc-confirm-host';
 // «Cerrar el mes» abre la misma tarjeta guiada (mes · convenio · buscar · cerrar); la pantalla anterior queda plegada debajo.
 const closeHost=document.createElement('div');closeHost.className='mc-confirm-host';const closeTool=toolDetails(close,'Cierre por período (pantalla anterior, para reabrir o casos especiales)');
 const decisionsTool=toolDetails(decisions,'Buscar una corrida puntual por fecha (pantalla anterior, para casos especiales)');
 workspace=taskWorkspace({host:workspaceHost,initial:'resumen',groups:[{id:'resumen',label:'Resumen',nodes:[summary,(()=>{const more=document.createElement('div');more.className='mc-resumen-more';for(const n of [incorporatedRuns?toolDetails(incorporatedRuns,'Ver el respaldo incorporado de GRH (meses y estados)'):null,toolDetails(incorporatedSummary,'Consultar la conciliación del respaldo incorporado'),publicationNotice])if(n)more.append(n);return toolDetails(more,'Respaldo de GRH, conciliación y notas técnicas');})()]},{id:'calculo',label:'Calcular',nodes:[batch,calculationTool]},{id:'decisiones',label:'Confirmar y anular',nodes:[confirmHost,decisionsTool]},{id:'anulacion',label:'Anular período',nodes:[annulment]},{id:'cierre',label:'Cerrar liquidación',nodes:[closeHost,closeTool]},{id:'reportes',label:'Reportes',nodes:[report]},{id:'paritaria',label:'Simulador de paritaria',nodes:[paritaria]},{id:'recibos',label:'Recibos propios',nodes:[receipts]},{id:'comparar',label:'Comparar liquidaciones',nodes:[comparison]},{id:'correcciones',label:'Correcciones',nodes:[pick('reprocessingTitle')]},{id:'historial',label:'Historial',nodes:[pick('historyTitle'),pick('auditTitle')]},{id:'parametros',label:'Parámetros',nodes:[parameters,advancedFormula]},{id:'reglas',label:'Reglas de cálculo',nodes:[program]},{id:'antiguedad',label:'Antigüedad salarial',nodes:[seniority]},{id:'jornada',label:'Jornada contractual',nodes:[workingTime]},{id:'horas-convenio',label:'Horas por convenio',nodes:[agreementTime]},{id:'encuadre',label:'Encuadre por período',nodes:[periodClassification]},{id:'condiciones',label:'Condiciones salariales',nodes:[salaryConditions]},{id:'familia',label:'Asignaciones familiares',nodes:[familyFacts]},{id:'participacion',label:'Períodos parciales',nodes:[participation]},{id:'dias-art',label:'Días trabajados ART',nodes:[artDays]},{id:'art',label:'ART Provincia',nodes:[art]},{id:'datos-fiscales',label:'Datos fiscales',nodes:[fiscalFacts]},{id:'f931',label:'Preparación F.931',nodes:[f931]},{id:'osep-seguro',label:'OSEP y Seguro Mutual',nodes:[agencyFiles]},{id:'contabilidad',label:'Asociaciones contables',nodes:[accounting]},{id:'imputacion',label:'Imputación propia',nodes:[imputation]},{id:'asientos',label:'Asientos de nómina',nodes:[journal]},{id:'conciliacion',label:'Conciliar documentos',nodes:[reconciliation]},{id:'cuentas',label:'Cuentas bancarias',nodes:[bankAccounts]},{id:'banco',label:'Salida bancaria',nodes:[bankOutput]},{id:'migracion',label:'Migración y controles',nodes:[migration]},{id:'archivo-grh',label:'Archivo histórico de GRH',nodes:[grhArchive]}],aliases:{'calculo-detallado':'calculo','postCloseTitle':'migracion','sourcePreviewTitle':'migracion','artReportTitle':'migracion'},sections:PAYROLL_TASK_SECTIONS,menu:'liquidaciones',collapsed:['Configuración avanzada']});
 // «¿Qué querés hacer?» arriba, debajo del título: las tareas principales del mes en botones grandes. Cada uno abre su
 // tarea (una a la vez, con su dirección #resumen, #calculo…) y queda marcado; el menú de la izquierda sigue igual.
 {const gridHost=document.createElement('div');gridHost.dataset.payrollTaskGrid='';(heading??workspaceHost).after(gridHost);
  // «Tu próximo paso» va arriba de todo: el mes en una línea y un solo botón con lo que falta.
  {const nextHost=document.createElement('section');gridHost.before(nextHost);
   const TASK={calc:'calculo',confirm:'decisiones',close:'cierre'};
   mountMonthNextStep(nextHost,{onTask:(id,period)=>{
     // «Preparar enero»: abre «Ver cómo va el mes», deja el mes elegido en la tarjeta y la trae a la vista.
     if(id==='prepare'){workspace.activate('resumen',true);const card=document.querySelector('.mc-month-prepare'),input=card?.querySelector('[data-mp-period]');if(input&&period){input.value=period;input.dispatchEvent(new Event('change',{bubbles:true}));}card?.scrollIntoView({behavior:'smooth',block:'start'});card?.querySelector('[data-mp-go]')?.focus({preventScroll:true});return;}
     if(!workspace.panels.has(id))return;workspace.activate(id,true);
     // Recibos: abre «Mes entero» del mes que corresponde, ya consultado (sin elegir el período a mano).
     if(id==='recibos'&&period)openReceiptMonth(period);},openTask:(task,period,type,agreement)=>{workspace.activate(TASK[task],true);
    batch.dispatchEvent(new CustomEvent('mc:open-task',{detail:{task,period,type,agreement}}));batch.scrollIntoView?.({block:'start',behavior:'smooth'});}});}
  const MAIN=[['resumen','Ver cómo va el mes','Lo que falta y lo que espera tu aprobación.'],['calculo','Calcular','El sueldo de un convenio completo o de algunas personas.'],['decisiones','Confirmar y anular','Revisar lo calculado y confirmarlo.'],['cierre','Cerrar el mes','Cerrar lo confirmado para emitir recibos.'],['recibos','Recibos','Emitir y descargar los recibos del mes.'],['reportes','Reportes y planillas','Planillas, informes y totales del mes.'],['banco','Archivo del banco','Acreditar los sueldos del mes cerrado.'],['cuentas','Cuentas bancarias','El CBU de cada persona. Acá se aprueban los cambios.'],['paritaria','Simulador de paritaria','Cuánto cuesta un aumento, al instante.']].filter(([id])=>workspace.panels.has(id));
  const tasks=mountTaskGrid({host:gridHost,items:MAIN.map(([id,label,hint])=>({id,label,hint,controls:'task-'+id})),label:'Tareas principales de Liquidaciones',dense:true,idPrefix:'mcTask-',onPick:id=>workspace.activate(id,true)});
  if(tasks){const sync=()=>{tasks.select(workspaceHost.dataset.activeTask);for(const [id]of MAIN)tasks.available(id,!workspace.buttons.get(id)?.hidden);};
   workspaceHost.addEventListener('taskchange',sync);const watch=new MutationObserver(sync);for(const [id]of MAIN){const b=workspace.buttons.get(id);if(b)watch.observe(b,{attributes:true,attributeFilter:['hidden']});}sync();}}
 {const place=id=>{if(id==='decisiones'){if(batch.parentElement!==confirmHost){confirmHost.append(batch);batch.querySelector('[data-bc-mode="confirm"]')?.click();}}
   else if(id==='cierre'){if(batch.parentElement!==closeHost){closeHost.append(batch);batch.querySelector('[data-bc-mode="close"]')?.click();}}
   else if(id==='calculo'&&(batch.parentElement===confirmHost||batch.parentElement===closeHost)){calculationTool.before(batch);batch.querySelector('[data-bc-mode="calc"]')?.click();}};
  workspaceHost.addEventListener('taskchange',event=>place(event.detail?.id));place(workspaceHost.dataset.activeTask);}
 workspaceHost.addEventListener('taskchange',event=>{if(event.detail?.id==='archivo-grh')grhArchivePanel?.show();});if(workspaceHost.dataset.activeTask==='archivo-grh')grhArchivePanel?.show();
 // Cada paso del mes arranca con una línea «Qué hacés acá» y el siguiente paso como botón (la secuencia real del mes:
 // 1 Novedades → 2 Familia y datos → 3 Calcular → 4 Confirmar → 5 Cerrar y recibos → 6 Banco y archivos).
 const STEP_INTRO={resumen:['Ves cómo va el mes y lo que espera tu aprobación. Se empieza por las novedades del mes.',null,'1 · Cargar las novedades del mes','/novedades'],
  familia:['Cargás y revisás las asignaciones familiares del mes; otra persona las aprueba.','calculo','Siguiente: 3 · Calcular'],
  participacion:['Marcás quién trabajó sólo parte del mes (altas, bajas y licencias sin goce).','calculo','Siguiente: 3 · Calcular'],
  'dias-art':['Revisás los días trabajados que se informan a la ART.','calculo','Siguiente: 3 · Calcular'],
  calculo:['Calculás el sueldo de un convenio completo o de algunas personas, en tandas.','decisiones','Siguiente: 4 · Confirmar'],
  anulacion:['Deshacés un período ya confirmado para corregirlo y volver a calcular.','calculo','Volver a 3 · Calcular'],
  decisiones:['Elegí el mes y el convenio y tocá «Buscar lo calculado y confirmarlo». Lo confirma una persona distinta de la que calculó; aparece sólo lo último calculado, con su neto.','cierre','Siguiente: 5 · Cerrar'],
  cierre:['Cerrás lo confirmado del mes; recién ahí se emiten recibos, reportes y el archivo del banco.','recibos','Siguiente: recibos'],
  recibos:['Emitís y descargás los recibos del mes cerrado.','banco','Siguiente: 6 · Banco y archivos'],
  reportes:['Planillas, informes y totales del mes, para revisar y para el expediente.','banco','Siguiente: 6 · Banco y archivos'],
  banco:['Armás el archivo para que el banco acredite los sueldos del mes cerrado.','f931','Siguiente: F.931'],
  f931:['Preparás el F.931 del mes desde los cierres propios.','osep-seguro','Siguiente: OSEP y Seguro Mutual'],
  'osep-seguro':['Descargás los archivos del mes para OSEP y el Seguro Mutual.',null,'Último paso del mes']};
 for(const [id,[what,next,label,href]] of Object.entries(STEP_INTRO)){const panel=workspace.panels.get(id);if(!panel)continue;
  const intro=document.createElement('div');intro.className='mc-task-intro';const p=document.createElement('p');p.textContent=what;intro.append(p);
  if(next||href){const go=document.createElement(href?'a':'button');go.className='button secondary';go.textContent=label;if(href)go.href=href;else{go.type='button';go.addEventListener('click',()=>workspace.activate(next,true));}intro.append(go);}
  else if(label){const end=document.createElement('span');end.className='mc-task-intro-end';end.textContent=label;intro.append(end);}
  panel.prepend(intro);}
 // Owner decision 2026-11-05: read-only tasks open already consulted. Period-scoped tasks preselect the last closed month
 // (editable) and consult again whenever period or type changes. No write is ever started from here.
 const lastMonth=()=>{const d=new Date(),m=d.getMonth();return m?d.getFullYear()+'-'+String(m).padStart(2,'0'):(d.getFullYear()-1)+'-12';};
 const enabled=(root,selector)=>{const button=root.querySelector(selector);return button&&!button.disabled&&!button.hidden?button:null;};
 const periodTasks={anulacion:{root:annulment,period:'[data-annul-period]',type:'[data-annul-type]',load:'[data-annul-load]'},cierre:{root:close,period:'[data-close-period]',type:'[data-close-type]',load:'[data-close-consult]'},
  imputacion:{root:imputation,period:'[data-imputation-period]',type:'[data-imputation-type]',load:'[data-imputation-consult]'},asientos:{root:journal,period:'[data-journal-period]',type:'[data-journal-type]',load:'[data-journal-consult]'},
  conciliacion:{root:reconciliationDocuments,period:'[data-rec-period]',type:'[data-rec-type]',load:'[data-rec-consult]'},recibos:{root:receipts,period:'[data-receipt-period]',type:null,load:null}};
 // Recibos only gets its month here: the panel itself then loads the municipal data and the emissions of that month, in one
 // operation. A click sent from here could arrive late and clear what the person had already consulted.
 // Tasks whose consult needs more choices (presentation, jurisdiction, codes): only the month is preselected.
 const monthOnly=['art','f931','horas-convenio','condiciones','familia','reglas'];
 const isPeriodSelector=input=>[...input.attributes].some(attribute=>/^data-[a-z0-9-]+-period$/.test(attribute.name));
 let retries=0;const preload=()=>{if(document.hidden||pageWithdrawn())return;const id=workspaceHost.dataset.activeTask,task=periodTasks[id];
  if(id==='calculo'){const field=key=>calculation.querySelector('[data-own-'+key+']'),set=(input,value)=>{input.value=value;input.dispatchEvent(new Event('change',{bubbles:true}));};
   const period=field('period'),date=field('date'),type=field('type'),kind=field('kind');
   if(kind&&!kind.value&&[...kind.options].some(o=>o.value==='all'))set(kind,'all');
   if(period&&!period.value)set(period,lastMonth());
   if(date&&!date.value&&/^\d{4}-\d{2}$/.test(period?.value??'')){const [y,m]=period.value.split('-').map(Number);set(date,y+'-'+String(m).padStart(2,'0')+'-'+String(new Date(y,m,0).getDate()).padStart(2,'0'));}
   if(type&&!type.value){if([...type.options].some(o=>o.value==='monthly'))set(type,'monthly');else if(retries-->0)setTimeout(preload,700);}}
  // Wait until the panel has verified access (its fieldset is disabled meanwhile): writing the month earlier fired
  // «change», which F.931 treats as new criteria and aborted its own access check, leaving it locked with
  // «Cambió el período…». F.931 reads the month when consulting, so it only needs «input».
  // Only the month a panel consults by (its «…-period» selector) is preselected. Every other month field of the task — the end
  // of a rule's validity, the months of a copy, a scale reference — stays as the person left it: an empty «hasta» means «sin
  // término», and filling it from here closed the rule without anyone asking.
  if(monthOnly.includes(id))for(const input of document.getElementById('task-'+id)?.querySelectorAll('input[type=month]')??[])if(!input.value&&isPeriodSelector(input)){if(input.matches(':disabled')){if(retries-->0)setTimeout(preload,700);continue;}input.value=lastMonth();input.dispatchEvent(new Event('input',{bubbles:true}));if(id!=='f931')input.dispatchEvent(new Event('change',{bubbles:true}));}
  if(task){const period=task.root.querySelector(task.period),type=task.type?task.root.querySelector(task.type):null;let changed=false;if(period&&!period.value&&!period.disabled){changed=true;period.value=lastMonth();period.dispatchEvent(new Event('input',{bubbles:true}));period.dispatchEvent(new Event('change',{bubbles:true}));}
   if(type&&!type.value&&!type.disabled&&[...type.options].some(o=>o.value==='monthly')){changed=true;type.value='monthly';type.dispatchEvent(new Event('change',{bubbles:true}));}
   // A panel may invalidate its view shortly after a field changes: consult on the next pass, not in the same tick.
   if(changed&&!task.loaded&&retries-->0){setTimeout(preload,700);}
   else if(task.load&&!task.loaded&&period?.value&&(!task.type||type?.value)){const button=enabled(task.root,task.load);if(button){task.loaded=true;button.click();}else if(retries-->0)setTimeout(preload,700);}}
  if(id==='comparar'&&ownComparison.querySelector('[data-oc-query]')?.hidden)enabled(ownComparison,'[data-oc-refresh]')?.click();};
 for(const task of Object.values(periodTasks))for(const selector of[task.period,task.type].filter(Boolean))task.root.querySelector(selector)?.addEventListener('change',event=>{if(!event.isTrusted)return;task.loaded=false;schedule();});
 // Quien consulta por su cuenta ya tiene su lectura. La consulta automática que quedó esperando (el botón estaba ocupado, o
 // el mes se acababa de completar) se da por hecha: si llegara después, vaciaría lo que la persona ya consultó o estaba eligiendo.
 for(const task of Object.values(periodTasks))if(task.load)task.root.querySelector(task.load)?.addEventListener('click',()=>{task.loaded=true;});
 const schedule=()=>{retries=20;setTimeout(preload,0);};document.addEventListener('taskchange',event=>{if(event.detail?.id!==workspaceHost.dataset.activeTask)return;for(const task of Object.values(periodTasks))task.loaded=false;schedule();});
 /* Volver a la pestaña ya no recarga: lo cargado se conserva. Sólo después de un retiro por privacidad, «Volver a cargar» vuelve a cargar la tarea abierta (page-privacy.js). */document.addEventListener(PAGE_PRIVACY_EVENT,()=>{if(!pageWithdrawn()){for(const task of Object.values(periodTasks))task.loaded=false;schedule();}});document.addEventListener('municontrol:capabilities-ready',schedule);schedule();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();

// Deja «Recibos» → «Mes entero» en el mes pedido y lo consulta solo. Espera a que el panel esté montado.
function openReceiptMonth(period,tries=0){
 const input=document.getElementById('ownReceiptPeriod'),consult=document.querySelector('[data-month-consult]');
 if(!input||!consult||consult.disabled){if(tries<40)setTimeout(()=>openReceiptMonth(period,tries+1),250);return;}
 if(input.value!==period){input.value=period;input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));}
 consult.closest('section,div')?.scrollIntoView?.({block:'start',behavior:'smooth'});
 setTimeout(()=>{if(!consult.disabled)consult.click();},300);
}
