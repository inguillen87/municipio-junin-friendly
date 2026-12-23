// Lo que SIPRESS (web de la Contaduría General de la Provincia) recalcula del «Expo» que se le sube.
//
// El acuse de recepción compara dos columnas: «Anexo / Declarado» (lo que la oficina tipea de su planilla informativa)
// y «Determinados» (lo que SIPRESS calcula del archivo). Sus fórmulas se dedujeron de los tres acuses de agosto de 2026
// y reproducen al centavo las dos nóminas de agentes (J42 y J55):
//   · Rem        = suma de la remuneración total (campo 13) de todos los registros;
//   · Ap S.S.    = 11 % de la imponible 1 (campo 14) de los NO docentes (actividad 019)
//                  + 13 % de la remuneración total (campo 13) de los docentes (actividad 076);
//   · Cont S.S.  = 10,753 % de la remuneración total de todos los registros;
//   · Ap Osep s/NR y Cont Osep s/NR = 6 % y 7 % del «No rem» declarado (el «Expo» no trae el no remunerativo).
// Redondeo: SIPRESS corta en el centavo (no redondea hacia arriba) sobre el total de la nómina. Con redondeo al centavo
// más cercano los aportes y las contribuciones de agosto de 2026 no coinciden; cortando, coinciden los cuatro.
// En OSEP sobre no remunerativo la muestra no distingue entre cortar y redondear: se corta, igual que el resto.
// La nómina de Contratos de Locación (actividad 913) sólo se controla por el remunerativo.
// Los porcentajes son parámetros: salen de un acuse, no de una norma publicada. Puro: sin red ni DOM.
export const SIPRESS_RATES=Object.freeze({employeeNonTeacher:'11',employeeTeacher:'13',employer:'10.753',osepEmployee:'6',osepEmployer:'7'});
export const SIPRESS_ROWS=Object.freeze([
 Object.freeze({key:'remunerativo',acuse:'Rem',label:'Remunerativo',declared:'Subtotal de haberes remunerativos (docentes + no docentes)'}),
 Object.freeze({key:'aportes',acuse:'Ap S.S.',label:'Aportes de seguridad social',declared:'Subtotal de aportes jubilatorios (no docentes + docentes + 2 % docentes)'}),
 Object.freeze({key:'contribuciones',acuse:'Cont S.S.',label:'Contribuciones de seguridad social',declared:'Contribuciones patronales jubilatorias'}),
 Object.freeze({key:'noRemunerativo',acuse:'No rem',label:'No remunerativo',declared:'Haberes no remunerativos'}),
 Object.freeze({key:'osepAporte',acuse:'Ap Osep s/NR',label:'Aporte OSEP sobre no remunerativo',declared:'Aporte «O.S.E.P. no remunerativo»'}),
 Object.freeze({key:'osepContribucion',acuse:'Cont Osep s/NR',label:'Contribución OSEP sobre no remunerativo',declared:'Contribución «O.S.E.P. no remunerativo»'}),
]);
const need=(ok,message)=>{if(!ok)throw Object.assign(Error(message),{code:'OWN_F931_SIPRESS_INVALID'});};
// Porcentaje con hasta 3 decimales → milésimas de punto (10,753 → 10753).
function thousandths(value,label){
 const match=/^(\d{1,2})(?:[.,](\d{1,3}))?$/.exec(String(value??'').trim());need(match,'El porcentaje de '+label+' no es válido.');
 return BigInt(Number(match[1])*1000+Number((match[2]??'').padEnd(3,'0')));
}
const cents=(value,label)=>{let n;try{n=BigInt(value);}catch{n=null;}need(n!==null&&n>=0n,'Falta '+label+' en centavos.');return n;};
/** Tasas efectivas (texto con coma) para mostrarlas en la planilla de control. */
export function sipressRates(rates={}){
 const merged={...SIPRESS_RATES,...rates};
 return Object.freeze(Object.fromEntries(Object.keys(SIPRESS_RATES).map(key=>[key,thousandths(merged[key],key)])));
}
/**
 * Entradas en centavos (BigInt o texto): imponible 1 de no docentes, remuneración de docentes, remuneración total y,
 * si se conoce, el no remunerativo declarado en la planilla informativa. Devuelve los seis valores en centavos (BigInt);
 * los tres de OSEP/no remunerativo quedan en null si no se informó el no remunerativo.
 */
export function sipressDetermination({nonTeacherImponible1Cents,teacherRemunerationCents,totalRemunerationCents,nonRemunerativeCents=null},rates={}){
 const r=sipressRates(rates),imp1=cents(nonTeacherImponible1Cents,'la imponible 1 de no docentes'),teacher=cents(teacherRemunerationCents,'la remuneración de docentes'),total=cents(totalRemunerationCents,'la remuneración total');
 need(teacher<=total&&imp1<=total-teacher,'Las bases no son coherentes: la imponible 1 de no docentes y la remuneración de docentes no pueden superar la remuneración total.');
 const nr=nonRemunerativeCents===null?null:cents(nonRemunerativeCents,'el no remunerativo');
 // División entera = corte en el centavo, como SIPRESS.
 return Object.freeze({remunerativo:total,aportes:(imp1*r.employeeNonTeacher+teacher*r.employeeTeacher)/100000n,contribuciones:total*r.employer/100000n,
  noRemunerativo:nr,osepAporte:nr===null?null:nr*r.osepEmployee/100000n,osepContribucion:nr===null?null:nr*r.osepEmployer/100000n});
}
/**
 * Declarado (planilla informativa) contra determinado (SIPRESS), como el acuse: diferencia = declarado − determinado.
 * `tolerance`: centavos que se consideran redondeo (en agosto de 2026 las diferencias aceptadas fueron de centavos).
 */
export function sipressComparison(declared,determined,{tolerance=100n}={}){
 const rows=SIPRESS_ROWS.map(row=>{
  const d=declared?.[row.key]??null,t=determined?.[row.key]??null,both=d!==null&&t!==null,difference=both?BigInt(d)-BigInt(t):null,abs=difference===null?null:difference<0n?-difference:difference;
  return Object.freeze({...row,declaredCents:d===null?null:BigInt(d),determinedCents:t===null?null:BigInt(t),differenceCents:difference,state:!both?'sin_dato':abs===0n?'igual':abs<=BigInt(tolerance)?'centavos':'revisar'});
 });
 return Object.freeze({rows:Object.freeze(rows),review:rows.filter(row=>row.state==='revisar').length,complete:rows.every(row=>row.state!=='sin_dato')});
}
const pct=t=>(Number(t)/1000).toString().replace('.',',')+' %';
/** Las fórmulas en una línea cada una, para la ayuda y la planilla de control. */
export function sipressFormulaLines(rates={}){
 const r=sipressRates(rates);
 return Object.freeze([
  'Remunerativo = suma de la remuneración total (campo 13) de todos los registros del «Expo».',
  'Aportes de seguridad social = '+pct(r.employeeNonTeacher)+' de la imponible 1 (campo 14) de los no docentes (actividad 019) + '+pct(r.employeeTeacher)+' de la remuneración total de los docentes (actividad 076).',
  'Contribuciones de seguridad social = '+pct(r.employer)+' de la remuneración total de todos los registros.',
  'OSEP sobre no remunerativo = '+pct(r.osepEmployee)+' (aporte) y '+pct(r.osepEmployer)+' (contribución) del no remunerativo que se declara en la planilla informativa: el «Expo» no lo trae.',
  'SIPRESS corta en el centavo, sin redondear hacia arriba. En Contratos de Locación sólo controla el remunerativo.',
 ]);
}
