// Reglas puras de la barra de progreso (sin DOM): textos de tiempo, lectura de «X de N» y aviso de demora.
export const WORK_SHOW_AFTER_MS=900;      // antes de esto no se dibuja nada: lo rápido no parpadea
export const WORK_SLOW_AFTER_MS=20000;    // desde acá se avisa que sigue trabajando
export const WORK_VERY_SLOW_AFTER_MS=120000;

/** «hace 4 s», «hace 38 s», «hace 1 min 05 s», «hace 12 min». */
export function workElapsedText(ms){
 const s=Math.max(0,Math.floor(Number(ms)/1000)||0);
 if(s<60)return 'hace '+s+' s';
 const m=Math.floor(s/60),r=s%60;
 if(m>=10)return 'hace '+m+' min';
 return 'hace '+m+' min '+String(r).padStart(2,'0')+' s';
}

/** Duración corta para estimados: «40 s», «3 min», «1 h 10 min». */
export function workDurationText(ms){
 const s=Math.max(0,Math.round(Number(ms)/1000)||0);
 if(s<60)return Math.max(5,Math.ceil(s/5)*5)+' s';
 const m=Math.round(s/60);if(m<60)return m+' min';
 return Math.floor(m/60)+' h '+(m%60)+' min';
}

/** Un texto de estado «en curso» termina en «…» o «...» (convención de toda la plataforma). */
export function workingText(text){
 const t=String(text??'').trim();
 return t.length>1&&t.length<=600&&/(?:…|\.\.\.)$/.test(t);
}

const NUMBER='(\\d{1,3}(?:\\.\\d{3})+|\\d+)';
const COUNT=new RegExp(NUMBER+'\\s+de\\s+'+NUMBER+'(?![\\d/-])','g');
const toInt=v=>Number(String(v).replaceAll('.',''));
/** Avance escrito en el texto: «parte 3 de 12…», «Leyendo cierres: 1.200 de 4.000…». Toma el último par válido. */
export function workCountIn(text){
 const t=String(text??'');let found=null;
 for(const m of t.matchAll(COUNT)){
  const done=toInt(m[1]),total=toInt(m[2]);
  if(Number.isSafeInteger(done)&&Number.isSafeInteger(total)&&total>1&&total<=1000000&&done<=total&&!(total>=1900&&total<=2100&&done<=31))found={done,total};
 }
 return found;
}

/** Fracción 0..1 o null si no se conoce. */
export function workShare(done,total){
 const d=Number(done),t=Number(total);
 if(!Number.isFinite(d)||!Number.isFinite(t)||t<=0||d<0)return null;
 return Math.min(1,d/t);
}

/** Aviso suave según el tiempo transcurrido (vacío si todavía no hace falta). */
export function workSlowNotice(ms,{slowAfter=WORK_SLOW_AFTER_MS,verySlowAfter=WORK_VERY_SLOW_AFTER_MS}={}){
 if(ms>=verySlowAfter)return 'Sigue trabajando. Las operaciones grandes pueden tardar varios minutos; no cierres esta pestaña.';
 if(ms>=slowAfter)return 'Sigue trabajando; puede tardar unos minutos.';
 return '';
}

/** Estimado de lo que falta a partir de lo ya hecho (mismo ritmo). null si no hay base suficiente. */
export function workRemainingMs(elapsedMs,done,total){
 const d=Number(done),t=Number(total),e=Number(elapsedMs);
 if(!(d>0)||!(t>d)||!(e>0))return null;
 return e/d*(t-d);
}

/** Texto accesible del avance para lectores de pantalla (aria-valuetext). */
export function workValueText({stage='',done=null,total=null,elapsedMs=0}={}){
 const share=workShare(done,total);
 const head=stage?String(stage).replace(/(?:…|\.\.\.)$/,''):'Trabajando';
 return head+(share===null?'':', '+Math.round(share*100)+' %')+', '+workElapsedText(elapsedMs).replace(/^hace /,'empezó hace ');
}
