import {createHash} from 'node:crypto';
import {SALARY_STREAM_PAGE_BYTES,SALARY_STREAM_VERSION,SALARY_STREAM_PAGE_BYTES_V2,SALARY_STREAM_VERSION_V2} from '../../assets/native-salary-stream-model.js';
// v1: páginas de 256 KiB en hexadecimal (lectura anterior); v2: páginas de 2 MiB en base64 (312). Mismos bytes, misma huella.
export function salaryStreamFixture(value,{format='v1'}={}){
 const bytes=Buffer.isBuffer(value)?value:Buffer.from(JSON.stringify(value));
 const snapshotSha256=createHash('sha256').update(bytes).digest('hex');
 const [version,pageBytes,field,encoding]=format==='v2'?[SALARY_STREAM_VERSION_V2,SALARY_STREAM_PAGE_BYTES_V2,'base64','base64']:[SALARY_STREAM_VERSION,SALARY_STREAM_PAGE_BYTES,'hex','hex'];
 const pageCount=Math.ceil(bytes.length/pageBytes);
 const frames=Array.from({length:pageCount},(_,pageIndex)=>({
  version,scopeVersion:value.scopeVersion??'a'.repeat(64),snapshotSha256,
  totalBytes:bytes.length,pageBytes,pageCount,pageIndex,
  [field]:bytes.subarray(pageIndex*pageBytes,(pageIndex+1)*pageBytes).toString(encoding),
 }));
 return{bytes,frames,snapshotSha256};
}
