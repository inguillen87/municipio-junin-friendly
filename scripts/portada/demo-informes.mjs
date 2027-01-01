// Descargas de la demo pública: recibo en PDF y planilla de acreditación en Excel. Datos inventados, sin validez.
// El navegador usa la versión armada, assets/landing/demo-informes.js. Para rehacerla, en una carpeta aparte con
// exceljs, jspdf y esbuild instalados, y tipografias.js (Bricolage Grotesque e Inter en TTF, base64) al lado:
//   esbuild demo-informes.mjs --bundle --format=esm --minify --outfile=assets/landing/demo-informes.js
import ExcelJS from 'exceljs/dist/exceljs.min.js';
import { jsPDF } from 'jspdf';
import { TITULO, TEXTO, FUERTE } from './tipografias.js';
import { pesos } from '../../assets/landing/demo-modelo.js';

const TINTA = [11, 41, 53], TEAL = [18, 128, 111], LIMA = [211, 236, 95], GRIS = [83, 101, 109], CLARO = [240, 246, 244], ROJO = [163, 58, 24];
const hex = c => 'FF' + c.map(n => n.toString(16).padStart(2, '0')).join('').toUpperCase();

export function reciboPdf({ nombre, r, anios, aprobado }) {
  const p = new jsPDF({ unit: 'mm', format: 'a4', compress: true }), M = 18, A = 210, W = A - 2 * M;
  for (const [n, t] of [['Titulo', TITULO], ['Texto', TEXTO], ['Fuerte', FUERTE]]) { p.addFileToVFS(n + '.ttf', t); p.addFont(n + '.ttf', n, 'normal'); }
  const letra = (f, t, c) => { p.setFont(f, 'normal'); p.setFontSize(t); p.setTextColor(...c); };
  p.setProperties({ title: 'Recibo de ejemplo', creator: 'MuniControl' });
  p.setFillColor(...TINTA); p.rect(0, 0, A, 74, 'F'); p.setFillColor(...TEAL); p.circle(A - 4, 4, 40, 'F'); p.setFillColor(...LIMA); p.circle(A - 48, 18, 5, 'F');
  letra('Titulo', 16, [255, 255, 255]); p.text('MuniControl', M, 24); letra('Titulo', 30, [255, 255, 255]); p.text('Recibo de sueldo', M, 48); letra('Texto', 13, [205, 221, 226]); p.text(`${nombre}, ${anios} años de antigüedad`, M, 59);
  p.setFillColor(255, 235, 226); p.roundedRect(M, 84, W, 12, 3, 3, 'F'); letra('Fuerte', 10.5, ROJO); p.text('Ejemplo sin validez, con personas e importes inventados.', M + 5, 91.6);
  let y = 112;
  const bloque = (t, filas, color) => { letra('Titulo', 15, TINTA); p.text(t, M, y); y += 5; p.setDrawColor(...color); p.setLineWidth(0.8); p.line(M, y, A - M, y); for (const [a, b] of filas) { y += 10; letra('Texto', 12, TINTA); p.text(a, M, y); letra('Fuerte', 12, TINTA); p.text(b, A - M, y, { align: 'right' }); p.setDrawColor(226, 235, 232); p.setLineWidth(0.25); p.line(M, y + 3.5, A - M, y + 3.5); } y += 18; };
  bloque('Haberes', [['Sueldo básico', pesos(r.basico)], [`Antigüedad, ${anios} años`, pesos(r.antiguedad)], ...(r.horasExtra ? [[`Horas extra, ${r.horasExtra}`, pesos(r.extras)]] : []), ['Total de haberes', pesos(r.bruto)]], TEAL);
  bloque('Descuentos', [['Jubilación, 11 %', pesos(r.jubilacion)], ['Obra social, 3 %', pesos(r.obraSocial)]], [217, 80, 47]);
  p.setFillColor(...LIMA); p.roundedRect(M, y - 6, W, 30, 6, 6, 'F'); letra('Fuerte', 13, TINTA); p.text('Neto a cobrar', M + 8, y + 11); letra('Titulo', 27, TINTA); p.text(pesos(r.neto), A - M - 8, y + 12.5, { align: 'right' });
  letra('Texto', 10.5, GRIS); p.text(`Liquidación aprobada por Sofía T. a las ${aprobado}.`, M, y + 35);
  p.setDrawColor(221, 228, 225); p.line(M, 281, A - M, 281); letra('Texto', 9, GRIS); p.text('Demo de MuniControl, una creación de Inmovar', M, 287); p.text('municontrol.com/demo', A - M, 287, { align: 'right' });
  return p.output('arraybuffer');
}

