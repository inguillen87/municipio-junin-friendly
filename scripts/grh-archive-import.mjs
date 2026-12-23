#!/usr/bin/env node
// «Archivo histórico de GRH» desde la consola: lee el respaldo de GRH (.sql.gz) o la caché sqlite de un respaldo y
// arma la importación por partes con el MISMO armado que la pantalla (assets/grh-archive-model.js).
// Nunca imprime datos de personas: sólo cantidades, huellas y tiempos. Nunca escribe datos en el repositorio.
//   --source=<ruta>            respaldo .sql.gz / .sql, o caché .sqlite (con tabla _origen(archivo, sha256))
//   (sin más opciones)         mide: lee, arma el manifiesto y muestra cantidades y tiempo (no sube nada)
//   --api=<https://origen>     sube por partes a /api/internal-grh-archive con la sesión de quien importa
//                              (cookie en la variable MC_COOKIE). La aprobación la da OTRA persona desde la pantalla.
//   --lab-db=<base> --lab-context=<archivo.json>   sólo laboratorio: llama a las funciones SQL con psql local
//   --max-parts=<n>            sube como mucho n partes nuevas y para (se retoma volviendo a correr lo mismo)
import fs from 'node:fs';import path from 'node:path';import zlib from 'node:zlib';import crypto from 'node:crypto';import {spawnSync} from 'node:child_process';
import {GrhSqlDumpReader,GrhArchiveBuilder,GRH_ARCHIVE_TABLES,GRH_ARCHIVE_ENDPOINT,grhArchiveStartBody} from '../assets/grh-archive-model.js';

const parseArgs=argv=>Object.fromEntries(argv.map(a=>{const m=/^--([a-z-]+)(?:=(.*))?$/.exec(a);if(!m)throw Error('Opción inválida: '+a);return [m[1],m[2]??true];}));
const sha256=text=>crypto.createHash('sha256').update(text,'utf8').digest('hex');
const fileSha=file=>new Promise((ok,ko)=>{const h=crypto.createHash('sha256');fs.createReadStream(file).on('data',d=>h.update(d)).on('end',()=>ok(h.digest('hex'))).on('error',ko);});

/** Recorre el respaldo y entrega las filas al armador. Devuelve la procedencia. */
export async function readSource(file,builder){
 if(/\.sqlite$/i.test(file)){
  const {DatabaseSync}=await import('node:sqlite');const db=new DatabaseSync(file,{readOnly:true});
  try{
   const tables=new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r=>r.name));
   const order={calculo:'CODI_01,CAST(PERI_31 AS INTEGER),CAST(MES_31 AS INTEGER),TIPO_31,FECA_31,CAST(LEGA_12 AS INTEGER),CAST(CODI_27 AS INTEGER)'};
   for(const t of GRH_ARCHIVE_TABLES){if(!tables.has(t))continue;for(const r of db.prepare('SELECT * FROM "'+t+'"'+(order[t]?' ORDER BY '+order[t]:'')).iterate()){const o={};for(const [k,v]of Object.entries(r))o[k]=v===null?null:String(v);builder.row(t,o);}await builder.drain();}
   const origin=tables.has('_origen')?db.prepare('SELECT archivo,sha256 FROM _origen').get():null;
   return {sha256:/^[a-f0-9]{64}$/.test(origin?.sha256??'')?origin.sha256:await fileSha(file),name:path.basename(String(origin?.archivo??file)).slice(0,200),kind:'sqlite_cache',completedOn:null,database:null};
  }finally{db.close();}
 }
 const reader=new GrhSqlDumpReader((t,r)=>builder.row(t,r));
 let stream=fs.createReadStream(file);if(/\.gz$/i.test(file))stream=stream.pipe(zlib.createGunzip());stream.setEncoding('utf8');
 for await(const chunk of stream){reader.push(chunk);await builder.drain();}
 const info=reader.finish();
 let completedOn=info.completedOn;if(!completedOn){const m=/(\d{4})(\d{2})(\d{2})\d{0,2}/.exec(path.basename(file));if(m)completedOn=m[1]+'-'+m[2]+'-'+m[3];}
 return {sha256:await fileSha(file),name:path.basename(file).slice(0,200),kind:'sql_gz',completedOn,database:info.database};
}
/** Primera lectura: manifiesto. Segunda (si hay emit): partes. */
export async function buildImport(file,{emit=null,partMaxBytes,partMaxReceipts}={}){
 const builder=new GrhArchiveBuilder({sha256,emit,partMaxBytes,partMaxReceipts});const source=await readSource(file,builder);return builder.finish({source});
}

