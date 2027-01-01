// Precarga (node --import) para tomar capturas sobre el servidor simulado de un verificador del repositorio:
// cuando el verificador abre su primera página, se la entrega a una escena del manual y el verificador ya no sigue.
// Variables: MANUAL_SCENE (archivo de la escena), MANUAL_OUT, MANUAL_VIDEO=1, MANUAL_SKIP (páginas a dejar pasar).
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import pw from 'playwright';
import { launchOptions, contextOptions, VIEWPORT } from './manual-lab.mjs';
import { runScenario } from './manual-director.mjs';

const video = process.env.MANUAL_VIDEO === '1', skip = Number(process.env.MANUAL_SKIP || 0);
const VP = video ? VIEWPORT.video : VIEWPORT.manual;
let gotos = 0, taken = false;
const never = () => new Promise(() => {});
const launch = pw.chromium.launch.bind(pw.chromium);
pw.chromium.launch = async (opts = {}) => {
  const base = launchOptions();
  const browser = await launch({ ...opts, ...base, args: [...(opts.args || []).filter(x => !/^--lang/.test(x)), ...base.args] });
  const wrap = context => {
    const newPage = context.newPage.bind(context);
    context.newPage = async () => {
      const page = await newPage(); const goto = page.goto.bind(page);
      page.goto = async (url, o) => {
        if (taken) return never();
        if (gotos++ < skip) return goto(url, o);
        taken = true;
        try {
          const origin = new URL(url).origin, errors = []; page.on('pageerror', e => errors.push(e.message));
          const mod = await import(pathToFileURL(path.resolve(process.env.MANUAL_SCENE)).href);
          await runScenario(mod, { page, context, browser, origin, firstUrl: url, goto, errors }, { out: process.env.MANUAL_OUT, video });
        } catch (e) { console.error('ESCENA CON ERROR', e); process.exitCode = 1; }
        await browser.close().catch(() => {}); process.exit(process.exitCode || 0);
      };
      return page;
    };
    return context;
  };
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (o = {}) => wrap(await newContext({ ...o, ...contextOptions(VP), recordVideo: undefined }));
  browser.newPage = async (o = {}) => (await browser.newContext(o)).newPage();
  return browser;
};
