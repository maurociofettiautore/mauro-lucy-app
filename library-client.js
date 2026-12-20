import {endpoint,v2Supported,approvalLink} from './commerce-client.js';

const config=await v2Supported();
if(!config){await import('./library-legacy.js');}
else {
  let modules;
  try {modules=await Promise.all([import('./firebase-config.js'),import('https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js')]);}
  catch {document.getElementById('personale').textContent='Servizio account non disponibile. Riprova.';}
  if(modules) config.sales=await endpoint('/commerce/live/status').catch(()=>null);
  if(modules) start(modules[0].auth,modules[1],config);
}

function start(auth,sdk,config) {
  const $=id=>document.getElementById(id);
  const panel=$('personale'), member=$('membership'), cards=[...document.querySelectorAll('article[data-title]')];
  let user=null,role='',membership=null,owned=[],ready=config.ready,publicBooks=[],generation=0;
  let checkoutBusy=false;
  function endCheckout(){
    checkoutBusy=false;
    if(live)for(const button of $('membership-plans').querySelectorAll('button')){
      button.disabled=role==='admin'||Boolean(membership);
    }
  }
  const sales=config.sales,live=sales?.paymentsEnabled===true;
  const euros=c=>(c/100).toLocaleString('it-IT',{style:'currency',currency:'EUR'});
  if(!live){
    $('sales-notice').textContent='Pagamenti reali non disponibili. Modalità di prova.';
    $('plan-notice').textContent='I piani di prova non sbloccano libri a pagamento.';
  }
  if(live){
    config.plans=sales.plans;
    $('sales-notice').textContent='PayPal · pagamenti reali in euro. Lettura nell’app con il tuo account.';
    $('plan-notice').textContent='Pagamento unico senza rinnovo automatico. Il piano include le edizioni elencate al momento dell’acquisto. '+sales.books.map(id=>cards.find(c=>Number(c.querySelector(".rent-action").dataset.book)===id)?.querySelector("h3").textContent).join(' · ');
  }
  async function beginLive(body,button){
    if(!user){panel.scrollIntoView();return;}
    if(checkoutBusy)return;
    const seq=generation;checkoutBusy=true;button.disabled=true;
    try{
      const profile=await call('/commerce/live/profile');
      if(!sessionValid(seq))return;
      if(!profile.nickname){location.assign('./index.html#account');return;}
      const data=await call('/commerce/live/order',body);
      if(!sessionValid(seq)||!/^[A-Z0-9]{8,32}$/.test(data.orderId))return;
      if(data.approvalUrl)location.assign(data.approvalUrl);
      else {
        await refresh();
        if(sessionValid(seq)){member.scrollIntoView();text($('membership-status'),'Controlla lo stato del tuo ordine prima di continuare.');}
      }
    }catch(e){if(sessionValid(seq)){text($('membership-status'),e.message);member.scrollIntoView();}}
    finally{endCheckout();button.disabled=false;}
  }
  function showPending(orders){
    const holder=$('membership-pending'),seq=generation;holder.replaceChildren();
    const params=new URLSearchParams(location.search);
    if(params.get('cancelled')&&orders.length)holder.textContent='Sei rientrato da PayPal senza conferma. Verifica lo stato prima di riprovare.';
    for(const o of orders){
      const b=document.createElement('button');
      b.textContent='Conferma e paga '+euros(o.cents)+' · '+o.label;
      b.onclick=async()=>{
        if(seq!==generation||checkoutBusy)return;
        checkoutBusy=true;b.disabled=true;
        try{
          await call('/commerce/live/capture',{orderId:o.paypal,cents:o.cents});
          if(!sessionValid(seq))return;
          history.replaceState(null,'',location.pathname+'#personale');
          await refresh();
          if(sessionValid(seq)){text($('account-status'),'Pagamento confermato · '+o.label);panel.scrollIntoView();}
        }catch(e){if(sessionValid(seq)){text($('membership-status'),e.message);b.disabled=false;}}
        finally{endCheckout();}
      };
      if(params.get('approved')==='1'&&params.get('token')===o.paypal)holder.prepend(b);
      else {
        const d=document.createElement('details'),s=document.createElement('summary');
        s.textContent='Ordine in attesa · '+o.label+' · '+euros(o.cents);const cancel=document.createElement('button');cancel.textContent='Annulla ordine';
        cancel.onclick=async()=>{if(seq!==generation||checkoutBusy)return;
          try{await call('/commerce/live/cancel',{orderId:o.paypal});await refresh();}
          catch(e){text($('membership-status'),e.message);}
        };
        const check=document.createElement('button'),msg=document.createElement('p'),actions=document.createElement('div');
        check.textContent='Verifica stato su PayPal';
        msg.setAttribute('role','status');
        check.onclick=async()=>{
          if(seq!==generation||checkoutBusy)return;
          checkoutBusy=true;check.disabled=true;actions.replaceChildren();msg.textContent='Verifica in corso…';
          try{
            const r=await call('/commerce/live/check-order',{orderId:o.paypal,cents:o.cents});
            if(!sessionValid(seq))return;
            if(r.completed||r.state==='COMPLETED'){
              msg.textContent='Operazione già completata su PayPal. Aggiorna la biblioteca. Non pagare di nuovo.';
              if(r.completed)await refresh();
            }else if(r.state==='APPROVED'){
              msg.textContent='Ordine approvato su PayPal. Conferma qui per pagare.';
              actions.append(b,cancel);
            }else if(r.approvalUrl){
              msg.textContent='PayPal attende la tua approvazione per questo ordine.';
              const resume=document.createElement('button');
              resume.textContent='Riprendi su PayPal · '+euros(o.cents);
              resume.onclick=()=>{if(sessionValid(seq)&&!checkoutBusy)location.assign(r.approvalUrl)};
              actions.append(resume,cancel);
            }else if(r.state==='VOIDED'){
              msg.textContent='Ordine annullato da PayPal. Rimuovilo prima di ricominciare.';
              actions.append(cancel);
            }else msg.textContent='Stato da verificare. Controlla le attività PayPal prima di procedere.';
          }catch(e){if(sessionValid(seq))msg.textContent=e.message}
          finally{endCheckout();check.disabled=false}
        };
        d.open=!!params.get('cancelled');
        d.append(s,check,msg,actions);actions.append(cancel);holder.append(d);
      }
    }
  }
  panel.innerHTML='<h2>La mia libreria</h2><p id="account-status" role="status">Verifica account in corso…</p><div id="library-login"><a href="./index.html#account">Accedi o registrati nella Home</a> <button id="library-google">Accedi con Google</button></div><button id="account-logout" hidden>Esci</button><button id="library-refresh" hidden>Aggiorna biblioteca</button><div id="nickname-banner" hidden><a href="./index.html#account">Scegli un nickname per completare il profilo e ordinare</a></div><div id="owned-books"></div>';
  member.hidden=false;
  const call=(path,body,account=user)=>endpoint(path,{user:account,body});
  const label=plan=>config.plans[plan]?.title||plan;
  const date=value=>value?new Date(value).toLocaleDateString('it-IT'):'senza scadenza';
  function text(el,message){el.textContent=message;}
  function sessionValid(expected){return generation===expected;}
  function renderPlans(){
    text($('membership-status'),!ready?'Archivio abbonamenti da inizializzare.':!user?'Accedi con il tuo account per sottoscrivere un piano di prova.':membership?'Piano di prova attivo: '+label(membership.plan)+' · '+date(membership.expires_at):role==='admin'?'Amministratore: puoi provare un abbonamento senza modificare il tuo ruolo.':'Nessun piano di prova attivo.');
    if(live)text($('membership-status'),role==='admin'?'Account amministratore':!user?'Accedi per continuare.':membership?'Piano attivo · '+label(membership.plan)+' · '+date(membership.expires_at):'Approva su PayPal e conferma il pagamento qui.');
    const container=$('membership-plans');container.replaceChildren();
    for(const [key,p] of Object.entries(config.plans)){
      const article=document.createElement('div');article.className='panel plan-card';article.style.cssText='border:1px solid #92232b;border-radius:12px;padding:14px;background:#171717';
      const name=document.createElement('h3');name.textContent=p.title;
      const price=document.createElement('p');price.textContent=(p.cents/100).toLocaleString('it-IT',{style:'currency',currency:'EUR'})+' · '+(p.months===null?'A vita':p.months===1?'1 mese':p.months+' mesi');
      const b=document.createElement('button');b.textContent='Prova con PayPal';b.disabled=!ready||Boolean(membership)||checkoutBusy;b.onclick=()=>beginPlan(key,b);
      if(live){b.textContent='Continua su PayPal';b.disabled=role==='admin'||Boolean(membership)||checkoutBusy;b.onclick=()=>beginLive({kind:'plan',plan:key,cents:p.cents},b);}
      article.append(name,price,b);container.append(article);
    }
  }
  async function beginPlan(key,b){
    if(!user){panel.scrollIntoView({behavior:'smooth'});return;}
    if(checkoutBusy)return;
    const seq=generation;checkoutBusy=true;b.disabled=true;
    try{
      const data=await call('/commerce/v2/plan/order',{plan:key});
      if(!sessionValid(seq))return;
      const holder=$('membership-pending');holder.replaceChildren(approvalLink(data.approvalUrl));
      const confirm=document.createElement('button');confirm.textContent='Conferma dopo l’approvazione';confirm.onclick=()=>capturePlan(data.orderId,confirm);holder.append(confirm);
    }catch(e){if(sessionValid(seq))text($('membership-status'),e.message);}
    finally{endCheckout();if(sessionValid(seq))b.disabled=Boolean(membership);}
  }
  async function capturePlan(orderId,button){
    const seq=generation;button.disabled=true;
    try{await call('/commerce/v2/plan/capture',{orderId});if(!sessionValid(seq))return;await refresh();}
    catch(e){if(sessionValid(seq))text($('membership-status'),e.message);button.disabled=false;}
  }
  async function pendingPlans(){
    const seq=generation,holder=$('membership-pending');holder.replaceChildren();
    if(!user||!ready||membership)return;
    const data=await call('/commerce/v2/plan/pending');if(!sessionValid(seq))return;
    if(data.orders.length){const p=document.createElement('p');p.textContent='Ordini di prova in attesa di conferma';holder.append(p);}
    for(const order of data.orders){
      const b=document.createElement('button');b.textContent='Conferma '+label(order.plan)+' · '+date(order.created_at);b.onclick=()=>capturePlan(order.paypal_order_id,b);holder.append(b);
    }
  }
  let sync=null,timer;
  window.mlFlush=()=>{clearTimeout(timer);const fn=sync;sync=null;if(fn)fn()};
  document.addEventListener('visibilitychange',()=>{if(document.hidden)window.mlFlush()});
  async function read(bookId,kind,button){
    const seq=generation;button.disabled=true;
    const card=cards.find(c=>Number(c.querySelector('.rent-action')?.dataset.book)===bookId), status=card.querySelector('.commerce-status');
    try{
      const data=kind==='prologue'?await endpoint('/commerce/v2/prologue?book='+bookId):await call((owned.find(b=>b.book_id===bookId)?.paid?'/commerce/live/read?book=':'/commerce/v2/read?book=')+bookId);
      if(!sessionValid(seq))return;
      const edition=kind==='full'&&owned.find(x=>x.book_id===bookId)?.edition;
      const owner=user;
      let resume=null;
      window.mlFlush();window.mlProgress=null;
      if(edition){
        const club=await call('/commerce/live/resume?book='+bookId).catch(()=>null);
        if(!sessionValid(seq))return;
        const old=club;
        if(old?.position)resume=JSON.parse(old.position);
        let chain=Promise.resolve();
        window.mlProgress=({chapter,page,mark})=>{
          clearTimeout(timer);
          sync=()=>{chain=chain.then(()=>sessionValid(seq)&&call('/commerce/live/community',{action:'progress',book:bookId,edition,chapter,page,mark},owner)).catch(()=>{if(sessionValid(seq))text($('reader-message'),'Posizione salvata solo su questo dispositivo.')})};
          timer=setTimeout(window.mlFlush,1200);
        };
      }
      window.openLibraryText(data.title,data.text,data.kind,bookId,(owner?.uid||'guest')+'-'+(edition||'local'),resume);
    }catch(e){if(sessionValid(seq))text(status,e.message);}
    finally{button.disabled=false;}
  }
  for(const card of cards){
    const bookId=Number(card.querySelector('.rent-action').dataset.book),status=card.querySelector('.commerce-status');
    const preview=document.createElement('button');preview.className='preview-action';preview.textContent='Leggi il prologo gratuito';preview.hidden=true;preview.onclick=()=>read(bookId,'prologue',preview);
    const open=document.createElement('button');open.className='read-action';open.textContent='Leggi';open.hidden=true;open.onclick=()=>read(bookId,'full',open);
    const notice=[...card.querySelectorAll('p')].find(p=>p.textContent==='Anteprima non disponibile');if(notice)notice.classList.add('preview-notice');status.before(preview,open);
    for(const b of card.querySelectorAll('.rent-action,.buy-action')){
      if(!live)b.textContent+=' · prova';
      b.onclick=async()=>{
        if(!user){panel.scrollIntoView({behavior:'smooth'});return;}
        const seq=generation,rental=b.classList.contains('rent-action'),days=[7,15,30,60][card.querySelector('.duration').selectedIndex];
        if(live)return beginLive({book:bookId,days,kind:rental?'rent':'buy',cents:rental?sales.rentalPrices[days]:sales.purchasePrices[bookId]},b);
        b.disabled=true;
        try{
          const q=await call('/commerce/sandbox/orders',{bookId,days,kind:rental?'rental':'purchase'});
          if(!sessionValid(seq))return;
          const c=document.createElement('button');c.textContent='Conferma dopo approvazione';
          c.onclick=async()=>{c.disabled=true;try{await call('/commerce/sandbox/capture',{orderId:q.orderId});if(sessionValid(seq))await refresh();}catch(e){if(sessionValid(seq)){const message=document.createElement('p');message.textContent=e.message;status.append(message);c.disabled=false;}}};
          status.replaceChildren(approvalLink(q.approvalUrl),c);
        }catch(e){if(sessionValid(seq))text(status,e.message);}
        finally{b.disabled=false;}
      };
    }
  }
  function renderBooks(){
    for(const card of cards){
      const id=Number(card.querySelector('.rent-action').dataset.book),status=card.querySelector('.commerce-status');
      const publication=publicBooks.find(b=>b.id===id),book=owned.find(b=>b.book_id===id);
      card.querySelector('.preview-action').hidden=!publication?.prologue;
      const open=card.querySelector('.read-action');open.hidden=!book?.available;open.textContent=role==='admin'?'Leggi romanzo (admin)':'Leggi testo dimostrativo';
      const notice=card.querySelector('.preview-notice');if(notice)notice.hidden=Boolean(publication?.prologue);
      text(status,book?(book.available?'Accesso '+(role==='admin'?'amministratore':'di prova')+' autorizzato':'Accesso autorizzato · testo non ancora caricato'):'🔒 Lettura integrale riservata');
      for(const b of card.querySelectorAll('.rent-action,.buy-action'))b.hidden=role==='admin'||Boolean(book)||(live&&!sales.books.includes(id));
      const unavailable=role==='admin'||Boolean(book)||(live&&!sales.books.includes(id));
      for(const field of card.querySelectorAll('label[for^=duration],.duration,output'))(field.tagName==='OUTPUT'?field.parentElement:field).hidden=unavailable;
      if(book?.paid){open.textContent='Leggi romanzo';text(status,'Accesso attivo · '+date(book.expires_at));}
      else if(live&&!book&&!sales.books.includes(id))text(status,'Titolo non disponibile per l’acquisto');
    }
    const list=$('owned-books');list.replaceChildren();
    if(user&&!owned.length)text(list,'Nessun libro sbloccato.');
    for(const book of owned){
      const p=document.createElement('p');p.textContent=book.title+' · '+date(book.expires_at)+' · '+(book.available?(role==='admin'||book.paid?'romanzo disponibile':'testo dimostrativo disponibile'):'testo in preparazione');list.append(p);
    }
  }
  async function refresh(){
    const seq=generation,account=user;
    const catalog=await endpoint('/commerce/v2/catalog');
    if(!sessionValid(seq))return;
    ready=catalog.ready;publicBooks=catalog.books;
    if(account){
      const me=await call('/commerce/v2/me',undefined,account);
      if(!sessionValid(seq))return;
      role=me.role;membership=me.membership;ready=me.ready;
      text($('account-status'),role==='admin'?'Amministratore verificato · accesso riservato':'Account collegato · '+(me.verified?'email verificata':'verifica l’email per i pagamenti'));
      const books=ready?(await call('/commerce/v2/library',undefined,account)).books:[];
      if(!sessionValid(seq))return;
      owned=books;
      if(sales?.ready&&role!=='admin'){
        const data=await call('/commerce/live/library',undefined,account);
        if(!sessionValid(seq))return;
        const paid=data.books.map(b=>({...b,paid:true}));
        owned=live?paid:[...paid,...books.filter(b=>!paid.some(p=>p.book_id===b.book_id))];
        if(live){membership=data.membership;showPending(data.pending);}
      }
    }
    renderBooks();renderPlans();if(!live)await pendingPlans();
  }
  $('library-google').onclick=()=>sdk.signInWithPopup(auth,new sdk.GoogleAuthProvider()).catch(()=>text($('account-status'),'Accesso Google non riuscito. Riprova dalla Home.'));
  $('account-logout').onclick=()=>sdk.signOut(auth);
  $('library-refresh').onclick=()=>refresh().catch(e=>text($('account-status'),e.message));
  sdk.onAuthStateChanged(auth,account=>{
    generation++;window.closeLibraryText?.();user=account;role='';membership=null;owned=[];$('membership-pending').replaceChildren();
    $('library-login').hidden=Boolean(user);$('account-logout').hidden=!user;$('library-refresh').hidden=!user;
    text($('account-status'),user?'Verifica account in corso…':'Accedi con lo stesso account della Home.');
    $('nickname-banner').hidden=true;
    const current=generation;
    if(user)call('/commerce/live/profile').then(p=>{if(sessionValid(current))$('nickname-banner').hidden=!!p.nickname;}).catch(()=>{});
    renderBooks();renderPlans();
    refresh().catch(e=>text($('account-status'),e.message));
  },()=>text($('account-status'),'Servizio account non disponibile'));
}
