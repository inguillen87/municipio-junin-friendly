import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {FAMILY_LEGAJO_CSV_HEADER,readFamilyLegajoFile,familyLegajoSelection,familyLegajoDraft,familyLegajoSummary} from '../assets/own-contract-family-payroll-facts-legajo-file.js';
import {FAMILY_FACT_FIELDS} from '../assets/own-contract-family-payroll-facts-workspace.js';
import {FAMILY_SELECTED_VERSION,prepareFamilySelected,familySelectedCommand} from '../assets/own-contract-family-payroll-facts-selection.js';
import {syntheticFamilySource,familyHash,familyReason} from './fixtures/own-contract-family-payroll-facts-synthetic.js';

// Datos exclusivamente sintéticos: legajos QA-n del fixture compartido.
const header=FAMILY_LEGAJO_CSV_HEADER.join(';');
const zeros=FAMILY_FACT_FIELDS.map(()=>'0');
const line=(legajo,q=zeros,tail=['0','1','0','2026-10-31','Constancia exclusivamente sintética QA'])=>[legajo,...q,...tail].join(';');
const file=(...lines)=>'﻿'+[header,...lines].join('\r\n')+'\r\n';
const catalog=(n=4)=>syntheticFamilySource(n).subjects;
const bootFor=(ids,source=syntheticFamilySource(4))=>({version:FAMILY_SELECTED_VERSION,period:'2026-10',contractIds:ids,scopeVersion:familyHash,
 source:{version:source.version,subjects:source.subjects.filter(s=>ids.includes(s.contractId))},configuration:{version:familyHash,items:[],records:[]},proposals:[],legacyPendingProposals:[],
 permissions:{canPropose:true,canReview:false},complete:true,payrollCalculated:false,payrollPosted:false});

test('el encabezado es el de la plantilla completa sin las dos identidades internas',()=>{
 assert.equal(FAMILY_LEGAJO_CSV_HEADER[0],'legajo');assert.equal(FAMILY_LEGAJO_CSV_HEADER.length,1+12+5);
 assert.deepEqual(FAMILY_LEGAJO_CSV_HEADER.slice(1,13),FAMILY_FACT_FIELDS.map(f=>f.column));
});

test('cero declarado, cantidad y sin informar llegan distintos a la declaración',()=>{
 const q=[...zeros];q[1]='2';q[3]='';
 const rows=readFamilyLegajoFile(file(line('QA-1',q),line('QA-2')),'2026-10');
 assert.equal(rows.length,2);assert.equal(rows[0].definition.quantities.children,'2');assert.equal(rows[0].definition.quantities.prenatal,null);assert.equal(rows[0].definition.quantities.spouse,'0');
 assert.deepEqual(rows[0].definition.tariffSelection,{region:'1',semesterAverage:'0'});
 assert.deepEqual(familyLegajoSummary(rows),{rows:2,withLoads:1,zero:1,notReported:0});
});

test('se lee el archivo entero o nada: cabecera, columnas, repetidos, valores y fechas',()=>{
 assert.throws(()=>readFamilyLegajoFile('contrato;'+header+'\r\n','2026-10'),/cabecera/);
 assert.throws(()=>readFamilyLegajoFile(file(line('QA-1'),line('QA-1')),'2026-10'),e=>e.issues[0].message.includes('repetido'));
 assert.throws(()=>readFamilyLegajoFile(file('QA-1;0;0'),'2026-10'),e=>/columnas/.test(e.issues[0].message));
 const bad=[...zeros];bad[0]='-1';const issue=pattern=>e=>/No se cargó ninguna fila/.test(e.message)&&pattern.test(e.issues[0].message);
 assert.throws(()=>readFamilyLegajoFile(file(line('QA-1',bad)),'2026-10'),issue(/sin informar no equivale a cero/));
 assert.throws(()=>readFamilyLegajoFile(file(line('QA-1',zeros,['0','1','0','2026-11-30','Constancia sintética'])),'2026-10'),issue(/constancia/));
 assert.throws(()=>readFamilyLegajoFile(file(line('QA-1',zeros,['0','1','0','2026-10-31',''])),'2026-10'),issue(/constancia/));
 assert.throws(()=>readFamilyLegajoFile(file(),'2026-10'),/no trae legajos/);
 assert.throws(()=>readFamilyLegajoFile(file('"QA-1'),'2026-10'),/sin cerrar/);
});

test('celdas entre comillas, punto y coma en la constancia y promedio con coma decimal',()=>{
 const rows=readFamilyLegajoFile(file(line('QA-1',zeros,['0','1','850000,5','2026-10-31','"Constancia; sintética ""QA"""'])),'2026-10');
 assert.equal(rows[0].definition.documentReference,'Constancia; sintética "QA"');assert.equal(rows[0].definition.tariffSelection.semesterAverage,'850000.5');
});

test('cada legajo se ubica en el padrón; los ausentes se informan y no se agregan; un legajo con dos contratos detiene',()=>{
 const rows=readFamilyLegajoFile(file(line('QA-3'),line('QA-1'),line('QA-99')),'2026-10');
 const sel=familyLegajoSelection(catalog(),rows);
 assert.deepEqual(sel.contractIds,[catalog()[0].contractId,catalog()[2].contractId]);assert.deepEqual(sel.missing.map(r=>r.legajo),['QA-99']);
 const twice=catalog();twice[1]={...twice[1],legajo:'QA-1'};
 assert.throws(()=>familyLegajoSelection(twice,rows),/más de un contrato/);
});

test('el borrador usa identidades y orden de la consulta y pasa por la misma propuesta de la selección',()=>{
 const q=[...zeros];q[0]='1';
 const rows=readFamilyLegajoFile(file(line('QA-2',q),line('QA-1')),'2026-10'),sel=familyLegajoSelection(catalog(),rows);
 const b=bootFor(sel.contractIds),draft=familyLegajoDraft(b,sel);
 assert.deepEqual(draft.map(r=>r.contractId),sel.contractIds);assert.equal(draft[1].definition.quantities.spouse,'1');
 const body=prepareFamilySelected(b,draft,familyReason);familySelectedCommand(body);assert.equal(body.items.length,2);
 const other=bootFor([catalog()[0].contractId]);assert.throws(()=>familyLegajoDraft(other,sel),/no corresponde/);
 const moved=bootFor(sel.contractIds);moved.source.subjects[0].legajo='QA-7';assert.throws(()=>familyLegajoDraft(moved,sel),/cambió/);
});

test('volver a leer el mismo archivo da exactamente la misma propuesta (sin duplicar nada)',()=>{
 const text=file(line('QA-1'),line('QA-2'));
 const once=()=>{const sel=familyLegajoSelection(catalog(),readFamilyLegajoFile(text,'2026-10'));return prepareFamilySelected(bootFor(sel.contractIds),familyLegajoDraft(bootFor(sel.contractIds),sel),familyReason);};
 assert.deepEqual(once(),once());
});

test('la pantalla «Declarar para quienes elegís» ofrece el archivo por legajo y lo publica la compilación',()=>{
 const panel=fs.readFileSync(new URL('../assets/own-contract-family-payroll-facts-selection-panel.js',import.meta.url),'utf8');
 assert.match(panel,/data-family-selected-file-read/);assert.match(panel,/readFamilyLegajoFile\(text,catalog\.period\)/);assert.match(panel,/familyLegajoDraft\(b,sel\)/);
 const build=fs.readFileSync(new URL('../scripts/build-friendly.mjs',import.meta.url),'utf8');
 assert.match(build,/'assets\/own-contract-family-payroll-facts-legajo-file\.js'/);
});
