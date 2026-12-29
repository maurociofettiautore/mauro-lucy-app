const $=id=>document.getElementById(id);
const norm=s=>s.toLowerCase().normalize('NFD').replace(/\bzero\b/g,'0').replace(/[^a-z0-9]/g,'');
const worlds=[...$('worlds').querySelectorAll('a')];
const groups=worlds.map(a=>a.textContent);
const next=location.hash==='#prossime-uscite'||new URLSearchParams(location.search).get('vista')==='uscite';
if(next){
 document.title='Prossime uscite | Mauro & Lucy';
 document.querySelector('.hero').hidden=true;
 document.querySelector('.hero').style.display='none';
 document.querySelector('main h2').textContent='Progetti e prossime uscite';
 $('type').hidden=true;
}
if(next)$('type').value='next';
const sources=[...worlds.map(a=>a.href),'./digital-library.html'];
const missing=[];
const docs=await Promise.all(sources.map(async(url,i)=>{
 try{
  const res=await fetch(url,{cache:'no-store'});
  if(!res.ok)throw Error();
  const template=document.createElement('template');
  template.innerHTML=await res.text();
  const doc=template.content;
  if(!doc.querySelector('article'))throw Error();
  return doc;
 }catch{missing.push(groups[i]||'Biblioteca');return null}
}));
const library=docs.pop();
const books=[];
for(const [i,doc] of docs.entries()){
 if(!doc)continue;
 for(const card of doc.querySelectorAll('article')){
  const title=card.querySelector('h3')?.textContent.trim();
  const src=card.querySelector('[src]')?.getAttribute('src');
  const cover=src?.startsWith('./covers/')?src:null;
  if(!title||(!cover&&i!==1))continue;
  const subtitle=cover?card.querySelector('[alt]')?.getAttribute('alt')?.replace(/^copertina(?: di|:)?\s*/i,''):'';
  books.push({title:worlds[i].href.endsWith('/manga.html')?title+' – Vol. 01':title,subtitle,cover,group:i,href:worlds[i].href+(card.id?'#'+card.id:'')});
 }
}
for(const card of library?.querySelectorAll('article[data-title]')||[]){
 const title=card.querySelector('h3')?.textContent.trim();
 const id=card.querySelector('.rent-action')?.dataset.book;
 if(!title||!/^\d+$/.test(id))continue;
 const group=groups.findIndex(g=>norm(card.dataset.group).includes(norm(g)));
 let book=books.find(b=>!worlds[b.group]?.href.endsWith('/manga.html')&&(norm(b.title)===norm(title)||(norm(b.title)==='jikininki'&&norm(title).startsWith('jikininki'))));
 if(!book){book={title,group};books.push(book)}
 book.order=Number(id);book.href='./digital-library.html#'+(card.id||'catalogo');
}
books.sort((a,b)=>(a.order??Infinity)-(b.order??Infinity));
if(next){
 const featured=['MATER MALI – L’origine del male','L’ultimo passeggero','Sienna Cole – La diva scolastica'].map(norm);
 const priority=b=>{const i=featured.indexOf(norm(b.title));return i===-1?featured.length:i};
 books.sort((a,b)=>priority(a)-priority(b));
}
groups.forEach((g,i)=>{if(books.some(b=>b.group===i))$('group').add(new Option(g,String(i)))});
const selected=worlds.findIndex(a=>a.href.endsWith('/'+new URLSearchParams(location.search).get('collana')+'.html'));
if(selected>=0&&books.some(b=>b.group===selected))$('group').value=String(selected);
if(missing.length)$('notice').textContent='Dati temporaneamente non disponibili per '+missing.join(', ')+'. Usa i link alle collane in fondo alla pagina.';
if(!library){$('type').value='';$('type').disabled=true}
function el(p,tag,label=''){const e=document.createElement(tag);e.textContent=label;p.append(e);return e}
function draw(b){
 const card=el($('list'),'article'),link=el(card,'a');
 link.href=b.cover||b.href;link.className='cover';link.rel='noopener';link.setAttribute('aria-label',(b.cover?'Ingrandisci la copertina di ':'Apri ')+b.title);
 function fallback(){link.replaceChildren();el(link,'b',b.title);link.href=b.href;link.setAttribute('aria-label','Apri '+b.title)}
 if(b.cover){const img=el(link,'img');img.alt=b.subtitle||b.title;img.loading='lazy';img.onerror=fallback;img.src=b.cover}else fallback();
 el(card,'small',groups[b.group]||'Biblioteca');
 el(card,'h3',b.title);
 const action=el(card,'a',b.order!==undefined?'Apri in biblioteca →':'Esplora la collana →');action.href=b.href;action.rel='noopener';
}
let filtered=[],shown=0;
function more(){
 const batch=filtered.slice(shown,shown+18);
 batch.forEach(draw);shown+=batch.length;$('more').hidden=shown>=filtered.length;
 $('count').textContent=filtered.length?filtered.length===1?'1 titolo':shown+' di '+filtered.length+' titoli':next&&!library?'Disponibilità da verificare. Riprova tra poco.':'Nessun titolo trovato. Prova a cambiare i filtri.';
}
function search(){
 const term=norm($('q').value),group=$('group').value,type=$('type').value;
 filtered=next&&!library?[]:books.filter(b=>(!group||String(b.group)===group)&&(!type||(type==='read')===(b.order!==undefined))&&norm([b.title,b.subtitle,groups[b.group]].join(' ')).includes(term));
 shown=0;$('list').replaceChildren();more();
}
$('q').oninput=$('group').onchange=$('type').onchange=search;$('more').onclick=more;search();
