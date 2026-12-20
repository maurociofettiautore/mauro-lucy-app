async function init(db){
 await db.batch([
 db.prepare('CREATE TABLE IF NOT EXISTS ml_external(store TEXT,ref TEXT,state TEXT,total TEXT,seen INTEGER,PRIMARY KEY(store,ref))'),
 db.prepare('CREATE TABLE IF NOT EXISTS ml_sync(store TEXT PRIMARY KEY,stamp INTEGER,state TEXT)')]);
}
const mark=(db,store,state)=>db.prepare('INSERT OR REPLACE INTO ml_sync VALUES(?,?,?)').bind(store,Date.now(),state);
const valid=x=>typeof x==='string'&&/^[a-zA-Z0-9_#.-]{1,100}$/.test(x);
export async function overview(env){
 const db=env.DB;
 await init(db);
 return {fw:!!env.FOURTHWALL_WEBHOOK_SECRET,hop:!!(env.HOPLIX_API_KEY&&env.HOPLIX_SECRET_KEY),
 status:(await db.prepare('SELECT * FROM ml_sync').all()).results,
 orders:(await db.prepare('SELECT * FROM ml_external ORDER BY seen DESC,ref LIMIT 100').all()).results};
}
export async function fourthwall(req,env,json){
 if(req.method!=='POST')return json({},405);
 const secret=env.FOURTHWALL_WEBHOOK_SECRET,db=env.DB;
 if(!secret)return json({},503);
 const sig=req.headers.get('X-Fourthwall-Hmac-SHA256')||'';
 if(!/^[A-Za-z0-9+/]{43}=$/.test(sig))return json({},401);
 const raw=await req.arrayBuffer();
 if(raw.byteLength>1048576)return json({},413);
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 if(!await crypto.subtle.verify('HMAC',key,Uint8Array.from(atob(sig),c=>c.charCodeAt(0)),raw))return json({},401);
 let e;
 try{e=JSON.parse(new TextDecoder().decode(raw))}catch{return json({},400)}
 if(e?.testMode===true){
  await init(db);
  await mark(db,'Fourthwall · Test','Firma verificata, nessun ordine importato').run();
  return json({ignored:true});
 }
 if(e?.testMode!==false||e.type!=='ORDER_PLACED')return json({ignored:true});
 const d=e.data,t=d?.amounts?.total,stamp=Date.parse(d?.createdAt||e.createdAt);
 if(!valid(d?.id)||!Number.isFinite(stamp)||!Number.isFinite(t?.value)||t.value<0||!/^[A-Z]{3}$/.test(t.currency))return json({},422);
 await init(db);
 await db.batch([db.prepare('INSERT OR IGNORE INTO ml_external VALUES(?,?,?,?,?)').bind('Fourthwall',d.id,'Ordine ricevuto',t.value+' '+t.currency,stamp),mark(db,'Fourthwall','Evento ricevuto')]);
 return json({ok:true});
}
export async function hoplix(env){
 const {DB:db,HOPLIX_API_KEY:api,HOPLIX_SECRET_KEY:secret}=env;
 if(!api||!secret)return false;
 await init(db);
 try{
  const res=await fetch('https://api.hoplix.com/v1/list-orders',{method:'POST',redirect:'manual',headers:{'Content-Type':'application/json'},body:JSON.stringify({api,secret}),signal:AbortSignal.timeout(15000)});
  if(!res.ok)throw Error();
  const result=await res.json();
  const rows=Number(result.status)===201&&result.message==='Orders not found'?[]:Number(result.status)===200?result['order-list']:null;
  if(!Array.isArray(rows))throw Error();
  const stamp=Date.now();
  const entries=rows.map(r=>{
   const id=String(r['order-id']??''),state=String(r['order-status']??'').trim();
   if(!valid(id)||!state||state.length>120)throw Error();
   return db.prepare('INSERT INTO ml_external VALUES(?,?,?,?,?) ON CONFLICT(store,ref) DO UPDATE SET state=excluded.state,seen=excluded.seen WHERE state<>excluded.state').bind('Hoplix',id,state,null,stamp);
  });
  while(entries.length)await db.batch(entries.splice(0,80));
  await mark(db,'Hoplix','Elenco aggiornato').run();
  return true;
 }catch{
  await mark(db,'Hoplix','Aggiornamento fallito').run();
  return false;
 }
}
