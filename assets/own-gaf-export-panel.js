// Pantalla de descarga del pase a GAF, dentro de Contabilidad → Imputación propia. Se monta en la sección de la
// distribución aprobada: cada descarga vuelve a pedir la imputación, comprueba que sigue aprobada, vigente y con la
// misma huella (lo hace `fresh`, que provee el panel de imputación) y recién ahí arma el archivo.
// El cotejo con un archivo de referencia se hace en la computadora: el archivo elegido no se envía a ningún lado.
import {prepareGafExport,createGafFile,compareGafInsuarte,GAF_COMPARE_REASONS} from './own-gaf-export-model.js';
import {GAF_EXPORT_LAYOUTS,GAF_PRESENTED_LAYOUT_ID,gafExportLayout,readGafFile} from './own-gaf-export-layout.js';
const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
export function mountGafExport(container,{fresh,perform,status}){
 const host=node('section');host.className='imputation-gaf';host.dataset.gaf='';
 host.innerHTML=`<h3>Pase a GAF (sistema contable)</h3>
 <p>Arma los archivos para Hacienda desde esta imputación aprobada: <strong>INSUARTE</strong> (renglones de imputación: repartición, concepto, partida, institucional, nomenclador, legajos e importe), <strong>INSUTACO</strong> (cada concepto por repartición con su partida, proveedor, cuenta y datos bancarios) e <strong>INSULEGA</strong> (cada legajo con su institucional y nomenclador). Son los mismos campos de las pantallas «Integración GRH – GAF» de GRH.</p>
 <p>El diseño es propio y está pendiente de homologar con Hacienda: GAF hoy lee esos datos directamente de GRH. Antes de cargar el primero, cotejalo con lo que tiene GRH para el mismo mes.</p>
 <label>Diseño del archivo<select data-gaf-layout></select></label>
 <button type="button" data-gaf-prepare>Preparar archivos para GAF</button>
 <p data-gaf-summary role="status"></p><div data-gaf-files class="imputation-actions"></div>
 <details data-gaf-compare-box hidden><summary>Cotejar el INSUARTE con un archivo de referencia</summary><p>Elegí un INSUARTE con el mismo diseño (por ejemplo, armado desde GRH para el mismo mes). Se compara por repartición, concepto, institucional y nomenclador; el archivo no sale de esta computadora.</p><input type="file" accept=".txt,text/plain" data-gaf-reference><p data-gaf-compare role="status"></p></details>`;
 container.append(host);const $=k=>host.querySelector('[data-gaf-'+k+']');let review=null;
 for(const l of Object.values(GAF_EXPORT_LAYOUTS)){const o=node('option',l.label);o.value=l.id;o.selected=l.id===GAF_PRESENTED_LAYOUT_ID;$('layout').append(o);}
 const clear=()=>{review=null;$('summary').textContent='';$('files').replaceChildren();$('compare-box').hidden=true;$('compare').textContent='';$('reference').value='';};
 const prepare=async current=>{const d=await fresh(current);if(!d)return null;const r=await prepareGafExport(d,{layoutId:$('layout').value});return current()?r:null;};
 function show(r){review=r;$('files').replaceChildren();
  $('summary').textContent=`${r.period} · año ${r.fiscalYear} · revisión aprobada ${r.approvedRevision} · ${r.employeeCount} legajos · ${r.files.map(f=>f.recordCount+' '+f.id.toUpperCase()).join(' · ')}. Concilia con la imputación aprobada en las cuatro naturalezas.`;
  for(const f of r.files){const b=node('button','Descargar '+f.name);b.type='button';b.dataset.gafDownload=f.id;b.addEventListener('click',()=>perform(async current=>{
   // Se vuelve a preparar desde la imputación vigente; si cambió algo, no se descarga.
   const again=await prepare(current);if(!again)return;if(again.allocationSha256!==review.allocationSha256||again.approvedRevision!==review.approvedRevision||again.layoutId!==review.layoutId){clear();throw Error('Cambió la imputación o el diseño. Prepará los archivos de nuevo.');}
   const out=createGafFile(again,f.id),url=URL.createObjectURL(new Blob([out.bytes],{type:'text/plain;charset=windows-1252'})),a=node('a');a.href=url;a.download=out.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),0);status(`${out.name}: ${out.recordCount} renglones descargados.`);}));$('files').append(b);}
  $('compare-box').hidden=false;
 }
 $('layout').addEventListener('change',clear);
 $('prepare').addEventListener('click',()=>perform(async current=>{clear();const r=await prepare(current);if(r){show(r);status('Archivos para GAF preparados y verificados.');}}));
 $('reference').addEventListener('change',()=>perform(async()=>{const file=$('reference').files[0];if(!file||!review)return;if(file.size>16777216)throw Error('El archivo de referencia supera 16 MiB.');
  const ref=readGafFile(gafExportLayout(review.layoutId),'insuarte',new Uint8Array(await file.arrayBuffer())),c=compareGafInsuarte(review.records.insuarte,ref);
  const reasons=Object.entries(c.reasons).filter(([,v])=>v).map(([k,v])=>`${GAF_COMPARE_REASONS[k]}: ${v}`);
  $('compare').textContent=`MuniControl ${c.mineCount} · referencia ${c.referenceCount} · idénticos ${c.identical} · difieren ${c.different}${reasons.length?' ('+reasons.join(' · ')+')':''}.`;}));
 return {clear,get review(){return review;}};
}
