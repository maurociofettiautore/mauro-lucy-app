import {community,gifts} from './community.js';
import {profile,directory,profiles} from './readers.js';
import {rewards} from './rewards.js';
import {identityFor} from './identity.js';
import {plans,membershipExpiry} from './library-v2.js';
import {rentalPrices} from './rental-policy.js';
import {purchasePrices} from './purchase-prices.js';

export const liveSchema=[
 'CREATE TABLE IF NOT EXISTS ml_editions(id TEXT PRIMARY KEY,book INTEGER NOT NULL,title TEXT NOT NULL,body TEXT NOT NULL,active INTEGER NOT NULL)',
 'CREATE UNIQUE INDEX IF NOT EXISTS ml_active ON ml_editions(book) WHERE active=1',
 `CREATE TABLE IF NOT EXISTS ml_sales(id TEXT PRIMARY KEY,customer TEXT NOT NULL,sku TEXT NOT NULL,
 label TEXT NOT NULL,cents INTEGER NOT NULL,editions TEXT NOT NULL,created INTEGER NOT NULL,
 paypal TEXT UNIQUE,capture TEXT UNIQUE,paid INTEGER,expires INTEGER,revoked INTEGER,capturing INTEGER)`,
 'CREATE INDEX IF NOT EXISTS ml_sales_user ON ml_sales(customer,paid)',
 'CREATE TABLE IF NOT EXISTS ml_checkout(customer TEXT,product TEXT,sale TEXT UNIQUE,created INTEGER,PRIMARY KEY(customer,product))',
 'CREATE TABLE IF NOT EXISTS ml_revoked(capture TEXT PRIMARY KEY)'
];
const root='https://api-m.paypal.com';
const configured=e=>Boolean(e.PAYPAL_LIVE_CLIENT_ID&&e.PAYPAL_LIVE_CLIENT_SECRET&&e.PAYPAL_LIVE_WEBHOOK_ID);
const enabled=e=>configured(e)&&e.PAYPAL_LIVE_ENABLED==='true';
const validId=id=>typeof id==='string'&&/^[A-Z0-9]{8,32}$/.test(id);
const money=cents=>({currency_code:'EUR',value:(cents/100).toFixed(2)});
function approval(order){
 const href=order.links?.find(l=>['payer-action','approve'].includes(l.rel)&&(!l.method||l.method==='GET'))?.href;
 if(!href)return null;
 try{
  const u=new URL(href);
  return u.origin==='https://www.paypal.com'&&!u.username&&!u.password&&u.searchParams.get('token')===order.id?u.href:null;
 }catch{return null}
}
async function api(env){
 const auth=btoa(env.PAYPAL_LIVE_CLIENT_ID+':'+env.PAYPAL_LIVE_CLIENT_SECRET);
 const res=await fetch(root+'/v1/oauth2/token',{method:'POST',headers:{Authorization:'Basic '+auth,'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=client_credentials',signal:AbortSignal.timeout(10000)});
 const token=res.ok&&(await res.json()).access_token;
 if(!token)throw Error('auth');
 return async(path,body,key)=>{
  const headers={Authorization:'Bearer '+token,'Content-Type':'application/json',Prefer:'return=representation'};
  if(key)headers['PayPal-Request-Id']=key;
  const r=await fetch(root+path,{method:body?'POST':'GET',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error('paypal');
  return r.json();
 };
}
function verifiedCapture(order,sale){
 const u=order.purchase_units?.[0],cs=u?.payments?.captures,c=cs?.[0];
 return order.id===sale.paypal&&order.status==='COMPLETED'&&order.purchase_units.length===1&&
 u?.reference_id===sale.id&&cs?.length===1&&validId(c.id)&&c.status==='COMPLETED'&&
 c.amount?.currency_code==='EUR'&&c.amount.value===money(sale.cents).value?c.id:null;
}
async function settle(db,sale,order){
 const cap=verifiedCapture(order,sale);
 if(!cap)return false;
 const now=Date.now(),[kind,key]=sale.sku.split(':');
 const expires=kind==='plan'?membershipExpiry(now,plans[key].months):kind==='rent'?now+Number(key)*86400000:null;
 await db.prepare('UPDATE ml_sales SET capture=?,paid=?,expires=? WHERE id=? AND paid IS NULL AND revoked IS NULL AND NOT EXISTS(SELECT 1 FROM ml_revoked WHERE capture=?)').bind(cap,now,expires,sale.id,cap).run();
 return !!await db.prepare('SELECT id FROM ml_sales WHERE id=? AND capture=? AND revoked IS NULL').bind(sale.id,cap).first();
}
async function webhook(req,env,json){
 const db=env.DB,h=k=>req.headers.get('paypal-'+k);
 if(!configured(env)||!h('transmission-id'))return json({error:'Firma mancante'},403);
 const event=await req.json(),pp=await api(env);
 const v=await pp('/v1/notifications/verify-webhook-signature',{transmission_id:h('transmission-id'),transmission_time:h('transmission-time'),cert_url:h('cert-url'),auth_algo:h('auth-algo'),transmission_sig:h('transmission-sig'),webhook_id:env.PAYPAL_LIVE_WEBHOOK_ID,webhook_event:event});
 if(v.verification_status!=='SUCCESS')return json({error:'Firma non valida'},403);
 const r=event.resource,kind=event.event_type;
 if(kind==='PAYMENT.CAPTURE.COMPLETED'){
  const id=r.supplementary_data?.related_ids?.order_id;
  if(validId(id)){
   const sale=await db.prepare('SELECT * FROM ml_sales WHERE paypal=? AND paid IS NULL AND revoked IS NULL').bind(id).first();
   if(sale)await settle(db,sale,await pp('/v2/checkout/orders/'+id));
  }
 }else if(['PAYMENT.CAPTURE.REFUNDED','PAYMENT.CAPTURE.REVERSED','CUSTOMER.DISPUTE.CREATED'].includes(kind)){
  const ids=kind==='CUSTOMER.DISPUTE.CREATED'?r.disputed_transactions?.map(t=>t.seller_transaction_id):
   [kind==='PAYMENT.CAPTURE.REVERSED'?r.id:r.supplementary_data?.related_ids?.capture_id||r.links?.find(l=>l.rel==='up')?.href?.match(/\/captures\/([A-Z0-9]+)/)?.[1]];
  if(!ids?.length||!ids.every(validId))return json({error:'Verifica manuale richiesta'},503);
  await db.batch(ids.flatMap(id=>[db.prepare('INSERT OR IGNORE INTO ml_revoked VALUES(?)').bind(id),db.prepare('UPDATE ml_sales SET revoked=? WHERE capture=?').bind(Date.now(),id)]));
 }
 return json({ok:true});
}
export async function live(req,env,json,titles,origin){
 const url=new URL(req.url),path=url.pathname.slice('/commerce/live/'.length),post=req.method==='POST',db=env.DB;
 try{
  if(post&&path==='webhook')return await webhook(req,env,json);
  if(post&&req.headers.get('Origin')!==origin)return json({error:'Origine non valida'},403);
  if(!post&&req.method!=='GET')return json({},405);
  const ready=db&&!!await db.prepare("SELECT name FROM sqlite_master WHERE name='ml_revoked'").first();
  const editions=ready?(await db.prepare('SELECT id,book,title FROM ml_editions WHERE active=1 ORDER BY book').all()).results.filter(e=>titles[e.book]===e.title):[];
  const active=!!(ready&&enabled(env)&&editions.length);
  if(!post&&path==='status')return json({ready:!!ready,mode:'live',paymentsEnabled:active,books:editions.map(e=>e.book),plans,rentalPrices,purchasePrices});
  const who=await identityFor(req,env);
  if(!who)return json({error:'Accedi alla biblioteca'},401);
  const {customer,isAdmin,verified}=who;
  const b=post?await req.json():{};
  if(path==='profile')return await profile(db,customer,post?b:undefined,json);
  if(path==='readers'){
   if(!isAdmin||post)return json({error:'Accesso riservato'},403);
   return json(await directory(db));
  }
  if(path==='rewards'){
   if(post||!ready)return json({error:'Saldo non disponibile'},post?405:503);
   return json(await rewards(db,customer,Date.now()));
  }
  if(path==='admin'){
   if(!isAdmin)return json({error:'Accesso negato'},403);
   if(post){
    if(!ready||b.confirm!==true||!Number.isInteger(b.book)||!titles[b.book]||typeof b.active!=='boolean')return json({error:'Controlla il titolo e inizializza l’archivio'},400);
    const stmts=[db.prepare('UPDATE ml_editions SET active=0 WHERE book=? AND active=1').bind(b.book)];
    if(b.active){
     const full=await db.prepare("SELECT updated_at FROM ml_library_texts WHERE kind='full' AND book_id=? AND length(body)>0").bind(b.book).first();
     if(!full||full.updated_at!==b.version)return json({error:'Controlla la versione del testo e aggiorna il catalogo'},409);
     stmts.push(db.prepare("INSERT INTO ml_editions VALUES(?,?,?,(SELECT body FROM ml_library_texts WHERE book_id=? AND kind='full' AND updated_at=?),1)").bind(crypto.randomUUID(),b.book,titles[b.book],b.book,b.version));
    }
    await db.batch(stmts);return json({ok:true});
   }
   return json({ready:!!ready,credentials:configured(env),enabled:enabled(env),books:editions.map(e=>e.book)});
  }
  if(!ready)return json({error:'Archivio non inizializzato'},503);
  const now=Date.now();
  const sales=(await db.prepare('SELECT sku,editions,expires FROM ml_sales WHERE customer=? AND paid IS NOT NULL AND revoked IS NULL AND (expires IS NULL OR expires>?) ORDER BY expires IS NULL DESC,expires DESC').bind(customer,now).all()).results;
  const owned=new Map();
  for(const s of sales)for(const e of JSON.parse(s.editions))if(!owned.has(e.book))owned.set(e.book,{...e,expires_at:s.expires});
  const pass=sales.find(s=>s.sku.startsWith('plan:'));
  if(['library','read','order','capture','check-order','community','studio','resume'].includes(path)){
   for(const g of await gifts(db,customer,titles))owned.set(g.book,{...g,expires_at:null});
  }
  if(path==='resume'&&!post&&url.searchParams.has('book'))b.book=url.searchParams.get('book');
  if(path==='studio'||path==='community'||(path==='resume'&&!post))return await community({db,env,b,path,post,json,who,owned,pass,editions,titles,now});
  if(!post&&path==='library'){
   const pending=(await db.prepare('SELECT paypal,label,cents,capturing FROM ml_sales WHERE customer=? AND paid IS NULL AND revoked IS NULL AND paypal IS NOT NULL AND (created>? OR capturing IS NOT NULL) ORDER BY created DESC').bind(customer,now-10800000).all()).results;
   return json({books:[...owned.values()].map(e=>({book_id:e.book,edition:e.id,title:e.title,expires_at:e.expires_at,available:true,kind:'full'})),membership:pass?{plan:pass.sku.split(':')[1],expires_at:pass.expires}:null,pending});
  }
  if(!post&&path==='read'){
   const book=url.searchParams.get('book'),e=book!==null&&owned.get(Number(book));
   if(!e)return json({error:'Accesso riservato'},403);
   const row=await db.prepare('SELECT body FROM ml_editions WHERE id=? AND book=?').bind(e.id,e.book).first();
   return row?json({title:e.title,text:row.body,kind:'full'}):json({},404);
  }
  // A read-only PayPal check can recover an already paid order even after
  // a lost response, a catalog change or a temporary checkout suspension.
  if(post&&path==='check-order'&&validId(b.orderId)&&configured(env)&&verified&&!isAdmin){
   const sale=await db.prepare('SELECT * FROM ml_sales WHERE paypal=? AND customer=? AND revoked IS NULL').bind(b.orderId,customer).first();
   if(!sale)return json({},404);
   if(sale.paid)return json({completed:true});
   if(b.cents!==sale.cents)return json({error:'Importo non valido'},409);
   const pp=await api(env);
   const order=await pp('/v2/checkout/orders/'+sale.paypal);
   if(order.id!==sale.paypal)return json({error:'Ordine PayPal non riconosciuto'},409);
   const state=order.status;
   if(state==='COMPLETED'){
    if(await settle(db,sale,order))return json({completed:true});
    return json({error:'Pagamento da verificare. Non pagare di nuovo. Contatta l’assistenza.'},409);
   }
   if(state==='VOIDED'){
    await db.prepare('UPDATE ml_sales SET revoked=? WHERE id=? AND paid IS NULL').bind(now,sale.id).run();
    return json({state});
   }
   const items=JSON.parse(sale.editions);
   if(items.some(e=>!editions.some(a=>a.id===e.id))||(sale.sku.startsWith('plan:')?(pass||items.length!==editions.length):owned.has(items[0].book)))return json({error:'Offerta cambiata o già attiva. Contatta l’assistenza.'},409);
   if(!active||now-sale.created>=10800000)return json({error:'Ordine da verificare con l’assistenza. Non pagare di nuovo.'},409);
   const url=['PAYER_ACTION_REQUIRED','CREATED','SAVED'].includes(state)&&!sale.capturing?approval(order):null;
   return json({state,approvalUrl:url});
  }
  if(!post||!active||!verified||isAdmin)return json({error:'Pagamento non disponibile per questo account'},403);
  const keys=editions.map(e=>e.id).join(',');
  if(path==='order'){
   await profiles(db);
   if(!await db.prepare('SELECT 1 FROM ml_readers WHERE customer=?').bind(customer).first())return json({error:'Scegli un nickname nell’Area personale prima di ordinare.'},409);
   const e=editions.find(e=>e.book===b.book);
   let sku,cents,label,items;
   if(b.kind==='plan'&&typeof b.plan==='string'&&Object.hasOwn(plans,b.plan)&&!pass){
    const p=plans[b.plan];sku='plan:'+b.plan;cents=p.cents;label='Biblioteca '+p.title+' · pagamento unico';items=editions;
   }else if(e&&!owned.has(e.book)){
    items=[e];
    if(b.kind==='rent'&&Number.isInteger(b.days)&&Object.hasOwn(rentalPrices,b.days)){
     sku='rent:'+b.days+':'+e.book;cents=rentalPrices[b.days];label=e.title+' · '+b.days+' giorni';
    }else if(b.kind==='buy'){sku='buy:'+e.book;cents=purchasePrices[e.book];label=e.title+' · acquisto digitale';}
   }
   if(!cents||b.cents!==cents)return json({error:'Offerta non disponibile. Aggiorna la biblioteca.'},409);
   const snapshot=JSON.stringify(items);
   const prior=await db.prepare('SELECT paypal FROM ml_sales WHERE customer=? AND sku=? AND editions=? AND cents=? AND paid IS NULL AND revoked IS NULL AND created>?').bind(customer,sku,snapshot,cents,now-10800000).first();
   if(prior?.paypal)return json({orderId:prior.paypal});
   const id=crypto.randomUUID(),pp=await api(env);
   // Reserve one checkout per customer and product before requesting PayPal approval.
   const group=sku.startsWith('plan:')?'plan':'book:'+b.book;
   const until=now-10800000;
   await db.batch([
    db.prepare('DELETE FROM ml_checkout WHERE (created<? AND sale NOT IN (SELECT id FROM ml_sales WHERE capturing IS NOT NULL)) OR sale IN (SELECT id FROM ml_sales WHERE paid IS NOT NULL OR revoked IS NOT NULL)').bind(until),
    db.prepare('INSERT OR IGNORE INTO ml_checkout VALUES(?,?,?,?)').bind(customer,group,id,now)
   ]);
   if(!await db.prepare('SELECT sale FROM ml_checkout WHERE sale=?').bind(id).first())return json({error:'Hai già un ordine in corso. Controlla gli ordini in attesa o annullalo prima di cambiare offerta.'},409);
   try{
   const back=origin+'/mauro-lucy-app/digital-library.html';
   const order=await pp('/v2/checkout/orders',{intent:'CAPTURE',purchase_units:[{reference_id:id,description:label,amount:money(cents)}],payment_source:{paypal:{experience_context:{shipping_preference:'NO_SHIPPING',user_action:'CONTINUE',return_url:back+'?approved=1#membership',cancel_url:back+'?cancelled=1#membership'}}}},id);
   if(!validId(order.id))throw Error('order');
   await db.prepare('INSERT INTO ml_sales(id,customer,sku,label,cents,editions,created,paypal) VALUES(?,?,?,?,?,?,?,?)').bind(id,customer,sku,label,cents,snapshot,now,order.id).run();
   return json({orderId:order.id,approvalUrl:approval(order)},201);
   }catch(error){
    await db.prepare('DELETE FROM ml_checkout WHERE sale=? AND NOT EXISTS(SELECT 1 FROM ml_sales WHERE id=?)').bind(id,id).run();
    throw error;
   }
  }
  if(path==='cancel'&&validId(b.orderId)){
   await db.prepare('UPDATE ml_sales SET revoked=? WHERE customer=? AND paypal=? AND paid IS NULL AND capturing IS NULL').bind(now,customer,b.orderId).run();
   return json({ok:true});
  }
  if(path==='capture'&&validId(b.orderId)){
   const s=await db.prepare('SELECT * FROM ml_sales WHERE paypal=? AND customer=? AND revoked IS NULL').bind(b.orderId,customer).first();
   if(!s)return json({},404);
   if(s.paid)return json({completed:true});
   const items=JSON.parse(s.editions);
   if(b.cents!==s.cents||now-s.created>=10800000||items.some(e=>!editions.some(a=>a.id===e.id))||
     (s.sku.startsWith('plan:')?(pass||items.map(e=>e.id).join(',')!==keys):owned.has(items[0].book)))return json({error:'Offerta cambiata o già attiva'},409);
   const pp=await api(env),endpoint='/v2/checkout/orders/'+s.paypal;
   let order=await pp(endpoint);
   if(order.status==='APPROVED'){
    const u=order.purchase_units?.[0];
    if(order.id!==s.paypal||order.intent!=='CAPTURE'||order.purchase_units?.length!==1||u?.reference_id!==s.id||u.amount?.currency_code!=='EUR'||u.amount.value!==money(s.cents).value)return json({},409);
    if(!await db.prepare('UPDATE ml_sales SET capturing=? WHERE id=? AND paid IS NULL AND revoked IS NULL AND (capturing IS NULL OR capturing<?) RETURNING id').bind(now,s.id,now-60000).first())return json({error:'Conferma già in corso. Verifica lo stato tra un minuto.'},409);
    order=await pp(endpoint+'/capture',{},'capture-'+s.id.slice(0,30));
   }
   if(!await settle(db,s,order))return json({error:'Pagamento non confermato. Aggiorna la biblioteca prima di riprovare.'},409);
   return json({completed:true});
  }
  return json({},400);
 }catch{return json({error:'Servizio non disponibile. Controlla lo stato dell’ordine prima di riprovare.'},503);}
}
