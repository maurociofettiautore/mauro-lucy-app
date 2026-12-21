import {endpoint} from './commerce-client.js';
import {auth} from './firebase-config.js';
import {onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js';
const $=id=>document.getElementById(id),admin=!!$('admin-panel'),root=admin?$('ordini'):$('club');
const api='/commerce/live/'+(admin?'studio':'community');
const rewards={10000:'T-shirt',30000:'Felpa',40000:'Maglia a maniche lunghe',50000:'Tuta'};
const date=t=>new Date(t).toLocaleDateString('it-IT');
function el(p,tag,text=''){const e=document.createElement(tag);e.textContent=text;p.append(e);return e}
function box(p,title){const d=el(p,'details');el(d,'summary',title);return d}
function select(p,label,values){
 const s=el(el(p,'label',label),'select');
 for(const v of values){const [key,title]=Array.isArray(v)?v:[v,v];el(s,'option',title).value=key}return s
}
function field(p,label,max=1200){
 const e=el(el(p,'label',label),max>100?'textarea':'input');e.maxLength=max;e.required=true;return e
}
let generation=0,account;
function action(parent,label,prepare){
 const b=el(parent,'button',label),msg=el(parent,'p');msg.setAttribute('role','status');
 const user=account;
 b.type='button';b.onclick=async()=>{
  if(user!==auth.currentUser)return;
  b.disabled=true;
  try{
   const body=prepare();if(!body)return;
   msg.textContent='Salvataggio…';
   const result=await endpoint(api,{user,body});
   if(user!==auth.currentUser)return;
   if(body.action==='sync-hop'){await load(user);return}
   if(body.action==='push-check'){msg.textContent='Collegamento verificato in lettura. Nessuna notifica inviata.';return}
   if(body.action==='recesso'){b.hidden=true;msg.textContent='Recesso ricevuto. ';receipt(msg,result);return}
   if(body.action==='redeem'){location.assign('./digital-library.html#personale');return}
   msg.textContent=body.action==='push'?'Richiesta accettata da OneSignal.':'Salvato. Premi Aggiorna per vedere lo stato.';
   if(['favorite','hide','stop','icon'].includes(body.action))await load(user);
   else {b.hidden=true;return}
  }catch(e){msg.textContent=e.message}
  finally{b.disabled=false}
 };
}
function receipt(parent,m){
 const time=new Date(m.created);
 el(parent,'span',time.toLocaleString('it-IT')+' · ');
 const link=el(parent,'a','Scarica ricevuta di recesso');
 link.href='data:text/plain;charset=utf-8,'+encodeURIComponent(['Mauro Ciofetti · Ricevuta di recesso',m.id,time.toISOString(),m.body,'maurociofettiautore@gmail.com'].join('\n'));
 link.download='recesso-'+m.id+'.txt';
}
function showWithdrawal(){
 const d=$('recesso');
 if(d&&location.hash==='#recesso'){d.open=true;d.scrollIntoView()}
}
window.addEventListener('hashchange',showWithdrawal);
function reader(data){
 const panel=$('club'),cards=[...document.querySelectorAll('article[data-title]')];
 if(cards.length){
  for(const card of cards){
   const book=Number(card.querySelector('.rent-action').dataset.book);
   const area=el(card,'div');area.className='ml-extra';
   const fav=!!data.activity.find(x=>x.book===book)?.fav;
   action(area,fav?'♥ Rimuovi dai preferiti':'♡ Aggiungi ai preferiti',()=>({action:'favorite',book,fav:!fav}));
   if(fav){const btn=el(panel,'button',card.querySelector('h3').textContent);btn.onclick=()=>{card.hidden=false;card.style.display='';card.scrollIntoView()}}
   const d=box(area,'Recensioni');
   const reviews=data.reviews.filter(r=>r.kind==='review-'+book);
   if(!reviews.length)el(d,'p','Ancora nessuna recensione.');
   for(const r of reviews)el(d,'p',r.body);
   el(d,'small','Per chi ha accesso al libro. Dopo la moderazione il testo sarà visibile agli iscritti, senza nickname.');
   const score=select(d,'Voto',[5,4,3,2,1]),review=field(d,'La tua recensione');
   action(d,'Invia per revisione',()=>({action:'review',book,text:review.value,rating:+score.value}));
  }
  return;
 }
 if(data.canTestPush&&$('push-toggle')){
  const area=el($('notifiche'),'div');area.className='ml-extra';
  const test=el(area,'button','Prova solo su questo dispositivo');test.type='button';test.className='button';
  const result=el(area,'p');result.setAttribute('role','status');
  el(area,'a','Verifica accesso e lettura').href='./digital-library.html#prova-lettura';
  const owner=account;
  test.onclick=async()=>{
   const subscription=window.mlPushDevice?.();
   if(owner!==auth.currentUser)return;
   if(!subscription){result.textContent='Attiva le notifiche e attendi la conferma prima della prova.';return}
   test.disabled=true;result.textContent='Invio della prova…';
   try{
    await endpoint('/commerce/live/studio',{user:owner,body:{action:'push-device',subscription}});
    result.textContent='OneSignal ha accettato la prova. Controlla il Centro notifiche del dispositivo.';
   }catch(e){result.textContent=e.message}
   finally{test.disabled=false}
  };
 }
 const iconLabel=el($('reader-name').parentNode,'span',data.icon+' · '+data.points.toLocaleString('it-IT')+' punti');iconLabel.className='ml-extra';
 const icons=box(panel,data.icon+'  Il tuo avatar · '+data.points.toLocaleString('it-IT')+' punti');
 const icon=select(icons,'Scegli il simbolo del tuo profilo',['📚','🐺','🐈‍⬛','🦇','🦊','🌙','🌹','🗝️','🦉']);icon.value=data.icon;
 action(icons,'Salva avatar',()=>({action:'icon',icon:icon.value}));
 const history=box(panel,'I miei ordini · '+(data.orders||[]).length);
 if(!(data.orders||[]).length)el(history,'p','Non hai ancora pagamenti completati.');
 for(const r of data.orders||[]){
  el(history,'h4',date(r.paid)+' · '+r.label);
  el(history,'p',(r.cents/100).toFixed(2)+' € · '+(r.revoked?'Revocato':r.expires?'Scadenza '+date(r.expires):'Senza scadenza'));
  el(history,'small','Riferimento '+r.id);
 }
 const promo=box(panel,'Riscatta un libro in omaggio'),code=field(promo,'Codice promozionale',32);
 action(promo,'Riscatta',()=>({action:'redeem',code:code.value.trim().toUpperCase()}));
 const prizes=box(panel,'Richiedi un premio');
 el(prizes,'p','Una richiesta per soglia raggiunta. Il saldo è cumulativo. Attendi la conferma prima di fornire dati per la consegna.');
 for(const [points,name] of Object.entries(rewards)){
  const row=el(prizes,'article');el(row,'strong',name+' · '+Number(points).toLocaleString('it-IT')+' punti');
  if(data.inbox.some(x=>x.kind==='reward-'+points)){el(row,'p','Richiesta registrata. Vedi i messaggi.');continue}
  if(data.points<+points){el(row,'p','Mancano '+(+points-data.points)+' punti');continue}
  const size=select(row,'Taglia',['XS','S','M','L','XL','XXL','3XL','Da concordare']);
  action(row,'Richiedi '+name,()=>({action:'reward',points:+points,size:size.value}));
 }
 const wd=box(panel,'Recedere dal contratto qui');wd.id='recesso';
 el(wd,'p','Confermo di voler recedere dal contratto indicato. Riceverò qui la ricevuta scaricabile e potrò ritrovarla nei messaggi del Club.');
 const name=field(wd,'Nome e cognome',120),contract=field(wd,'Numero ordine oppure titolo o piano e data',300);
 action(wd,'Conferma recesso',()=>({action:'recesso',name:name.value,contract:contract.value}));
 showWithdrawal();
 const inbox=box(panel,'Scrivi a Mauro e Lucy · '+data.inbox.length+' richieste');
 const type=select(inbox,'Argomento',[['messaggio','Messaggio privato'],['assistenza','Assistenza ordini o premi'],['privacy','Dati personali o cancellazione account']]);
 const text=field(inbox,'Messaggio privato · evita password e dati di pagamento');
 action(inbox,'Invia',()=>({action:type.value,text:text.value}));
 for(const m of data.inbox){el(inbox,'h4',date(m.created)+' · '+m.state);el(inbox,'p',m.body);if(m.kind==='recesso')receipt(inbox,m);if(m.reply)el(inbox,'strong',m.reply)}
 const news=box(panel,'Notizie e dietro le quinte');
 if(!data.posts.length)el(news,'p','Nessun aggiornamento disponibile.');
 for(const item of data.posts){el(news,'h4',item.category+' · '+date(item.created));el(news,'p',item.body)}
}
function studio(data){
 const orders=$('ordini'),news=$('notifiche'),shop=$('storico-shop');
 const audit=box(orders,'Verifiche per il lancio · promemoria per il consulente');
 el(audit,'p','Vendita diretta di libri digitali in euro con PayPal. Lettura online senza download, noleggi di 7, 15, 30 o 60 giorni e cinque piani a pagamento unico, incluso Lifetime Gold. Per il merchandising gli ordini arrivano da Fourthwall e Hoplix.');
 el(audit,'h4','Commercialista');
 el(audit,'p','Chiarire inquadramento fiscale, apertura e decorrenza della partita IVA, aliquote per ciascuna offerta, clienti esteri, eventuale OSS e documenti da emettere. Distinguere incassi PayPal, commissioni, rimborsi e compensi dei negozi esterni. Portare i contratti dei negozi e il riepilogo delle transazioni, incluso il test da 0,99 €.');
 el(audit,'h4','Contratti e premi');
 el(audit,'p','Verificare conferma del contratto su supporto durevole, recesso, accesso immediato, durata di Lifetime Gold e rimedi se il servizio cessa. Verificare con un professionista se i premi fisici legati ai mesi pagati richiedono un regolamento e adempimenti per operazioni a premio.');
 el(audit,'h4','Privacy');
 el(audit,'p','Convalidare basi giuridiche, conservazione e cancellazione per ogni categoria di dati, informative e consensi per le notifiche promozionali. Verificare ruoli, accordi e trasferimenti internazionali per GitHub Pages, Firebase, Cloudflare, PayPal, OneSignal e negozi.');
 el(audit,'a','Apri le informazioni pubblicate per i lettori').href='./info.html';
 const stats=box(orders,'Letture e preferiti');
 for(const book of data.books){
  const row=data.stats?.find(x=>x.book===book.book);
  el(stats,'p',book.title+' · '+(row?.started||0)+' letture iniziate · '+(row?.favorites||0)+' preferiti');
 }
 el(stats,'small','Conta gli account con una posizione sincronizzata per ciascun libro. Non comprende le anteprime.');
 const versions=box(orders,'Archivio delle edizioni');
 for(const v of data.versions||[])el(versions,'p',v.title+' · '+(v.active?'In catalogo':'Ritirata')+' · '+v.chars.toLocaleString('it-IT')+' caratteri');
 const promo=box(orders,'Crea un codice omaggio');
 const book=select(promo,'Edizione',data.books.map(b=>[b.book,b.title])),code=field(promo,'Codice · 6–32 lettere, numeri o trattini',32),quota=field(promo,'Numero di copie',4),expiry=field(promo,'Ultimo giorno valido',10);expiry.type='date';quota.type='number';quota.min=1;quota.max=1000;
 action(promo,'Crea codice',()=>book.value&&confirm('Concedere accesso gratuito senza scadenza a questa edizione per ogni codice riscattato?')&&({action:'promo',book:+book.value,code:code.value.trim().toUpperCase(),quota:+quota.value,expires:new Date(expiry.value+'T23:59:59').getTime()}));
 for(const c of data.codes){
  el(promo,'p',c.code+' · '+(data.books.find(b=>b.book===c.book)?.title||'Edizione ritirata')+' · '+c.used+'/'+c.quota+' · '+date(c.expires));
  if(c.expires>Date.now())action(promo,'Disattiva '+c.code,()=>confirm('Bloccare i nuovi riscatti?')&&({action:'stop',code:c.code}));
 }
 const waiting=data.inbox.filter(m=>m.state==='In attesa').length;
 el(orders,'h3','Richieste e messaggi · '+waiting+' in attesa');
 const filter=select(orders,'Mostra richieste',[['all','Tutte'],['pending','In attesa'],['recesso','Recessi'],['reward-','Premi'],['privacy','Privacy'],['assistenza','Assistenza'],['review-','Recensioni']]);
 const search=field(orders,'Cerca per nickname o riferimento',100);search.type='search';search.required=false;
 const tickets=[],count=el(orders,'small');count.setAttribute('role','status');
 function apply(){
  const query=search.value.trim().toLowerCase();
  let total=0;
  for(const {m,d} of tickets){
   const ok=filter.value==='all'||(filter.value==='pending'?m.state==='In attesa':m.kind.startsWith(filter.value));
   d.hidden=!ok||![m.nickname,m.id,m.body].some(x=>x?.toLowerCase().includes(query));
   if(!d.hidden)total++;
  }
  count.textContent=total+' di '+tickets.length;
 }
 search.oninput=filter.onchange=apply;
 if(!data.inbox.length)el(orders,'p','Nessuna richiesta ricevuta.');
 for(const m of data.inbox){
  const prize=rewards[m.kind.slice(7)],review=m.kind.startsWith('review-');
  const label=prize||(review?'Recensione · '+(data.books.find(b=>b.book===+m.kind.slice(7))?.title||'Titolo ritirato'):m.kind);
  const d=box(orders,[date(m.created),m.nickname,label,m.state].join(' · '));
  tickets.push({m,d});el(d,'small','Riferimento '+m.id);
  el(d,'p',m.body);if(m.reply)el(d,'p',m.reply);
  const s=select(d,'Esito',prize?['Approvata','Spedita','Respinta']:review?['Pubblicata','Nascosta']:['Risposta inviata']),reply=field(d,'Risposta privata');
  action(d,'Aggiorna richiesta',()=>confirm('Confermi lo stato '+s.value+'? Nessuna spedizione automatica.')&&({action:'reply',id:m.id,text:reply.value,state:s.value}));
 }
 apply();
 const channel=select(news,'Bacheca',['Notizie','Prossime uscite','Podcast','Dietro le quinte']),body=field(news,'Testo per gli iscritti · dietro le quinte riservato ai piani attivi');
 action(news,'Pubblica in app',()=>confirm('Pubblicare nella sezione '+channel.value+'?')&&({action:'post',category:channel.value,text:body.value}));
 for(const item of data.posts){const d=box(news,item.category+' · '+date(item.created));el(d,'p',item.body);action(d,'Rimuovi dalla bacheca',()=>confirm('Eliminare questo aggiornamento?')&&({action:'hide',id:item.id}))}
 el(news,'h3','Notifica push');
 action(news,'Verifica collegamento OneSignal',()=>({action:'push-check'}));
 if(data.push){
  const push=field(news,'Messaggio per tutti i dispositivi iscritti',180);
  action(news,'Invia notifica',()=>confirm('Inviare ora a tutti gli iscritti?\n'+push.value)&&({action:'push',text:push.value,confirm:true}));
 }else el(news,'p','Per gli invii push configura ONESIGNAL_REST_API_KEY nei segreti del Worker. La bacheca resta disponibile.');
 const ext=data.external;
 el(shop,'h3','Ordini automatici');
 if(ext){
  el(shop,'p',ext.fw?'Fourthwall · chiave presente':'Fourthwall · manca FOURTHWALL_WEBHOOK_SECRET');
  el(shop,'p','Evento ORDER_PLACED · https://mauro-lucy-payments.mauro-ciofetti-1993.workers.dev/hooks/fourthwall');
  el(shop,'p',ext.hop?'Hoplix · controllo ogni ora':'Hoplix · configura HOPLIX_API_KEY e HOPLIX_SECRET_KEY nei segreti del Worker');
  if(ext.hop)action(shop,'Aggiorna Hoplix',()=>({action:'sync-hop'}));
  for(const s of ext.status)el(shop,'p',s.store+' · '+s.state+' · '+new Date(s.stamp).toLocaleString('it-IT',{timeZone:'Europe/Rome'})+' (Roma)');
  if(!ext.orders.length)el(shop,'p','Nessun ordine reale importato. I test e le notifiche di spedizione non creano ordini.');
  else for(const store of ['Fourthwall','Hoplix']){
    const list=ext.orders.filter(row=>row.store===store);
    el(shop,'p',store+' · Ordini automatici in elenco: '+list.length);
  }
  el(shop,'p','Ultimi 100 ordini ricevuti o aggiornati. Gli importi Fourthwall sono lordi nella valuta originale. Hoplix mostra lo stato. Queste righe non si sommano agli incassi.');
  for(const r of ext.orders)el(shop,'p',[date(r.seen),r.store,r.ref,r.state,r.total].filter(Boolean).join(' · '));
 }else el(shop,'p','Sincronizzazione non disponibile');
 el(shop,'h3','Riepilogo manuale in euro');
 const store=select(shop,'Negozio',['Fourthwall','Hoplix']);
 const rows=field(shop,'Una riga per ordine in euro · riferimento;AAAA-MM-GG;importo · massimo 80 righe',10000);
 rows.placeholder='ORD-123;2026-12-19;12,90';
 action(shop,'Importa ordini',()=>{
  const items=rows.value.trim().split(/\r?\n/).map(x=>{
   const [ref,day,amount,...extra]=x.split(';').map(y=>y.trim());
   if(extra.length||! /^-?\d+(?:[.,]\d{1,2})?$/.test(amount))throw Error('Controlla il formato degli importi.');
   return {store:store.value,ref,day,cents:Math.round(Number(amount.replace(',','.'))*100)};
  });
  return confirm('Importare '+items.length+' righe? I riferimenti già presenti in questo negozio verranno aggiornati.')&&{action:'shop',rows:items}
 });
 for(const name of ['Fourthwall','Hoplix']){
  const list=data.shop.filter(r=>r.store===name);
  el(shop,'h3',name+' · Manuali: '+list.length+' ordini · '+(list.reduce((a,b)=>a+b.cents,0)/100).toFixed(2)+' €');
  for(const r of list)el(shop,'p',r.day+' · '+r.ref+' · '+(r.cents/100).toFixed(2)+' €');
 }
}
function reset(){
 for(const n of document.querySelectorAll('.ml-extra'))n.remove();
 for(const id of admin?['ordini','notifiche','storico-shop']:['club']){
  const p=$(id);p.replaceChildren();el(p,'h2',p.dataset.heading);
 }
}
async function load(user){
 const seq=++generation;account=user;reset();
 if(!user){el(root,'p','Accedi per continuare.');
  if(!admin){const link=el(root,'a','Recesso senza accesso e assistenza');link.href='./info.html#recesso';link.id='recesso';showWithdrawal()}
  return}
 for(const target of admin?[root,$('storico-shop'),$('notifiche')]:[root]){
  const reload=el(target,'button','Aggiorna');reload.onclick=()=>load(auth.currentUser);
 }
 try{
  const data=await endpoint(api,{user});if(seq!==generation||user!==auth.currentUser)return;
  if(admin)studio(data);else reader(data);
 }catch(e){if(seq===generation)el(root,'p',e.message)}
}
if(admin){
 onAuthStateChanged(auth,u=>{generation++;reset();if(u&&$('admin-panel').hidden===false)load(u)});
 document.addEventListener('ml-admin-ready',()=>load(auth.currentUser));
}else onAuthStateChanged(auth,load);
