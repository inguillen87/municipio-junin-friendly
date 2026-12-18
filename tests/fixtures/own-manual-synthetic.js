// Datos enteramente inventados para las «Entregas de la oficina». Ninguna persona, juzgado, cuenta ni importe real.
// Arma un mes con cierres propios sintéticos (uno por tipo de liquidación pedido) y el padrón que les corresponde.
import {fixtureInput} from './own-cajas-fixture-api.js';
import {roster,row} from './native-roster-synthetic.js';
import {entityRow,rehashEntityFixture} from './own-entity-export-synthetic.js';
import {nativeRoster} from '../../assets/native-roster-model.js';
import {verifiedOwnCloseDetail,verifiedOwnCloseReceipt} from '../../assets/own-payroll-close-model.js';
import {OWN_MANUAL_TYPES,verifiedOwnManualSource} from '../../assets/own-manual-source-model.js';

export const MANUAL_PERIOD='2026-08';
const contract=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
const group=n=>'10000000-0000-4000-8000-'+String(400+n).padStart(12,'0');
/**
 * `people`: [{legajo, name, dni, sector, agreement, jurisdiction, monthly:[[código, naturaleza, importe]…], supplementary:[…]…}]
 * Naturalezas: remuneration, non_remuneration, deduction, employer_contribution, auxiliary.
 */
export function manualInput(people){
 const base=fixtureInput('all'),template=base.receipts[0],details=[],receipts=[];
 OWN_MANUAL_TYPES.forEach((type,t)=>{
  const detail={...structuredClone(base.details[0]),liquidationType:type,groups:[],captures:[],rows:[]};details.push(detail);
  const members=people.map((person,i)=>({person,i})).filter(({person})=>Array.isArray(person[type]));
  if(!members.length)return;
  const receipt=structuredClone(template),s=receipt.snapshot,sample=s.employees[0];
  receipt.groupId=receipt.id=group(t);receipt.body.liquidationType=type;s.liquidationType=type;
  s.employees=members.map(({person,i})=>({...structuredClone(sample),contractId:contract(i+1),employeeNumber:person.legajo,agreementCode:person.agreement??'1',departmentCode:person.sector??'1',
   jurisdiction:person.jurisdiction===null?sample.jurisdiction&&{code:null,basis:'not_captured',sourceSha256:null}:{...sample.jurisdiction,code:person.jurisdiction??'42'}}));
  s.concepts=members.flatMap(({person},k)=>person[type].map(([code,nature,amount])=>entityRow(s.employees[k],String(code),nature,amount)));
  s.employeeCount=s.populationCount=s.employees.length;
  detail.groups=[{...structuredClone(base.details[0].groups[0]),id:receipt.groupId,employeeCount:s.employees.length,populationCount:s.employees.length}];
  receipts.push(receipt);
 });
 // Cada foto se sella contra su propio detalle de cierres.
 for(const receipt of receipts)rehashEntityFixture({details:[details.find(d=>d.liquidationType===receipt.snapshot.liquidationType)],receipts:[receipt]});
 return {details,receipts};
}
export function manualRoster(people,extra={}){
 const rows=people.map((person,i)=>row(i+1,{contractId:contract(i+1),legajo:person.legajo,name:person.name??'PERSONA INVENTADA '+(i+1),dni:person.dni??String(20000001+i),
  cuil:person.cuil??'20'+String(person.dni??20000001+i).padStart(8,'0')+'6',sexCode:person.sex??null,birthDate:person.birthDate??'1990-01-01',startDate:person.startDate??'2020-03-01',
  jurisdictionCode:person.rosterJurisdiction===undefined?(person.jurisdiction??'42'):person.rosterJurisdiction,...(person.roster??{})}));
 return roster(rows.length,{rows,...extra});
}
export async function manualSource(people,period=MANUAL_PERIOD){
 const input=manualInput(people),details=[],receipts=[];
 for(const d of input.details)details.push(await verifiedOwnCloseDetail(d));
 for(const r of input.receipts)receipts.push(await verifiedOwnCloseReceipt(r));
 const directory=nativeRoster(manualRoster(people));
 return {source:await verifiedOwnManualSource(period,details,receipts,directory),input,details,receipts,roster:directory};
}
