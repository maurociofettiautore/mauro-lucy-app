import {endpoint} from './commerce-client.js';
import {auth} from './firebase-config.js';
import {onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js';

const root=document.getElementById('reward-card');
const personal=document.getElementById('reward-personal');
const fmt=n=>n.toLocaleString('it-IT',{useGrouping:'always'});
const date=n=>new Date(n).toLocaleDateString('it-IT',{dateStyle:'long'});
const levels=[[1,'Lettore'],[10,'Bronzo'],[20,'Argento'],[30,'Oro'],[40,'Platino'],[50,'Royal Member'],[60,'Eternal Member']];
function node(tag,text,parent=root){
 const el=document.createElement(tag);el.textContent=text;parent.append(el);return el;
}
function display({months,points,next,history}){
 const level=levels.filter(([m])=>months>=m).at(-1);
 const goal=levels.find(([m])=>months<m);
 const label=fmt(points)+' punti';
 personal.textContent=label+(level?' · '+level[1]:'');
 node('strong',level?'✦ '+level[1]:'Il tuo saldo').className='rw-level';
 node('div',label).className='rw-balance';
 node('div',months===1?'1 mese accreditato':months+' mesi accreditati');
 if(goal){
  const progress=node('progress','');
  progress.max=goal[0];progress.value=months;progress.setAttribute('aria-label','Prossimo badge '+goal[1]);
  node('p','Ti mancano '+fmt(goal[0]*1000-points)+' punti per il badge '+goal[1]+'.');
 }else node('p','Hai sbloccato tutti i badge.');
 if(next)node('p','Prossimo accredito di 1.000 punti il '+date(next)+'.');
 const badges=node('ul','');badges.className='rw-badges';
 for(const [m,name] of levels){
  const item=node('li','',badges);
  if(months>=m)item.className='earned';
  node('b',(months>=m?'✓ ':'')+name,item);
  node('small',fmt(m*1000)+' punti',item);
 }
 if(history.length){
  const details=node('details','');
  node('summary','Storico accrediti per piano',details);
  for(const entry of history)node('p',entry.plan+' · '+date(entry.paid)+' · +'+fmt(entry.points)+' punti',details);
 }else node('p','Il primo accredito arriva alla conferma del pagamento di un piano.');
 const refresh=node('button','Aggiorna saldo');refresh.type='button';refresh.onclick=load;
}
let generation=0;
async function load(){
 const seq=++generation,user=auth.currentUser;
 root.replaceChildren();
 personal.textContent='Consulta i punti e i badge del tuo account.';
 if(!user){
  node('p','Accedi per vedere i tuoi punti e i badge sbloccati.');
  const link=node('a','Accedi al tuo account');link.href='#account';link.className='button';return;
 }
 node('p','Aggiornamento del saldo…');
 try{
  const result=await endpoint('/commerce/live/rewards',{user});
  if(seq!==generation||user!==auth.currentUser)return;
  root.replaceChildren();display(result);
 }catch{
  if(seq!==generation)return;
  root.replaceChildren();node('p','Saldo non disponibile. Controlla la connessione.');
  node('button','Riprova').onclick=load;
 }
}
onAuthStateChanged(auth,load);
window.addEventListener('hashchange',()=>{if(location.hash==='#rewards')load()});
window.addEventListener('pageshow',e=>{if(e.persisted)load()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&location.hash==='#rewards')load()});
