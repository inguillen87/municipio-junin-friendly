// Laboratorio del manual: abre la aplicación real (public/, armada con scripts/build-friendly.mjs) en Chromium y
// responde /api con datos de ejemplo que define cada escena. Nada sale del navegador: cualquier otro origen se corta.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const PUB = path.join(ROOT, 'public');
export const ORIGIN = 'https://municontrol.ensayo';
export const TYPES = { '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.wasm': 'application/wasm', '.traineddata': 'application/octet-stream', '.gz': 'application/gzip' };
export const VIEWPORT = { manual: { width: 1366, height: 900 }, video: { width: 1440, height: 810 } };

// Rutas limpias (/nomina, /novedades…) a su página, como las resuelve la plataforma.
export function cleanRoutes() {
  const src = fs.readFileSync(path.join(PUB, 'assets/app-routes.js'), 'utf8'), out = {};
  for (const m of src.matchAll(/\['([a-z0-9-]+\.html)', '(\/[a-z0-9-]*)', \[([^\]]*)\]\]/g)) { out[m[2]] = m[1]; for (const a of m[3].matchAll(/'([^']+)'/g)) out[a[1]] = m[1]; }
  return out;
}
// Todos los permisos que nombra la aplicación: la cuenta de ejemplo ve todo el menú.
export function allCapabilities() {
  const caps = new Set();
  for (const f of ['assets/internal-capability-gate.js', 'assets/work-area-model.js', 'assets/liquidaciones-menu.js', 'assets/approvals-drawer.js']) {
    const p = path.join(PUB, f); if (!fs.existsSync(p)) continue;
    for (const m of fs.readFileSync(p, 'utf8').matchAll(/'([a-z][a-z0-9_-]*(?:\.[a-z0-9_-]+)+)'/g)) if (!/\.(html|js|css|json|svg)$/.test(m[1]) && m[1].length < 120) caps.add(m[1]);
  }
  return [...caps];
}
export function session(caps = allCapabilities(), extra = {}) {
  return { ok: true, authenticated: true, sessionVersion: 2, user: { id: 'ensayo', email: 'liquidaciones@ensayo.example', displayName: 'Persona de ejemplo' },
    access: { context: 'tenant', tenant: { id: '00000000-0000-4000-8000-000000000001', name: 'Municipio de ejemplo', slug: 'ensayo', roleKey: 'payroll' }, tenantCapabilities: caps, platformCapabilities: [], platformRoles: [] },
    expiresAt: '2099-01-01T00:00:00Z', ...extra };
}
export const launchOptions = () => ({ headless: true, ...(process.env.MANUAL_CHANNEL === 'no' ? {} : { channel: 'chromium' }), args: ['--lang=es-419'], env: { ...process.env, LANGUAGE: 'es_419', LANG: 'es_AR.UTF-8' }, ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}) });
export const contextOptions = (viewport) => ({ viewport, deviceScaleFactor: 2, locale: 'es-AR', timezoneId: 'America/Argentina/Mendoza', serviceWorkers: 'block', reducedMotion: 'reduce' });

export async function openLab({ api = () => undefined, caps, sess, viewport, log = [] } = {}) {
  const browser = await chromium.launch(launchOptions());
  const context = await browser.newContext(contextOptions(viewport));
  const CLEAN = cleanRoutes();
  await context.route('**/*', async route => {
    const r = route.request(), u = new URL(r.url());
    if (u.origin !== ORIGIN) return route.abort();
    if (u.pathname.startsWith('/api/')) {
      let body = null; try { body = r.postDataJSON(); } catch { body = r.postData(); }
      let out; try { out = await api({ u, method: r.method(), body, headers: r.headers(), path: u.pathname, q: Object.fromEntries(u.searchParams) }); } catch (e) { console.error('API de ejemplo con error', u.pathname, e.message); }
      if (out === undefined && u.pathname === '/api/internal-auth') out = sess || session(caps);
      log.push({ m: r.method(), p: u.pathname + u.search, hit: out !== undefined });
      if (out === undefined) return route.fulfill({ status: 404, json: { ok: false, error: 'No disponible en el ejemplo.' } });
      if (out && out.__raw) return route.fulfill(out.__raw);
      const status = out?.__status || 200; if (out?.__status) { out = { ...out }; delete out.__status; }
      return route.fulfill({ status, json: out });
    }
    let p = decodeURIComponent(u.pathname); if (CLEAN[p]) p = '/' + CLEAN[p];
    const f = path.resolve(PUB, '.' + p);
    if (!f.startsWith(PUB + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ body: fs.readFileSync(f), contentType: TYPES[path.extname(f)] || 'application/octet-stream' });
  });
  const page = await context.newPage(); page.setDefaultTimeout(15000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  return { browser, context, page, log, errors, origin: ORIGIN };
}
