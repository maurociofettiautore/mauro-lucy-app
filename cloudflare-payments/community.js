import {overview,hoplix} from './shops.js';
import {rewards} from './rewards.js';
import {profiles} from './readers.js';

const schema=[
 'CREATE TABLE IF NOT EXISTS ml_activity(customer TEXT,book INTEGER,edition TEXT,position TEXT,fav INTEGER DEFAULT 0,PRIMARY KEY(customer,book))',
 'CREATE TABLE IF NOT EXISTS ml_inbox(id TEXT PRIMARY KEY,customer TEXT,kind TEXT,body TEXT,reply TEXT,state TEXT,created INTEGER,UNIQUE(customer,kind,id))',
 `CREATE UNIQUE INDEX IF NOT EXISTS ml_claim ON ml_inbox(customer,kind) WHERE kind GLOB 'reward-*'`,
 'CREATE TABLE IF NOT EXISTS ml_posts(id TEXT PRIMARY KEY,category TEXT,body TEXT,created INTEGER)',
 'CREATE TABLE IF NOT EXISTS ml_promos(code TEXT PRIMARY KEY,book INTEGER,edition TEXT,quota INTEGER,expires INTEGER)',
 'CREATE TABLE IF NOT EXISTS ml_gifts(code TEXT,customer TEXT,edition TEXT,book INTEGER,PRIMARY KEY(code,customer),UNIQUE(customer,edition))',
 'CREATE TABLE IF NOT EXISTS ml_avatar(customer TEXT PRIMARY KEY,icon TEXT)',
 'CREATE TABLE IF NOT EXISTS ml_shop(store TEXT,ref TEXT,cents INTEGER,day TEXT,PRIMARY KEY(store,ref))'
];
export async function setup(db){
 if(!await db.prepare("SELECT name FROM sqlite_master WHERE name='ml_shop'").first()){
  await profiles(db);
  await db.batch(schema.map(sql=>db.prepare(sql)));
 }
}
export async function gifts(db,customer,titles){
 await setup(db);
 return (await db.prepare('SELECT book,edition AS id FROM ml_gifts WHERE customer=?').bind(customer).all()).results.map(e=>({...e,title:titles[e.book],gift:true}));
}
const sizes=['XS','S','M','L','XL','XXL','3XL','Da concordare'];
const levels=[10000,30000,40000,50000];
const line=(s,max)=>typeof s==='string'&&s.trim().length<=max?s.trim():'';
const validCode=s=>typeof s==='string'&&/^[A-Z0-9-]{6,32}$/.test(s);
export async function community({db,env,b,path,post,json,who,owned,pass,editions,titles,now}){
 const {customer,isAdmin,verified}=who;
 const fail=(error='Richiesta non valida',status=400)=>json({error},status);
 const q=(sql,...args)=>args.length?db.prepare(sql).bind(...args):db.prepare(sql);
 const all=async(...args)=>(await q(...args).all()).results;
 const ok=()=>json({ok:true});
 const staff=path==='studio';
 if(staff&&!isAdmin)return fail('Accesso riservato',403);
 const book=Number.isInteger(b.book)&&titles[b.book]?b.book:-1;
 if(!post){
  if(staff)return json({
   stats:await all("SELECT book,COUNT(position) AS started,SUM(fav) AS favorites FROM ml_activity GROUP BY book"),
   versions:await all("SELECT book,title,active,length(body) AS chars FROM ml_editions ORDER BY rowid DESC"),
   inbox:await all('SELECT i.id,i.kind,i.body,i.reply,i.state,i.created,r.nickname FROM ml_inbox i LEFT JOIN ml_readers r ON r.customer=i.customer ORDER BY i.created DESC'),
   posts:await all('SELECT * FROM ml_posts ORDER BY created DESC'),
   external:await overview(env).catch(()=>null),
   shop:await all('SELECT * FROM ml_shop ORDER BY day DESC'),
   codes:await all('SELECT p.code,p.book,p.quota,p.expires,count(g.customer) AS used FROM ml_promos p LEFT JOIN ml_gifts g ON g.code=p.code GROUP BY p.code'),
   push:!!env.ONESIGNAL_REST_API_KEY,books:editions.map(e=>({book:e.book,title:e.title}))
  });
  if(path==='resume'){
   const book=Number(b.book);
   const item=owned.get(book);
   if(!item)return fail('Libro non disponibile',403);
   return json({position:(await q('SELECT position FROM ml_activity WHERE customer=? AND book=? AND edition=?',customer,book,item.id).first())?.position||null});
  }
  return json({canTestPush:!!(isAdmin&&env.ONESIGNAL_REST_API_KEY),orders:await all('SELECT id,label,cents,paid,expires,revoked FROM ml_sales WHERE customer=? AND paid IS NOT NULL AND capture IS NOT NULL ORDER BY paid DESC',customer),icon:(await q('SELECT icon FROM ml_avatar WHERE customer=?',customer).first())?.icon||'📚',activity:await all('SELECT book,fav,position,edition FROM ml_activity WHERE customer=?',customer),
   inbox:await all('SELECT id,kind,body,reply,state,created FROM ml_inbox WHERE customer=? ORDER BY created DESC',customer),
   posts:await all("SELECT category,body,created FROM ml_posts WHERE category!='Dietro le quinte' OR ?=1 ORDER BY created DESC LIMIT 50",pass||isAdmin?1:0),
   reviews:await all("SELECT kind,body FROM ml_inbox WHERE kind LIKE 'review-%' AND state='Pubblicata' ORDER BY created DESC LIMIT 100"),
   points:(await rewards(db,customer,now)).points,verified});
 }
 const body=line(b.text,1200),id=line(b.id,64);
 if(staff){
  if(b.action==='reply'&&id&&body){
   const row=await q('SELECT kind FROM ml_inbox WHERE id=?',id).first();
   if(!row)return fail();
   const allowed=row.kind.startsWith('reward-')?['Approvata','Spedita','Respinta']:row.kind.startsWith('review-')?['Pubblicata','Nascosta']:['Risposta inviata'];
   if(!allowed.includes(b.state))return fail();
   if(row.kind.startsWith('reward-')&&b.state!=='Respinta'){
    const claim=await q('SELECT customer FROM ml_inbox WHERE id=?',id).first();
    if((await rewards(db,claim.customer,now)).points<Number(row.kind.slice(7)))return fail('Saldo non sufficiente');
   }
   await q('UPDATE ml_inbox SET reply=?,state=? WHERE id=?',body,b.state,id).run();return ok();
  }
  if(b.action==='post'&&body&&['Notizie','Dietro le quinte','Prossime uscite','Podcast'].includes(b.category)){
   await q('INSERT INTO ml_posts VALUES(?,?,?,?)',crypto.randomUUID(),b.category,body,now).run();return ok();
  }
  if(b.action==='hide'&&id){await q('DELETE FROM ml_posts WHERE id=?',id).run();return ok()}
  if(b.action==='push-device'){
   if(!env.ONESIGNAL_REST_API_KEY||typeof b.subscription!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(b.subscription))return fail('Attiva prima le notifiche su questo dispositivo.');
   const result=await fetch('https://api.onesignal.com/notifications',{
    method:'POST',redirect:'manual',headers:{Authorization:'Key '+env.ONESIGNAL_REST_API_KEY,'Content-Type':'application/json'},
    body:JSON.stringify({app_id:'6484e331-51bf-44e1-a6b9-bc06f8587e10',target_channel:'push',
     include_subscription_ids:[b.subscription],headings:{en:'Mauro & Lucy'},contents:{en:'Prova riuscita. Questo dispositivo riceve le notifiche di Mauro & Lucy.'}})
   });
   return result.ok&&(await result.json()).id?ok():fail('Prova non accettata. Controlla i permessi delle notifiche.',502);
  }
  if(b.action==='push-check'){
   if(!env.ONESIGNAL_REST_API_KEY)return fail('Chiave OneSignal assente.',503);
   try{
    const response=await fetch('https://api.onesignal.com/notifications?app_id=6484e331-51bf-44e1-a6b9-bc06f8587e10&limit=1',{
     headers:{Authorization:'Key '+env.ONESIGNAL_REST_API_KEY},redirect:'manual'
    });
    if(response.ok){
     const data=await response.json().catch(()=>null);
     return Array.isArray(data?.notifications)?ok():fail('Risposta OneSignal inattesa.',502);
    }
    return fail('OneSignal HTTP '+response.status+'. Controlla chiave e permessi.',502);
   }catch{return fail('OneSignal non raggiungibile.',502)}
  }
  if(b.action==='push'&&body&&body.length<=180&&b.confirm===true&&env.ONESIGNAL_REST_API_KEY){
   const result=await fetch('https://api.onesignal.com/notifications',{redirect:'manual',method:'POST',headers:{Authorization:'Key '+env.ONESIGNAL_REST_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({app_id:'6484e331-51bf-44e1-a6b9-bc06f8587e10',target_channel:'push',included_segments:['Subscribed Users'],contents:{en:body,it:body},headings:{en:'Mauro & Lucy',it:'Mauro & Lucy'}})});
   return result.ok&&(await result.json()).id?ok():fail('Invio non confermato da OneSignal',502);
  }
  if(b.action==='promo'&&validCode(b.code)&&Number.isInteger(b.quota)&&b.quota>0&&b.quota<=1000&&Number.isSafeInteger(b.expires)&&b.expires>now){
   const e=editions.find(e=>e.book===book);if(!e)return fail();
   const result=await q('INSERT OR IGNORE INTO ml_promos VALUES(?,?,?,?,?)',b.code,book,e.id,b.quota,b.expires).run();
   return (result.meta?.changes??result.changes)?ok():fail('Codice già in uso',409);
  }
  if(b.action==='stop'&&validCode(b.code)){await q('UPDATE ml_promos SET expires=? WHERE code=?',now,b.code).run();return ok()}
  if(b.action==='sync-hop')return await hoplix(env)?ok():fail('Controlla le chiavi e la connessione Hoplix',502);
  if(b.action==='shop'&&Array.isArray(b.rows)&&b.rows.length&&b.rows.length<=80&&b.rows.every(r=>['Fourthwall','Hoplix'].includes(r.store)&&/^[A-Za-z0-9#_-]{1,70}$/.test(r.ref||'')&&Number.isInteger(r.cents)&&Math.abs(r.cents)<=10000000&&/^\d{4}-\d{2}-\d{2}$/.test(r.day)&&Date.parse(r.day)<=now)){
   await db.batch(b.rows.map(r=>q('INSERT INTO ml_shop VALUES(?,?,?,?) ON CONFLICT(store,ref) DO UPDATE SET cents=excluded.cents,day=excluded.day',r.store,r.ref,r.cents,r.day)));return ok();
  }
  return fail();
 }
 if(b.action==='progress'&&owned.has(book)){
  const valid=p=>p&&[p.page,p.chapter].every(x=>Number.isInteger(x)&&x>=0&&x<=100000);
  if(!valid(b)||b.mark!=null&&!valid(b.mark)||b.edition!==owned.get(book).id)return fail();
  const data=JSON.stringify({chapter:b.chapter,page:b.page,mark:b.mark?{chapter:b.mark.chapter,page:b.mark.page}:null});
  await q('INSERT INTO ml_activity(customer,book,edition,position) VALUES(?,?,?,?) ON CONFLICT(customer,book) DO UPDATE SET position=excluded.position,edition=excluded.edition',customer,book,b.edition,data).run();return ok();
 }
 if(b.action==='icon'&&['📚','🐺','🐈‍⬛','🦇','🦊','🌙','🌹','🗝️','🦉'].includes(b.icon)){
  await q('INSERT OR REPLACE INTO ml_avatar VALUES(?,?)',customer,b.icon).run();return ok();
 }
 if(b.action==='favorite'&&book>=0&&typeof b.fav==='boolean'){
  await q('INSERT INTO ml_activity(customer,book,fav) VALUES(?,?,?) ON CONFLICT(customer,book) DO UPDATE SET fav=excluded.fav',customer,book,+b.fav).run();return ok();
 }
 if(!verified||!await q('SELECT nickname FROM ml_readers WHERE customer=?',customer).first())return fail('Verifica l’email e scegli il nickname nell’area personale.',403);
 if(b.action==='redeem'&&validCode(b.code)){
  const promo=await q('SELECT book FROM ml_promos WHERE code=?',b.code).first();
  if(promo&&owned.has(promo.book))return fail('Hai già accesso al titolo.');
  const result=await q(`INSERT OR IGNORE INTO ml_gifts SELECT p.code,?,p.edition,p.book FROM ml_promos p JOIN ml_editions e ON p.edition=e.id WHERE p.code=? AND p.expires>? AND e.active=1 AND p.quota>(SELECT COUNT(*) FROM ml_gifts WHERE code=p.code)`,customer,b.code,now).run();
  return (result.meta?.changes??result.changes)?ok():fail('Codice non disponibile o già usato',409);
 }
 let kind='',content=body;
 if(b.action==='recesso'){
  const name=line(b.name,120),contract=line(b.contract,300);
  if(!name||!contract)return fail('Indica nome, cognome e contratto.');
  kind='recesso';
  content='Io, '+name+', comunico a Mauro Ciofetti il recesso dal contratto per '+contract+'. Ricevuta nel Club dei lettori.';
 }else if(b.action==='reward'&&levels.includes(b.points)&&sizes.includes(b.size)){
  if((await rewards(db,customer,now)).points<b.points)return fail('Soglia non raggiunta',403);
  kind='reward-'+b.points;content='Taglia '+b.size;
 }else if(b.action==='review'&&owned.has(book)&&body&&Number.isInteger(b.rating)&&b.rating>=1&&b.rating<=5){
  kind='review-'+book;content=b.rating+'/5 · '+body;
 }else if(['assistenza','privacy','messaggio'].includes(b.action)&&body)kind=b.action;
 if(!kind)return fail();
 const ticket=crypto.randomUUID();
 const result=await q(`INSERT OR IGNORE INTO ml_inbox SELECT ?,?,?,?,NULL,'In attesa',? WHERE (SELECT COUNT(*) FROM ml_inbox WHERE customer=? AND created>?)<10`,ticket,customer,kind,content,now,customer,now-3600000).run();
 if(kind==='recesso')return (result.meta?.changes??result.changes)?json({id:ticket,created:now,body:content}):fail('Limite orario raggiunto. Invia il recesso via email all’assistenza.',429);
 return (result.meta?.changes??result.changes)?ok():fail('Premio già richiesto o limite orario raggiunto.',409);
}
