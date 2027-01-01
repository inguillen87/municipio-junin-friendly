import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {calculatedWhen,confirmButtonLabel,confirmSummary,dateTimeEs,periodLabelEs} from '../assets/batch-confirm-model.js';
import {monthChoices,validPeriod} from '../assets/month-select.js';
import {groupNet,runConfirmGroups,runConfirmHref,runConfirmMeta,runConfirmTitle,runsToInspect} from '../assets/run-confirm-model.js';
import {APPROVAL_SOURCES} from '../assets/approvals-inbox-model.js';

const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const totals=ids=>ids.map(c=>({contractId:c,gross:'1000.10',deduction:'200.05',net:'800.05'}));

test('mes en castellano sin depender del navegador', () => {
 assert.equal(periodLabelEs('2026-11'),'noviembre de 2026');assert.equal(periodLabelEs('2026-13'),'2026-13');
 const c=monthChoices(new Date(2026,11,3));assert.equal(c[0],'2027-03');assert.equal(c.at(-1),'2024-12');assert.ok(c.includes('2026-11'));
 assert.equal(validPeriod('2026-11'),true);assert.equal(validPeriod('2026-00'),false);
 assert.match(dateTimeEs('2026-11-27T12:05:00Z'),/^\d\d\/11\/2026 \d\d:05$/);
});

test('el resumen de Confirmar separa lo que confirma esta cuenta de lo que calculó ella misma', () => {
 const targets=[{run:{id:id(1),createdAt:'2026-11-27T12:00:00Z'},command:'confirm',contractIds:[id(11),id(12)]},{run:{id:id(2),createdAt:'2026-11-27T13:00:00Z'},command:'cancel',contractIds:[id(13)]}];
 const roster=[{contractId:id(11),legajo:'1010',name:'PERSONA A'},{contractId:id(12),legajo:'1002',name:'PERSONA B'},{contractId:id(13),legajo:'1003',name:'PERSONA C'}];
 const s=confirmSummary(targets,new Map([[id(1),totals([id(11),id(12)])],[id(2),totals([id(13)])]]),roster);
 assert.equal(s.others.count,2);assert.equal(s.others.total.net,'1600.10');assert.equal(s.others.total.gross,'2000.20');assert.equal(s.others.missing,0);
 assert.deepEqual(s.others.rows.map(r=>r.legajo),['1002','1010']);assert.equal(s.mine.count,1);assert.equal(s.mine.total.net,'800.05');
 assert.match(confirmButtonLabel(2,s.others),/^Confirmar 2 personas · neto \$\s?1\.600,10$/);
 assert.match(calculatedWhen(s.others),/^Calculado el \d\d\/11\/2026 \d\d:00$/);
 const partial=confirmSummary(targets,new Map(),roster);assert.equal(partial.others.missing,2);assert.equal(confirmButtonLabel(2,partial.others),'Confirmar 2 personas','sin neto incompleto');
});

test('tarjetas «Confirmar CONVENIO · mes · neto» con lecturas livianas', () => {
 const runs=[{id:id(1),period:'2026-11',liquidationType:'monthly',createdAt:'2026-11-27T12:00:00Z'},{id:id(2),period:'2026-11',liquidationType:'monthly',createdAt:'2026-11-28T12:00:00Z'},{id:id(3),period:'2026-09',liquidationType:'monthly',createdAt:'2026-09-28T12:00:00Z'},{id:id(4),period:'2026-10',liquidationType:'monthly',createdAt:'2026-10-28T12:00:00Z',canConsult:false},{id:id(5),period:'2026-10',liquidationType:'monthly',createdAt:'2026-10-28T12:00:00Z'}];
 assert.deepEqual(runsToInspect(runs).map(r=>r.id),[id(2),id(1),id(5)]);
 const roster=[{contractId:id(11),agreement:'CONCEJAL'},{contractId:id(12),agreement:'CONCEJAL'},{contractId:id(13),agreement:'PERSONAL'}];
 const groups=runConfirmGroups([
  {run:runs[1],employees:[{contractId:id(11),state:'calculated',allowedCommands:['confirm']},{contractId:id(13),state:'calculated',allowedCommands:['cancel']}]},
  {run:runs[0],employees:[{contractId:id(11),state:'calculated',allowedCommands:['confirm']},{contractId:id(12),state:'calculated',allowedCommands:['confirm']}]},
  {run:runs[4],employees:[{contractId:id(12),state:'confirmed',allowedCommands:['annul']}]}],roster);
 assert.deepEqual(groups.map(g=>[g.agreement,g.people,g.confirmable,g.mine]),[['CONCEJAL',2,2,0],['PERSONAL',1,0,1]]);
 const g=groups[0];assert.equal(runConfirmTitle(g),'Confirmar CONCEJAL · noviembre 2026');
 assert.equal(groupNet(g,new Map([[id(2),totals([id(11)])],[id(1),totals([id(12)])]])),'1600.10');assert.equal(groupNet(g,new Map()),null);
 assert.match(runConfirmTitle(g,'1600.10'),/^Confirmar CONCEJAL · noviembre 2026 · neto \$\s?1\.600,10$/);
 assert.equal(runConfirmMeta(g),'Mensual · 2 personas calculadas sin confirmar');
 assert.equal(runConfirmHref(g),'/nomina?periodo=2026-11&tipo=monthly&convenio=CONCEJAL&tarea=confirmar#calculo');
});

