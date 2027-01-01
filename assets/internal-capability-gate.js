(function (global) {
  'use strict';

  var AUTH_URL = '/api/internal-auth';
  var CAPABILITY_PATTERN = /^[a-z][a-z0-9._-]{2,119}$/;
  var ROUTE_REQUIREMENTS = Object.freeze({
    'internal-dashboard.html': { any: ['workforce.summary.read', 'workforce.employee.read'] },
    'internal-dashboard.html#inicio': { any: ['workforce.summary.read'] },
    'internal-dashboard.html#legajos': { any: ['workforce.employee.read'] },
    'juridica-registro.html': { any: ['legal.norm.read'] },
    'internal-legal-followups.html': { any: ['legal.norm.read'] },
    'internal-legal-coordination.html': { any: ['legal.norm.read'] },
    'internal-legal-matters.html': { any: ['legal.norm.read'] },
    'internal-legal-expedients.html': { any: ['legal.norm.read'] },
    'internal-legal-case-documents.html': { any: ['legal.norm.read'] },
    'internal-legal-case-actions.html': { any: ['legal.norm.read'] },
    'internal-legal-contracts.html': { any: ['legal.norm.read'] },
    'internal-legal-contract-obligations.html': { any: ['legal.norm.read'] },
    'internal-legal-contract-agenda.html': { any: ['legal.norm.read'] },
    'internal-legal-alert-center.html': { any: ['legal.norm.read'] },
    'internal-legal-norm-relations.html': { any: ['legal.norm.read'] },
    'centro-acciones.html': { any: ['actions.read'] },
    'fuentes-tiempo.html': { any: ['time.source.read', 'time.catalog.read'] },
    'catalogo-tiempo.html': { all: ['time.catalog.read'] },
    'relojes-marcaciones.html': { any: ['attendance.read'] },
    'asistencia-dispositivos.html': { all: ['attendance.area.read'] },
    'estructura.html': { any: ['workforce.structure.read'] },
    'integracion-datos.html': { any: ['lineage.read'] },
    'nomina-control.html': { any: ['payroll.read'] },
    'novedades-nomina.html': { any: ['payroll.novelty.read'] },
    'importar-novedades-grh.html': { all: ['payroll.novelty.read','payroll.novelty.prepare','payroll.novelty.nominal.read','workforce.employee.read'] },
    'gestion-comparativa.html': { any: ['management.analytics.read'] },
    'presupuesto-control.html': { any: ['budget.approved.read'] },
    'ausentismo-control.html': { any: ['absence.analytics.read', 'absence.nominal.read'] },
    'licencias-control.html': { any: ['leave.policy.read', 'leave.preview.read'] },
    'calidad-operativa.html': { any: ['quality.read', 'lineage.read'] },
    'asistente.html': { any: ['assistant.use'] },
    'reportes-rrhh.html': { any: ['workforce.summary.read', 'management.analytics.read', 'workforce.employee.read'] },
    'friendly-dashboard.html': { any: ['workforce.summary.read', 'management.analytics.read'] },
    // Tablero del Intendente: cada bloque pide su propia lectura agregada; la página abre con cualquiera de ellas.
    'tablero-intendente.html': { any: ['payroll.calculation.read', 'payroll.novelty.read', 'workforce.summary.read', 'management.analytics.read', 'absence.analytics.read', 'budget.approved.read', 'workforce.employee.read', 'attendance.read'] },
    'administracion-plataforma.html': {
      platformOwner: true,
      anyPlatform: [
        'platform.tenants.manage', 'platform.users.invite',
        'platform.users.manage', 'platform.roles.manage'
      ]
    }
  });

  function normalizedCapabilities(value) {
    return new Set(Array.isArray(value) ? value.map(function (entry) {
      return String(entry || '').trim();
    }).filter(function (entry) {
      return CAPABILITY_PATTERN.test(entry);
    }) : []);
  }

  function requiredCapabilities(value) {
    return String(value || '').trim().split(/\s+/).filter(function (entry) {
      return CAPABILITY_PATTERN.test(entry);
    });
  }

  function normalizedPlatformRoles(value) {
    return new Set(Array.isArray(value) ? value.map(function (entry) {
      return String(entry || '').trim().toUpperCase();
    }).filter(Boolean) : []);
  }

  function normalizedRoute(href, baseHref) {
    try {
      var url = new URL(href, baseHref);
      var resolved = global.MuniControlRoutes && global.MuniControlRoutes.resolve(href, baseHref);
      var pathname = url.pathname.replace(/\/+$/, '');
      var file = resolved ? resolved.file : pathname.slice(pathname.lastIndexOf('/') + 1) || 'internal-dashboard.html';
      var hash = url.hash.toLowerCase();
      if (file === 'internal-dashboard.html' && (hash === '#inicio' || hash === '#legajos')) return file + hash;
      return file;
    } catch (_) {
      return '';
    }
  }

  function allowed(requirement, tenantCapabilities, platformCapabilities, platformRoles) {
    var contract = requirement && typeof requirement === 'object' ? requirement : {};
    var tenant = tenantCapabilities instanceof Set ? tenantCapabilities : normalizedCapabilities(tenantCapabilities);
    var platform = platformCapabilities instanceof Set ? platformCapabilities : normalizedCapabilities(platformCapabilities);
    var roles = platformRoles instanceof Set ? platformRoles : normalizedPlatformRoles(platformRoles);
    if (contract.denied === true) return false;
    if (contract.platformOwner === true && !roles.has('PLATFORM_OWNER')) return false;
    var anyPlatform = Array.isArray(contract.anyPlatform) ? contract.anyPlatform : [];
    var allPlatform = Array.isArray(contract.allPlatform) ? contract.allPlatform : [];
    if (anyPlatform.length && !anyPlatform.some(function (capability) { return platform.has(capability); })) return false;
    if (allPlatform.length && !allPlatform.every(function (capability) { return platform.has(capability); })) return false;
    if (contract.platform === true) {
      return Array.from(platform).some(function (capability) { return capability.startsWith('platform.'); });
    }
    var any = Array.isArray(contract.any) ? contract.any : [];
    var all = Array.isArray(contract.all) ? contract.all : [];
    if (any.length && !any.some(function (capability) { return tenant.has(capability); })) return false;
    if (all.length && !all.every(function (capability) { return tenant.has(capability); })) return false;
    return contract.platformOwner === true || anyPlatform.length > 0 || allPlatform.length > 0
      || any.length > 0 || all.length > 0;
  }

  function setVisibility(node, visible) {
    if (!node) return;
    node.hidden = !visible;
    if (visible) {
      node.removeAttribute('data-mc-capability-denied');
      node.removeAttribute('aria-hidden');
    } else {
      node.setAttribute('data-mc-capability-denied', 'true');
      node.setAttribute('aria-hidden', 'true');
    }
  }

  function elementRequirement(node, baseHref) {
    if (!node || typeof node.getAttribute !== 'function') return null;
    var any = requiredCapabilities(node.getAttribute('data-requires-any-capability'));
    var all = requiredCapabilities(node.getAttribute('data-requires-all-capability'));
    var platform = node.hasAttribute('data-requires-platform-capability');
    if (any.length || all.length || platform) return { any: any, all: all, platform: platform };
    var href = node.getAttribute('href');
    if (!href) return null;
    var requirement = ROUTE_REQUIREMENTS[normalizedRoute(href, baseHref)];
    if (requirement) return requirement;
    if (!global.MuniControlRoutes || !global.MuniControlRoutes.resolve(href, baseHref)) {
      try {
        var url = new URL(href, baseHref);
        if (url.origin === new URL(baseHref).origin && !/^(?:#|mailto:|tel:)/i.test(href) && !/\/(?:assets|api)\//.test(url.pathname)) return { denied: true };
      } catch (_) { return { denied: true }; }
    }
    return null;
  }

  function apply(root, access, baseHref) {
    var scope = root && typeof root.querySelectorAll === 'function' ? root : document;
    var contract = access && typeof access === 'object' ? access : {};
    var tenant = normalizedCapabilities(contract.tenantCapabilities);
    var platform = normalizedCapabilities(contract.platformCapabilities);
    var platformRoles = normalizedPlatformRoles(contract.platformRoles);
    var candidates = scope.querySelectorAll('a[href], [data-requires-any-capability], [data-requires-all-capability], [data-requires-platform-capability]');
    Array.prototype.forEach.call(candidates, function (node) {
      var requirement = elementRequirement(node, baseHref || global.location.href);
      if (requirement) setVisibility(node, allowed(requirement, tenant, platform, platformRoles));
    });
    Array.prototype.forEach.call(scope.querySelectorAll('.nav-group'), function (group) {
      var destinations = Array.prototype.slice.call(group.querySelectorAll('a[href], button'));
      group.hidden = destinations.length > 0 && !destinations.some(function (item) { return !item.hidden; });
    });
    return { tenantCapabilities: tenant, platformCapabilities: platform, platformRoles: platformRoles };
  }

  function installFailClosedStyle() {
    if (!global.document || document.getElementById('mcCapabilityGateStyle')) return;
    var gatedRoutes = Object.keys(ROUTE_REQUIREMENTS).map(function (route) { return route.split('#')[0]; });
    gatedRoutes = Array.from(new Set(gatedRoutes));
    var pendingSelectors = gatedRoutes.map(function (route) {
      return 'html:not([data-mc-capability-ready="true"]) a[href*="' + route + '"]';
    });
    if (!global.MuniControlRoutes) pendingSelectors.push('html:not([data-mc-capability-ready="true"]) a[href]');
    if (global.MuniControlRoutes) global.MuniControlRoutes.definitions.forEach(function (entry) {
      if (!ROUTE_REQUIREMENTS[entry.file]) return;
      [entry.path].concat(entry.aliases).forEach(function (path) {
        [path, path.slice(1)].filter(Boolean).forEach(function (href) {
          var prefix = 'html:not([data-mc-capability-ready="true"]) a';
          pendingSelectors.push(prefix + '[href="' + href + '"]', prefix + '[href^="' + href + '?"]', prefix + '[href^="' + href + '#"]');
        });
      });
    });
    pendingSelectors.push(
      'html:not([data-mc-capability-ready="true"]) [data-requires-any-capability]',
      'html:not([data-mc-capability-ready="true"]) [data-requires-all-capability]',
      'html:not([data-mc-capability-ready="true"]) [data-requires-platform-capability]',
      '[data-mc-capability-denied="true"]'
    );
    var style = document.createElement('style');
    style.id = 'mcCapabilityGateStyle';
    style.textContent = pendingSelectors.join(',\n') + '{display:none!important}';
    document.head.appendChild(style);
  }

  function validSession(payload) {
    return Boolean(payload && payload.ok === true && payload.authenticated === true
      && payload.access && typeof payload.access === 'object');
  }

  async function loadSession() {
    var response = await global.fetch(AUTH_URL, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json', 'Cache-Control': 'no-store' }
    });
    if (!response.ok) throw new Error('capability_session_unavailable');
    var payload = await response.json();
    if (!validSession(payload)) throw new Error('capability_session_invalid');
    return payload;
  }

  function start() {
    if (!global.document || typeof global.fetch !== 'function') return Promise.resolve(null);
    document.documentElement.setAttribute('data-mc-capability-state', 'checking');
    var sessionPromise = loadSession();
    var domPromise = document.readyState === 'loading'
      ? new Promise(function (resolve) { document.addEventListener('DOMContentLoaded', resolve, { once: true }); })
      : Promise.resolve();
    return Promise.all([sessionPromise, domPromise]).then(function (values) {
      var result = apply(document, values[0].access, global.location.href);
      document.documentElement.setAttribute('data-mc-capability-ready', 'true');
      document.documentElement.setAttribute('data-mc-capability-state', 'ready');
      document.dispatchEvent(new CustomEvent('municontrol:capabilities-ready', { detail: result }));
      return result;
    }).catch(function () {
      document.documentElement.removeAttribute('data-mc-capability-ready');
      document.documentElement.setAttribute('data-mc-capability-state', 'denied');
      return null;
    });
  }

  installFailClosedStyle();
  var api = Object.freeze({
    apply: apply,
    allowed: allowed,
    normalizedRoute: normalizedRoute,
    requirements: ROUTE_REQUIREMENTS,
    ready: start()
  });
  global.MuniControlCapabilityGate = api;

  // Sesión de trabajo: el servidor da por terminada una sesión sin pedidos durante una hora. Quien deja MuniControl
  // abierto mientras atiende otra cosa (otra ventana, una llamada, el almuerzo) no tiene que volver a ingresar: mientras
  // haya una pestaña abierta y la persona haya usado la computadora en las últimas dos horas, cada diez minutos se avisa
  // al servidor que la sesión sigue en uso. Una sola pestaña avisa por vez. El límite total de la sesión no cambia, y
  // después de dos horas sin tocar nada la sesión vence como siempre.
  (function keepWorkSession() {
    if (!global.document || !global.fetch || !global.setInterval) return;
    var EVERY = 10 * 60 * 1000, IDLE_LIMIT = 2 * 60 * 60 * 1000, KEY = 'mc-session-heartbeat-at', lastActivity = Date.now();
    var touch = function () { lastActivity = Date.now(); };
    ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (name) { global.addEventListener(name, touch, { passive: true, capture: true }); });
    global.document.addEventListener('visibilitychange', function () { if (global.document.visibilityState === 'visible') touch(); });
    function recently() { try { return Date.now() - Number(global.localStorage.getItem(KEY) || 0) < EVERY - 30000; } catch (e) { return false; } }
    function beat() {
      if (Date.now() - lastActivity > IDLE_LIMIT || recently()) return;
      try { global.localStorage.setItem(KEY, String(Date.now())); } catch (e) { /* sin memoria: avisa igual */ }
      global.fetch(AUTH_URL, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } }).catch(function () { /* sin red: se reintenta en el próximo turno */ });
    }
    global.setInterval(beat, EVERY);
  })();
})(typeof window === 'undefined' ? globalThis : window);
