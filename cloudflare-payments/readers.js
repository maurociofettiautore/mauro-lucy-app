import {loyalty} from './rewards.js';
import {plans} from './library-v2.js';

export async function profiles(db){
 await db.prepare(`CREATE TABLE IF NOT EXISTS ml_readers(
 customer TEXT PRIMARY KEY,nickname TEXT NOT NULL,handle TEXT NOT NULL UNIQUE,created INTEGER NOT NULL)`).run();
}
export async function profile(db,customer,body,json){
 await profiles(db);
 if(body!==undefined){
  const nick=typeof body?.nickname==='string'?body.nickname.normalize('NFKC').trim():'';
  if(!/^[\p{L}\p{N}][\p{L}\p{N}._-]{2,23}$/u.test(nick))return json({error:'Usa da 3 a 24 lettere e numeri. Sono ammessi anche punto, trattino e trattino basso dopo il primo carattere.'},400);
  const handle=nick.toLowerCase();
  if(['admin','amministratore','support','assistenza','staff'].includes(handle))return json({error:'Nickname riservato.'},400);
  try{
   await db.prepare(`INSERT INTO ml_readers VALUES(?,?,?,?) ON CONFLICT(customer)
    DO UPDATE SET nickname=excluded.nickname,handle=excluded.handle`).bind(customer,nick,handle,Date.now()).run();
  }catch(err){
   if(/unique constraint failed.*handle/i.test(String(err)))return json({error:'Nickname già in uso. Scegline un altro.'},409);
   throw err;
  }
 }
 const row=await db.prepare('SELECT nickname FROM ml_readers WHERE customer=?').bind(customer).first();
 return json({nickname:row?.nickname||''});
}

export async function directory(db){
 await profiles(db);
 const now=Date.now(),people=new Map();
 function person(id){
  if(!people.has(id))people.set(id,{nickname:'',since:null,orders:[],plan:null});
  return people.get(id);
 }
 const members=await db.prepare('SELECT customer,nickname,created FROM ml_readers ORDER BY created DESC').all();
 for(const r of members.results)Object.assign(person(r.customer),{nickname:r.nickname,since:r.created});
 const sales=await db.prepare(`SELECT customer,id,sku,label,cents,created,paid,expires,revoked,capture IS NOT NULL AS captured
   FROM ml_sales ORDER BY created DESC`).all();
 const credits=new Map();
 let gross=0,count=0;
 for(const s of sales.results){
  const p=person(s.customer),paid=!!(s.paid&&s.captured);
  const state=s.revoked?(paid?'Revocato':'Annullato'):paid?'Pagato':now-s.created>=10800000?'Scaduto':'In attesa';
  if(state==='Pagato'){
   gross+=s.cents;count++;
   if(s.sku.startsWith('plan:')){
    if(!credits.has(p))credits.set(p,[]);
    credits.get(p).push(s);
    if(!p.plan&&(!s.expires||s.expires>now))p.plan={title:plans[s.sku.slice(5)]?.title||s.label,expires:s.expires};
   }
  }
  p.orders.push({id:s.id,label:s.label,kind:s.sku.split(':')[0],cents:s.cents,created:s.created,paid:s.paid,expires:s.expires,state});
 }
 const readers=Array.from(people.values(),p=>({...p,points:loyalty(credits.get(p)||[],now).points}));
 return {readers,gross,count,active:readers.filter(p=>p.plan).length};
}
