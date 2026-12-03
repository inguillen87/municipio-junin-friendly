import {salaryExact, salarySerialized} from './native-salary-catalog-model.js';
import {isoDay} from './native-employee-contract.js';
import {bankAccountsHash} from './own-bank-accounts-model.js';
import {prepareBankControl, verifiedBankControl, BANK_OUTPUT_ISSUES} from './own-bank-output-model.js';
import {bankControlTables, bankLiteralWorkbook} from './own-bank-output-export.js';
import {TRANSFERS_VAR_LAYOUT, reviewTransfersVarFile} from './payroll-transfers-var-review.js';
import {PAYROLL_BANK_MAX_RECORDS, PAYROLL_BANK_MAX_FILE_BYTES} from './payroll-bank-fixed-width-profiles.js';
import {win1252Bytes, transfersVar167File, byEmployeeNumber, TRANSFERS_VAR_OFFICE} from './own-bank-output-layouts.js';
import {bankOfficeRoute} from './own-bank-output-routing.js';

// Mismo diseño que el reporte «CREDICOP OTROS» de GRH, que es el archivo que hoy manda la oficina.
// Población: todo recibo cuya cuenta aprobada es de un banco que no tiene archivo propio (regla de la
// oficina, ver own-bank-output-routing.js) o que tiene declarado el canal Transferencias varias.
export const OWN_TRANSFERS_VAR_LAYOUT='own-transfers-var-167.office.v2';
export const TRANSFERS_VAR_NOTICE='Mismo diseño que usa hoy la oficina; la primera vez comparalo con el del mes anterior.';
export const TRANSFERS_VAR_ISSUES=Object.freeze({...BANK_OUTPUT_ISSUES,
  CHANNEL_UNDECLARED:'Hay una cuenta con el canal de acreditación marcado como pendiente. Definilo y aprobalo antes de generar el archivo.',
  EMPTY_SELECTION:'La emisión no tiene recibos para Transferencias varias (cuentas de otros bancos o con ese canal declarado).',
    VAR_AMOUNT_OVERFLOW:'El neto supera las diez posiciones de centavos del diseño observado.',
  VAR_NAME_ENCODING:'El nombre no puede conservarse exactamente en Windows-1252 imprimible.',
  VAR_NAME_WIDTH:'El nombre supera las 40 posiciones del diseño. No se abrevia ni se recorta.',
  VAR_EMPLOYEE_LAYOUT:'El legajo no cabe en diez dígitos. No se reemplaza por otro identificador.',
  VAR_RECORD_LIMIT:'La selección supera 10.000 registros. No se divide ni se omiten recibos.',
});
const need=(v,message)=>{if(!v)throw Error(message);};
const freeze=v=>{if(v&&typeof v==='object'){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const reviews=new WeakSet();
const nameBytes=win1252Bytes;
export function transfersVarProfile(value){
  need(salaryExact(value,['currency','creditDate','reviewConfirmed','allowRepeatedDestinations'])&&['ARS','USD'].includes(value.currency)&&isoDay(value.creditDate)&&value.reviewConfirmed===true&&typeof value.allowRepeatedDestinations==='boolean','Elegí moneda y fecha, y confirmá que revisaste a quiénes incluye el archivo.');
  return {...value};
}
export async function prepareTransfersVarOutput(batch,accounts,value,closes){
  const profile=transfersVarProfile(value),source=await prepareBankControl(batch,accounts,{currency:profile.currency,creditDate:profile.creditDate},closes),issues=[...source.issues];
  if(source.rows.some(r=>r.issues.includes('IDENTITY_CHANGED')))issues.push('IDENTITY_CHANGED');
  // Unknown accounts/channels anywhere can hide an intended destination. The
  // full approved emission remains the selection authority, never the search.
  if(source.rows.some(r=>!r.account))issues.push('ACCOUNT_DESTINATION_UNKNOWN');
  if(source.rows.some(r=>r.account&&r.account.paymentChannelVersion&&r.account.paymentChannel===null))issues.push('CHANNEL_UNDECLARED');
  const rows=source.rows.map(r=>{
    const route=bankOfficeRoute(r),selected=route.file==='transfers',codes=r.issues.filter(c=>c!=='REPEATED_DESTINATION');
    if(selected){
      if(r.cents!==null&&BigInt(r.cents)>9999999999n)codes.push('VAR_AMOUNT_OVERFLOW');
      const encoded=nameBytes(r.name);if(encoded===null)codes.push('VAR_NAME_ENCODING');else if(encoded.length>40)codes.push('VAR_NAME_WIDTH');
      if(!/^\d{1,10}$/.test(r.employeeNumber))codes.push('VAR_EMPLOYEE_LAYOUT');
    }
    const selectionReason=selected?'Incluido en Transferencias varias · '+route.reason:!r.account?'Cuenta no informada':route.file==='none'?route.reason:'Va en otro archivo · '+route.reason;
    return {...r,selected,selectionReason,issues:codes};
  });
  const destinations=new Map();for(const r of rows){if(!r.account)continue;const list=destinations.get(r.account.cbu)??[];list.push(r);destinations.set(r.account.cbu,list);}
  const repeated=[...destinations.values()].filter(list=>list.length>1&&list.some(r=>r.selected));
  if(!profile.allowRepeatedDestinations)for(const list of repeated)for(const r of list)r.issues.push('REPEATED_DESTINATION');
  const selected=rows.filter(r=>r.selected);if(!selected.length)issues.push('EMPTY_SELECTION');if(selected.length>PAYROLL_BANK_MAX_RECORDS)issues.push('VAR_RECORD_LIMIT');
  const ready=issues.length===0&&selected.every(r=>r.issues.length===0);
  const review={version:OWN_TRANSFERS_VAR_LAYOUT,layoutVersion:TRANSFERS_VAR_LAYOUT,kind:'transfers_var',source,profile,rows,period:source.period,types:source.types,selection:source.selection,receiptId:source.receiptId,receiptSha256:source.receiptSha256,receiptReviewId:source.receiptReviewId,...(source.receiptParts?{receiptParts:structuredClone(source.receiptParts)}:{}),recordCount:rows.length,selectedCount:selected.length,otherChannelCount:rows.length-selected.length,repeatedDestinationCount:repeated.length,issues:[...new Set(issues)],ready,totalCents:ready?selected.reduce((n,r)=>n+BigInt(r.cents),0n).toString():null,currencyBasis:'declared_at_review_not_encoded',populationRule:'office_cbu_outside_own_files.v1',notice:TRANSFERS_VAR_NOTICE,bankSubmitted:false,paymentExecuted:false};
  review.fingerprint=await bankAccountsHash(review);freeze(review);reviews.add(review);return review;
}
export const sameTransfersVarOutput=(a,b)=>reviews.has(a)&&reviews.has(b)&&a.fingerprint===b.fingerprint&&salarySerialized(a.profile)===salarySerialized(b.profile);
export function transfersVarPage(review,search='',page=1){
  need(reviews.has(review)&&Number.isSafeInteger(page)&&page>0,'Revisá la emisión completa.');
  const term=String(search).trim().toLocaleLowerCase('es'),rows=review.rows.filter(r=>!term||[r.employeeNumber,r.name,r.departmentCode,r.account?.bankLabel??'',r.selectionReason,...r.issues.map(c=>TRANSFERS_VAR_ISSUES[c])].some(v=>v.toLocaleLowerCase('es').includes(term)));
  const pages=Math.max(1,Math.ceil(rows.length/25)),current=Math.min(page,pages);return {rows:rows.slice((current-1)*25,current*25),page:current,pages,total:review.recordCount,filtered:rows.length};
}
export async function createTransfersVarTxt(review){
  need(reviews.has(review)&&review.ready,'No se generó un TXT parcial. Corregí la emisión completa antes de descargar.');verifiedBankControl(review.source);
  // Orden de la oficina: legajo ascendente. Un solo archivo para las dos jurisdicciones.
  const selected=review.rows.filter(row=>row.selected).sort((a,b)=>byEmployeeNumber(a.employeeNumber,b.employeeNumber)||a.ordinal-b.ordinal);
  const bytes=transfersVar167File(selected.map(r=>({cbu:r.account.cbu,cents:r.cents,cuil:r.cuil,name:r.name,employeeNumber:r.employeeNumber,period:review.period})));
  try{
    need(bytes.length===review.selectedCount*169&&bytes.length<=PAYROLL_BANK_MAX_FILE_BYTES,'El diseño completo supera su capacidad. No se recortó.');
    // Lectura independiente (otro módulo) del archivo terminado: cantidad, período y total deben conciliar.
    const decoded=await reviewTransfersVarFile(bytes);
    need(decoded.matchesObservedFields&&decoded.recordCount===review.selectedCount&&decoded.period===review.period&&decoded.totalCents===review.totalCents,'La lectura independiente no concilia el archivo completo con los recibos seleccionados.');
    return {bytes,filename:'TRANSFERENCIAS VARIAS '+review.period.slice(5)+'.'+review.period.slice(0,4)+'.TXT',recordCount:review.selectedCount,totalCents:review.totalCents,sha256:decoded.sha256,reviewFingerprint:review.fingerprint,layoutId:TRANSFERS_VAR_OFFICE.id,notice:TRANSFERS_VAR_NOTICE,bankSubmitted:false,paymentExecuted:false};
  }catch(e){bytes.fill(0);throw e;}
}
function tables(review){
  need(reviews.has(review),'Revisá el conjunto completo antes de descargar.');verifiedBankControl(review.source);
  const t=bankControlTables(review.source);t.detail[0].push('Incluido en Transferencias varias (167)','Motivo de selección','Observaciones Transferencias varias');
  for(const [i,r]of review.rows.entries())t.detail[i+1].push(r.selected?'Sí':'No',r.selectionReason,r.issues.map(c=>TRANSFERS_VAR_ISSUES[c]).join(' | ')||'Sin observaciones de fila');
  t.control.push(['Diseño',review.layoutVersion+' · '+TRANSFERS_VAR_OFFICE.id],['A quiénes incluye','Recibos con cuenta aprobada de un banco sin archivo propio (ni Nación, ni Santander, ni Credicoop), más las cuentas con el canal Transferencias varias declarado. Es la regla de la oficina (reporte «CREDICOP OTROS» de GRH: cobro por CBU fuera de Banco Nación), limitada a cuentas aprobadas.'],['Alcance','Un solo archivo para las dos jurisdicciones, ordenado por legajo'],['Filas seleccionadas',String(review.selectedCount)],['Filas que van en otro archivo o sin archivo',String(review.otherChannelCount)],['Neto seleccionado en centavos',review.totalCents??'No evaluable; hay observaciones'],['Huella revisión Transferencias varias',review.fingerprint],['Observaciones globales',review.issues.map(c=>TRANSFERS_VAR_ISSUES[c]).join(' | ')||'Sin observaciones globales'],['Uso del TXT',TRANSFERS_VAR_NOTICE+' Descargarlo no lo presenta al banco ni acredita pagos.'],['Referencia','«HABERES mes-año» en todos los registros, como en GRH: no distingue mensual de bono o aguinaldo.'],['Moneda y fecha','Declaradas para revisar las cuentas; no están codificadas en 167 posiciones. No se convierte ni redondea.'],['Texto','Nombre exacto en Windows-1252; un nombre de más de 40 posiciones frena el archivo (GRH lo cortaría).'],['Destinos repetidos',review.profile.allowRepeatedDestinations?'Decisión expresa: conservar cada recibo separado.':'No admitidos sin revisión expresa.']);return t;
}
export function createTransfersVarXlsx(review){return bankLiteralWorkbook(tables(review),'control-transferencias-varias-propias-'+review.period+'.xlsx');}
export function createTransfersVarCsv(review){
  const t=tables(review),literal=new Set([1,4,5,7,8,9,12,14,21]);
  const cell=v=>{let s=String(v??'');if(/^[\s\u0000-\u001f]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
  return {bytes:new TextEncoder().encode('\uFEFF'+t.detail.map((row,i)=>row.map((v,j)=>cell(i&&literal.has(j)?"'"+v:v)).join(';')).join('\r\n')+'\r\n'),filename:'control-transferencias-varias-propias-'+review.period+'.csv',recordCount:review.recordCount};
}
