#!/usr/bin/env node
// Arma el manual de MuniControl: una página web con todas las guías, una página por guía y un PDF por guía.
// Uso: node scripts/manual/armar.mjs --capturas=<carpeta con PNG> --salida=<carpeta>
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { chromium } from 'playwright';
import { GUIAS, PROBLEMAS } from './capitulos.mjs';
import { manualLaunchOptions } from '../lib/manual-capture.mjs';

const arg = k => process.argv.find(a => a.startsWith('--' + k + '='))?.slice(k.length + 3);
const capturas = path.resolve(arg('capturas') ?? 'verification/manual'), salida = path.resolve(arg('salida') ?? 'verification/manual-sitio');
fs.mkdirSync(path.join(salida, 'img'), { recursive: true });
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Capturas a WebP (livianas) con Chrome, sin depender de otras herramientas.
const browser = await chromium.launch(manualLaunchOptions());
{
  const page = await browser.newPage();
  for (const f of fs.readdirSync(capturas).filter(f => f.endsWith('.png'))) {
    const data = 'data:image/png;base64,' + fs.readFileSync(path.join(capturas, f)).toString('base64');
    const webp = await page.evaluate(async src => { const img = new Image(); img.src = src; await img.decode(); const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; c.getContext('2d').drawImage(img, 0, 0); return c.toDataURL('image/webp', 0.82); }, data);
    fs.writeFileSync(path.join(salida, 'img', f.replace(/\.png$/, '.webp')), Buffer.from(webp.split(',')[1], 'base64'));
  }
  await page.close();
}

const css = fs.readFileSync(new URL('./estilo.css', import.meta.url), 'utf8');
const pasoHtml = (n, [img, titulo, texto]) => `<li class="paso"><div class="num" aria-hidden="true">${n}</div><div><h4>${esc(titulo)}</h4><p>${esc(texto)}</p>`
  + `<button class="captura" type="button" data-src="img/${img}.webp" aria-label="Ampliar: ${esc(titulo)}"><img loading="lazy" src="img/${img}.webp" alt="Pantalla: ${esc(titulo)}"></button></div></li>`;
function guiaHtml(g) {
  let n = 0;
  return `<section class="guia" id="${g.id}"><header class="guia-cab"><h2>${esc(g.titulo)}</h2><p>${esc(g.para)}</p></header>`
    + g.capitulos.map(c => `<section class="capitulo" id="${g.id}-${c.id}"><h3>${esc(c.titulo)}</h3><p class="intro">${esc(c.intro)}</p>${c.pasos.length ? '<ol class="pasos">' + c.pasos.map(p => pasoHtml(++n, p)).join('') + '</ol>' : ''}</section>`).join('')
    + '</section>';
}
const problemas = `<section class="capitulo" id="problemas"><h3>Si aparece un mensaje</h3><table><thead><tr><th>Mensaje</th><th>Qué hacer</th></tr></thead><tbody>${PROBLEMAS.map(([m, q]) => `<tr><td>${esc(m)}</td><td>${esc(q)}</td></tr>`).join('')}</tbody></table></section>`;
const pagina = (titulo, guias, indice) => `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(titulo)}</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&family=Schibsted+Grotesk:wght@700&display=swap" rel="stylesheet"><style>${css}</style></head><body>
<header class="tapa"><div class="tapa-in"><p class="org">Municipalidad de Junín, Mendoza</p><h1>${esc(titulo)}</h1><p>Cómo usar MuniControl paso a paso, con las pantallas tal como se ven. Las personas y los montos de las imágenes son de ejemplo.</p></div></header>
${indice ? `<nav class="indice" aria-label="Guías">${GUIAS.map(g => `<a href="#${g.id}"><b>${esc(g.titulo)}</b><span>${esc(g.para)}</span></a>`).join('')}</nav>` : ''}
<main>${guias.map(guiaHtml).join('')}${problemas}</main>
<footer><p>MuniControl. Edición del ${new Date().toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' })}. Las imágenes se vuelven a sacar cada vez que cambia una pantalla.</p></footer>
<dialog id="zoom"><img alt=""><button type="button" id="cerrar">Cerrar</button></dialog>
<script>{const d=document.getElementById('zoom');for(const b of document.querySelectorAll('.captura'))b.addEventListener('click',()=>{d.querySelector('img').src=b.dataset.src;try{d.showModal()}catch{d.setAttribute('open','')}});document.getElementById('cerrar').addEventListener('click',()=>d.close());d.addEventListener('click',e=>{if(e.target===d)d.close()});}</script>
</body></html>`;
fs.writeFileSync(path.join(salida, 'index.html'), pagina('Manual de MuniControl', GUIAS, true));
for (const g of GUIAS) fs.writeFileSync(path.join(salida, g.id + '.html'), pagina('MuniControl: ' + g.titulo, [g], false));

// Un PDF por guía y uno completo, desde las mismas páginas.
const server = http.createServer((q, r) => { const f = path.join(salida, decodeURIComponent(q.url.split('?')[0]) === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0])); if (!fs.existsSync(f)) { r.writeHead(404).end(); return; } r.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'image/webp' }); r.end(fs.readFileSync(f)); }).listen(0);
const page = await browser.newPage();
for (const [archivo, pdf] of [['index.html', 'Manual de MuniControl.pdf'], ...GUIAS.map(g => [g.id + '.html', 'MuniControl - ' + g.titulo + '.pdf'])]) {
  await page.goto('http://127.0.0.1:' + server.address().port + '/' + archivo); await page.evaluate(() => Promise.all([...document.images].map(i => { i.loading = 'eager'; return i.decode().catch(() => {}); })));
  await page.pdf({ path: path.join(salida, pdf), format: 'A4', printBackground: true, margin: { top: '14mm', bottom: '16mm', left: '12mm', right: '12mm' }, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: '<div style="font:9px Inter,sans-serif;color:#667;width:100%;text-align:center">MuniControl, página <span class="pageNumber"></span> de <span class="totalPages"></span></div>' });
}
await browser.close(); server.close();
console.log(JSON.stringify({ ok: true, salida, guias: GUIAS.map(g => g.id) }));
