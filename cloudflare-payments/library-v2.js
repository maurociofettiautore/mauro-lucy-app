import {identityFor} from './identity.js';

export const plans=Object.freeze({
  monthly:{title:'Mensile',cents:99,months:1},
  quarterly:{title:'Trimestrale',cents:249,months:3},
  semiannual:{title:'Semestrale',cents:499,months:6},
  annual:{title:'Annuale',cents:999,months:12},
  lifetime:{title:'Lifetime Gold',cents:10000,months:null}
});

export const setupStatements=[
  `CREATE TABLE IF NOT EXISTS ml_library_texts (
    book_id INTEGER NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('prologue','full','demo')),
    body TEXT NOT NULL, updated_at INTEGER NOT NULL,
    PRIMARY KEY(book_id,kind))`,
  `CREATE TABLE IF NOT EXISTS ml_plan_orders (
    id TEXT PRIMARY KEY, customer_id TEXT NOT NULL, plan TEXT NOT NULL,
    amount_cents INTEGER NOT NULL, paypal_order_id TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL CHECK(status IN ('pending','completed')),
    created_at INTEGER NOT NULL, completed_at INTEGER,
    expires_at INTEGER, paypal_capture_id TEXT UNIQUE,
    revoked_at INTEGER)`,
  `CREATE INDEX IF NOT EXISTS ml_plan_customer ON ml_plan_orders(customer_id,status,expires_at)`
];

export function membershipExpiry(now,months) {
  if(months===null) return null;
  const d=new Date(now), day=d.getUTCDate();
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth()+months);
  const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
  d.setUTCDate(Math.min(day,last));
  return d.getTime();
}

function bookNumber(raw,titles) {
  return typeof raw==='string' && /^(0|[1-9][0-9]*)$/.test(raw) && Number(raw)<titles.length ? Number(raw):null;
}
const isPlan=key=>typeof key==='string'&&Object.hasOwn(plans,key);
const paths='/commerce/v2/';
async function isReady(db) {
  if (!db) return false;
  const tables=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('ml_library_texts','ml_plan_orders')").all();
  return tables.results.length===2;
}
async function membership(db,customer,now=Date.now()) {
  return db.prepare("SELECT plan,expires_at FROM ml_plan_orders WHERE customer_id=? AND status='completed' AND revoked_at IS NULL AND completed_at<=? AND (expires_at IS NULL OR expires_at>?) ORDER BY expires_at IS NULL DESC,expires_at DESC LIMIT 1").bind(customer,now,now).first();
}
async function bookGrant(db,customer,bookId,now=Date.now()) {
  return db.prepare("SELECT e.expires_at FROM entitlements e JOIN orders o ON o.id=e.order_id AND o.customer_id=e.customer_id AND o.book_id=e.book_id AND o.environment=e.environment WHERE e.customer_id=? AND e.book_id=? AND e.environment='sandbox' AND o.status='completed' AND e.revoked_at IS NULL AND e.starts_at<=? AND (e.expires_at IS NULL OR e.expires_at>?) ORDER BY e.expires_at IS NULL DESC,e.expires_at DESC LIMIT 1").bind(customer,bookId,now,now).first();
}

async function paypal(env,path,method,payload,key) {
  const response=await fetch('https://api-m.sandbox.paypal.com/v1/oauth2/token',{
    method:'POST',headers:{Authorization:'Basic '+btoa(env.PAYPAL_CLIENT_ID+':'+env.PAYPAL_CLIENT_SECRET),'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=client_credentials',signal:AbortSignal.timeout(10000)});
  if(!response.ok) throw Error('PayPal unavailable');
  const {access_token}=await response.json();
  if(!access_token) throw Error('PayPal unavailable');
  return fetch('https://api-m.sandbox.paypal.com/v2/checkout/orders'+path,{
    method,headers:{Authorization:'Bearer '+access_token,'Content-Type':'application/json','PayPal-Request-Id':key},
    body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)
  });
}

