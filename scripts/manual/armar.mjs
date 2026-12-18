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
// La tipografía viaja con el manual: se ve igual sin internet.
fs.mkdirSync(path.join(salida, 'fuentes'), { recursive: true });
fs.copyFileSync(new URL('../../assets/fonts/inter-latin-opsz-normal.woff2', import.meta.url), path.join(salida, 'fuentes', 'inter.woff2'));
const edicion = new Date().toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' });
const pasos = g => g.capitulos.reduce((t, c) => t + c.pasos.length, 0);
const pasoHtml = (n, [img, titulo, texto]) => `<li class="paso"><div class="num" aria-hidden="true">${n}</div><div><h3>${esc(titulo)}</h3><p>${esc(texto)}</p>`
  + `<button class="captura" type="button" data-src="img/${img}.webp" aria-label="Ampliar la pantalla: ${esc(titulo)}"><img loading="lazy" src="img/${img}.webp" alt="Pantalla: ${esc(titulo)}"></button></div></li>`;
function guiaHtml(g, nivel) {
  let n = 0; const H = nivel === 1 ? 'h1' : 'h2';
  return `<section class="guia" id="${g.id}"><header class="guia-cab"><${H}>${esc(g.titulo)}</${H}><p>${esc(g.para)}</p></header>`
    + g.capitulos.map(c => `<section class="capitulo" id="${g.id}-${c.id}"><h2>${esc(c.titulo)}</h2><p class="intro">${esc(c.intro)}</p>${c.pasos.length ? '<ol class="pasos">' + c.pasos.map(p => pasoHtml(++n, p)).join('') + '</ol>' : ''}</section>`).join('')
    + '</section>';
}
const problemas = `<section class="problemas" id="problemas"><h2>Si aparece un mensaje</h2>${PROBLEMAS.map(([m, q]) => `<details><summary>${esc(m)}</summary><p>${esc(q)}</p></details>`).join('')}</section>`;
const lateral = (guias, volver) => `<nav class="lateral" aria-label="En esta guía">${volver ? '<a class="volver" href="index.html">Todas las guías</a>' : ''}<h2>Contenido</h2><ol>`
  + guias.map(g => (guias.length > 1 ? `<li><a href="#${g.id}">${esc(g.titulo)}</a></li>` : '') + g.capitulos.map(c => `<li class="${guias.length > 1 ? 'sub' : ''}"><a href="#${g.id}-${c.id}">${esc(c.titulo)}</a></li>`).join('')).join('')
  + '<li><a href="#problemas">Si aparece un mensaje</a></li></ol></nav>';
