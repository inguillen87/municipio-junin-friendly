// Manual público y genérico: arma manuales.html y un PDF por guía.
//   node scripts/portada/manuales.mjs          → la página
//   node scripts/portada/manuales.mjs --pdf    → la página y los PDF (necesita Chrome)
// No nombra organismos, personas ni sistemas de terceros. El manual interno sigue en scripts/manual.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// capítulo: [título, para qué sirve, [[paso, detalle]…], qué sigue, si algo falla, video]
export const GUIAS = [
  { id: 'todos', color: '#12806F', titulo: 'Para empezar', para: 'Entrar, buscar y orientarse. Sirve para todas las funciones.', capitulos: [
    ['Entrar por primera vez', 'Activar tu cuenta con la invitación que te mandó el organismo.', [['Abrí «Activar una invitación»', 'Está en la pantalla de ingreso.'], ['Escribí el código', 'Copialo a mano tal como te llegó.'], ['Elegí tu contraseña', 'Desde ahí entrás con tu correo y tu contraseña, y confirmás con el segundo paso.']], 'Adentro vas a ver sólo las tareas de tu función.', 'Si el código no funciona, pedile uno nuevo a quien administra las cuentas.'],
    ['Buscar a una persona', 'Elegir a alguien sin copiar números de una planilla.', [['Escribí el legajo o el apellido', 'La lista se achica mientras escribís.'], ['Marcá a la persona', 'Fijate que el nombre sea el correcto.'], ['Tocá «Usar este legajo»', 'La pantalla queda con esa persona elegida.']], 'Seguís con la tarea en la misma pantalla.', 'Si no aparece, probá con el número de legajo en lugar del apellido.'],
    ['Preguntarle al asistente', 'Sacarte una duda sin salir de la plataforma.', [['Abrí «Sistema y ayuda»', 'Ahí está el Asistente.'], ['Escribí la pregunta', 'En castellano, como se la harías a una persona.'], ['Leé la respuesta y su fuente', 'Dice de dónde salió el dato y hasta qué fecha llega.']], 'Si la respuesta trae pasos, los seguís desde ahí.', 'Si no tiene el dato, lo dice. No completa con algo inventado.', 'asistente'],
  ] },
  { id: 'liquidacion', color: '#7452E8', titulo: 'Liquidación de sueldos', para: 'Para quien prepara, calcula y cierra el mes.', capitulos: [
    ['El mes en seis pasos', 'Hacer el trabajo en orden y no saltear nada.', [['Novedades', 'Lo que cambia este mes en el recibo de cada persona.'], ['Familia y datos', 'Lo que influye en asignaciones y descuentos.'], ['Calcular', 'Arma el recibo de cada persona.'], ['Confirmar', 'Otra persona da por bueno lo calculado.'], ['Cerrar y recibos', 'Congela el mes y habilita los recibos.'], ['Banco', 'Prepara los archivos para acreditar.']], 'Empezá siempre por el paso 1.', 'Si no encontrás una pantalla, escribí lo que querés hacer en el buscador del menú.'],
    ['Calcular un convenio', 'Obtener los sueldos del mes para revisarlos.', [['Elegí el mes y el convenio', 'La pantalla arma los grupos sola.'], ['Dejá afuera a quien no cobra', 'Buscalo por apellido o legajo.'], ['Tocá «Calcular»', 'La barra muestra cuántas personas van y cuánto falta.'], ['Compará con el mes anterior', 'Revisá primero las diferencias grandes.']], 'La pantalla te da un enlace para mandarle a quien confirma.', 'Si un grupo falla, dice por qué y se repite sólo ese grupo.', 'calcular-confirmar'],
    ['Corregir a una persona', 'Arreglar un recibo sin rehacer todo el convenio.', [['Abrí «Anular»', 'Elegí el mes, el convenio y la persona.'], ['Anulá lo calculado', 'Queda registrado quién lo hizo y por qué.'], ['Corregí el dato', 'Por ejemplo, la novedad que estaba mal.'], ['Calculá sólo a esa persona', 'El resto del convenio no se toca.']], 'Ese recibo se vuelve a confirmar.', 'Si «Anular» no aparece, el mes de esa persona ya está cerrado y primero hay que reabrirlo.'],
    ['Cerrar y emitir recibos', 'Dejar el mes terminado.', [['Revisá los totales', 'Personas, bruto, descuentos y neto.'], ['Tildá que revisaste', 'El botón se habilita recién ahí.'], ['Tocá «Cerrar»', 'Desde ese momento los importes no cambian.'], ['Emití los recibos', 'Con una firma aprobada salen como recibo oficial. Sin firma, salen como copia.']], 'Con el mes cerrado se preparan los archivos del banco.', 'Si el cierre tarda, la pantalla lo comprueba sola y avisa cuando terminó.'],
  ] },
  { id: 'personal', color: '#3F6BE4', titulo: 'Personal y asistencia', para: 'Para quien revisa horas y decide adicionales.', capitulos: [
    ['Decidir los adicionales del mes', 'Pasar de las marcas del reloj a una decisión por persona.', [['Elegí el mes', 'Tocá «Calcular propuesta».'], ['Mirá el resumen', 'Cuántas personas cambian respecto del mes anterior.'], ['Leé cada fila', 'Muestra las horas, lo que cobró antes y lo que se propone.'], ['Decidí', 'Aceptá, dejá igual que el mes anterior o elegí otro valor.']], 'Tocá «Enviar a Liquidación» cuando esté completo.', 'Si alguien no tiene marcas, no pierde el adicional por eso: viene propuesto igual que el mes anterior para que lo revises.'],
    ['Corregir un envío', 'Recuperar lo que ya mandaste a Liquidación.', [['Abrí el mes enviado', 'Arriba dice en qué estado está.'], ['Tocá «Retirar envío para corregir»', 'Vuelve a tu pantalla con todo lo que habías decidido.'], ['Cambiá y enviá de nuevo', 'Liquidación recibe la versión corregida.']], 'Liquidación carga las novedades y otra persona las aprueba.', 'Si Liquidación ya lo tomó, pediles que lo devuelvan con un comentario.'],
  ] },
  { id: 'aprobaciones', color: '#C9431F', titulo: 'Aprobaciones', para: 'Para quien decide sobre lo que preparó otra persona.', capitulos: [
    ['Aprobar lo pendiente', 'Resolver todo desde una sola lista.', [['Abrí «Para aprobar»', 'El número indica cuántas cosas te esperan.'], ['Tocá «Ver»', 'Muestra lo necesario para decidir.'], ['Tildá «Lo revisé»', 'En cada renglón que hayas mirado.'], ['Aprobá', 'De a uno, o todo lo revisado junto.']], 'Lo aprobado queda con tu nombre, la fecha y la hora.', 'Si algo no cierra, rechazalo: vuelve a quien lo preparó.', 'para-aprobar'],
    ['Por qué aprueba otra persona', 'Evitar errores y cuidar a quien trabaja.', [['Una persona prepara', 'Carga, calcula o propone.'], ['Otra revisa', 'Ve los números con ojos nuevos.'], ['Queda registro', 'Se sabe quién hizo cada parte.']], 'Lo que preparaste vos aparece en «Esperando a otra persona».', 'Si no ves el botón de aprobar, lo preparaste vos o tu función no lo incluye.'],
  ] },
  { id: 'conduccion', color: '#0B5A6B', titulo: 'Conducción y finanzas', para: 'Para ver los números y simular un aumento.', capitulos: [
    ['Leer el tablero', 'Conocer el estado del organismo de un vistazo.', [['Empezá por el gasto', 'Es el del último mes cerrado.'], ['Mirá las variaciones', 'Plantel, altas, bajas y ausentismo contra el período anterior.'], ['Abrí las alertas', 'Dicen qué hay que resolver y te llevan ahí.']], 'Desde cada alerta entrás a la pantalla que la resuelve.', 'El mes en curso va aparte, porque todavía puede cambiar.'],
    ['Simular una paritaria', 'Saber cuánto cuesta un aumento antes de firmarlo.', [['Cargá el último mes cerrado', 'Es la base de la comparación.'], ['Elegí el aumento', 'Porcentaje o monto fijo, y a qué convenios alcanza.'], ['Sumá un bono o una garantía', 'Si están en la negociación.'], ['Mirá el costo', 'Por mes y por año, con aguinaldo y contribuciones.']], 'Bajalo en PDF o Excel para llevarlo a la reunión.', 'Simular no cambia ningún sueldo. Podés probar las veces que quieras.', 'paritaria'],
  ] },
  { id: 'juridica', color: '#8A5A00', titulo: 'Jurídica y legislativa', para: 'Para registrar normas y seguir plazos.', capitulos: [
    ['Registrar una norma', 'Tener el original, el texto y el historial en un lugar.', [['Tocá «Registrar norma»', 'Se abre una ficha nueva.'], ['Completá la ficha', 'Número, año, título, temas, fecha y el PDF original.'], ['Agregá los artículos', 'Elegí la página y compará el texto con el original.'], ['Revisá y guardá', 'Ves todo junto antes de confirmar.']], 'Queda disponible para buscar, con su versión y quién la registró.', 'Si el texto leído tiene errores, corregilo mirando la página original.', 'juridica-registro'],
    ['Leer un documento escaneado', 'Sacar extractos sin transcribir.', [['Elegí el archivo', 'Se lee en tu computadora.'], ['Compará', 'El original de un lado y el texto del otro.'], ['Guardá los extractos', 'Cada uno recuerda su página.']], 'Usás los extractos en la ficha de una norma.', 'Una imagen borrosa da un texto con errores. Conviene escanear de nuevo.', 'lector-documentos'],
    ['Seguir contratos y plazos', 'Enterarte antes de que algo venza.', [['Cargá el contrato', 'Contraparte, importe y vigencia.'], ['Creá un seguimiento', 'Qué hay que hacer y para cuándo.'], ['Revisá las alertas', 'Están ordenadas: vencidas, hoy, próximos siete días y más adelante.']], 'Cuando lo resolvés, el seguimiento pasa a cerrados.', 'Los seguimientos sin fecha tienen su propio grupo, para que no se pierdan.'],
  ] },
];

