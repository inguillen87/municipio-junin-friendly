// Datos enteramente inventados para «Archivos para entidades» desde cierres propios. Ninguna persona real.
// Parte del cierre sintético de Cajas (un cierre vigente, cuatro legajos) y le agrega un descuento de entidad (638)
// con legajos de distinto largo, reparticiones distintas, un importe en cero y nombres con ñ y tildes.
import {fixtureInput} from './own-cajas-fixture-api.js';
import {roster,row} from './native-roster-synthetic.js';
import {ownRunHash} from '../../lib/internal-own-payroll-run.js';
import {decimal,exactEvidence,rational,exactAdd,exactSubtract,quantize} from '../../assets/own-payroll-exact.js';

const KEYS=['remuneration','non_remuneration','deduction','employer_contribution','gross','net'];
// legajo, repartición, importe del 638, nombre, documento (como figura en el padrón)
export const ENTITY_PEOPLE=Object.freeze([
 ['1001','1','1234.50','MUÑOZ, DEMO ÁNGEL','20111222'],
 ['15','27','0.05','PERSONA SINTÉTICA CON NOMBRE MUY LARGO QUE SE CORTA','20111223'],
 ['7','1305','99999999.99','Ñandú, Inés','5111224'],
 ['230','4','0.00','SIN DESCUENTO, DEMO','20111225'],
]);
export function entityRow(employee,code,nature,amount){
 const value=exactEvidence(decimal(amount));
 return {contractId:employee.contractId,employeeNumber:employee.employeeNumber,agreementCode:employee.agreementCode,departmentCode:employee.departmentCode,
  conceptCode:code,nature,unit:'money',amount,exactValue:value,rounding:{precision:2,mode:'exact'},ruleReference:'Regla inventada QA; sin norma municipal',
  dependencies:[],trace:[{operation:'literal',reference:null,stage:null,result:value}]};
}
/** Recalcula totales y huellas después de tocar las fotos, y deja el detalle de cierres apuntando a ellas. */
export function rehashEntityFixture(input){
 for(const receipt of input.receipts){
  const s=receipt.snapshot,totals=Object.fromEntries(KEYS.map(key=>[key,rational(0n)]));
  for(const e of s.employees){
   const rows=s.concepts.filter(r=>r.contractId===e.contractId),sums=Object.fromEntries(KEYS.slice(0,4).map(key=>[key,rational(0n)]));
   for(const r of rows)if(Object.hasOwn(sums,r.nature)&&r.unit==='money')sums[r.nature]=exactAdd(sums[r.nature],decimal(r.amount));
   sums.gross=exactAdd(sums.remuneration,sums.non_remuneration);sums.net=exactSubtract(sums.gross,sums.deduction);
   e.totals={contractId:e.contractId,...Object.fromEntries(KEYS.map(key=>[key,quantize(sums[key],{precision:e.precision,mode:'exact'}).amount]))};
   e.conceptCount=rows.length;for(const key of KEYS)totals[key]=exactAdd(totals[key],sums[key]);
  }
  s.totals=Object.fromEntries(KEYS.map(key=>[key,quantize(totals[key],{precision:s.precision,mode:'exact'}).amount]));
  s.conceptCount=s.concepts.length;
  receipt.snapshotSha256=ownRunHash(s);receipt.bodySha256=ownRunHash(receipt.body);
  const group=input.details[0].groups.find(g=>g.id===receipt.groupId);if(group)group.snapshotSha256=receipt.snapshotSha256;
 }
 return input;
}
/** `change(snapshot)` permite alterar la foto antes de sellarla. */
export function entityInput(change=null){
 const input=fixtureInput('all'),s=input.receipts[0].snapshot;
 s.employees.forEach((e,i)=>{
  const [legajo,department,amount]=ENTITY_PEOPLE[i];
  for(const r of s.concepts)if(r.contractId===e.contractId){r.employeeNumber=legajo;r.departmentCode=department;}
  e.employeeNumber=legajo;e.departmentCode=department;
  s.concepts.push(entityRow(e,'638','deduction',amount));
 });
 change?.(s,input);
 return rehashEntityFixture(input);
}
/** Padrón propio completo que corresponde a la foto. `patch(i)` altera la fila i. */
export function entityRoster(input,patch=()=>({}),extra={}){
 const rows=input.receipts[0].snapshot.employees.map((e,i)=>{
  const [legajo,,,name,dni]=ENTITY_PEOPLE[i];
  return row(i+1,{contractId:e.contractId,legajo,name,dni,cuil:'20'+dni.padStart(8,'0')+'6',jurisdictionCode:e.jurisdiction?.code??null,...patch(i)});
 });
 return roster(rows.length,{rows,...extra});
}
