// Descargas del «Simulador de paritaria»: Excel (resumen, detalle por convenio y clase, supuestos) y PDF.
// Puro: recibe el resultado de simulateParitaria y devuelve bytes. Sólo totales; ningún dato de una persona.
import {manualXlsx, text, number, money} from './own-manual-xlsx.js';
import {createReportPdf} from './absence-report-pdf.js';
import {AGREEMENTS} from './payroll-analytics-model.js';
import {centsText, percentText, classLabel, paritariaAssumptions} from './paritaria-sim-model.js';

const monthName = p => ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][Number(p.slice(5)) - 1] + ' de ' + p.slice(0, 4);
const agreementText = code => 'Convenio ' + code + (AGREEMENTS[code] ? ' · ' + AGREEMENTS[code] : '');
const scaleText = x => x.scale === undefined ? 'Sin lectura del maestro' : x.scale === null ? 'Sin escala en el maestro' : x.scale.map(s => centsText(s.current) + ' → ' + centsText(s.simulated)).join(' / ');
const pct = v => v === null ? '—' : '+' + v.toLocaleString('es-AR', {maximumFractionDigits: 2}) + ' %';

export function paritariaFileName(result, ext) {
  const p = result.params, what = p.mode === 'percent' ? String(p.value / 1000).replace('.', '-') + 'pct' : 'monto';
  return 'simulacion-paritaria-' + result.period + '-' + what + '.' + ext;
}
/** Lo que pidió la persona, en una línea. */
export function paritariaRequestText(result) {
  const p = result.params;
  return [p.mode === 'percent' ? percentText(p.value) + ' sobre ' + (p.base === 'basic' ? 'el básico' : 'lo remunerativo') : centsText(p.value) + ' fijos sobre ' + (p.base === 'basic' ? 'el básico' : 'lo remunerativo'),
    p.bonus > 0n ? 'bono no remunerativo ' + centsText(p.bonus) : null, p.guarantee !== null ? 'garantía ' + centsText(p.guarantee) : null,
    p.months + (p.months === 1 ? ' mes' : ' meses') + ' de vigencia', p.scope ? 'alcance: ' + p.scope.size + (p.scope.size === 1 ? ' clase elegida' : ' clases elegidas') : 'alcance: todos los convenios y clases'].filter(Boolean).join(' · ');
}

const COLUMNS = ['Convenio', 'Clase', 'Personas', 'Alcanzadas', 'Con garantía', 'Básico de escala actual → simulado', 'Costo del mes cerrado', 'Aumento al básico', 'Complemento de garantía', 'Contribuciones patronales', 'Bono no remunerativo', 'OSEP sobre bono', 'Costo mensual adicional', 'Aguinaldo proporcional', 'Costo anual'];
const line = (agreement, category, x, bold = false) => [text(agreement, bold), text(category, bold), number(x.people, bold), number(x.reached, bold), number(x.guaranteed, bold), text(x.scale === 'skip' ? '' : scaleText(x)),
  money(x.current, bold), money(x.increase, bold), money(x.guarantee, bold), money(x.employerIncrease, bold), money(x.bonus, bold), money(x.bonusOsep, bold), money(x.monthly, bold), money(x.sac, bold), money(x.annual, bold)];

