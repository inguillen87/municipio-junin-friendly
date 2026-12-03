// Datos enteramente inventados para «Archivos para OSEP y Seguro Mutual» desde cierres propios. Ninguna persona real.
// Parte del cierre sintético de Cajas (un cierre vigente, cuatro legajos: dos en la jurisdicción 42 y dos en la 55) y le
// agrega haberes, los conceptos de OSEP y de seguro mutual, arraigo, garantía, mayor dedicación y los totales 993/994.
import {fixtureInput} from './own-cajas-fixture-api.js';
import {roster,row} from './native-roster-synthetic.js';
import {entityRow,rehashEntityFixture} from './own-entity-export-synthetic.js';

// legajo, repartición, nombre, documento, nacimiento, ingreso
export const AGENCY_PEOPLE=Object.freeze([
 ['1001','1','MUÑOZ, DEMO ÁNGEL','20111222','1980-02-29','2005-03-01'],
 ['15','27','PERSONA SINTÉTICA CON UN NOMBRE LARGUÍSIMO QUE SE CORTA','20111223','1975-12-31','1999-07-15'],
 ['7','1305','Ñandú, Inés','5111224','1990-01-01','2020-10-05'],
 ['230','4','SIN SEGURO, DEMO','20111225','1968-06-30','1990-01-02'],
]);
// Por legajo (en el orden de arriba): [código, naturaleza, importe]. Lo que no figura, la persona no lo tiene liquidado.
export const AGENCY_CONCEPTS=Object.freeze([
 [['101','remuneration','500000.00'],['701','employer_contribution','30000.00'],['601','deduction','25000.00'],['602','deduction','100.00'],['608','deduction','50.50'],
  ['604','deduction','10.00'],['682','deduction','5.00'],['685','deduction','7.25'],['606','deduction','1200.00'],['607','deduction','800.00'],['612','deduction','300.00'],
  ['666','deduction','55.00'],['97','remuneration','15000.00'],['195','non_remuneration','2500.75'],['993','auxiliary','515112.61'],['994','auxiliary','2520.75']],
 [['101','remuneration','400000.00'],['701','employer_contribution','24000.00'],['601','deduction','20000.00'],['603','deduction','321.00'],['605','deduction','1.01'],
  ['604','deduction','10.00'],['685','deduction','7.25'],['606','deduction','1200.00'],['612','deduction','300.00'],['195','non_remuneration','99.90'],['993','auxiliary','400112.61']],
 [['101','remuneration','300000.00'],['701','employer_contribution','18000.00'],['601','deduction','15000.00'],['683','deduction','2.00'],['684','deduction','3.00'],
  ['604','deduction','10.00'],['685','deduction','7.25'],['606','deduction','1200.00'],['97','remuneration','0.00'],['993','auxiliary','300112.61'],['994','auxiliary','20.00']],
 [['101','remuneration','200000.00'],['993','auxiliary','200112.61'],['994','auxiliary','20.00']],
]);
/** `change(snapshot, input)` permite alterar la foto antes de sellarla. */
export function agencyInput(change=null){
 const input=fixtureInput('all'),s=input.receipts[0].snapshot;
 s.employees.forEach((e,i)=>{
  const [legajo,department]=AGENCY_PEOPLE[i];
  for(const r of s.concepts)if(r.contractId===e.contractId){r.employeeNumber=legajo;r.departmentCode=department;}
  e.employeeNumber=legajo;e.departmentCode=department;
  for(const [code,nature,amount] of AGENCY_CONCEPTS[i])s.concepts.push(entityRow(e,code,nature,amount));
 });
 change?.(s,input);
 return rehashEntityFixture(input);
}
/** Padrón propio completo que corresponde a la foto. `patch(i)` altera la fila i. */
export function agencyRoster(input,patch=()=>({}),extra={}){
 const rows=input.receipts[0].snapshot.employees.map((e,i)=>{
  const [legajo,,name,dni,birthDate,startDate]=AGENCY_PEOPLE[i];
  return row(i+1,{contractId:e.contractId,legajo,name,dni,cuil:'20'+dni.padStart(8,'0')+'6',birthDate,startDate,jurisdictionCode:e.jurisdiction?.code??null,...patch(i)});
 });
 return roster(rows.length,{rows,...extra});
}
export {entityRow as agencyRow};
