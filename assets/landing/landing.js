// Landing pública: historia que avanza con el scroll, videoguías y apariciones. Sin librerías ni datos de personas.
(function () {
  document.documentElement.classList.remove('sin-js');
  var quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var linea = document.querySelector('.avance'), flotante = document.querySelector('.flotante'), pide = false;
  function alMover() { pide = false; var alto = document.documentElement.scrollHeight - innerHeight; linea.style.transform = 'scaleX(' + (alto > 0 ? scrollY / alto : 0) + ')'; flotante.classList.toggle('on', scrollY > 700 && scrollY < alto - 500); }
  addEventListener('scroll', function () { if (!pide) { pide = true; requestAnimationFrame(alMover); } }, { passive: true }); alMover();

  // Hora del reloj de la portada: la hora real de quien mira.
  var hora = document.querySelector('.hora');
  function reloj() { hora.textContent = new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false }); } reloj(); setInterval(reloj, 15000);

  // Historia: el paso más cercano al centro de lectura manda qué cuadro y qué color se ven.
  var pasos = [].slice.call(document.querySelectorAll('.paso')), cuadros = document.querySelectorAll('.cuadro'), vitrina = document.querySelector('.vitrina'), actual = -1;
  function elegir() {
    var guia = innerHeight * (innerWidth <= 1000 ? .8 : .5), mejor = 0, dist = Infinity;
    pasos.forEach(function (p, i) { var r = p.getBoundingClientRect(), d = Math.abs((r.top + r.bottom) / 2 - guia); if (d < dist) { dist = d; mejor = i; } });
    if (mejor === actual) return; actual = mejor;
    pasos.forEach(function (p, i) { p.classList.toggle('on', i === mejor); }); cuadros.forEach(function (c, i) { c.classList.toggle('on', i === mejor); });
    vitrina.style.setProperty('--c', pasos[mejor].dataset.color);
  }
  addEventListener('scroll', elegir, { passive: true }); addEventListener('resize', elegir); elegir();

  // Videoguías: un reproductor y su lista.
  var video = document.getElementById('video'), texto = document.getElementById('video-texto'), botones = [].slice.call(document.querySelectorAll('.guion button'));
  function poner(b, tocar) {
    var id = b.dataset.video; botones.forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
    video.pause(); video.poster = 'assets/landing/' + id + '.webp'; video.innerHTML = '';
    var pista = document.createElement('track'); pista.kind = 'captions'; pista.srclang = 'es'; pista.label = 'Español'; pista.src = 'assets/landing/' + id + '.vtt'; pista.default = true;
    video.src = 'assets/landing/' + id + '.mp4'; video.append(pista); texto.textContent = b.dataset.texto; if (tocar) video.play().catch(function () {});
  }
  botones.forEach(function (b) { b.addEventListener('click', function () { poner(b, true); if (innerWidth <= 1000) video.scrollIntoView({ block: 'center', behavior: quieto ? 'auto' : 'smooth' }); }); }); poner(botones[0], false);

  // Municipio en vivo: al pasar por una persona, la ventana muestra la pantalla que va a encontrar.
  var puertas = [].slice.call(document.querySelectorAll('.puerta')), fotos = document.querySelectorAll('.fotos img'), ventana = document.querySelector('.ventana');
  puertas.forEach(function (p, i) { function ver() { puertas.forEach(function (x, k) { x.classList.toggle('on', k === i); }); fotos.forEach(function (f, k) { f.classList.toggle('on', k === i); }); } p.addEventListener('pointerenter', ver); p.addEventListener('focus', ver); if (!i) ver(); });
  if (!quieto) ventana.parentElement.addEventListener('pointermove', function (e) { var r = ventana.getBoundingClientRect(); ventana.style.setProperty('--x', ((e.clientX - r.left) / r.width - .5).toFixed(3)); ventana.style.setProperty('--y', ((e.clientY - r.top) / r.height - .5).toFixed(3)); });

  var partes = document.querySelectorAll('.ap');
  if (quieto || !('IntersectionObserver' in window)) { partes.forEach(function (e) { e.classList.add('visto'); }); return; }
  var ojo = new IntersectionObserver(function (l) { l.filter(function (e) { return e.isIntersecting; }).forEach(function (e, k) { e.target.style.transitionDelay = Math.min(k * 90, 360) + 'ms'; e.target.classList.add('visto'); ojo.unobserve(e.target); setTimeout(function () { e.target.style.transitionDelay = ''; }, 1300); }); }, { threshold: .1 });
  partes.forEach(function (e) { ojo.observe(e); });
})();
