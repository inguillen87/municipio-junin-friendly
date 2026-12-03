// Lee un ZIP sin compresión (el que arman los libros y notas de MuniControl) para revisar su contenido en las pruebas.
export function unzipStored(bytes){
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),decoder=new TextDecoder(),out={};let offset=0;
 while(offset+30<=bytes.length&&view.getUint32(offset,true)===0x04034b50){
  const method=view.getUint16(offset+8,true),size=view.getUint32(offset+18,true),nameLength=view.getUint16(offset+26,true),extra=view.getUint16(offset+28,true);
  if(method!==0)throw Error('ZIP comprimido: no esperado');
  const name=decoder.decode(bytes.subarray(offset+30,offset+30+nameLength)),start=offset+30+nameLength+extra;
  out[name]=decoder.decode(bytes.subarray(start,start+size));offset=start+size;
 }
 return out;
}
