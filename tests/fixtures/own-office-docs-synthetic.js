// Datos enteramente inventados para los documentos del expediente (planilla, informe, resumen, listado).
// Ninguna persona, documento, cuenta ni importe real. Los totales esperados de las pruebas están calculados a mano
// a partir de esta tabla.
import {ownOfficeSource} from '../../assets/own-office-docs-model.js';

const c=(code,label,nature,amount,quantity=null)=>({code,label,nature,unit:'money',amount,quantity});
const q=(n,unit,suffix='')=>({text:String(n)+suffix,unit,numerator:String(n),denominator:'1'});
const totals=(remuneration,non_remuneration,deduction,employer_contribution,gross,net)=>({remuneration,non_remuneration,deduction,employer_contribution,gross,net});
const NONE={workedDays:null,category:null,positionStructure:null,jobTitle:null,startDate:null,account:null};

export const OFFICE_NAMES={departments:{'3':'TALLER DE PRUEBA','12':'ESCUELA INVENTADA','17':'JARDIN DE ENSAYO'},agreements:{'1':'PLANTA DE PRUEBA','5':'DOCENTES DE PRUEBA'}};
export function officeRecords(){
 return [
  {period:'2026-08',type:'monthly',jurisdiction:'42',departmentCode:'3',agreementCode:'1',employeeNumber:'101',dni:'90000003',cuil:'27900000035',name:'PRUEBA, ANA INVENTADA',
   totals:totals('1200.50','100.00','204.09','213.13','1300.50','1096.41'),
   facts:{workedDays:'30 d',category:'9-Z · CLASE DE PRUEBA',positionStructure:'71000009 TEMPORARIOS DE PRUEBA',jobTitle:'AUXILIAR',startDate:'2015-03-01',account:'BANCO DE PRUEBA · Caja de ahorro · ***4321 · ARS'},
   concepts:[c('1','BASICO DE PRUEBA','remuneration','1000.00',q(30,'days',' d')),c('48','ANTIGUEDAD','remuneration','200.50',q(10,'years')),c('301','HIJO/S','non_remuneration','70.00',q(2,'units')),c('550','BONO DE PRUEBA','non_remuneration','30.00'),
    c('600','JUBILACION DE PRUEBA','deduction','132.06'),c('601','OBRA SOCIAL DE PRUEBA','deduction','72.03'),c('701','PATRONAL OBRA SOCIAL','employer_contribution','84.04'),c('703','PATRONAL JUBILACION','employer_contribution','129.09')]},
  {period:'2026-08',type:'monthly',jurisdiction:'42',departmentCode:'3',agreementCode:'1',employeeNumber:'102',dni:'90000001',cuil:null,name:'ENSAYO, BRUNO INVENTADO',
   totals:totals('800.00','0.00','136.00','142.02','800.00','664.00'),facts:{...NONE,workedDays:'30 d'},
   concepts:[c('1','BASICO DE PRUEBA','remuneration','800.00',q(30,'days',' d')),c('600','JUBILACION DE PRUEBA','deduction','88.00'),c('601','OBRA SOCIAL DE PRUEBA','deduction','48.00'),c('701','PATRONAL OBRA SOCIAL','employer_contribution','56.00'),c('703','PATRONAL JUBILACION','employer_contribution','86.02')]},
  {period:'2026-08',type:'monthly',jurisdiction:'42',departmentCode:'12',agreementCode:'5',employeeNumber:'103',dni:'90000002',cuil:null,name:'FICTICIA, CARLA',
   totals:totals('500.25','35.00','155.03','88.81','535.25','380.22'),facts:NONE,
   concepts:[c('1','BASICO DE PRUEBA','remuneration','500.25'),c('306','ESCOLARIDAD','non_remuneration','35.00'),c('600','JUBILACION DE PRUEBA','deduction','55.03'),c('618','CUOTA VIVIENDA DE PRUEBA','deduction','100.00'),c('701','PATRONAL OBRA SOCIAL','employer_contribution','35.02'),c('703','PATRONAL JUBILACION','employer_contribution','53.79')]},
  {period:'2026-08',type:'monthly',jurisdiction:'55',departmentCode:'17',agreementCode:'5',employeeNumber:'200',dni:'90000010',cuil:null,name:'SIMULADO, DARIO',
   totals:totals('900.00','0.00','99.00','159.78','900.00','801.00'),facts:NONE,
   concepts:[c('1','BASICO DE PRUEBA','remuneration','900.00'),c('600','JUBILACION DE PRUEBA','deduction','99.00'),c('701','PATRONAL OBRA SOCIAL','employer_contribution','63.00'),c('703','PATRONAL JUBILACION','employer_contribution','96.78')]},
  {period:'2026-08',type:'vacation',jurisdiction:'42',departmentCode:'3',agreementCode:'1',employeeNumber:'101',dni:'90000003',cuil:'27900000035',name:'PRUEBA, ANA INVENTADA',
   totals:totals('0.00','400.00','24.00','28.00','400.00','376.00'),facts:NONE,
   concepts:[c('550','BONO DE PRUEBA','non_remuneration','400.00'),c('601','OBRA SOCIAL DE PRUEBA','deduction','24.00'),c('701','PATRONAL OBRA SOCIAL','employer_contribution','28.00')]},
 ];
}
export const OFFICE_ISSUER={name:'MUNICIPIO DE ENSAYO SINTETICO',taxId:'30990000007',address:'CALLE INVENTADA 123'};
export function officeSource(change=records=>records,coverage=[{period:'2026-08',type:'monthly',closed:4,included:4},{period:'2026-08',type:'vacation',closed:1,included:1}]){
 return ownOfficeSource({issuer:OFFICE_ISSUER,paymentDate:'2026-09-03',records:change(officeRecords())??officeRecords(),coverage,origin:['emisión sintética']});
}
