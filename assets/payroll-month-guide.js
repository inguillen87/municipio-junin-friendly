// «Liquidación del mes» en Inicio: los pasos en orden, con un solo botón por paso.
// Sólo navega a las pantallas existentes; no lee ni escribe datos. Aparece cuando la sesión ya tiene acceso a Novedades.
(function () {
  'use strict';
  const HERE = document.currentScript && document.currentScript.src;
  const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const STEPS = [
    {title: 'Cargar novedades', text: 'Horas, ausencias, descuentos y todo lo variable del mes, por legajo o por planilla.', href: 'novedades-nomina.html', action: 'Abrir Novedades', tour: 'Todo lo variable del mes se carga acá. Si el mes es nuevo, antes usá «Preparar el mes siguiente» (enlace de abajo) para copiar antigüedad, jornada y condiciones de cada contrato.'},
    {title: 'Aprobar lo del mes', text: 'Otra persona revisa la lista completa y aprueba todo junto.', href: 'novedades-nomina.html#aprobar', action: 'Abrir Aprobar todo', tour: 'Cualquier otra persona con permiso de aprobación revisa y aprueba todo junto: novedades, datos de los contratos, maestro y reglas.'},
    {title: 'Calcular y revisar', text: 'MuniControl liquida los 10 convenios con las reglas aprobadas. Revisá totales y diferencias.', href: 'nomina-control.html#calculo', action: 'Ir a Calcular', tour: 'Convenio por convenio: calculá, mirá personas, bruto, descuentos y neto, y confirmá. Si alguien salió mal, anulá sólo a esa persona y recalculá.'},
    {title: 'Cerrar y emitir', text: 'Cierre del período, recibos, archivo del banco, reportes y F.931.', href: 'nomina-control.html#cierre', action: 'Ir a Cerrar', more: [['Recibos', 'nomina-control.html#recibos'], ['Banco', 'nomina-control.html#banco'], ['Reporte', 'nomina-control.html#reportes'], ['F.931', 'nomina-control.html#f931']], tour: 'Cerrá a todas las personas confirmadas. Lo cerrado habilita recibos propios, salida bancaria, reportes, F.931 y el aguinaldo.'},
  ];
  const css = `
  .mc-month{margin:0 0 22px;padding:22px 24px 24px;border:1px solid var(--line,#d6dedb);border-radius:14px;background:#fff;box-shadow:0 1px 0 rgba(18,50,68,.04)}
  .mc-month-head{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:6px 18px;margin-bottom:16px}
  .mc-month-head h2{margin:0;font-size:1.32rem;letter-spacing:-.01em;color:var(--navy,#123244)}
  .mc-month-head p{margin:0;color:#4f6470;font-size:.9rem}
  .mc-month-steps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;counter-reset:step}
  .mc-month-step{position:relative;display:flex;flex-direction:column;gap:6px;padding:16px 16px 14px;border:1px solid var(--line,#d6dedb);border-radius:12px;background:#f7faf9;counter-increment:step}
  .mc-month-step::before{content:counter(step);display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:var(--navy,#123244);color:#fff;font-weight:800;font-size:.85rem}
  .mc-month-step h3{margin:4px 0 0;font-size:1rem;color:var(--navy,#123244)}
  .mc-month-step p{margin:0;color:#4f6470;font-size:.84rem;line-height:1.4;flex:1}
  .mc-month-step > a{align-self:flex-start;margin-top:8px;padding:9px 14px;border-radius:9px;background:var(--blue,#126b79);color:#fff;font-weight:750;font-size:.86rem;text-decoration:none}
  .mc-month-step > a:hover{background:var(--navy-2,#19475b)}
  .mc-month-step > a:focus-visible{outline:3px solid #f0b429;outline-offset:2px}
  .mc-month-right{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px}
  .mc-month-tour{padding:7px 12px;border:1px solid var(--blue,#126b79);border-radius:9px;background:#fff;color:var(--blue,#126b79);font:inherit;font-weight:700;font-size:.84rem;cursor:pointer}
  .mc-month-tour:hover{background:#eef6f5}
  .mc-month-tour:focus-visible{outline:3px solid #f0b429;outline-offset:2px}
  .mc-month-more{margin:8px 0 0;font-size:.84rem;color:#4f6470}
  .mc-month-more a{color:var(--blue,#126b79);font-weight:750}
  .mc-month-extra{margin:14px 0 0;color:#4f6470;font-size:.86rem}
  .mc-month-extra a{color:var(--blue,#126b79);font-weight:750}
  .mc-month-fold{margin:0 0 22px}.mc-month-fold>summary{cursor:pointer;font-weight:750;color:var(--blue,#126b79);padding:10px 2px}.mc-month-fold[open]>summary{margin-bottom:8px}.mc-month-fold .mc-month{margin:0}
  @media (max-width:980px){.mc-month-steps{grid-template-columns:repeat(2,minmax(0,1fr))}}
  @media (max-width:560px){.mc-month-steps{grid-template-columns:1fr}.mc-month{padding:18px}}`;
  function build(doc) {
    const now = new Date(), month = MONTHS[now.getMonth()] + ' ' + now.getFullYear();
    const section = doc.createElement('section');
    section.className = 'mc-month'; section.setAttribute('aria-labelledby', 'mcMonthTitle');
    const head = doc.createElement('div'); head.className = 'mc-month-head';
    const h2 = doc.createElement('h2'); h2.id = 'mcMonthTitle'; h2.textContent = 'Liquidación de ' + month;
    const sub = doc.createElement('p'); sub.textContent = 'Cuatro pasos, en este orden. Lo que preparás vos lo aprueba otra persona.';
    const go = doc.createElement('button'); go.type = 'button'; go.className = 'mc-month-tour'; go.textContent = 'Ver cómo se hace';
    go.addEventListener('click', () => {
      const g = window.MuniControlGuide;
      const items = [...section.querySelectorAll('.mc-month-step')].map((li, i) => [li, (i + 1) + ' · ' + STEPS[i].title, STEPS[i].tour]);
      items.push([section.querySelector('.mc-month-extra'), 'Mes nuevo y aguinaldo', 'Al empezar un mes, «Preparar el mes siguiente» deja listos los datos de cada contrato para aprobar. En junio y diciembre, «Preparar aguinaldo» arma las bases de cada persona.']);
      if (g && typeof g.start === 'function') g.start(items); else location.href = 'novedades-nomina.html';
    });
    const right = doc.createElement('div'); right.className = 'mc-month-right'; right.append(sub, go);
    head.append(h2, right);
    const list = doc.createElement('ol'); list.className = 'mc-month-steps';
    for (const s of STEPS) {
      const li = doc.createElement('li'); li.className = 'mc-month-step';
      const h3 = doc.createElement('h3'); h3.textContent = s.title;
      const p = doc.createElement('p'); p.textContent = s.text;
      const a = doc.createElement('a'); a.href = s.href; a.textContent = s.action;
      li.append(h3, p, a);
      if (s.more) { const more = doc.createElement('p'); more.className = 'mc-month-more'; s.more.forEach(([label, href], i) => { const l = doc.createElement('a'); l.href = href; l.textContent = label; if (i) more.append(doc.createTextNode(' · ')); more.append(l); }); li.append(more); }
      list.append(li);
    }
    const extra = doc.createElement('p'); extra.className = 'mc-month-extra';
    const m = now.getMonth() + 1;
    extra.append(doc.createTextNode(m === 6 || m === 12 ? 'Este mes también hay aguinaldo: ' : 'En junio y diciembre se suma el aguinaldo: '));
    const sac = doc.createElement('a'); sac.href = 'novedades-nomina.html#aguinaldo'; sac.textContent = 'Preparar aguinaldo';
    const prep = doc.createElement('a'); prep.href = 'nomina-control.html#resumen'; prep.textContent = 'Preparar el mes siguiente';
    extra.append(sac, doc.createTextNode('. ¿Empieza un mes? '), prep, doc.createTextNode(' copia lo aprobado del mes anterior.'));
    section.append(head, list, extra);
    return section;
  }
  function mount(doc) {
    if (doc.querySelector('.mc-month')) return;
    const work = doc.querySelector('.work-today');
    if (!work || !work.querySelector('a[href*="novedades"]')) return;
    const style = doc.createElement('style'); style.textContent = css; doc.head.append(style);
    // La guía fija queda plegada: arriba va el estado real del mes (mismos pasos, con lo que falta y un solo botón).
    const guide = build(doc), fold = doc.createElement('details'); fold.className = 'mc-month-fold';
    const sum = doc.createElement('summary'); sum.textContent = 'Cómo se liquida un mes, paso a paso'; fold.append(sum, guide);
    work.before(fold);
    liveMonth(doc, fold);
  }
  // Estado real del mes en Inicio: el mismo bloque «Tu próximo paso» de Liquidaciones. Si la cuenta no lo puede leer, no aparece.
  const TASK_HREF = {calc: 'nomina-control.html#calculo', confirm: 'nomina-control.html#decisiones', close: 'nomina-control.html#cierre', recibos: 'nomina-control.html#recibos', banco: 'nomina-control.html#banco', prepare: 'nomina-control.html#resumen'};
  function liveMonth(doc, fold) {
    if (!HERE || doc.querySelector('.mc-home-month')) return;
    const host = doc.createElement('section'), wrap = doc.createElement('div'); wrap.className = 'mc-home-month'; wrap.append(host);
    const anchor = doc.querySelector('#inicioRunConfirm, .mc-run-confirm, .mc-quickbar') || fold; anchor.before(wrap);
    // Confirmar y cerrar llegan con el mes y el convenio ya elegidos: el mismo enlace que se comparte desde «Calcular».
    const WORD = {confirm: 'confirmar', close: 'cerrar', calc: 'calcular'};
    const go = (task, period, type, agreement) => { const href = TASK_HREF[task]; if (!href) return; const at = href.indexOf('#'); location.href = WORD[task] && period && agreement ? href.slice(0, at) + '?' + new URLSearchParams({tarea: WORD[task], periodo: period, tipo: type || 'monthly', convenio: agreement}) + href.slice(at) : href; };
    import(new URL('month-next-step.js', HERE).href).then(m => m.mountMonthNextStep(host, {openTask: go, onTask: go, hideOnError: true})).catch(() => wrap.remove());
  }
  function start() {
    mount(document);
    // «Mi trabajo hoy» se dibuja después de verificar la sesión: se espera a que aparezca.
    if (!document.querySelector('.mc-month')) {
      const obs = new MutationObserver(() => { mount(document); if (document.querySelector('.mc-month')) obs.disconnect(); });
      obs.observe(document.body, {childList: true, subtree: true});
      setTimeout(() => obs.disconnect(), 60000);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, {once: true}); else start();
})();