const barra = `<header class="barra"><a class="marca-txt" href="index.html">MuniControl<span>Municipalidad de Junín, Mendoza</span></a><span class="edicion">Manual de uso · edición del ${edicion}</span></header>`;
const scripts = `<dialog id="zoom" aria-label="Pantalla ampliada"><img alt=""><button type="button" id="cerrar">Cerrar</button></dialog>
<script>{const d=document.getElementById('zoom');for(const b of document.querySelectorAll('.captura'))b.addEventListener('click',()=>{const i=d.querySelector('img');i.src=b.dataset.src;i.alt=b.querySelector('img').alt;try{d.showModal()}catch{d.setAttribute('open','')}});
document.getElementById('cerrar').addEventListener('click',()=>d.close());d.addEventListener('click',e=>{if(e.target===d)d.close()});
const links=[...document.querySelectorAll('.lateral a[href^="#"]')],map=new Map(links.map(a=>[a.getAttribute('href').slice(1),a]));
if('IntersectionObserver' in window){const io=new IntersectionObserver(es=>{for(const e of es)if(e.isIntersecting){links.forEach(a=>a.removeAttribute('aria-current'));map.get(e.target.id)?.setAttribute('aria-current','true')}},{rootMargin:'-20% 0px -70% 0px'});
for(const id of map.keys()){const n=document.getElementById(id);if(n)io.observe(n)}}
addEventListener('beforeprint',()=>document.querySelectorAll('details').forEach(x=>x.open=true));}</script>`;
const cabeza = titulo => `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(titulo)}</title><style>${css}</style></head><body>`;
const portada = () => cabeza('Manual de MuniControl') + barra
  + `<section class="portada"><h1>Manual de MuniControl</h1><p class="bajada">Elegí lo que hacés en la municipalidad y seguí los pasos con las pantallas tal como se ven. Las personas y los montos de las imágenes son de ejemplo.</p>`
  + `<ul class="roles">${GUIAS.map(g => { const primera = ({ todos: 'e01-entrar', liquidacion: '06-total', personal: 'd07-fijo', aprobaciones: 'a01-bandeja', funcionarios: 'f02-evolucion' })[g.id] ?? g.capitulos.flatMap(c => c.pasos)[0]?.[0];
      return `<li><a class="rol" href="${g.id}.html"><div class="rol-txt"><h2>${esc(g.titulo)}</h2><p>${esc(g.para)}</p><div class="rol-meta"><span><b>${g.capitulos.length}</b> ${g.capitulos.length === 1 ? 'tema' : 'temas'}</span><span><b>${pasos(g)}</b> pasos</span><span class="rol-ir">Abrir la guía</span></div></div>`
      + (primera ? `<div class="rol-img" aria-hidden="true"><img src="img/${primera}.webp" alt=""></div>` : '') + '</a></li>'; }).join('')}</ul></section>`
  + `<div class="marco">${lateral(GUIAS, false)}<main>${GUIAS.map(g => guiaHtml(g, 2)).join('')}${problemas}</main></div>`
  + `<footer>MuniControl. Edición del ${edicion}. Las imágenes se vuelven a sacar cada vez que cambia una pantalla.</footer>${scripts}</body></html>`;
const pagina = g => cabeza('MuniControl: ' + g.titulo) + barra
  + `<div class="marco">${lateral([g], true)}<main>${guiaHtml(g, 1)}${problemas}</main></div>`
  + `<footer>MuniControl. Edición del ${edicion}. Las imágenes se vuelven a sacar cada vez que cambia una pantalla.</footer>${scripts}</body></html>`;
fs.writeFileSync(path.join(salida, 'index.html'), portada());
for (const g of GUIAS) fs.writeFileSync(path.join(salida, g.id + '.html'), pagina(g));

// Un PDF por guía y uno completo, desde las mismas páginas.
const server = http.createServer((q, r) => { const f = path.join(salida, decodeURIComponent(q.url.split('?')[0]) === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0])); if (!fs.existsSync(f)) { r.writeHead(404).end(); return; } r.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : f.endsWith('.woff2') ? 'font/woff2' : 'image/webp' }); r.end(fs.readFileSync(f)); }).listen(0);
const page = await browser.newPage();
for (const [archivo, pdf] of [['index.html', 'Manual de MuniControl.pdf'], ...GUIAS.map(g => [g.id + '.html', 'MuniControl - ' + g.titulo + '.pdf'])]) {
  await page.goto('http://127.0.0.1:' + server.address().port + '/' + archivo); await page.evaluate(async () => { document.querySelectorAll('details').forEach(x => x.open = true); await document.fonts.ready; await Promise.all([...document.images].map(i => { i.loading = 'eager'; return i.decode().catch(() => {}); })); });
  await page.pdf({ path: path.join(salida, pdf), format: 'A4', printBackground: true, margin: { top: '14mm', bottom: '16mm', left: '12mm', right: '12mm' }, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: '<div style="font:9px Inter,sans-serif;color:#667;width:100%;text-align:center">MuniControl, página <span class="pageNumber"></span> de <span class="totalPages"></span></div>' });
}
await browser.close(); server.close();
console.log(JSON.stringify({ ok: true, salida, guias: GUIAS.map(g => g.id) }));