test('la bandeja lleva a aprobar familia y encuadre a su pantalla, y Liquidar acepta el enlace directo', () => {
 const by=Object.fromEntries(APPROVAL_SOURCES.map(s=>[s.key,s]));
 assert.equal(by.family.href,'/nomina#familia');assert.equal(by.classification.href,'/nomina#encuadre');
 const fam=by.family.pick({data:{proposals:[{status:'pending',canReview:true,itemCount:3,createdAt:'2026-11-02T10:00:00Z',authorLabel:'Preparó'},{status:'approved'}]}});
 assert.equal(fam.count,1);assert.equal(fam.reviewable,1);assert.equal(fam.items[0].what,'3 contratos');
 const cls=by.classification.pick({data:{proposals:[{legajo:'77',agreementCode:'5',categoryCode:'12',period:'2026-11',canReview:false,authorLabel:'X',createdAt:'2026-11-01T00:00:00Z'}]}});
 assert.equal(cls.count,1);assert.equal(cls.reviewable,0);assert.equal(cls.items[0].what,'Legajo 77 · convenio 5 · categoría 12 · noviembre 2026');
 const calc=fs.readFileSync('assets/payroll-batch-calc.js','utf8');
 assert.match(calc,/link\.get\('tarea'\)/);assert.match(calc,/Esto lo calculaste vos: lo/);assert.match(calc,/\$\('period'\)\.addEventListener\('change', \(\) => \{ offerExcluded\(\); saveForm\(\);/);
 assert.match(fs.readFileSync('assets/approvals-inbox.js','utf8'),/'Ir a aprobar \(' \+ mineCount \+ '\)'/);
});

test('antes de confirmar: detecta un cálculo más nuevo de alguien del grupo', async () => {
  const { newerRunFor } = await import('../assets/run-confirm-model.js');
  const group = { period: '2026-12', liquidationType: 'vacation', runs: new Map([['r1', ['a', 'b']]]), runMeta: [{ id: 'r1', createdAt: '2026-12-07T10:00:00Z' }] };
  const states = { r2: [{ contractId: 'b', state: 'calculated' }], r3: [{ contractId: 'z', state: 'calculated' }], r0: [{ contractId: 'a', state: 'calculated' }] };
  const runs = [
    { id: 'r1', period: '2026-12', liquidationType: 'vacation', createdAt: '2026-12-07T10:00:00Z' },
    { id: 'r0', period: '2026-12', liquidationType: 'vacation', createdAt: '2026-12-07T09:00:00Z' },
    { id: 'r3', period: '2026-12', liquidationType: 'vacation', createdAt: '2026-12-07T12:00:00Z' },
    { id: 'rx', period: '2026-12', liquidationType: 'monthly', createdAt: '2026-12-07T12:00:00Z' },
  ];
  const statesOf = async id => states[id] ?? [{ contractId: 'a' }];
  assert.equal(await newerRunFor(group, runs, statesOf), null, 'lo viejo o de otro tipo no frena');
  runs.push({ id: 'r2', period: '2026-12', liquidationType: 'vacation', createdAt: '2026-12-07T11:00:00Z' });
  assert.deepEqual(await newerRunFor(group, runs, statesOf), { count: 1, at: '2026-12-07T11:00:00Z' });
});
