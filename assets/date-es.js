// Fechas y meses en castellano (es-AR), sin depender del idioma del navegador. Puro: el valor interno sigue siendo
// ISO («2026-11-30», «2026-11») para que las API no cambien; acá sólo se muestra y se interpreta lo que se escribe.
export const MONTHS_ES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const pad=n=>String(n).padStart(2,'0');
const daysIn=(y,m)=>new Date(Date.UTC(y,m,0)).getUTCDate();
const year4=y=>y.length<=2?2000+Number(y):Number(y);

/** «2026-11-30» → «30/11/2026». Vacío o inválido → ''. */
export function formatDateEs(iso){const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso??''));return m?m[3]+'/'+m[2]+'/'+m[1]:'';}
/** «2026-11» → «noviembre de 2026». */
export function formatMonthEs(iso){const m=/^(\d{4})-(\d{2})$/.exec(String(iso??''));return m&&+m[2]>=1&&+m[2]<=12?MONTHS_ES[+m[2]-1]+' de '+m[1]:'';}

function validDate(y,m,d){return Number.isInteger(y)&&y>=1900&&y<=2200&&m>=1&&m<=12&&d>=1&&d<=daysIn(y,m);}

/**
 * Interpreta una fecha escrita: «30/11/2026», «30-11-26», «30.11.2026», «30112026», «301126», «3/1/2026» o ISO.
 * Devuelve «AAAA-MM-DD», '' si está vacía, o null si no se entiende o no existe (31/02).
 */
export function parseDateEs(text){
 const t=String(text??'').trim();if(!t)return '';
 let y,m,d,x;
 if((x=/^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t)))[y,m,d]=[+x[1],+x[2],+x[3]];
 else if((x=/^(\d{1,2})\s*[/.\- ]\s*(\d{1,2})\s*[/.\- ]\s*(\d{2}|\d{4})$/.exec(t)))[d,m,y]=[+x[1],+x[2],year4(x[3])];
 else if((x=/^(\d{2})(\d{2})(\d{4}|\d{2})$/.exec(t)))[d,m,y]=[+x[1],+x[2],year4(x[3])];
 else return null;
 return validDate(y,m,d)?y+'-'+pad(m)+'-'+pad(d):null;
}

/**
 * Interpreta un mes escrito: «11/2026», «11-26», «112026», «noviembre 2026», «nov. de 2026», «2026-11».
 * Devuelve «AAAA-MM», '' si está vacío, o null si no se entiende.
 */
export function parseMonthEs(text){
 const t=String(text??'').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');if(!t)return '';
 let y,m,x;
 if((x=/^(\d{4})-(\d{1,2})$/.exec(t)))[y,m]=[+x[1],+x[2]];
 else if((x=/^(\d{1,2})\s*[/.\- ]\s*(\d{2}|\d{4})$/.exec(t)))[m,y]=[+x[1],year4(x[2])];
 else if((x=/^(\d{2})(\d{4})$/.exec(t)))[m,y]=[+x[1],+x[2]];
 else if((x=/^([a-z]+)\.?\s*(?:de\s+|del\s+)?(\d{2}|\d{4})$/.exec(t))){
  const word=x[1].replace(/^set(iembre)?$/,m=>m==='set'?'sep':'septiembre');
  const i=word.length>=3?MONTHS_ES.findIndex(n=>n.startsWith(word)):-1;if(i<0)return null;[m,y]=[i+1,year4(x[2])];
 }else return null;
 return Number.isInteger(y)&&y>=1900&&y<=2200&&m>=1&&m<=12?y+'-'+pad(m):null;
}

/** Mensaje claro si el valor no está entre min y max (ISO); '' si está bien. */
export function rangeProblem(iso,{min='',max='',kind='date'}={}){
 if(!iso)return '';
 const show=kind==='month'?formatMonthEs:formatDateEs;
 if(min&&iso<min)return 'Tiene que ser desde '+show(min)+'.';
 if(max&&iso>max)return 'Tiene que ser hasta '+show(max)+'.';
 return '';
}
export const DATE_HINT='Escribila como dd/mm/aaaa, por ejemplo 30/11/2026.';
export const MONTH_HINT='Escribilo como mm/aaaa o con el nombre, por ejemplo 11/2026 o noviembre 2026.';
