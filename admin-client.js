import {extractPrologue} from './prologue.mjs';
import {setupReaders} from './readers-admin.js?v=20';
import {endpoint,v2Supported} from './commerce-client.js';
const config=await v2Supported();
if(!config){await import('./admin-legacy.js');}
else {
  try {
    const [{auth},sdk]=await Promise.all([import('./firebase-config.js'),import('https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js')]);
    start(auth,sdk);
  }catch{document.getElementById('admin-status').textContent='Servizio account non disponibile. Accesso negato.';}
}
function start(auth,sdk){
  const $=id=>document.getElementById(id),form=$('library-admin-form'),status=$('library-admin-status');
  let generation=0,admin=false,user=null;
  $('admin-login').innerHTML='<a href="./index.html#account">Accedi dalla Home</a> <button id="admin-google">Accedi con Google</button>';
  $('admin-google').onclick=()=>sdk.signInWithPopup(auth,new sdk.GoogleAuthProvider()).catch(()=>{$('admin-status').textContent='Accesso Google non riuscito. Riprova dalla Home.'});
  $('admin-logout').onclick=()=>sdk.signOut(auth);
  const call=(path,body)=>endpoint('/commerce/v2/'+path,{user,body});
  const readers=setupReaders(()=>admin?user:null);
  function lock(message){readers.clear();admin=false;$('admin-panel').hidden=true;$('admin-login').hidden=false;$('admin-logout').hidden=true;$('library-admin-inventory').replaceChildren();form.reset();$('admin-status').textContent=message;}
  async function load(){
    const seq=generation;
    const me=await call('me');
    if(seq!==generation)return;
    if(me.role!=='admin'){lock('Accesso riservato agli amministratori.');return;}
    admin=true;readers.refresh();$('admin-panel').hidden=false;document.dispatchEvent(new Event('ml-admin-ready'));$('admin-login').hidden=true;$('admin-logout').hidden=false;$('admin-status').textContent='Amministratore verificato · biblioteca e lettori';
    $('library-admin').hidden=false;$('library-admin-setup').hidden=me.ready;form.hidden=!me.ready;
    status.textContent=me.ready?'Archivio biblioteca inizializzato.':'Inizializza l’archivio aggiuntivo per i prologhi, i testi e gli abbonamenti di prova.';
    if(!me.ready)return;
    const live=await endpoint('/commerce/live/admin',{user}).catch(()=>null);
    if(seq!==generation)return;
    $('library-admin-setup').hidden=!live||live.ready;
    status.textContent=!live?'Servizio vendite non raggiungibile.':!live.ready?'Inizializza l’archivio per abilitare la selezione dei titoli.':!live.credentials?'PayPal Live da configurare. Puoi selezionare le edizioni.':!live.enabled?'Incassi sospesi.':!live.books.length?'Seleziona almeno un titolo per aprire le vendite.':'Vendite abilitate. Controlla la biblioteca.';
    
    const data=await call('admin/catalog');if(seq!==generation)return;
    const select=$('library-admin-book'),value=select.value,inventory=$('library-admin-inventory');select.replaceChildren();inventory.replaceChildren();
    for(const b of data.books){
      const option=document.createElement('option');option.value=b.id;option.textContent=b.title;select.append(option);
      const p=document.createElement('p');p.textContent=b.title+' — '+(b.assets.length?b.assets.map(a=>({full:'integrale privato',prologue:'prologo pubblico',demo:'demo'}[a.kind])).join(', '):'nessun testo caricato');inventory.append(p);
      const full=b.assets.find(a=>a.kind==='full');
      if(full&&!b.assets.some(a=>a.kind==='prologue')){
        const prepare=document.createElement('button'),box=document.createElement('div');
        const valid=()=>admin&&seq===generation&&user===auth.currentUser&&box.isConnected;
        prepare.type='button';prepare.textContent='Prepara prologo · '+b.title;
        inventory.append(prepare,box);
        prepare.onclick=async()=>{
          if(!valid())return;
          prepare.disabled=true;box.textContent='Preparazione in corso…';
          try{
            const source=await call('read?book='+b.id);
            if(!valid())return;
            if(source.kind!=='full'||source.title!==b.title)throw Error('Integrale non disponibile.');
            const text=extractPrologue(source.text);
            const view=document.createElement('textarea'),label=document.createElement('label');
            const check=document.createElement('input'),publish=document.createElement('button');
            view.readOnly=true;view.rows=12;view.style.width='100%';view.value=text;
            view.setAttribute('aria-label','Anteprima prologo · '+b.title);
            check.type='checkbox';label.append(check,' Ho verificato il testo e confermo i diritti per pubblicare il prologo gratuito.');
            publish.type='button';publish.textContent='Pubblica il prologo gratuito di '+b.title;
            publish.disabled=true;check.onchange=()=>{publish.disabled=!check.checked;};
            box.replaceChildren('Anteprima privata · '+text.length+' caratteri',view,label,publish);
            publish.onclick=async()=>{
              if(!valid()||!check.checked||publish.disabled)return;
              check.disabled=publish.disabled=true;
              try{
                const current=(await call('admin/catalog')).books.find(item=>item.id===b.id);
                if(!valid())return;
                if(!current||current.assets.some(a=>a.kind==='prologue')||current.assets.find(a=>a.kind==='full')?.updated_at!==full.updated_at)
                  throw Error('Catalogo modificato. Ricarica la pagina.');
                await call('admin/text',{bookId:b.id,kind:'prologue',text,confirm:true});
                if(!valid())return;
                box.textContent='Prologo pubblicato.';
                await load();
              }catch(e){if(valid()){box.textContent=e.message;prepare.disabled=false;}}
            };
          }catch(e){if(valid()){box.textContent=e.message;prepare.disabled=false;}}
        };
      }
      if(!full||!live?.ready)continue;
      const active=live.books.includes(b.id),toggle=document.createElement('button');
      toggle.textContent=active?'Ritira dalle nuove vendite':'Abilita per vendite, noleggi e piani';
      toggle.onclick=async()=>{
        if(seq!==generation||!admin)return;
        if(!confirm(b.title+' — '+(active?'Interrompere le nuove vendite? Gli accessi già acquistati resteranno validi.':'Confermi di avere i diritti digitali per vendita, noleggio e piani e di voler offrire una copia del testo integrale corrente?')))return;
        toggle.disabled=true;
        try{await endpoint('/commerce/live/admin',{user,body:{book:b.id,active:!active,version:full.updated_at,confirm:true}});await load();}
        catch(e){if(seq===generation)status.textContent=e.message;toggle.disabled=false;}
      };
      p.append(document.createElement('br'),toggle);
    }
    if([...select.options].some(o=>o.value===value))select.value=value;
  }
  sdk.onAuthStateChanged(auth,account=>{generation++;user=account;lock(account?'Verifica ruolo…':'Accedi con l’account amministratore.');if(user)load().catch(()=>lock('Verifica non riuscita. Accesso negato.'));});
  $('library-admin-setup').onclick=async()=>{if(!admin)return;const b=$('library-admin-setup');b.disabled=true;try{await call('admin/setup',{});await load();}catch(e){status.textContent=e.message;}finally{b.disabled=false;}};
  form.onsubmit=async e=>{
    e.preventDefault();if(!admin||!form.reportValidity())return;
    const file=$('library-admin-file').files[0],kind=$('library-admin-kind').value,bookId=Number($('library-admin-book').value),seq=generation;
    const b=form.querySelector('button[type=submit]');b.disabled=true;
    try{
      if(!file||file.size>1500000)throw Error('Seleziona un file di testo fino a 1,5 MB.');
      const text=await file.text();if(seq!==generation)return;
      await call('admin/text',{bookId,kind,text,confirm:true});if(seq!==generation)return;
      form.reset();await load();status.textContent=kind==='prologue'?'Prologo pubblicato e leggibile gratuitamente.':'Testo salvato nell’archivio privato.';
    }catch(e){if(seq===generation)status.textContent=e.message;}
    finally{b.disabled=false;}
  };
  $('library-admin-unpublish').onclick=async()=>{
    if(!admin||!confirm('Rimuovere il prologo pubblico del titolo selezionato?'))return;
    try{await call('admin/unpublish',{bookId:Number($('library-admin-book').value),kind:'prologue',confirm:true});await load();status.textContent='Prologo rimosso.';}catch(e){status.textContent=e.message;}
  };
}
