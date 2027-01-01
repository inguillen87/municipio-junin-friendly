// Inicio del portal interno: para quien puede confirmar, arriba de todo las liquidaciones calculadas que esperan su
// confirmación («Confirmar CONVENIO · mes · neto $X» con «Ir a confirmar»). Lee recién cuando la pantalla terminó de
// cargar lo suyo, para no competir con sus lecturas. Sin pendientes no muestra nada.
import {mountRunConfirmCards} from './run-confirm-cards.js';
import {ownRunWorkspaceAccess} from './own-payroll-run-workspace-model.js';
import {pageSettled} from './pending-bell-mount.js';

async function start(doc=document){
 const view=doc.getElementById('view-inicio'),head=view?.querySelector('.page-heading');
 if(!head||doc.getElementById('inicioRunConfirm'))return null;
 let caps;try{const r=await fetch('/api/internal-auth',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});if(!r.ok)return null;caps=ownRunWorkspaceAccess(await r.json()).caps;}catch{return null;}
 const css=new URL('approvals-inbox.css',import.meta.url).href;if(![...doc.querySelectorAll('link[rel=stylesheet]')].some(l=>l.href===css)){const link=doc.createElement('link');link.rel='stylesheet';link.href=css;doc.head.append(link);}
 const host=doc.createElement('section');host.id='inicioRunConfirm';head.after(host);
 const cards=mountRunConfirmCards(host,{caps,title:'Para confirmar'});
 await pageSettled();return cards.load();
}
if(typeof document!=='undefined'){if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>start(),{once:true});else start();}