export async function libraryV2(request,env,json,titles,origin,extra=[]) {
  const url=new URL(request.url), path=url.pathname.slice(paths.length), db=env.DB;
  try {
    if(request.method==='GET'&&path==='status') {
      const ready=await isReady(db);
      return json({ready,mode:'sandbox',paymentsEnabled:false,plans});
    }
    const ready=await isReady(db), bookId=bookNumber(url.searchParams.get('book'),titles);
    if(request.method==='GET'&&path==='catalog') {
      const rows=ready?(await db.prepare('SELECT book_id,kind FROM ml_library_texts').all()).results:[];
      return json({ready,books:titles.map((title,id)=>({id,title,prologue:rows.some(r=>r.book_id===id&&r.kind==='prologue'),demo:rows.some(r=>r.book_id===id&&r.kind==='demo')})),mode:'sandbox',paymentsEnabled:false});
    }
    if(request.method==='GET'&&path==='prologue') {
      if(bookId===null) return json({error:'Titolo non valido'},400);
      if(!ready) return json({error:'Prologo non disponibile'},404);
      const row=await db.prepare("SELECT body FROM ml_library_texts WHERE book_id=? AND kind='prologue'").bind(bookId).first();
      return row?json({title:titles[bookId],text:row.body,kind:'prologue'}):json({error:'Prologo non disponibile'},404);
    }
    const identity=await identityFor(request,env);
    if(!identity) return json({error:'Accedi con il tuo account'},401);
    const {customer,isAdmin,verified}=identity;
    const admin=path.startsWith('admin/');
    if(admin&&!isAdmin) return json({error:'Accesso amministratore richiesto'},403);
    if(request.method!=='GET' && request.headers.get('Origin')!==origin) return json({error:'Origine non consentita'},403);
    if(request.method==='POST'&&path==='admin/setup') {
      if(!db) return json({error:'Database non disponibile'},503);
      await db.batch([...setupStatements,...extra].map(sql=>db.prepare(sql)));
      return json({ready:await isReady(db)});
    }
    if(request.method==='GET'&&path==='me') {
      const pass=ready?await membership(db,customer):null;
      return json({ready,role:isAdmin?'admin':'customer',verified,membership:pass,mode:'sandbox',paymentsEnabled:false});
    }
    if(!ready) return json({error:'Archivio biblioteca da inizializzare'},503);
    if(request.method==='GET'&&path==='admin/catalog') {
      const data=await db.prepare('SELECT book_id,kind,length(body) AS characters,updated_at FROM ml_library_texts').all();
      return json({books:titles.map((title,id)=>({id,title,assets:data.results.filter(r=>r.book_id===id)}))});
    }
    if(request.method==='POST'&&path==='admin/text') {
      const body=await request.json(), id=bookNumber(String(body.bookId),titles);
      if(id===null||!['prologue','full','demo'].includes(body.kind)||body.confirm!==true||typeof body.text!=='string'||!body.text.trim()||
         new TextEncoder().encode(body.text).byteLength>1500000||(body.kind==='prologue'&&body.text.length>80000)) return json({error:'Testo non valido o troppo lungo'},400);
      await db.prepare('INSERT INTO ml_library_texts(book_id,kind,body,updated_at) VALUES(?,?,?,?) ON CONFLICT(book_id,kind) DO UPDATE SET body=excluded.body,updated_at=excluded.updated_at').bind(id,body.kind,body.text,Date.now()).run();
      return json({saved:true,kind:body.kind});
    }
    if(request.method==='POST'&&path==='admin/unpublish') {
      const body=await request.json(), id=bookNumber(String(body.bookId),titles);
      if(id===null||body.kind!=='prologue'||body.confirm!==true) return json({error:'Richiesta non valida'},400);
      await db.prepare("DELETE FROM ml_library_texts WHERE book_id=? AND kind='prologue'").bind(id).run();
      return json({removed:true});
    }
    if(request.method==='GET'&&path==='read') {
      if(bookId===null) return json({error:'Titolo non valido'},400);
      const pass=await membership(db,customer);
      const grant=isAdmin?null:await bookGrant(db,customer,bookId);
      if(!isAdmin&&!pass&&!grant) return json({error:'Accesso riservato: occorre un abbonamento o un acquisto di prova'},403);
      // A sandbox payment MUST NEVER unlock the real manuscript.
      const kind=isAdmin?'full':'demo';
      const row=await db.prepare('SELECT body FROM ml_library_texts WHERE book_id=? AND kind=?').bind(bookId,kind).first();
      return row?json({title:titles[bookId],text:row.body,kind}):json({error:'Testo non ancora disponibile'},404);
    }
    if(request.method==='GET'&&path==='access') {
      if(bookId===null) return json({error:'Titolo non valido'},400);
      const pass=await membership(db,customer), grant=isAdmin?null:await bookGrant(db,customer,bookId);
      const authorized=Boolean(isAdmin||pass||grant);
      const kind=isAdmin?'full':'demo';
      const available=authorized?Boolean(await db.prepare('SELECT 1 AS available FROM ml_library_texts WHERE book_id=? AND kind=?').bind(bookId,kind).first()):false;
      return json({authorized,available,kind,expiresAt:isAdmin?null:(pass?pass.expires_at:grant?.expires_at??null)});
    }
    if(request.method==='GET'&&path==='library') {
      const pass=await membership(db,customer), now=Date.now();
      const grants=isAdmin||pass?[]:(await db.prepare("SELECT e.book_id,e.expires_at FROM entitlements e JOIN orders o ON o.id=e.order_id AND o.customer_id=e.customer_id AND o.book_id=e.book_id AND o.environment=e.environment WHERE e.customer_id=? AND e.environment='sandbox' AND o.status='completed' AND e.revoked_at IS NULL AND e.starts_at<=? AND (e.expires_at IS NULL OR e.expires_at>?) ORDER BY e.expires_at IS NULL DESC,e.expires_at DESC").bind(customer,now,now).all()).results;
      const rows=(await db.prepare('SELECT book_id,kind FROM ml_library_texts').all()).results;
      const books=titles.flatMap((title,book_id)=>{
        const grant=grants.find(g=>g.book_id===book_id),authorized=Boolean(isAdmin||pass||grant);
        if(!authorized) return [];
        const kind=isAdmin?'full':'demo';
        return [{book_id,title,expires_at:isAdmin?null:pass?pass.expires_at:grant.expires_at,available:rows.some(r=>r.book_id===book_id&&r.kind===kind),kind}];
      });
      return json({books,membership:pass,role:isAdmin?'admin':'customer',mode:'sandbox',paymentsEnabled:false});
    }
    if(request.method==='GET'&&path==='plan/pending') {
      const rows=await db.prepare("SELECT paypal_order_id,plan,created_at FROM ml_plan_orders WHERE customer_id=? AND status='pending' ORDER BY created_at DESC LIMIT 20").bind(customer).all();
      return json({orders:rows.results});
    }
    if(request.method==='POST'&&['plan/order','plan/capture'].includes(path)) {
      if(env.PAYPAL_SANDBOX_ORDERS!=='true'||!env.PAYPAL_CLIENT_ID||!env.PAYPAL_CLIENT_SECRET) return json({error:'PayPal Sandbox non disponibile'},503);
      if(!verified) return json({error:'Verifica prima la tua email'},403);
      const body=await request.json();
      if(path==='plan/order') {
        if(!isPlan(body.plan)) return json({error:'Piano non valido'},400);
        if(await membership(db,customer)) return json({error:'Hai già un piano di prova attivo'},409);
        const plan=plans[body.plan], id=crypto.randomUUID();
        const response=await paypal(env,'','POST',{intent:'CAPTURE',purchase_units:[{reference_id:id,description:'Mauro & Lucy - '+plan.title+' (test)',amount:{currency_code:'EUR',value:(plan.cents/100).toFixed(2)}}]},id);
        if(!response.ok) return json({error:'Ordine di prova non riuscito'},502);
        const order=await response.json(), approval=order.links?.find(l=>['approve','payer-action'].includes(l.rel))?.href;
        if(!order.id||!approval) return json({error:'Ordine incompleto'},502);
        await db.prepare("INSERT INTO ml_plan_orders(id,customer_id,plan,amount_cents,paypal_order_id,status,created_at) VALUES(?,?,?,?,?,'pending',?)").bind(id,customer,body.plan,plan.cents,order.id,Date.now()).run();
        return json({orderId:order.id,approvalUrl:approval,mode:'sandbox',paymentsEnabled:false},201);
      }
      const order=await db.prepare('SELECT * FROM ml_plan_orders WHERE customer_id=? AND paypal_order_id=?').bind(customer,String(body.orderId||'')).first();
      if(!order||!isPlan(order.plan)) return json({error:'Ordine non trovato'},404);
      if(order.status==='completed') return json({completed:true,mode:'sandbox',paymentsEnabled:false});
      const response=await paypal(env,'/'+encodeURIComponent(order.paypal_order_id)+'/capture','POST',{},order.id+'-capture');
      if(!response.ok) return json({error:'Approvazione PayPal non confermata'},409);
      const result=await response.json(),unit=result.purchase_units?.[0],capture=unit?.payments?.captures?.[0];
      if(result.id!==order.paypal_order_id||result.status!=='COMPLETED'||unit?.reference_id!==order.id||capture?.status!=='COMPLETED'||!capture.id||capture.amount?.currency_code!=='EUR'||capture.amount?.value!==(order.amount_cents/100).toFixed(2)) return json({error:'Pagamento di prova non verificato'},409);
      const now=Date.now(),expiry=membershipExpiry(now,plans[order.plan].months);
      await db.prepare("UPDATE ml_plan_orders SET status='completed',paypal_capture_id=?,completed_at=?,expires_at=? WHERE id=? AND status='pending'").bind(capture.id,now,expiry,order.id).run();
      return json({completed:true,mode:'sandbox',paymentsEnabled:false});
    }
    return json({error:'Percorso non trovato'},404);
  } catch {return json({error:'Servizio non disponibile. Riprova.'},502);}
}