function psqlLab(db,sql){const r=spawnSync('psql',['-h','127.0.0.1','-p','55417','-U','postgres','-d',db,'-v','ON_ERROR_STOP=1','-Atq'],{input:sql,encoding:'utf8',maxBuffer:64*1024*1024});if(r.status!==0)throw Error((r.stderr||'psql falló').split('\n')[0]);return r.stdout.trim();}
const dollar=(text)=>{let tag='d'+crypto.randomBytes(6).toString('hex');while(text.includes('$'+tag+'$'))tag='d'+crypto.randomBytes(6).toString('hex');return '$'+tag+'$'+text+'$'+tag+'$';};

async function main(){
 const args=parseArgs(process.argv.slice(2));const maxParts=args['max-parts']===undefined?Infinity:Number(args['max-parts']);let sent=0;const room=()=>sent<maxParts;
 const file=args.source;if(typeof file!=='string'||!fs.existsSync(file))throw Error('Indicá --source=<respaldo .sql.gz o caché .sqlite>.');
 const t0=performance.now();const body=grhArchiveStartBody(await buildImport(file));const t1=performance.now();const m=body.manifest;
 const out={pass1Seconds:+((t1-t0)/1000).toFixed(1),source:{kind:body.source.kind,sha256:body.source.sha256,completedOn:body.source.completedOn},
  receipts:m.receipts,lines:m.lines,legajos:m.legajos,months:m.months,firstPeriod:m.firstPeriod,lastPeriod:m.lastPeriod,employees:m.employees,history:m.history,runs:m.runs,concepts:m.concepts,
  anomalousPeriods:m.anomalousPeriods,mixedEncuadre:m.mixedEncuadre,parts:m.parts.length,partBytesMax:null,manifestBytes:JSON.stringify(body).length};
 if(args['lab-db']){
  const db=String(args['lab-db']),ctx=fs.readFileSync(String(args['lab-context']),'utf8').trim();JSON.parse(ctx);
  const t2=performance.now();const started=JSON.parse(psqlLab(db,'SELECT public.grh_archive_start_v1('+dollar(ctx)+'::jsonb,'+dollar(JSON.stringify(body))+'::jsonb)::text;'));
  const have=new Set(started.summary.receivedSeqs);let max=0;
  await buildImport(file,{emit:async(seq,kind,rows,data,sha)=>{max=Math.max(max,data.length);if(sha!==m.parts[seq][2])throw Error('La segunda lectura no coincide con el manifiesto (parte '+seq+').');if(have.has(seq)||!room())return;sent++;psqlLab(db,'SELECT public.grh_archive_part_v1('+dollar(ctx)+'::jsonb,'+"'"+started.importId+"'::uuid,"+seq+','+dollar(data)+')::text;');}});
  Object.assign(out,{importId:started.importId,resumed:started.resumed,partsAlready:have.size,partsSent:sent,uploadSeconds:+((performance.now()-t2)/1000).toFixed(1),partBytesMax:max});
 }else if(args.api){
  const origin=new URL(String(args.api)).origin,cookie=process.env.MC_COOKIE;if(!cookie)throw Error('Falta la variable MC_COOKIE con la sesión de quien importa.');
  const post=async payload=>{for(let attempt=1;;attempt++){const r=await fetch(origin+GRH_ARCHIVE_ENDPOINT,{method:'POST',headers:{'content-type':'application/json',cookie,origin},body:JSON.stringify(payload)}).catch(e=>({ok:false,status:0,json:async()=>({error:e.message})}));
   const v=await r.json().catch(()=>null);if(r.ok&&v?.ok)return v.data;if(attempt>=4||r.status&&r.status<500)throw Error((v?.code?v.code+': ':'')+(v?.error??'HTTP '+r.status));await new Promise(ok=>setTimeout(ok,1500*attempt));}};
  const t2=performance.now();const started=await post({operation:'start',payload:body});const have=new Set(started.summary.receivedSeqs);let max=0;
  await buildImport(file,{emit:async(seq,kind,rows,data,sha)=>{max=Math.max(max,data.length);if(sha!==m.parts[seq][2])throw Error('La segunda lectura no coincide con el manifiesto (parte '+seq+').');if(have.has(seq)||!room())return;sent++;await post({operation:'part',payload:{importId:started.importId,seq,data}});process.stderr.write('parte '+(seq+1)+' de '+m.parts.length+'\n');}});
  Object.assign(out,{importId:started.importId,resumed:started.resumed,partsAlready:have.size,partsSent:sent,uploadSeconds:+((performance.now()-t2)/1000).toFixed(1),partBytesMax:max,next:'Otra persona habilitada revisa y aprueba en «Archivo histórico de GRH».'});
 }
 process.stdout.write(JSON.stringify(out,null,1)+'\n');
}
if(import.meta.url===`file://${process.argv[1]}`)main().catch(e=>{process.stderr.write('Error: '+e.message+'\n');process.exit(1);});
