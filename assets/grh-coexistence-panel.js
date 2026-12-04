// «Convivencia con GRH (redondeo)»: propone en el programa el redondeo como GRH (centavos y precisión simple) en todos
// los convenios liquidados desde el mes elegido, o lo apaga al dejar GRH. Arma el programa completo y lo manda por
// partes si supera un envío (308): nadie escribe texto a mano. La propuesta la aprueba otra persona en «Aprobar todo».
import {ownProgramBootstrap, ownProgramCommand} from './own-payroll-program-model.js';
import {postOwnProgramCommand, ownProgramSender} from './own-program-proposal-parts.js';
import {cardWhat, plainError, NEXT_APPROVE, cardOutcome} from './card-plain.js';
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
  host.className = 'mc-quick-approvals'; host.dataset.cardRole = 'preparar';
  host.innerHTML = '<header><span class="mc-card-role">Para quien prepara · lo aprueba otra persona</span><h3>Convivencia con GRH (redondeo)</h3>' + cardWhat({
      sirve: 'Para que, mientras se liquida en paralelo con GRH, los importes de MuniControl den igual al centavo que los de GRH (' + GRH_COEXISTENCE_LABEL + ').',
      hace: 'Prepara el cambio en las reglas de cálculo: desde el mes elegido, cada concepto se redondea a centavos y se guarda como lo guarda GRH (precisión simple). Al dejar GRH se elige «Apagar» y vuelve el redondeo exacto. No liquida ni paga nada.',
      impacta: 'En todos los importes, descuentos y netos del recibo de los convenios ' + GRH_COEXISTENCE_AGREEMENTS.join(', ') + ', desde el mes elegido.',
      sigue: 'Otra persona revisa y aprueba el cambio en «Para aprobar». Recién ahí se aplica al calcular.'})
    + '</header><div class="mc-quick-row"><label>Desde el mes <input type="month" data-grh-from value="' + GRH_COEXISTENCE_FROM + '"></label> <label>Qué querés <select data-grh-mode><option value="on" selected>Redondear como GRH (mientras se liquida en paralelo)</option><option value="off">Volver al redondeo exacto (al dejar GRH)</option></select></label></div>'
    + '<div class="mc-quick-row"><button type="button" class="button mc-big-action" data-grh-go>Preparar el redondeo como GRH</button></div>'
    + '<p data-grh-state></p><p class="mc-big-status" role="status" aria-live="polite" data-grh-status>Elegí el mes y qué querés, y tocá el botón: prepara el cambio y te dice qué sigue.</p>';
  const $ = s => host.querySelector('[data-grh-' + s + ']'), status = t => { $('status').textContent = t; };
  let busy = false;
  $('mode').addEventListener('change', () => { $('go').textContent = $('mode').value === 'on' ? 'Preparar el redondeo como GRH' : 'Preparar la vuelta al redondeo exacto'; });
  $('go').addEventListener('click', async () => {
    if (busy) return; busy = true; $('go').disabled = true;
    const on = $('mode').value === 'on';
    try {
      const from = $('from').value; if (!/^\d{4}-\d{2}$/.test(from)) { cardOutcome(status, 'Falta elegir «Desde el mes». QUÉ HACER: elegí el mes y volvé a tocar el botón.'); return; }
      status('Armando las reglas de cálculo (puede tardar unos minutos; se mandan por partes si hace falta)…');
      const r = await proposeGrhCoexistence({from, on, onProgress: p => status('Enviando la parte ' + Math.min(p.index + 1, p.count) + ' de ' + p.count + '…')});
      cardOutcome(status, r.pending ? 'Esperando aprobación. Ya hay un cambio de reglas de cálculo preparado que todavía no se aprobó. ' + NEXT_APPROVE + ' Después volvé a tocar este botón.'
        : r.nothing ? (on ? 'Todo al día. Las reglas ya redondean como GRH desde ' + from + '. No falta nada.' : 'Todo al día. Las reglas ya usan el redondeo exacto desde ' + from + '. No falta nada.')
        : 'Listo. Se preparó el cambio en ' + (r.report.changed + r.report.split) + ' reglas de concepto (' + Object.entries(r.report.byAgreement).map(([a, n]) => 'convenio ' + a + ': ' + n).join(', ') + '). ' + NEXT_APPROVE);
    } catch (e) { cardOutcome(status, plainError(e, on ? 'preparar el redondeo como GRH' : 'preparar la vuelta al redondeo exacto')); } finally { busy = false; $('go').disabled = false; }
  });
  getJson('/api/internal-own-payroll-program?resource=bootstrap').then(raw => { const def = ownProgramBootstrap(raw).program.definition; if (!def) return; const s = grhCoexistenceState(def, $('from').value);
    $('state').textContent = 'Hoy, en ' + $('from').value + ': ' + Object.entries(s).filter(([a]) => GRH_COEXISTENCE_AGREEMENTS.includes(a)).map(([a, o]) => 'convenio ' + a + ': ' + o.grh + ' de ' + (o.grh + o.other)).join(' · ') + ' conceptos redondean como GRH.'; }).catch(() => {});
  return host;
}
