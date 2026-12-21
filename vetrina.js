const $=id=>document.getElementById(id);
const collections={
 home:['Da dove cominciare','#743139','#f4ce98'],
 lucy:['Protocollo Lucy','#193652','#accffc'],
 revolution:['Revolution','#701727','#ffc5b4'],
 abyss:['Protocollo Abyss','#69090d','#ffac95'],
 fascicolo:['Fascicolo Ø','#55442f','#ead6a9'],
 eris:['Protocollo Eris','#24473d','#d5dc9e'],
 manga:['Anime e Manga','#422b67','#e2c7ff']
};
const param=new URLSearchParams(location.search).get('collana');
const key=Object.hasOwn(collections,param)?param:'home';
const home=key==='home',manga=key==='manga';
const [name,color,light]=collections[key];
document.body.style.setProperty('--ink',color);
document.body.style.setProperty('--light',light);
$('brand').textContent='Mauro & Lucy';
$('title').textContent=name;
const normal=s=>s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g,'');
async function source(file){
 const r=await fetch('./'+file+'.html',{cache:'no-store'});
 if(!r.ok)throw Error();
 const node=document.createElement('template');node.innerHTML=await r.text();
 return [...node.content.querySelectorAll('article')];
}
const intros={
 0:'Andrea vede dettagli che sfuggono a tutti. Qualcuno, invece, vede ogni sua mossa.',
 1:'A Salem, Greg e Birdy scoprono quanto può costare fidarsi della persona sbagliata.',
 2:'A scuola tutti conoscono la Reginetta. Quasi nessuno sa cosa le costa indossare la corona.',
 3:'Prima della Reginetta c’era Monique. Questa volta è lei a raccontarsi.',
 4:'Alex Bertis arriva in Giappone. Ad attenderlo c’è una fame che appartiene ai morti.'
};
async function init(){
 const files=home?['lucy','revolution','abyss','fascicolo']:[key];
 const [library,...sets]=await Promise.all(['digital-library',...files].map(f=>source(f).catch(()=>[])));
 const entries=[];
 sets.forEach((cards,i)=>{
  const group=files[i];
  for(const card of cards){
   const heading=card.querySelector('h3')?.textContent.trim();
   const cover=card.querySelector('img')?.getAttribute('src');
   if(!heading||(!cover?.startsWith('./covers/')&&!(manga&&card.classList.contains('manga'))))continue;
   if(manga&&!['THRILLER','HORROR','COMIC','FANTASY','ADVENTURE'].includes(heading))continue;
   const match=library.find(l=>normal(l.dataset.title||'')===normal(heading)||(heading==='JIKININKI'&&normal(l.dataset.title||'').startsWith('jikininki')));
   const id=match?.querySelector('.rent-action')?.dataset.book;
   const live=id!==undefined&&/^\d+$/.test(id);
   if(home&&!live)continue;
   const blurb=card.querySelector(manga?'p':'.book-description:last-of-type,dialog p:not([class]),p:not([class])')?.textContent.trim()||'';
   const description=intros[id]||(group==='eris'?'Tra le rovine di New York, chi è sopravvissuto deve imparare a vivere dopo la fine della civiltà.':blurb.length>135?blurb.slice(0,132).replace(/\s+\S*$/,'')+'…':blurb);
   entries.push({title:match?.querySelector('h3')?.textContent||heading,group,live,id,cover:manga?'./images/manga.png':cover,description,link:live?'./digital-library.html#'+(match.id||'catalogo'):'./'+group+'.html'+(card.id?'#'+card.id:'')});
  }
 });
 entries.sort((a,b)=>(a.id??Infinity)-(b.id??Infinity));
 if(!entries.length)return;
 let index=0;
 function render(){
  const item=entries[index],book=item.title;
  $('brand').textContent=home?collections[item.group][0]:name+(item.live?' · In biblioteca':manga?' · In sviluppo':' · Prossimamente');
  $('title').textContent=book;$('title').classList.toggle('long',book.length>28);
  $('description').textContent=item.description;
  $('image').src=item.cover;$('image').hidden=false;
  $('action').href=item.link;$('action').textContent=item.live?'Vai al prologo':manga?'Scopri il progetto':'Scopri la collana';
  $('all').href=home||manga?'./catalogo.html':'./catalogo.html?collana='+key;
  $('all').textContent=home||manga?'Tutto il catalogo':'Titoli della collana';
  $('all').hidden=false;
  $('pos').textContent=(index+1)+' / '+entries.length;
 }
 $('image').onerror=()=>{$('image').hidden=true};
 function move(d){index=(index+d+entries.length)%entries.length;render()}
 $('prev').onclick=()=>move(-1);$('next').onclick=()=>move(1);
 document.querySelector('footer').hidden=entries.length<2;
 render();
}
init();
