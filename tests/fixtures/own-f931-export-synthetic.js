// Cierres, identidad y censo fiscal exclusivamente sintéticos, coherentes entre sí, para la exportación F.931.
import {ownArtFixture,rehashArtFixture} from './own-art-report-synthetic.js';
import {reportFixture,rehashReportFixture} from './own-payroll-report-synthetic.js';
import {syntheticFiscalFactsDefinition} from './own-fiscal-facts-synthetic.js';
import {uid} from './own-payroll-program-synthetic.js';
import {prepareOwnF931} from '../../assets/own-f931-preparation-model.js';
import {fiscalFactsHash,FISCAL_FACT_FIELDS} from '../../assets/own-fiscal-facts-model.js';
export async function ownF931ExportSources(count=6,{facts=true,mutate=null}={}){
 const art=ownArtFixture(count),group=art.content.groups[0],s=group.snapshot;
 for(const [i,e] of s.employees.entries()){const agreement=i%2?'5':'1';for(const r of s.concepts.filter(r=>r.contractId===e.contractId))r.agreementCode=agreement;e.agreementCode=agreement;}
 mutate?.(s);rehashArtFixture(art);
 const report=reportFixture(count);report.receipts=[group];rehashReportFixture(report);
 const period=s.period,params={period,presentationDate:period+'-28',types:[s.liquidationType]},rows=[];
 if(facts)for(const [i,e] of s.employees.entries()){const definition=syntheticFiscalFactsDefinition();definition.fields=Object.fromEntries(FISCAL_FACT_FIELDS.map(n=>[n,n===3?'1':n===4?String(i%3):null]));
  rows.push({contractId:e.contractId,configuration:{version:'a'.repeat(64),revision:1,definition,proposalId:uid(i+9000),approvalId:uid(i+10000),identityToken:'a'.repeat(64),sourceVersion:'d'.repeat(64)},source:{version:'d'.repeat(64),period,fullPeriod:true,subject:{contractId:e.contractId,registrationId:uid(i+8000),legajo:'ACTUAL-'+i,employeeName:'Nombre actual exclusivamente sintético '+i,identityToken:'a'.repeat(64),sourceCutoff:null,origin:'MUNICONTROL',registeredAt:'2026-09-01T12:00:00Z'}},current:true});}
 rows.sort((a,b)=>a.contractId.localeCompare(b.contractId));
 const census={version:'own-fiscal-census.v1',period,scopeVersion:'a'.repeat(64),stateVersion:await fiscalFactsHash(rows),rows,complete:true,payrollCalculated:false,payrollPosted:false};
 return {art,report,params,census,prep:await prepareOwnF931(params,report.details,report.receipts,census)};
}