const e = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const portada = fs.readFileSync(path.join(raiz, 'producto.html'), 'utf8');
const marca = portada.match(/<a class="marca"[\s\S]*?<\/a>/)[0], wa = portada.match(/<a class="boton lima chico wa"[\s\S]*?<\/a>/)[0];
const cap = ([titulo, sirve, pasos, sigue, falla, video], g, i) => `<details class="cap" id="${g.id}-${i + 1}"${i ? '' : ' open'}><summary>${e(titulo)}<span>${e(sirve)}</span></summary><div class="cuerpo"><ol>${pasos.map(([p, d]) => `<li><b>${e(p)}</b><p>${e(d)}</p></li>`).join('')}</ol>${video ? `<video controls preload="none" playsinline poster="assets/landing/${video}.webp" src="assets/landing/${video}.mp4" aria-label="Videoguía: ${e(titulo)}"><track kind="captions" srclang="es" label="Español" src="assets/landing/${video}.vtt" default></video>` : ''}<dl><div><dt>Qué sigue</dt><dd>${e(sigue)}</dd></div><div><dt>Si algo falla</dt><dd>${e(falla)}</dd></div></dl></div></details>`;
const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="theme-color" content="#07202B">
  <title>Manuales de MuniControl | Guías por función</title>
  <meta name="description" content="Seis guías cortas para usar MuniControl: liquidación, personal, aprobaciones, conducción, jurídica y primeros pasos. En la web y en PDF.">
  <link rel="canonical" href="https://municontrol.com/manuales">
  <meta property="og:type" content="website"><meta property="og:url" content="https://municontrol.com/manuales"><meta property="og:title" content="Manuales de MuniControl"><meta property="og:description" content="Guías cortas por función, en la web y en PDF."><meta property="og:image" content="https://municontrol.com/assets/landing/compartir.jpg"><meta name="twitter:card" content="summary_large_image">
  <link rel="icon" href="/assets/brand/municontrol-mark.svg" type="image/svg+xml">
  <link rel="stylesheet" href="assets/landing/landing.css"><link rel="stylesheet" href="assets/landing/manuales.css">