export async function acreditacionExcel(filas) {
  const libro = new ExcelJS.Workbook(); libro.creator = 'MuniControl'; libro.calcProperties.fullCalcOnLoad = true;
  const h = libro.addWorksheet('Acreditación', { properties: { tabColor: { argb: hex(TEAL) } } }), pinta = c => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: hex(c) } }), letra = (size, c, bold) => ({ name: 'Calibri', size, bold, color: { argb: hex(c) } }), B = [255, 255, 255], PESOS = '"$" #,##0.00';
  [10, 30, 22, 22, 22].forEach((w, i) => { h.getColumn(i + 1).width = w; });
  for (let f = 1; f <= 3; f++) for (let c = 1; c <= 5; c++) h.getCell(f, c).fill = pinta(TINTA);
  [34, 22, 10, 10, 26].forEach((a, i) => { h.getRow(i + 1).height = a; });
  h.getCell('A1').value = 'Acreditación de sueldos'; h.getCell('A1').font = letra(20, B, true); h.getCell('A2').value = 'Ejemplo sin validez, con personas e importes inventados'; h.getCell('A2').font = letra(12, LIMA); for (const k of ['A1', 'A2']) h.getCell(k).alignment = { vertical: 'middle', indent: 1 };
  ['Orden', 'Persona', 'Haberes', 'Descuentos', 'A acreditar'].forEach((t, i) => { const c = h.getCell(5, i + 1); c.value = t; c.font = letra(12, B, true); c.fill = pinta(TEAL); c.alignment = { vertical: 'middle', horizontal: i > 1 ? 'right' : 'left', indent: 1 }; });
  filas.forEach((f, i) => { const n = 6 + i, r = h.getRow(n), a = f.actual; r.height = 24; r.values = [i + 1, f.nombre, a.bruto / 100, (a.bruto - a.neto) / 100, { formula: `C${n}-D${n}`, result: a.neto / 100 }]; for (let c = 1; c <= 5; c++) { const x = r.getCell(c); x.font = letra(12, TINTA, c === 5); if (i % 2) x.fill = pinta(CLARO); x.alignment = { vertical: 'middle', horizontal: c > 2 ? 'right' : 'left', indent: 1 }; if (c > 2) x.numFmt = PESOS; } });
  const fin = 5 + filas.length, t = h.getRow(fin + 1), suma = k => filas.reduce((s, f) => s + k(f.actual), 0) / 100; t.height = 30; t.getCell(2).value = 'Total';
  [['C', a => a.bruto], ['D', a => a.bruto - a.neto], ['E', a => a.neto]].forEach(([l, k]) => { h.getCell(l + (fin + 1)).value = { formula: `SUM(${l}6:${l}${fin})`, result: suma(k) }; });
  for (let c = 1; c <= 5; c++) { const x = t.getCell(c); x.fill = pinta(LIMA); x.font = letra(13, TINTA, true); x.alignment = { vertical: 'middle', horizontal: c > 2 ? 'right' : 'left', indent: 1 }; if (c > 2) x.numFmt = PESOS; }
  h.autoFilter = `A5:E${fin}`; h.views = [{ state: 'frozen', ySplit: 5, showGridLines: false }]; h.pageSetup = { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  return libro.xlsx.writeBuffer();
}

