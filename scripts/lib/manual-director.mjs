// Director de escenas del manual: maneja la pantalla real (con datos de ejemplo) y deja
//  - en modo manual: figuras PNG con señales numeradas y su frase dibujadas (para scripts/manual/armar.mjs);
//  - en modo video: además fotogramas y una línea de tiempo (escena.json) para el compositor de videoguías.
// La misma escena sirve para las dos cosas. Uso desde scripts/capture-manual-escenas.mjs.
import fs from 'node:fs';
import path from 'node:path';

const MARK_CSS = '.mm-r3{position:absolute;z-index:2147483646;pointer-events:none}';

// Dibuja anillos numerados y, al costado de cada uno, la frase. Se borra antes de la próxima figura.
async function drawMarks(page, marks, legend = true) {
  await page.evaluate(({ marks, css, legend }) => {
    document.querySelectorAll('.mm-r3').forEach(n => n.remove());
    if (!document.getElementById('mm-r3-css')) { const s = document.createElement('style'); s.id = 'mm-r3-css'; s.textContent = css; document.head.append(s); }
    document.activeElement?.blur?.(); getSelection()?.removeAllRanges();
    const W = document.documentElement.clientWidth, sx = scrollX, sy = scrollY;
    // Capa superior (popover): las señales quedan por encima de un diálogo modal abierto.
    const layer = document.createElement('div'); layer.className = 'mm-r3'; layer.setAttribute('popover', 'manual');
    Object.assign(layer.style, { position: 'absolute', inset: 'auto', left: '0px', top: '0px', margin: '0', padding: '0', border: '0', background: 'transparent', overflow: 'visible', width: document.documentElement.scrollWidth + 'px', height: document.documentElement.scrollHeight + 'px', pointerEvents: 'none' });
    document.body.append(layer); try { layer.showPopover(); } catch { /* sin popover: queda en el documento */ }
    const placed = marks.filter(m => m.rect).map(m => ({ x: m.rect.x + sx - 6, y: m.rect.y + sy - 6, w: m.rect.width + 12, h: m.rect.height + 12, own: m.n }));
    const add = (style, html = '') => { const d = document.createElement('div'); d.className = 'mm-r3'; d.innerHTML = html; Object.assign(d.style, style); layer.append(d); return d; };
    for (const m of marks) {
      const r = m.rect; if (!r) continue;
      add({ left: r.x + sx - 5 + 'px', top: r.y + sy - 5 + 'px', width: r.width + 10 + 'px', height: r.height + 10 + 'px', border: '3px solid #e4572e', borderRadius: '10px', boxShadow: '0 0 0 5px rgba(228,87,46,.16)' });
      add({ left: Math.max(2, r.x + sx - 16) + 'px', top: Math.max(2, r.y + sy - 16) + 'px', width: '26px', height: '26px', borderRadius: '50%', background: '#e4572e', color: '#fff', font: '700 14px/26px system-ui,sans-serif', textAlign: 'center' }, String(m.n));
      if (!m.text || legend) continue;
      const narrow = W < 600, tw = Math.min(narrow ? W - 24 : 300, W - 24);
      const tag = add({ width: tw + 'px', display: 'flex', gap: '8px', alignItems: 'flex-start', background: '#fff', color: '#1d2b28', font: '600 14px/1.35 system-ui,sans-serif', padding: '8px 12px 8px 8px', borderRadius: '12px', boxShadow: '0 6px 20px rgba(16,40,34,.2)', borderLeft: '4px solid #e4572e', left: '0px', top: '0px' },
        '<b style="display:inline-grid;place-items:center;min-width:24px;height:24px;border-radius:50%;background:#e4572e;color:#fff;font:700 13px system-ui">' + m.n + '</b><span></span>');
      tag.querySelector('span').textContent = m.text;
      const h = tag.offsetHeight;
      // Preferencia: a la derecha; si no entra, a la izquierda; si no, debajo.
      let x, y = r.y + sy + Math.min(r.height, 50) / 2 - h / 2;
      if (!narrow && r.x + r.width + 18 + tw < W) x = r.x + sx + r.width + 18;
      else if (!narrow && r.x - 18 - tw > 0) x = r.x + sx - 18 - tw;
      else { x = Math.min(Math.max(12, r.x + sx), W - tw - 12); y = r.y + sy + r.height + 12; }
      for (let k = 0; k < 3; k++) for (const p of placed) if (p.own !== m.n && x < p.x + p.w && x + tw > p.x && y < p.y + p.h + 8 && y + h + 8 > p.y) y = p.y + p.h + 8;
      tag.style.left = x + 'px'; tag.style.top = Math.max(sy + 4, y) + 'px'; placed.push({ x, y: Math.max(sy + 4, y), w: tw, h });
    }
  }, { marks, css: MARK_CSS, legend });
}

