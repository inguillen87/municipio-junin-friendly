#!/usr/bin/env node
// Capturas (y, con --video, la grabación para las videoguías) de las escenas de scripts/manual/escenas/.
// Todo con datos de ejemplo: cada escena usa el servidor simulado de un verificador del repositorio (meta.script)
// o la aplicación armada en public/ con respuestas de ejemplo (meta.api). Requiere `node scripts/build-friendly.mjs`.
// Uso: node scripts/capture-manual-escenas.mjs --dir=<carpeta> [--video] [--solo=id1,id2]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(here, '..');
const arg = k => process.argv.find(a => a.startsWith('--' + k + '='))?.slice(k.length + 3);
const out = path.resolve(arg('dir') ?? 'verification/manual'), video = process.argv.includes('--video');
fs.mkdirSync(out, { recursive: true });
const una = arg('una');
if (una) {
  // Una escena sin verificador: la aplicación real con su API de ejemplo.
  const mod = await import(pathToFileURL(path.resolve(una)).href);
  const { openLab, VIEWPORT } = await import('./lib/manual-lab.mjs'); const { runScenario } = await import('./lib/manual-director.mjs');
  const lab = await openLab({ viewport: video ? VIEWPORT.video : VIEWPORT.manual, caps: mod.meta.caps, sess: mod.meta.session, api: async r => mod.api ? mod.api(r) : undefined });
  await runScenario(mod, lab, { out, video });
  if (process.env.LAB_LOG) console.log([...new Set(lab.log.filter(l => !l.hit).map(l => l.m + ' ' + l.p))].join('\n'));
  await lab.browser.close(); process.exit(process.exitCode || 0);
}
const dirEsc = path.join(here, 'manual', 'escenas');
const solo = arg('solo')?.split(',');
const files = fs.readdirSync(dirEsc).filter(f => f.endsWith('.mjs') && !f.startsWith('_')).filter(f => !solo || solo.includes(f.replace(/\.mjs$/, '')));
const result = [];
for (const f of files) {
  const file = path.join(dirEsc, f), { meta } = await import(pathToFileURL(file).href);
  if (video && meta.video === false) continue;
  const env = { ...process.env, LANGUAGE: 'es_419', LANG: 'es_AR.UTF-8', MANUAL_SCENE: file, MANUAL_OUT: out, MANUAL_VIDEO: video ? '1' : '0', MANUAL_SKIP: String(meta.skip ?? 0) };
  const t0 = Date.now();
  const r = meta.script
    ? spawnSync(process.execPath, ['--import', pathToFileURL(path.join(here, 'lib', 'manual-hijack.mjs')).href, meta.script, ...(meta.args || [])], { cwd: ROOT, env, stdio: 'inherit', timeout: 300000 })
    : spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--una=' + file, '--dir=' + out, ...(video ? ['--video'] : [])], { cwd: ROOT, env, stdio: 'inherit', timeout: 300000 });
  result.push({ id: meta.id, ok: r.status === 0, s: Math.round((Date.now() - t0) / 1000) });
}
console.log(JSON.stringify({ ok: result.every(r => r.ok), out, result }));
if (!result.every(r => r.ok)) process.exitCode = 1;
