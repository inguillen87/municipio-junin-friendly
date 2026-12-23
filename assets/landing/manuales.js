// Manuales públicos: buscador y guía activa. Sin librerías; la página se lee completa sin este archivo.
(function () {
  var busca = document.getElementById('busca'), hallados = document.getElementById('hallados'), nada = document.getElementById('nada');
  var guias = [].slice.call(document.querySelectorAll('.guia-manual')), enlaces = [].slice.call(document.querySelectorAll('.guias a')), caps = [].slice.call(document.querySelectorAll('.cap'));
  var llano = function (t) { return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); };
  var textos = caps.map(function (c) { return llano(c.textContent + ' ' + c.closest('.guia-manual').querySelector('h2').textContent); });
  var iniciales = caps.map(function (c) { return c.open; }), buscando = false;
  busca.addEventListener('input', function () {
    var palabras = llano(busca.value).split(/\s+/).filter(Boolean), n = 0;
    caps.forEach(function (c, i) { var va = palabras.every(function (p) { return textos[i].indexOf(p) >= 0; }); c.hidden = !va; if (va) n++; if (!palabras.length) c.open = iniciales[i]; else if (!buscando) c.open = false; });
    buscando = palabras.length > 0; if (buscando && n === 1) caps.filter(function (c) { return !c.hidden; })[0].open = true;
    guias.forEach(function (g) { g.hidden = !g.querySelector('.cap:not([hidden])'); }); enlaces.forEach(function (a, i) { a.hidden = guias[i].hidden; });
    hallados.textContent = !buscando ? '' : n === 1 ? 'Un tema encontrado' : n + ' temas encontrados'; nada.hidden = n > 0; activa();
  });
  function activa() { var k = 0; guias.forEach(function (g, i) { if (!g.hidden && g.getBoundingClientRect().top < 200) k = i; }); enlaces.forEach(function (a, i) { var on = i === k; if (on && !a.classList.contains('on') && innerWidth <= 1000) a.parentNode.scrollTo({ left: a.offsetLeft - 28 }); a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); }); }
  addEventListener('scroll', activa, { passive: true }); activa();
  function abrir() { var c = location.hash && document.getElementById(location.hash.slice(1)); if (c && c.tagName === 'DETAILS') { c.open = true; c.scrollIntoView(); } } addEventListener('hashchange', abrir); abrir();
  // Un solo video a la vez.
  document.addEventListener('play', function (ev) { document.querySelectorAll('video').forEach(function (v) { if (v !== ev.target) v.pause(); }); }, true);
  addEventListener('beforeprint', function () { caps.forEach(function (c) { c.open = true; }); });
})();
