import {SalaryInputError,salaryBootstrap,salaryExact,salaryHash} from './native-salary-catalog-model.js';
import {withPageProgress} from './work-progress-bus.js';

export const SALARY_STREAM_VERSION='native-salary-stream.v1';
export const SALARY_STREAM_PAGE_BYTES=256*1024;
export const SALARY_STREAM_MAX_BYTES=64*1024*1024;
export const SALARY_STREAM_MAX_PAGES=SALARY_STREAM_MAX_BYTES/SALARY_STREAM_PAGE_BYTES;
// 312: el servidor entrega páginas de 2 MiB en base64 (~2,7 MB por respuesta) cuando la migración está instalada; el mismo
// documento y la misma huella que las páginas de 256 KiB en hexadecimal, que se siguen aceptando.
export const SALARY_STREAM_VERSION_V2='native-salary-stream.v2';
export const SALARY_STREAM_PAGE_BYTES_V2=2*1024*1024;
// Páginas pedidas a la vez después de la primera (la que fija la huella). Cada pedido repite la autorización completa.
export const SALARY_STREAM_PARALLEL=4;
const formats={
 [SALARY_STREAM_VERSION]:{pageBytes:SALARY_STREAM_PAGE_BYTES,field:'hex'},
 [SALARY_STREAM_VERSION_V2]:{pageBytes:SALARY_STREAM_PAGE_BYTES_V2,field:'base64'},
};
const head=['version','scopeVersion','snapshotSha256','totalBytes','pageBytes','pageCount','pageIndex'];
const fail=()=>{throw new SalaryInputError('CONTRACT_INVALID','No se pudo verificar el maestro completo. Conservamos el borrador; volvé a consultar.');};

export function salaryStreamFrame(frame,index,manifest=null){
 const format=formats[frame?.version];if(!format)fail();
 if(!salaryExact(frame,[...head,format.field])||!salaryHash(frame.scopeVersion)||!salaryHash(frame.snapshotSha256)||!Number.isSafeInteger(frame.totalBytes)||frame.totalBytes<1||frame.totalBytes>SALARY_STREAM_MAX_BYTES||frame.pageBytes!==format.pageBytes||frame.pageCount!==Math.ceil(frame.totalBytes/format.pageBytes)||!Number.isSafeInteger(index)||index<0||index>=frame.pageCount||frame.pageIndex!==index)fail();
 if(manifest&&head.filter(k=>k!=='pageIndex').some(k=>frame[k]!==manifest[k]))fail();
 const bytes=Math.min(format.pageBytes,frame.totalBytes-index*format.pageBytes),chunk=frame[format.field];
 if(typeof chunk!=='string')fail();
 if(format.field==='hex'){if(chunk.length!==bytes*2||!/^[a-f0-9]+$/.test(chunk))fail();}
 else if(chunk.length!==4*Math.ceil(bytes/3)||!/^[A-Za-z0-9+/]*={0,2}$/.test(chunk)||chunk.length-chunk.replace(/=+$/,'').length!==(3-bytes%3)%3)fail();
 return frame;
}

const HEX=new Int16Array(128).fill(-1);for(let i=0;i<16;i++){HEX['0123456789abcdef'.charCodeAt(i)]=i;}
// Copia los bytes de una página ya verificada en su lugar del documento completo.
function placeFrame(bytes,frame){
 const format=formats[frame.version],offset=frame.pageIndex*format.pageBytes;
 if(format.field==='hex'){const hex=frame.hex;for(let i=0,o=offset;i<hex.length;i+=2,o++)bytes[o]=(HEX[hex.charCodeAt(i)]<<4)|HEX[hex.charCodeAt(i+1)];return;}
 const binary=atob(frame.base64),expected=Math.min(format.pageBytes,frame.totalBytes-offset);
 if(binary.length!==expected)fail();
 for(let i=0;i<binary.length;i++)bytes[offset+i]=binary.charCodeAt(i);
}

// Última consulta completa verificada de esta pestaña (sólo en memoria): si la primera página informa la misma huella, el
// documento es el mismo byte a byte y no se vuelven a pedir las demás páginas. Nunca reemplaza la primera página: cada
// lectura sigue pasando por la autorización completa y por la huella actual del servidor.
export function salarySnapshotMemory(){return {sha:null,scopeVersion:null,text:null};}
export const SALARY_SNAPSHOT_MEMORY=salarySnapshotMemory();

// Only a verified complete snapshot reaches the catalog model. Display filters
// never participate in transport. No mutation is split into business requests.
export async function readSalaryBootstrap(fetchPage,{isCurrent=()=>true,digest=bytes=>crypto.subtle.digest('SHA-256',bytes),parallel=SALARY_STREAM_PARALLEL,memory=SALARY_SNAPSHOT_MEMORY}={}){
 fetchPage=withPageProgress(fetchPage,'Leyendo el maestro salarial'); // sólo avisa «página X de N»; las páginas pasan intactas
 const current=()=>{if(!isCurrent())throw new DOMException('Consulta descartada','AbortError');};
 current();const first=salaryStreamFrame(await fetchPage(0,null),0);current();
 if(memory&&memory.sha===first.snapshotSha256&&memory.scopeVersion===first.scopeVersion&&typeof memory.text==='string'){
  let value;try{value=JSON.parse(memory.text);}catch{fail();}
  if(value?.scopeVersion!==first.scopeVersion)fail();
  return salaryBootstrap(value);
 }
 const bytes=new Uint8Array(first.totalBytes);
 try{
  placeFrame(bytes,first);
  // Las demás páginas, de a `parallel` a la vez. Ante el primer error o si la consulta se descarta no se pide ninguna más;
  // las que ya estaban en camino se esperan y se descartan. Nada se expone hasta verificar la huella del conjunto.
  let next=1,failure=null;
  const worker=async()=>{
   while(failure===null&&next<first.pageCount){
    const index=next++;
    try{current();const frame=salaryStreamFrame(await fetchPage(index,first.snapshotSha256),index,first);current();placeFrame(bytes,frame);}
    catch(e){if(failure===null)failure=e;}
   }
  };
  // Varias a la vez sólo con la lectura de la 312 (v2, bloqueo compartido). Sin la migración, la lectura anterior (v1) toma
  // un bloqueo exclusivo: pedidas en paralelo chocan (…_BUSY), así que van de a una, como antes.
  const lanes=first.version===SALARY_STREAM_VERSION_V2&&Number.isSafeInteger(parallel)?parallel:1;
  await Promise.all(Array.from({length:Math.max(1,Math.min(lanes,first.pageCount-1))},worker));
  if(failure!==null)throw failure;
  current();const actual=Array.from(new Uint8Array(await digest(bytes)),b=>b.toString(16).padStart(2,'0')).join('');current();
  if(actual!==first.snapshotSha256)fail();
  let text,value;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);value=JSON.parse(text);}catch{fail();}
  if(value?.scopeVersion!==first.scopeVersion)fail();
  const result=salaryBootstrap(value);
  if(memory)Object.assign(memory,{sha:first.snapshotSha256,scopeVersion:first.scopeVersion,text});
  return result;
 }finally{bytes.fill(0);}
}
