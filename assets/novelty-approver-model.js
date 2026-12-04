// «Tenés N cosas para aprobar»: a partir de los circuitos que lee la campanita (sólo cantidades), qué puede decidir esta
// cuenta. Un circuito que no respondió o con una cuenta imposible no aporta cero ni aparece. Si el circuito no dice
// cuáles son de esta cuenta (reviewable null) se cuentan todas, como la campanita, y se marca como «sin confirmar».
// Avisos en tiempo real (relojes que no mandan datos, etc.): se miran, no se aprueban. Nunca suman a «Para aprobar».
export const NOTICE_KEYS=Object.freeze(new Set(['clock-silence']));
export function approverSummary(circuits){
 const items=[],notices=[];let failed=0;
 for(const c of Array.isArray(circuits)?circuits:[]){
  if(!c||typeof c.title!=='string'||!c.title||typeof c.href!=='string')continue;
  if(c.error===true){failed++;continue;}
  if(!Number.isSafeInteger(c.count)||c.count<0)continue;
  const sure=Number.isSafeInteger(c.reviewable)&&c.reviewable>=0&&c.reviewable<=c.count;
  if(c.reviewable!==null&&c.reviewable!==undefined&&!sure)continue;
  const mine=sure?c.reviewable:c.count;
  if(NOTICE_KEYS.has(String(c.key))){if(c.count>0)notices.push({key:String(c.key),title:c.title,href:c.href,count:c.count});continue;}
  if(mine>0)items.push({key:String(c.key??c.title),title:c.title,href:c.href,count:mine,sure});
 }
 const total=items.reduce((n,i)=>n+i.count,0);
 return {total,items,failed,notices};
}

export function approverHeadline(total){
 return total===1?'Tenés 1 cosa para aprobar':'Tenés '+total+' cosas para aprobar';
}
