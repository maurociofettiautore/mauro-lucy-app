import {endpoint} from './commerce-client.js';
export function setupReaders(getUser){
 const $=id=>document.getElementById(id);
 const euro=c=>(c/100).toLocaleString('it-IT',{style:'currency',currency:'EUR'});
 const day=t=>new Date(t).toLocaleDateString('it-IT');
 const group=$('reader-list'),filter=$('reader-filter'),query=$('reader-query');
 let report=null,serial=0;
 function add(parent,tag,text){
  const n=document.createElement(tag);n.textContent=text;parent.append(n);return n;
 }
 function clear(){
  $('wallet').replaceChildren();$('ledger').replaceChildren();serial++;report=null;group.replaceChildren();query.value='';filter.value='';$('reader-message').textContent='';
  for(const name of ['users','active','gross','orders'])$('total-'+name).textContent='—';
 }
 function render(){
  if(!report)return;
  group.replaceChildren();
  const search=query.value.trim().toLowerCase();
  const list=report.readers.filter(p=>(!search||p.nickname.toLowerCase().includes(search)||p.orders.some(o=>o.id.toLowerCase().includes(search)||o.label.toLowerCase().includes(search)))&&
   (!filter.value||(filter.value==='active'?p.plan:p.orders.some(o=>o.kind===filter.value))));
  $('reader-message').textContent=list.length+' risultati su '+report.readers.length+' · aggiornamento '+report.time;
  if(!list.length)add(group,'p',report.readers.length?'Nessun lettore corrisponde alla ricerca.':'I profili dei lettori e gli ordini appariranno qui.');
  for(const p of list){
   const item=add(group,'article','');
   add(item,'h3',p.nickname||'Nickname da completare');
   add(item,'strong',p.points.toLocaleString('it-IT')+' punti');
   if(p.since)add(item,'small',' · Profilo dal '+day(p.since));
   add(item,'p',p.plan?p.plan.title+(p.plan.expires?' · scade il '+day(p.plan.expires):' · senza scadenza'):'Nessun abbonamento attivo');
   if(!p.orders.length){add(item,'small','Nessun ordine');continue}
   const details=add(item,'details','');add(details,'summary','Storico ordini ('+p.orders.length+')');
   for(const o of p.orders){
    const row=add(details,'div','');row.style.cssText='padding:14px 0;border-top:1px solid #633;overflow-wrap:anywhere';
    add(row,'strong',o.label+' · '+euro(o.cents));
    add(row,'p',day(o.created)+' · '+o.state+(o.expires?' · scadenza '+day(o.expires):''));
    add(row,'small','Ordine '+o.id);
   }
  }
 }
 function finances(data){
  const wallet=$('wallet'),ledger=$('ledger');
  wallet.replaceChildren();ledger.replaceChildren();
  const orders=data.readers.flatMap(p=>p.orders.map(o=>({...o,nick:p.nickname}))).sort((a,b)=>b.created-a.created);
  add(wallet,'h3',euro(data.gross)+' · incassi lordi validi');
  for(const [kind,title] of [['buy','Acquisti'],['rent','Noleggi'],['plan','Piani']]){
   const rows=orders.filter(o=>o.kind===kind&&o.state==='Pagato');
   add(wallet,'p',title+' · '+rows.length+' · '+euro(rows.reduce((n,r)=>n+r.cents,0)));
  }
  add(wallet,'small','Esclusi gli ordini esterni, le revoche e le prove. Per il netto, le commissioni e i trasferimenti consulta PayPal.');
  add(wallet,'a',' Apri PayPal').href='https://www.paypal.com/';
  const filter=add(ledger,'input','');filter.placeholder='Nickname, ordine, prodotto o stato';filter.setAttribute('aria-label',filter.placeholder);
  const csv=add(ledger,'button','Esporta CSV'),list=add(ledger,'div','');
  filter.oninput=()=>{
   const rows=orders.filter(o=>[o.nick,o.label,o.id,o.state].join(' ').toLowerCase().includes(filter.value.trim().toLowerCase()));
   list.replaceChildren();add(list,'p',rows.length+' movimenti');
   for(const o of rows){
    const row=add(list,'article','');add(row,'h3',o.nick+' · '+euro(o.cents));add(row,'p',o.label+' · '+o.state);add(row,'small',day(o.created)+' · '+o.id);
   }
   csv.onclick=()=>{
    const lines=[['Data','Nickname','Riferimento','Prodotto','Stato','Centesimi EUR'],...rows.map(o=>[day(o.created),o.nick,o.id,o.label,o.state,o.cents])];
    const url=URL.createObjectURL(new Blob(['\ufeff'+lines.map(r=>r.map(v=>'"'+String(v).replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"').join(';')).join('\r\n')],{type:'text/csv'}));
    const a=document.createElement('a');a.href=url;a.download='biblioteca.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
   };
  };filter.oninput();
 }
 async function refresh(){
  const user=getUser();if(!user)return;
  const seq=++serial;
  $('reader-message').textContent='Aggiornamento…';
  try{
   const data=await endpoint('/commerce/live/readers',{user});
   if(seq!==serial||user!==getUser())return;
   report={...data,time:new Date().toLocaleTimeString('it-IT')};
   $('total-users').textContent=data.readers.length;
   $('total-active').textContent=data.active;
   $('total-gross').textContent=euro(data.gross);
   $('total-orders').textContent=data.count;
   finances(data);render();
  }catch{if(seq===serial){clear();$('reader-message').textContent='Elenco non disponibile. Premi Aggiorna per riprovare.'}}
 }
 query.oninput=filter.onchange=render;
 $('reader-refresh').onclick=refresh;
 $('go-readers').onclick=()=>document.querySelector('[data-target="utenti"]').click();
 document.querySelectorAll('[data-target="utenti"],[data-target="dashboard"],[data-target="pagamenti"],[data-target="storico-generale"]').forEach(b=>b.addEventListener('click',refresh));
 return {refresh,clear};
}