export function paritariaWorkbook(result) {
  const t = result.total, header = COLUMNS.map(h => ({...text(h), header: true}));
  const detail = [header];
  for (const a of result.agreements) {
    detail.push(line(agreementText(a.agreement), 'Todo el convenio', {...a, scale: 'skip'}, true));
    for (const x of result.rows.filter(x => x.agreement === a.agreement)) detail.push(line(agreementText(x.agreement), classLabel(x.category), x));
  }
  detail.push(line('Total del alcance', '', {...t, scale: 'skip'}, true));
  const summary = [
    [text('Simulación de paritaria (no cambia nada en MuniControl)', true)],
    [text('Base'), text('Liquidación mensual cerrada de ' + monthName(result.period))],
    [text('Simulado'), text(paritariaRequestText(result))],
    [],
    [text('Costo mensual adicional', true), money(t.monthly, true)],
    [text('Costo anual con aguinaldo', true), money(t.annual, true)],
    [text('Aumento remunerativo por mes'), money(t.remIncrease)],
    [text('Contribuciones patronales adicionales por mes'), money(t.employerIncrease + t.bonusOsep)],
    [text('Bono no remunerativo por mes'), money(t.bonus)],
    [text('Personas del alcance'), number(t.people)],
    [text('Personas alcanzadas'), number(t.reached)],
    [text('Personas que llegan a la garantía'), number(t.guaranteed)],
    [],
    [text('Costo del mes cerrado (todo el personal)'), money(result.month.current)],
    [text('Costo mensual con la simulación'), money(result.month.current + t.monthly)],
    [text('Variación'), text(pct(result.change))],
  ];
  return manualXlsx([
    {name: 'Resumen', rows: summary, widths: [46, 60]},
    {name: 'Por convenio y clase', rows: detail, widths: [34, 22, 10, 11, 12, 34, ...Array(9).fill(18)], freeze: 1},
    {name: 'Supuestos', rows: paritariaAssumptions(result).map(s => [text(s)]), widths: [140]},
  ]);
}

export function paritariaPdf(result, {measure} = {}) {
  const t = result.total;
  const pdf = createReportPdf({title: 'Simulación de paritaria', subtitle: 'Base: ' + monthName(result.period), footer: 'MuniControl · simulación sobre cierres propios; no cambia escalas, reglas ni liquidaciones', ...(measure ? {measure} : {})});
  pdf.heading('Simulación de paritaria').text(paritariaRequestText(result));
  pdf.kpis([{label: 'Costo mensual adicional', value: centsText(t.monthly, {short: true}), note: centsText(t.monthly)},
    {label: 'Costo anual con aguinaldo', value: centsText(t.annual, {short: true}), note: centsText(t.annual)},
    {label: 'Personas alcanzadas', value: t.reached.toLocaleString('es-AR'), note: t.guaranteed ? t.guaranteed + ' con garantía' : 'de ' + t.people + ' del alcance'}]);
  pdf.text('Costo del personal de ' + monthName(result.period) + ': ' + centsText(result.month.current) + '. Con la simulación: ' + centsText(result.month.current + t.monthly) + ' por mes (' + pct(result.change) + ').');
  pdf.heading('Por convenio', {size: 12});
  pdf.table([{label: 'Convenio', weight: 2.4}, {label: 'Personas', align: 'right'}, {label: 'Contribuciones', align: 'right', weight: 1.4}, {label: 'Mensual adicional', align: 'right', weight: 1.5}, {label: 'Anual con aguinaldo', align: 'right', weight: 1.6}],
    [...result.agreements.map(a => [agreementText(a.agreement), String(a.people), centsText(a.employerIncrease + a.bonusOsep), centsText(a.monthly), centsText(a.annual)]),
      ['Total', String(t.people), centsText(t.employerIncrease + t.bonusOsep), centsText(t.monthly), centsText(t.annual)]]);
  pdf.heading('Por clase', {size: 12});
  pdf.table([{label: 'Convenio y clase', weight: 2.2}, {label: 'Personas', align: 'right', weight: 0.8}, {label: 'Escala actual → simulada', weight: 2.2}, {label: 'Mensual adicional', align: 'right', weight: 1.4}],
    result.rows.map(x => ['Conv. ' + x.agreement + ' · ' + classLabel(x.category), String(x.people), scaleText(x), centsText(x.monthly)]));
  pdf.heading('Supuestos', {size: 12});
  for (const s of paritariaAssumptions(result)) pdf.text('• ' + s, {size: 8.8});
  return pdf.bytes();
}
