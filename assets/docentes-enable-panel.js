// «Habilitar convenios docentes» (5, 12, 13 y 14): un botón que hace el paso que falta, en orden.
// 1) Propone en el maestro los importes docentes y las definiciones de conceptos que faltan.
// 2) Cuando el maestro está aprobado, propone el programa con las reglas docentes verificadas contra GRH.
// Nada se aplica solo: cada propuesta la aprueba otra persona en «Aprobar todo». No liquida ni paga.
import {readSalaryBootstrap} from './native-salary-stream-model.js';
import {salaryCommand, salaryRowKey} from './native-salary-catalog-model.js';
import {ownProgramBootstrap, ownProgramCommand} from './own-payroll-program-model.js';

const AGREEMENTS = ['5', '12', '13', '14'];
const canon = v => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v);
async function sha256(text) { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))), b => b.toString(16).padStart(2, '0')).join(''); }
async function getJson(url) {
  const r = await fetch(url, {credentials: 'same-origin', cache: 'no-store', headers: {Accept: 'application/json'}});
  const j = await r.json().catch(() => null);
  if (!r.ok || j?.ok === false) throw Object.assign(new Error(j?.error || 'No se pudo leer.'), {status: r.status, code: j?.code});
  return j?.data ?? j;
}
async function post(url, payload) {
  const key = crypto.randomUUID();
  for (let a = 0; a < 5; a++) {
    const r = await fetch(url, {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json', Accept: 'application/json', 'Idempotency-Key': key}, body: JSON.stringify({operation: 'command', payload})});
    const j = await r.json().catch(() => null);
    if (/BUSY/.test(j?.code || '')) { await new Promise(z => setTimeout(z, 2000)); continue; }
    if (!r.ok || !j?.ok) throw Object.assign(new Error(j?.error || 'No se pudo registrar la propuesta.'), {code: j?.code});
    return j.data;
  }
  throw new Error('Hay otra operación en curso. Probá de nuevo en un momento.');
}
const readSalary = () => readSalaryBootstrap(async (index, snapshot) => { const q = new URLSearchParams({resource: 'stream', page: String(index)}); if (snapshot) q.set('snapshot', snapshot); return getJson('/api/internal-native-salary?' + q); });

/** Estado: qué falta (maestro, programa o nada) y si hay propuestas pendientes. */
export async function docentesState(delta) {
  const salary = await readSalary();
  const have = new Set(salary.catalog.items.map(salaryRowKey));
  const missing = delta.catalog.filter(x => !have.has(salaryRowKey(x)));
  const salaryPending = salary.proposals.some(p => p.status === 'pending');
  const programme = ownProgramBootstrap(await getJson('/api/internal-own-payroll-program?resource=bootstrap'));
  const def = programme.program.definition;
  const present = AGREEMENTS.filter(a => def?.rules.some(r => r.agreementCode === a));
  const programPending = programme.proposals.some(p => p.status === 'pending');
  return {salary, programme, missing, salaryPending, programPending, present};
}

export async function proposeSalary(state) {
  const {salary, missing} = state;
  if (!missing.length) return null;
  const payload = salaryCommand({command: 'propose', scopeVersion: salary.scopeVersion, baseVersion: salary.catalog.version, classificationVersion: salary.classification.version, proposalId: null, proposalSha256: null,
    items: [...salary.catalog.items, ...missing], reviewConfirmed: false,
    reason: 'Convenios docentes 5, 12, 13 y 14 desde noviembre 2026: importes de catego de GRH (adicional docente SUEL_10, jornada completa GARA_10, adicional directivo ADIC_10) y definiciones de sus conceptos. Verificado contra GRH noviembre.'});
  return post('/api/internal-native-salary', payload);
}

export async function proposeProgram(state, delta) {
  const {programme} = state;
  const live = programme.program.definition;
  if (!live) throw new Error('No hay programa vigente.');
  if (AGREEMENTS.some(a => live.rules.some(r => r.agreementCode === a))) throw new Error('El programa ya tiene reglas de convenios docentes; no se agregan dos veces.');
  const template = await sha256(live.rules.filter(r => r.agreementCode === '6').map(canon).sort().join('\n'));
  if (template !== delta.templateSha256) throw new Error('Cambiaron las reglas del convenio 1/6 desde que se armó el paquete docente. Hay que regenerarlo antes de proponer.');
  const def = structuredClone(live);
  for (const [k, rows] of Object.entries(delta.collections)) { if (!rows.length) continue; def[k] = [...(def[k] ?? []), ...structuredClone(rows)]; }
  def.periodParticipation = {...def.periodParticipation, treatments: [...def.periodParticipation.treatments, ...structuredClone(delta.treatments)]};
  const payload = ownProgramCommand({command: 'propose', scopeVersion: programme.scopeVersion, baseVersion: programme.program.version, salaryVersion: programme.salaryCatalog.version, proposalId: null, proposalSha256: null, program: def, reviewConfirmed: false,
    reason: 'Convenios docentes 5, 12, 13 y 14 desde noviembre 2026 con las fórmulas de GRH (codliq 29/11). Laboratorio: C5 163/164 idénticos, C12 idéntico, C13 y C14 con 4 y 3 diferencias documentadas.'}, programme.salaryCatalog.items);
  return post('/api/internal-own-payroll-program', payload);
}

export function mountDocentesEnable(host) {
  if (!host || host.dataset.docMounted) return null; host.dataset.docMounted = '';
  host.className = 'mc-quick-approvals';
  host.innerHTML = '<header><h3>Habilitar convenios docentes</h3><p>Prepara lo que falta para liquidar los convenios 5, 12, 13 y 14 en MuniControl. Cada paso queda pendiente hasta que otra persona lo apruebe en «Aprobar todo».</p></header>'
    + '<div class="mc-quick-row"><button type="button" class="button" data-doc-go>Revisar y preparar el paso que falta</button></div><p role="status" aria-live="polite" data-doc-status></p>';
  const $ = s => host.querySelector('[data-doc-' + s + ']');
  const status = t => { $('status').textContent = t; };
  let busy = false;
  $('go').addEventListener('click', async () => {
    if (busy) return; busy = true; $('go').disabled = true;
    try {
      status('Leyendo el paquete docente, el maestro y el programa…');
      const delta = (await import('./docentes-2026-11-data.js')).default;
      const st = await docentesState(delta);
      if (st.present.length === AGREEMENTS.length) { status('Listo: el programa ya tiene los convenios 5, 12, 13 y 14.'); return; }
      if (st.missing.length) {
        if (st.salaryPending) { status('Hay una propuesta del maestro pendiente. Que otra persona la apruebe en «Aprobar todo» y volvé a tocar el botón.'); return; }
        await proposeSalary(st);
        status('Paso 1 de 2 listo: se propusieron ' + st.missing.length + ' definiciones e importes docentes en el maestro. Que otra persona los apruebe en «Aprobar todo»; después volvé a tocar este botón.');
        return;
      }
      if (st.programPending) { status('Hay una propuesta de programa pendiente. Que otra persona la apruebe o la descarte en «Aprobar todo» y volvé a tocar el botón.'); return; }
      await proposeProgram(st, delta);
      status('Paso 2 de 2 listo: se propuso el programa con los convenios docentes. Cuando otra persona lo apruebe en «Aprobar todo», ya se pueden calcular.');
    } catch (e) { status(e.message || 'No se pudo completar el paso.'); } finally { busy = false; $('go').disabled = false; }
  });
  return host;
}