</head>
<body class="manual">
  <a class="salto" href="#contenido">Saltar al contenido</a>
  <header class="barra"><div class="ancho">${marca}<nav aria-label="Secciones"><a href="/">Inicio</a><a href="/#videos">Videoguías</a><a href="/demo">Demo</a></nav>${wa}</div></header>
  <main id="contenido">
    <section class="tapa"><div class="ancho"><h1>¿Qué necesitás hacer?</h1><label class="busca"><span class="oculto">Buscar en los manuales</span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M16.5 16.5L21 21"/></svg><input id="busca" type="search" autocomplete="off" placeholder="Calcular, aprobar, recibo, norma"></label><p id="hallados" role="status"></p></div></section>
    <div class="ancho cuerpo-manual">
      <nav class="guias" aria-label="Guías">${GUIAS.map(g => `<a href="#${g.id}" data-guia="${g.id}" style="--c:${g.color}">${e(g.titulo)}</a>`).join('')}</nav>
      <div>${GUIAS.map(g => `<section class="guia-manual" id="${g.id}" style="--c:${g.color}" aria-labelledby="t-${g.id}"><header><div><h2 id="t-${g.id}">${e(g.titulo)}</h2><p>${e(g.para)}</p></div><a class="boton chico" href="assets/landing/manual-${g.id}.pdf" download>Bajar en PDF</a></header>${g.capitulos.map((c, i) => cap(c, g, i)).join('')}</section>`).join('')}
      <p class="nada" id="nada" hidden>No hay una guía con esas palabras. Probá con una sola, por ejemplo «recibo».</p></div>
    </div>
  </main>
  <script src="assets/landing/manuales.js" defer></script>
