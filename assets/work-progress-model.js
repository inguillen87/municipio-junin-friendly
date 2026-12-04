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

// Botón «trabajando»: a quién pertenece cada pedido a /api/ (sin DOM, para probarlo solo).
// Un botón queda trabajando sólo por los pedidos que nacieron de SU clic: los que empiezan mientras se atiende ese clic
// (mismo turno del navegador) y los que continúan uno propio apenas termina (la pantalla lee la respuesta y pide la
// parte siguiente). Nunca hereda pedidos de otro panel (por ejemplo la bandeja que recorre corridas mientras tanto).
// Si la pantalla lo deshabilitó y lo vuelve a habilitar, se libera en el acto. El doble clic se descarta sólo mientras
// su propio pedido sigue en curso.
export const WORK_CONTINUE_MS=120;   // un pedido que empieza hasta acá después de terminar uno propio lo continúa
export const WORK_STUCK_DISABLED_MS=8000;
export function createButtonWork({now=()=>Date.now(),continueMs=WORK_CONTINUE_MS,stuckMs=WORK_STUCK_DISABLED_MS}={}){
 const entries=new Map();let clickTask=null;
 const tracker={
  entries,
  /** Clic voluntario. {blocked:true} si su propio pedido sigue en curso (doble clic); si no, empieza la tarea del clic
   *  y {release:true} indica que había que liberar el «trabajando» anterior. */
  click(button,{disabled=false,inputs=''}={}){
   const e=entries.get(button);
   if(e&&e.requests.size>0&&!(e.sawDisabled&&!disabled)&&e.inputs===inputs)return{blocked:true,release:false};
   if(e)entries.delete(button);
   clickTask={button,at:now(),inputs};
   return{blocked:false,release:!!e};
  },
  /** Terminó el turno del clic: lo que empiece después ya no nace de él (salvo continuación de un pedido propio). */
  clickDone(button){if(!button||clickTask?.button===button)clickTask=null;},
  /** Empieza el pedido `id`. Devuelve el botón que recién pasa a «trabajando» (o null). */
  start(id){
   const t=now();
   if(clickTask){
    let e=entries.get(clickTask.button),created=null;
    if(!e){e={since:clickTask.at,requests:new Set(),lastEnd:-Infinity,last:t,sawDisabled:false,inputs:clickTask.inputs};entries.set(clickTask.button,e);created=clickTask.button;}
    e.requests.add(id);e.last=t;return created;
   }
   for(const e of entries.values())if(t-e.lastEnd<=continueMs){e.requests.add(id);e.last=t;}
   return null;
  },
  end(id){const t=now();for(const e of entries.values())if(e.requests.delete(id)){e.lastEnd=t;e.last=t;}},
  /** La pantalla cambió `disabled`. true: hay que liberarlo ya (lo había deshabilitado y lo volvió a habilitar). */
  disabledChanged(button,disabled){
   const e=entries.get(button);if(!e)return false;
   if(disabled){e.sawDisabled=true;return false;}
   return e.sawDisabled;
  },
  /** ¿Se libera ahora? (ciclo periódico) */
  settled(button,{disabled=false,connected=true,fresh=false}={}){
   const e=entries.get(button);if(!e)return false;if(!connected)return true;
   if(disabled){e.sawDisabled=true;return e.requests.size===0&&now()-e.last>stuckMs&&!fresh;}
   if(e.sawDisabled)return true;
   return e.requests.size===0&&now()-e.last>=continueMs;
  },
  delete(button){return entries.delete(button);},
 };
 return tracker;
}