/** Recibos de «MuniControl en vivo»: una hoja por persona. Datos inventados, sin validez. */
export function recibosPdf({ organismo, periodo, filas }) {
  const p = new jsPDF({ unit: 'mm', format: 'a4', compress: true }), M = 18, A = 210, W = A - 2 * M;
  for (const [n, t] of [['Titulo', TITULO], ['Texto', TEXTO], ['Fuerte', FUERTE]]) { p.addFileToVFS(n + '.ttf', t); p.addFont(n + '.ttf', n, 'normal'); }
  const letra = (f, t, c) => { p.setFont(f, 'normal'); p.setFontSize(t); p.setTextColor(...c); }; p.setProperties({ title: 'Recibos de ejemplo', creator: 'MuniControl' });
  filas.forEach((f, i) => {
    if (i) p.addPage();
    p.setFillColor(...TINTA); p.rect(0, 0, A, 46, 'F'); p.setFillColor(...TEAL); p.circle(A - 2, 2, 27, 'F'); letra('Titulo', 21, [255, 255, 255]); p.text('Recibo de sueldo', M, 22); letra('Texto', 11.5, [205, 221, 226]); p.text(`${organismo}, ${periodo}`, M, 32);
    letra('Titulo', 17, TINTA); p.text(f.nombre, M, 62); letra('Texto', 11, GRIS); p.text(`Legajo ${f.legajo}, ${f.sector}. Convenio: ${f.convenio}.`, M, 69.5);
    let y = 82; const bloque = (t, xs, total, color) => { letra('Titulo', 13, TINTA); p.text(t, M, y); y += 3.5; p.setDrawColor(...color); p.setLineWidth(0.7); p.line(M, y, A - M, y); for (const [a, b] of [...xs, ['Total', total]]) { y += 7.6; letra(a === 'Total' ? 'Fuerte' : 'Texto', 11, TINTA); p.text(a, M, y); letra('Fuerte', 11, TINTA); p.text(pesos(b), A - M, y, { align: 'right' }); p.setDrawColor(226, 235, 232); p.setLineWidth(0.2); p.line(M, y + 2.5, A - M, y + 2.5); } y += 14; };
    bloque('Haberes', f.haberes, f.bruto, TEAL); bloque('Descuentos', f.descuentos, f.totalDescuentos, [217, 80, 47]);
    p.setFillColor(...LIMA); p.roundedRect(M, y - 5, W, 24, 5, 5, 'F'); letra('Fuerte', 12, TINTA); p.text('Neto a cobrar', M + 7, y + 9); letra('Titulo', 22, TINTA); p.text(pesos(f.neto), A - M - 7, y + 10, { align: 'right' });
    letra('Fuerte', 9.5, ROJO); p.text('Ejemplo sin validez, con personas e importes inventados.', M, 283); letra('Texto', 9, GRIS); p.text(`Hoja ${i + 1} de ${filas.length}. MuniControl, una creación de Inmovar`, A - M, 283, { align: 'right' });
  });
  return p.output('arraybuffer');
}

/** Planilla con encabezado, filas y total con fórmula. `columnas`: [título, ancho, 'plata' | 'numero' | undefined]. Importes en centavos. */
export async function planillaExcel({ titulo, bajada, hojas }) {
  const libro = new ExcelJS.Workbook(); libro.creator = 'MuniControl'; libro.calcProperties.fullCalcOnLoad = true;
  const pinta = c => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: hex(c) } }), letra = (size, c, bold) => ({ name: 'Calibri', size, bold, color: { argb: hex(c) } }), B = [255, 255, 255];
  for (const { nombre, columnas, filas } of hojas) {
    const h = libro.addWorksheet(nombre, { properties: { tabColor: { argb: hex(TEAL) } } }), n = columnas.length, L = i => h.getColumn(i + 1).letter; columnas.forEach((c, i) => { h.getColumn(i + 1).width = c[1]; });
    for (let f = 1; f <= 3; f++) for (let c = 1; c <= n; c++) h.getCell(f, c).fill = pinta(TINTA); [34, 22, 9, 9, 26].forEach((a, i) => { h.getRow(i + 1).height = a; });
    h.getCell('A1').value = titulo; h.getCell('A1').font = letra(20, B, true); h.getCell('A2').value = `${bajada}. Ejemplo sin validez, con datos inventados`; h.getCell('A2').font = letra(12, LIMA); for (const k of ['A1', 'A2']) h.getCell(k).alignment = { vertical: 'middle', indent: 1 };
    const pone = (x, c, i, color, bold) => { x.font = letra(12, color, bold); x.alignment = { vertical: 'middle', horizontal: c[2] ? 'right' : 'left', indent: 1 }; if (c[2] === 'plata') x.numFmt = '"$" #,##0.00'; };
    columnas.forEach((c, i) => { const x = h.getCell(5, i + 1); x.value = c[0]; pone(x, [c[0], c[1], c[2] && 'numero'], i, B, true); x.fill = pinta(TEAL); });
    filas.forEach((f, k) => { const r = h.getRow(6 + k); r.height = 21; f.forEach((v, i) => { const x = r.getCell(i + 1); x.value = columnas[i][2] === 'plata' && v != null ? v / 100 : v; pone(x, columnas[i], i, TINTA, i === n - 1); if (k % 2) x.fill = pinta(CLARO); }); });
    const fin = 5 + filas.length, t = h.getRow(fin + 1); t.height = 28; columnas.forEach((c, i) => { const x = t.getCell(i + 1); x.value = c[2] === 'plata' ? { formula: `SUM(${L(i)}6:${L(i)}${fin})`, result: filas.reduce((s, f) => s + (f[i] ?? 0), 0) / 100 } : i === 0 ? 'Total' : null; pone(x, c, i, TINTA, true); x.fill = pinta(LIMA); });
    h.autoFilter = `A5:${L(n - 1)}${fin}`; h.views = [{ state: 'frozen', ySplit: 5, showGridLines: false }]; h.pageSetup = { paperSize: 9, orientation: n > 5 ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  }
  return libro.xlsx.writeBuffer();
}