</body>
</html>
`;
fs.writeFileSync(path.join(raiz, 'manuales.html'), html);
console.log('manuales.html', Math.round(html.length / 1024) + ' KB', GUIAS.reduce((s, g) => s + g.capitulos.length, 0) + ' capítulos');

if (process.argv.includes('--pdf')) {
  const { chromium } = await import('playwright');
  const tipos = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
  const servidor = http.createServer((q, r) => { const f = path.join(raiz, path.normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname))); if (!f.startsWith(raiz) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': tipos[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
  await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
  const nav = await chromium.launch({ channel: 'chrome' }), hoja = await nav.newPage();
  await hoja.goto(`http://127.0.0.1:${servidor.address().port}/manuales.html`); await hoja.evaluate(() => document.fonts.ready.then(() => true));
  for (const g of GUIAS) {
    await hoja.evaluate(id => { document.querySelectorAll('.guia-manual').forEach(s => { s.hidden = s.id !== id; }); document.querySelectorAll('details').forEach(d => { d.open = true; }); }, g.id);
    await hoja.pdf({ path: path.join(raiz, `assets/landing/manual-${g.id}.pdf`), format: 'A4', printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: '<div style="width:100%;font:9px sans-serif;color:#53656d;padding:0 16mm;display:flex;justify-content:space-between"><span>MuniControl, una creación de Inmovar. municontrol.com/manuales</span><span class="pageNumber"></span></div>', margin: { top: '16mm', bottom: '18mm', left: '16mm', right: '16mm' } });
  }
  await nav.close(); servidor.close(); console.log('PDF listos');
}
