export function sessionLabel(provider){
  if(provider==='google.com')return 'Sessione Google attiva su questo dispositivo.';
  if(provider==='password')return 'Accesso con email. Per verificare Google, esci e scegli Accedi con Google.';
  return 'Metodo di accesso non verificato.';
}
export function checkPages(doc){
  const get=id=>doc.getElementById('reader-'+id);
  const position=()=>get('position').textContent;
  const offset=()=>get('columns').getBoundingClientRect().left;
  const before=position(),start=offset(),width=get('page').clientWidth;
  if(get('overlay').hidden||!width||!before||!get('columns').textContent.trim()||get('forward').disabled)return false;
  get('forward').click();
  const moved=position()!==before&&Math.abs(start-offset()-width)<2;
  get('back').click();
  return moved&&position()===before&&Math.abs(start-offset())<2;
}
export function mountCheck({auth,endpoint,doc}){
  const panel=doc.createElement('section');
  panel.className='panel';panel.id='prova-lettura';
  panel.innerHTML='<h2>Prova su questo dispositivo</h2><p id="method" role="status"></p><p>Apri il prologo gratuito di L’ombra che nessuno vede. La prova passa alla seconda pagina e torna alla prima senza modificare il segnalibro.</p><button type="button">Prova la lettura</button><p role="status" id="outcome"></p>';
  doc.getElementById('personale').before(panel);
  const method=panel.querySelector('#method'),result=panel.querySelector('#outcome'),button=panel.querySelector('button');
  let version=0;
  button.disabled=true;
  button.onclick=async()=>{
    const seq=version;
    button.disabled=true;result.textContent='Verifica del prologo…';
    try{
      const data=await endpoint('/commerce/v2/prologue?book=0');
      if(seq!==version)return;
      if(data.kind!=='prologue'||!data.text?.trim()||!doc.getElementById('reader-overlay').hidden)throw Error();
      window.openLibraryText(data.title,data.text,'check',0);
      try{
        if(!checkPages(doc))throw Error();
        result.textContent='Prologo aperto. Avanti e indietro verificati su questo dispositivo.';
      }finally{
        doc.getElementById('reader-close').click();
        button.focus({preventScroll:true});panel.scrollIntoView();
      }
    }catch{if(seq===version)result.textContent='Prova non completata. Riprova o apri il prologo dal catalogo.'}
    finally{if(seq===version)button.disabled=false}
  };
  return async user=>{
    const seq=++version;
    button.disabled=false;result.textContent='';
    panel.scrollIntoView();
    if(!user){method.textContent='Accedi con Google nella sezione La mia libreria qui sotto.';return}
    method.textContent='Verifica accesso…';
    const token=await user.getIdTokenResult().catch(()=>null);
    if(seq===version&&auth.currentUser===user)method.textContent=sessionLabel(token?.signInProvider);
  };
}
