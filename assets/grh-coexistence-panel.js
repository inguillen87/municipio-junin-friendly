// «Convivencia con GRH (redondeo)»: propone en el programa el redondeo como GRH (centavos y precisión simple) en todos
// los convenios liquidados desde el mes elegido, o lo apaga al dejar GRH. Arma el programa completo y lo manda por
// partes si supera un envío (308): nadie escribe texto a mano. La propuesta la aprueba otra persona en «Aprobar todo».
import {ownProgramBootstrap, ownProgramCommand} from './own-payroll-program-model.js';
import {postOwnProgramCommand, ownProgramSender} from './own-program-proposal-parts.js';
import {grhCoexistenceProgram, grhCoexistenceState, GRH_COEXISTENCE_AGREEMENTS, GRH_COEXISTENCE_FROM, GRH_COEXISTENCE_LABEL} from './grh-coexistence-compose.js';

async function getJson(url) {
  const r = await fetch(url, {credentials: 'same-origin', cache: 'no-store', headers: {Accept: 'application/json'}});
  const j = await r.json().catch(() => null);
  if (!r.ok || j?.ok === false) throw Object.assign(new Error(j?.error || 'No se pudo leer.'), {status: r.status, code: j?.code});
  return j?.data ?? j;
}

/** Arma y manda la propuesta. `on`: encender (true) o apagar (false) desde `from`. */
export async function proposeGrhCoexistence({from = GRH_COEXISTENCE_FROM, on = true, send = ownProgramSender(), onProgress} = {}) {
  const programme = ownProgramBootstrap(await getJson('/api/internal-own-payroll-program?resource=bootstrap'));
  const def = programme.program.definition; if (!def) throw new Error('No hay programa vigente.');
  if (programme.proposals.some(p => p.status === 'pending' && p.baseVersion === programme.program.version)) return {pending: true};
  const next = grhCoexistenceProgram(def, {from, on});
  if (!next.report.changed && !next.report.split) return {nothing: true, report: next.report};
  const receipt = await postOwnProgramCommand(ownProgramCommand({command: 'propose', scopeVersion: programme.scopeVersion, baseVersion: programme.program.version, salaryVersion: programme.salaryCatalog.version, proposalId: null, proposalSha256: null,
    program: next.definition, reviewConfirmed: false,
    reason: (on ? GRH_COEXISTENCE_LABEL + ': desde ' + from + ' cada concepto se redondea a centavos y se guarda en precisión simple, como GRH, en los convenios ' : 'Fin de la convivencia con GRH: desde ' + from + ' vuelve el redondeo a centavos exacto en los convenios ') + Object.keys(next.report.byAgreement).join(', ') + '.'}, programme.salaryCatalog.items), {send, onProgress});
  return {receipt, report: next.report};
}

export function mountGrhCoexistence(host) {
  if (!host || host.dataset.grhMounted) return null; host.dataset.grhMounted = '';
  host.className = 'mc-quick-approvals';
  host.innerHTML = '<header><h3>Convivencia con GRH (redondeo)</h3><p>' + GRH_COEXISTENCE_LABEL + '. Mientras se liquida en paralelo con GRH, cada concepto se redondea a centavos y se guarda como lo guarda GRH (precisión simple): así los importes, los descuentos y el neto dan igual al centavo. Convenios ' + GRH_COEXISTENCE_AGREEMENTS.join(', ') + '. La propuesta la aprueba otra persona en «Aprobar todo».</p></header>'
    + '<div class="mc-quick-row"><label>Desde el mes <input type="month" data-grh-from value="' + GRH_COEXISTENCE_FROM + '"></label> <button type="button" class="button" data-grh-on>Proponer la convivencia con GRH</button> <button type="button" class="button secondary" data-grh-off>Proponer apagarla (al dejar GRH)</button></div>'
    + '<p data-grh-state></p><p role="status" aria-live="polite" data-grh-status></p>';
  const $ = s => host.querySelector('[data-grh-' + s + ']'), status = t => { $('status').textContent = t; };
  let busy = false;
  const go = on => async () => {
    if (busy) return; busy = true; $('on').disabled = $('off').disabled = true;
    try {
      const from = $('from').value; if (!/^\d{4}-\d{2}$/.test(from)) throw new Error('Elegí el mes.');
      status('Armando el programa (puede tardar unos minutos; se manda por partes si hace falta)…');
      const r = await proposeGrhCoexistence({from, on, onProgress: p => status('Enviando la parte ' + Math.min(p.index + 1, p.count) + ' de ' + p.count + '…')});
      status(r.pending ? 'Hay una propuesta de programa pendiente. Que otra persona la apruebe o la descarte en «Aprobar todo» y volvé a tocar el botón.'
        : r.nothing ? (on ? 'Listo: el programa ya tiene la convivencia con GRH desde ese mes.' : 'Listo: el programa ya no usa la convivencia con GRH desde ese mes.')
        : 'Propuesta registrada: ' + (r.report.changed + r.report.split) + ' reglas de concepto (' + Object.entries(r.report.byAgreement).map(([a, n]) => 'C' + a + ': ' + n).join(', ') + '). Que otra persona la apruebe en «Aprobar todo».');
    } catch (e) { status(e.message || 'No se pudo registrar la propuesta.'); } finally { busy = false; $('on').disabled = $('off').disabled = false; }
  };
  $('on').addEventListener('click', go(true)); $('off').addEventListener('click', go(false));
  getJson('/api/internal-own-payroll-program?resource=bootstrap').then(raw => { const def = ownProgramBootstrap(raw).program.definition; if (!def) return; const s = grhCoexistenceState(def, $('from').value);
    $('state').textContent = 'Hoy, en ' + $('from').value + ': ' + Object.entries(s).filter(([a]) => GRH_COEXISTENCE_AGREEMENTS.includes(a)).map(([a, o]) => 'C' + a + ' ' + o.grh + ' de ' + (o.grh + o.other)).join(' · ') + ' conceptos con redondeo como GRH.'; }).catch(() => {});
  return host;
}