// Figura final: la captura con sus anillos numerados y, debajo, la explicación de cada número.
async function withLegend(context, png, width, marks) {
  if (!marks.some(m => m.text)) return png;
  const p = await context.newPage(); await p.setViewportSize({ width: Math.max(320, Math.round(width)), height: 400 });
  const esc = t => String(t).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  await p.setContent('<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff"><div id="f" style="display:inline-block;width:' + Math.round(width) + 'px"><img style="display:block;width:100%" src="data:image/png;base64,' + png.toString('base64') + '"><ol style="list-style:none;margin:0;padding:12px 16px 14px;display:grid;gap:8px;background:#fff;border-top:1px solid #dde5e2;font:500 15px/1.4 system-ui,sans-serif;color:#1d2b28">'
    + marks.filter(m => m.text).map(m => '<li style="display:flex;gap:10px;align-items:flex-start"><b style="flex:none;display:inline-grid;place-items:center;width:24px;height:24px;border-radius:50%;background:#e4572e;color:#fff;font:700 13px system-ui">' + m.n + '</b><span>' + esc(m.text) + '</span></li>').join('') + '</ol></div>');
  await p.locator('#f img').evaluate(i => i.decode());
  const out = await p.locator('#f').screenshot(); await p.close(); return out;
}

export async function runScenario(mod, ctx, { out, video = false, prefix = '' } = {}) {
  const { page } = ctx, meta = mod.meta; const dir = path.join(out, meta.id);
  if (video) { fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); }
  const figDir = video ? path.join(dir, 'fig') : out; fs.mkdirSync(figDir, { recursive: true });
  const vp = page.viewportSize(); const steps = []; let cur = null, nStill = 0, mouse = { x: vp.width * .62, y: vp.height * .55 }; const figures = [];
  const ev = e => { if (!video) return; if (!cur) throw new Error('evento fuera de un paso'); cur.ev.push(e); };
  const settle = (ms = 350) => page.waitForTimeout(ms);
  const loc = l => typeof l === 'string' ? page.locator(l).first() : l;
  const d = {
    page, vp, video, manual: !video, origin: ctx.origin,
    goto: async (p, o) => { await (ctx.goto ? ctx.goto(ctx.origin + p, o) : page.goto(ctx.origin + p, o)); },
    first: async o => { await (ctx.goto ? ctx.goto(ctx.firstUrl, o) : page.goto(ctx.firstUrl, o)); },
    async css(text) { await page.addStyleTag({ content: text }); },
    async step(title, say, fn) { cur = { title, say, ev: [] }; steps.push(cur); await fn(); cur = null; },
    async still(fade = 0.22) { if (!video) return -1; const i = nStill++; await page.screenshot({ path: path.join(dir, `s${String(i).padStart(3, '0')}.jpg`), type: 'jpeg', quality: 90 }); ev({ k: 'still', i, fade }); return i; },
    async reveal(l, block = 'center') { const x = loc(l); await x.waitFor({ state: 'visible' });
      const y0 = await page.evaluate(() => scrollY); const b = await x.boundingBox(); const top = d.revealTop ?? 80, bottom = vp.height - (d.revealBottom ?? 40);
      if (b.y < top || b.y + b.height > bottom) { await x.evaluate((el, block) => el.scrollIntoView({ block, behavior: 'instant' }), b.height > vp.height * .7 ? 'start' : block); await settle(250); if (await page.evaluate(() => scrollY) !== y0) await d.still(0.35); }
      return x; },
    async point(l, { at = [0.5, 0.5], ring = true, pause = 0.25 } = {}) { const x = await d.reveal(l); const b = await x.boundingBox();
      const px = b.x + Math.min(b.width * at[0], Math.max(b.width - 14, b.width * at[0])), py = b.y + b.height * at[1];
      const dist = Math.hypot(px - mouse.x, py - mouse.y); ev({ k: 'move', x: px, y: py, dur: Math.min(1.1, 0.35 + dist / 1400) }); mouse = { x: px, y: py }; await page.mouse.move(px, py);
      if (ring) ev({ k: 'ring', box: b, dur: 0 }); if (pause) ev({ k: 'hold', dur: pause }); return { l: x, b }; },
    async click(l, { wait, pause = 0.7, ring = true, after = 400, force = false } = {}) { const { l: x } = await d.point(l, { ring }); ev({ k: 'click' }); await x.click({ force }); if (wait) await wait(); await settle(after); ev({ k: 'ring', box: null }); await d.still(); if (pause) ev({ k: 'hold', dur: pause }); },
    async type(l, text, { pause = 0.5, clear = true, chunk = 2, enter = false } = {}) { const { l: x } = await d.point(l); ev({ k: 'click' }); await x.click(); if (clear) await x.fill('');
      const t = await x.getAttribute('type');
      if (t === 'month' || t === 'date' || !video) { await x.fill(text); await settle(200); await d.still(0.12); }
      else for (let i = 0; i < text.length; i += chunk) { await x.pressSequentially(text.slice(i, i + chunk), { delay: 15 }); await settle(60); await d.still(0); ev({ k: 'hold', dur: 0.11 * chunk }); }
      if (enter) { await x.press('Enter'); await settle(400); await d.still(); }
      ev({ k: 'ring', box: null }); if (pause) ev({ k: 'hold', dur: pause }); },
    async select(l, value, { pause = 0.6, after = 300, wait } = {}) { const { l: x } = await d.point(l); ev({ k: 'click' }); ev({ k: 'hold', dur: 0.35 }); await x.selectOption(value); if (wait) await wait(); await settle(after); await d.still(0.15); ev({ k: 'ring', box: null }); if (pause) ev({ k: 'hold', dur: pause }); },
    async check(l, o = {}) { return d.click(l, { pause: 0.4, ...o }); },
    async spot(l, { dur = 1.6, pad = 8, zoom = 0 } = {}) { const x = await d.reveal(l); const b = await x.boundingBox(); const box = { x: b.x - pad, y: b.y - pad, width: b.width + 2 * pad, height: b.height + 2 * pad };
      if (zoom) ev({ k: 'zoom', box, scale: zoom, dur: 0.7 }); ev({ k: 'spot', box }); ev({ k: 'hold', dur }); ev({ k: 'spot', box: null }); if (zoom) ev({ k: 'zoom', box: null, dur: 0.6 }); },
    hold(dur) { ev({ k: 'hold', dur }); },
    async scrollTo(l, block = 'start') { await loc(l).evaluate((el, block) => el.scrollIntoView({ block, behavior: 'instant' }), block); await settle(250); await d.still(0.35); },
    async top() { await page.evaluate(() => scrollTo(0, 0)); await settle(200); await d.still(0.35); },
    // Figura para el manual: recorte alrededor de `clip` (o la pantalla), con las señales dibujadas en modo manual.
    async figure(name, items = [], { clip, pad = 16, full = false } = {}) {
      if (video && !process.env.MANUAL_VIDEO_FIGS) return;
      const marks = []; let n = 0;
      for (const it of items) { n++; const b = await loc(it.at).boundingBox().catch(() => null); if (!b) { console.log('  figura', name, 'sin elemento', n, String(it.at).slice(0, 80)); continue; } marks.push({ n, text: it.text, rect: b }); }
      if (!video) await drawMarks(page, marks);
      await settle(150);
      const sy = await page.evaluate(() => scrollY), sx = await page.evaluate(() => scrollX);
      const pageH = await page.evaluate(() => document.documentElement.scrollHeight), pageW = await page.evaluate(() => document.documentElement.clientWidth);
      let region = { x: 0, y: sy, width: vp.width, height: vp.height };
      if (clip) { const boxes = []; for (const c of [].concat(clip)) { const b = await loc(c).boundingBox().catch(() => null); if (b) boxes.push(b); }
        if (!video) for (const n of await page.locator('.mm-r3[popover] > .mm-r3').all()) { const b = await n.boundingBox(); if (b) boxes.push(b); }
        if (boxes.length) { const x0 = Math.max(0, Math.min(...boxes.map(b => b.x)) - pad), y0 = Math.max(0, Math.min(...boxes.map(b => b.y)) - pad), x1 = Math.min(pageW, Math.max(...boxes.map(b => b.x + b.width)) + pad), y1 = Math.max(...boxes.map(b => b.y + b.height)) + pad;
          region = { x: x0 + sx, y: y0 + sy, width: x1 - x0, height: Math.min(y1 - y0, full ? 1e5 : 1600) }; } }
      region.height = Math.min(region.height, pageH - region.y);
      const file = path.join(figDir, (video ? '' : prefix + meta.id + '-') + name + '.png');
      // Dentro de la pantalla visible: captura normal (los elementos fijos, como la barra lateral, quedan donde se ven).
      const inView = region.y >= sy && region.y + region.height <= sy + vp.height + 1;
      const png = inView ? await page.screenshot({ clip: { ...region, x: region.x - sx, y: region.y - sy } }) : await page.screenshot({ clip: region, fullPage: true });
      fs.writeFileSync(file, video ? png : await withLegend(page.context(), png, region.width, marks));
      if (!video) await page.evaluate(() => document.querySelectorAll('.mm-r3').forEach(n => n.remove()));
      figures.push({ name, file: path.basename(file), w: Math.round(region.width), h: Math.round(region.height), marks: marks.map(({ rect, ...m }) => m) }); },
    // Sólo para el manual: la misma pantalla en un celular (390 px).
    async mobile(name, items = [], o = {}, prepare) { if (video) return; const before = page.viewportSize(); await page.setViewportSize({ width: 390, height: 844 }); await settle(500); if (prepare) await prepare(); await d.figure(name, items, o); await page.setViewportSize(before); await settle(300); },
    async dump(sel = 'body') { console.log(await page.evaluate(([sel, N]) => { const root = document.querySelector(sel) || document.body; const vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
      const f = el => el.tagName.toLowerCase() + '[' + [...el.attributes].filter(a => /^data-|^id$|^name$|^type$|^aria-label$/.test(a.name)).map(a => a.name + (a.value ? '=' + a.value.slice(0, 36) : '')).join(' ') + ']' + (el.disabled ? '(dis)' : '') + ' "' + (el.tagName === 'SELECT' ? [...el.options].map(o => o.value.slice(0, 20) + ':' + o.textContent.trim()).slice(0, 10).join('|') : (el.innerText || el.value || el.placeholder || '').trim().replace(/\s+/g, ' ').slice(0, 60)) + '"';
      return [...root.querySelectorAll('button,input,select,textarea,summary,a')].filter(vis).map(f).join('\n') + '\n--TEXT--\n' + root.innerText.replace(/\n\s*\n+/g, '\n').slice(0, N); }, [sel, Number(process.env.LAB_TXT || 1500)])); },
    async peek(name = 'peek') { await page.screenshot({ path: path.join(out, `_${meta.id}-${name}.jpg`), type: 'jpeg', quality: 70, scale: 'css', fullPage: !!process.env.LAB_FULL }); },
  };
  let failed = null;
  try { await mod.run(d, ctx); } catch (e) { failed = e; console.error('FALLO en', meta.id, 'paso', steps.length, '-', (e.message || '').slice(0, 600)); await d.peek('fallo').catch(() => {}); if (process.env.LAB_DUMP) await d.dump(process.env.LAB_DUMP).catch(() => {}); }
  if (video) fs.writeFileSync(path.join(dir, 'escena.json'), JSON.stringify({ meta, vp, steps: steps.filter(s => s.title !== '_'), figures, stills: nStill, ok: !failed, errors: ctx.errors || [] }, null, 1));
  console.log(meta.id, failed ? 'INCOMPLETO' : 'OK', 'pasos', steps.length, 'fotogramas', nStill, 'figuras', figures.length, 'errores de página', (ctx.errors || []).length);
  if (failed) process.exitCode = 1;
  return { ok: !failed, figures };
}
