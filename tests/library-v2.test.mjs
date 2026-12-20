import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import worker from '../cloudflare-payments/worker.js';
import {membershipExpiry} from '../cloudflare-payments/library-v2.js';

const origin='https://maurociofettiautore.github.io',api='https://test.worker';
function database(){
 const sql=new DatabaseSync(':memory:');
 sql.exec("CREATE TABLE customers(id TEXT PRIMARY KEY,auth_subject TEXT,created_at INTEGER); CREATE TABLE orders(id TEXT PRIMARY KEY,customer_id TEXT,book_id INTEGER,environment TEXT,status TEXT); CREATE TABLE entitlements(order_id TEXT,customer_id TEXT,book_id INTEGER,environment TEXT,revoked_at INTEGER,starts_at INTEGER,expires_at INTEGER); CREATE TABLE book_assets(book_id INTEGER);");
 function prepare(query,values=[]){return {bind:(...args)=>prepare(query,args),run:async()=>sql.prepare(query).run(...values),first:async()=>sql.prepare(query).get(...values)||null,all:async()=>({results:sql.prepare(query).all(...values)})};}
 return {prepare,sql,batch:async stmts=>{sql.exec('BEGIN');try{let result=[];for(const stmt of stmts)result.push(await stmt.run());sql.exec('COMMIT');return result;}catch(e){sql.exec('ROLLBACK');throw e;}}};
}
const token=(uid='reader',project='mauro-lucy-official-app')=>{
 const now=Math.floor(Date.now()/1000),p={iss:'https://securetoken.google.com/'+project,aud:project,sub:uid,exp:now+600,iat:now-10,auth_time:now-30};
 return 'header.'+Buffer.from(JSON.stringify(p)).toString('base64url')+'.signature';
};
const env={DB:database(),ADMIN_EMAIL:'owner@example.gmail.com'.replace('example.',''),PAYPAL_SANDBOX_ORDERS:'true',PAYPAL_CLIENT_ID:'test',PAYPAL_CLIENT_SECRET:'test'};
const orderMap=new Map();
globalThis.fetch=async (url,options)=>{
 if(url.includes('accounts:lookup')){
  const {idToken}=JSON.parse(options.body),claims=JSON.parse(Buffer.from(idToken.split('.')[1],'base64url').toString());
  if(claims.sub==='forged')return new Response('{}',{status:401});
  const admin=claims.sub==='owner', email=admin?'owner@gmail.com':'reader@example.com';
  return Response.json({users:[{localId:claims.sub,email,emailVerified:true,providerUserInfo:admin?[{providerId:'google.com',federatedId:'1234',email}]:[]}]});
 }
 if(url.includes('/oauth2/token'))return Response.json({access_token:'sandbox'});
 if(url.endsWith('/checkout/orders')){
  const unit=JSON.parse(options.body).purchase_units[0],id='ORDER-'+orderMap.size;orderMap.set(id,unit);
  return Response.json({id,links:[{rel:'approve',href:'https://www.sandbox.paypal.com/checkoutnow?token='+id}]});
 }
 if(url.endsWith('/capture')){
  const id=url.split('/').at(-2),unit=orderMap.get(id);
  return Response.json({id,status:'COMPLETED',purchase_units:[{reference_id:unit.reference_id,payments:{captures:[{id:'CAP-'+id,status:'COMPLETED',amount:unit.amount}]}}]});
 }
 throw Error('Unexpected upstream');
};
async function call(path,uid,body,requestOrigin=origin){
 const headers={Origin:requestOrigin};if(uid)headers.Authorization='Bearer '+token(uid);
 if(body!==undefined)headers['Content-Type']='application/json';
 const response=await worker.fetch(new Request(api+'/commerce/v2/'+path,{method:body===undefined?'GET':'POST',headers,...(body===undefined?{}:{body:JSON.stringify(body)})}),env);
 return {status:response.status,body:await response.json(),cache:response.headers.get('Cache-Control')};
}

test('expiry uses calendar months and lifetime has no expiry',()=>{
 assert.equal(new Date(membershipExpiry(Date.UTC(2027,0,31),1)).toISOString(),'2027-02-28T00:00:00.000Z');
 assert.equal(membershipExpiry(Date.now(),null),null);
});
test('roles, private texts, verified membership, and preview isolation',async()=>{
 assert.equal((await call('status')).body.ready,false);
 assert.equal((await call('admin/setup','reader',{})).status,403);
 assert.equal((await call('admin/setup','forged',{})).status,401);
 assert.equal((await call('admin/setup','owner',{},'https://example.com')).status,403);
 assert.equal((await call('admin/setup','owner',{})).body.ready,true);
 assert.equal((await call('admin/setup','owner',{})).body.ready,true);
 for(const [kind,text] of [['full','PRIVATE MANUSCRIPT'],['prologue','FREE PREVIEW'],['demo','DEMO ONLY']]){
   assert.equal((await call('admin/text','owner',{bookId:0,kind,text,confirm:true})).status,200);
 }
 assert.equal((await call('admin/text','reader',{bookId:0,kind:'full',text:'replace',confirm:true})).status,403);
 assert.equal((await call('read?book=0')).status,401);
 assert.equal((await call('read?book=0','reader')).status,403);
 assert.equal((await call('prologue?book=0')).body.text,'FREE PREVIEW');
 assert.equal((await call('prologue?book=0')).cache,'no-store');
 assert.equal((await call('read?book=0','owner')).body.text,'PRIVATE MANUSCRIPT');
 assert.equal((await call('plan/order','reader',{plan:'fake',amount:1})).status,400);
 const order=await call('plan/order','reader',{plan:'monthly',amount:1});
 assert.equal(order.status,201);
 assert.equal(order.body.paymentsEnabled,false);
 assert.equal(orderMap.get(order.body.orderId).amount.value,'0.99');
 assert.equal((await call('plan/capture','other',{orderId:order.body.orderId})).status,404);
 assert.equal((await call('plan/capture','reader',{orderId:order.body.orderId})).body.completed,true);
 assert.equal((await call('plan/capture','reader',{orderId:order.body.orderId})).body.completed,true);
 assert.equal((await call('me','reader')).body.membership.plan,'monthly');
 assert.equal((await call('library','reader')).body.books.length,10);
 assert.equal((await call('read?book=0','reader')).body.text,'DEMO ONLY');
 assert.equal((await call('read?book=0','other')).status,403);
 assert.equal((await call('read?book=1','reader')).status,404);
 env.DB.sql.prepare("UPDATE ml_plan_orders SET expires_at=? WHERE paypal_order_id=?").run(Date.now()-1000,order.body.orderId);
 assert.equal((await call('read?book=0','reader')).status,403);
 assert.equal((await call('admin/unpublish','owner',{bookId:0,kind:'prologue',confirm:true})).status,200);
 assert.equal((await call('prologue?book=0')).status,404);
});

test('live sales require approved editions, verified captures and separate access',async t=>{
 const old=globalThis.fetch,db=database(),e={...env,DB:db},orders=new Map();
 t.after(()=>{globalThis.fetch=old});
 let captures=0,signature=false,wrong=false;
 globalThis.fetch=async (url,opt)=>{
  if(url.includes('accounts:lookup'))return old(url,opt);
  assert.ok(url.startsWith('https://api-m.paypal.com/'));
  if(url.endsWith('/token'))return Response.json({access_token:'live-test'});
  if(url.endsWith('verify-webhook-signature'))return Response.json({verification_status:signature?'SUCCESS':'FAILURE'});
  if(url.endsWith('/orders')){
   const id='TESTORDER'+orders.size;
   orders.set(id,{...JSON.parse(opt.body),id,status:'APPROVED'});
   return Response.json({id});
  }
  const id=url.split('/orders/')[1].split('/')[0],order=orders.get(id);
  if(url.endsWith('/capture')){
   captures++;
   const unit=order.purchase_units[0];order.status='COMPLETED';
   unit.payments={captures:[{id:'CAPTURE'+id,status:'COMPLETED',amount:wrong?{currency_code:'USD',value:'0.01'}:unit.amount}]};
  }
  return Response.json(order);
 };
 const invoke=async(path,user,body)=>{
  const headers={Origin:origin,'paypal-transmission-id':'test'};
  if(user)headers.Authorization='Bearer '+token(user);
  const r=await worker.fetch(new Request(api+'/commerce/'+path,{method:body?'POST':'GET',headers,body:JSON.stringify(body)}),e);
  return {status:r.status,...await r.json()};
 };
 const run=(p,...args)=>invoke('live/'+p,...args);
 assert.equal((await invoke('v2/admin/setup','owner',{})).ready,true);
 const offer={book:0,kind:'buy',cents:499};
 assert.equal((await run('order','reader',offer)).status,403);
 Object.assign(e,{PAYPAL_LIVE_CLIENT_ID:'test',PAYPAL_LIVE_CLIENT_SECRET:'test',PAYPAL_LIVE_WEBHOOK_ID:'test',PAYPAL_LIVE_ENABLED:'true'});
 assert.equal((await run('status')).paymentsEnabled,false);
 const save=text=>invoke('v2/admin/text','owner',{bookId:0,kind:'full',text,confirm:true});
 await save('edition 1');
 const version=(await invoke('v2/admin/catalog','owner')).books[0].assets[0].updated_at;
 const approve={book:0,active:true,confirm:true,version};
 assert.equal((await run('admin','reader',approve)).status,403);
 assert.equal((await run('admin','owner',approve)).ok,true);
 await save('unpublished draft');
 assert.equal((await run('status')).paymentsEnabled,true);
 assert.equal((await run('order','reader',{...offer,cents:1})).status,409);
 assert.equal((await run('order','reader',{...offer,book:1})).status,409);
 assert.equal((await run('order','reader',offer)).status,409);
 assert.equal((await run('readers','reader')).status,403);
 assert.equal((await run('profile','reader',{nickname:'<bad>'})).status,400);
 for(const id of ['reader','member','rent','bad'])assert.equal((await run('profile',id,{nickname:id})).nickname,id);
 assert.equal((await run('profile','bad',{nickname:'READER'})).status,409);
 assert.equal((await run('profile','bad')).nickname,'bad');
 const {orderId}=await run('order','reader',offer),payment={orderId,cents:499};
 assert.ok(orderId);
 assert.equal((await run('check-order','stranger',payment)).status,404);
 assert.equal((await run('check-order','reader',payment)).state,'APPROVED');
 const pendingOrder=orders.get(orderId);
 pendingOrder.status='PAYER_ACTION_REQUIRED';
 const href='https://www.paypal.com/checkoutnow?token='+orderId;
 pendingOrder.links=[{rel:'payer-action',href}];
 assert.equal((await run('check-order','reader',payment)).approvalUrl,href);
 pendingOrder.links[0].href=href.replace('www.paypal.com','example.org');
 assert.equal((await run('check-order','reader',payment)).approvalUrl,null);
 assert.equal(captures,0);
 pendingOrder.status='APPROVED';
 assert.equal((await run('read?book=0','reader')).status,403);
 assert.equal((await run('capture','stranger',payment)).status,404);
 for(let i=0;i<2;i++)assert.equal((await run('capture','reader',payment)).completed,true);
 assert.equal(captures,1);
 assert.equal((await run('read?book=0','reader')).text,'edition 1');
 assert.equal((await run('read?book=0','stranger')).status,403);
 const event={event_type:'PAYMENT.CAPTURE.REFUNDED',resource:{links:[{rel:'up',href:'https://api-m.paypal.com/v2/payments/captures/CAPTURE'+orderId}]}};
 assert.equal((await run('webhook',null,event)).status,403);
 signature=true;
 assert.equal((await run('webhook',null,event)).ok,true);
 assert.equal((await run('read?book=0','reader')).status,403);
 for(const [user,body] of [['rent',{book:0,kind:'rent',days:7,cents:99}],['member',{kind:'plan',plan:'monthly',cents:99}],['bad',offer]]){
  wrong=user==='bad';
  const o=await run('order',user,body);
  const result=await run('capture',user,{orderId:o.orderId,cents:body.cents});
  assert.equal(result.status,wrong?409:200);
  assert.equal((await run('library',user)).books.length,wrong?0:1);
 }
 assert.equal((await run('rewards')).status,401);
 assert.equal((await run('rewards','member',{points:50000})).status,405);
 for(const uid of ['rent','reader','bad','owner'])assert.equal((await run('rewards',uid)).points,0);
 for(let i=0;i<2;i++)assert.equal((await run('rewards','member')).points,1000);
 await run('profile','member',{nickname:'Mèmbro_01'});
 const report=await run('readers','owner');
 assert.equal(report.gross,198);
 assert.equal(report.active,1);
 const subscriber=report.readers.find(p=>p.nickname==='Mèmbro_01');
 assert.equal(subscriber.points,1000);
 assert.equal(subscriber.orders[0].state,'Pagato');
 assert.equal(subscriber.plan.title,'Mensile');
 assert.equal(report.readers.find(p=>p.nickname==='reader').orders[0].state,'Revocato');
 assert.equal(JSON.stringify(report).includes('firebase:'),false);
 const cap=db.sql.prepare("SELECT capture FROM ml_sales WHERE sku='plan:monthly' AND paid IS NOT NULL").get().capture;
 await run('webhook',null,{event_type:'PAYMENT.CAPTURE.REFUNDED',resource:{links:[{rel:'up',href:'https://api-m.paypal.com/v2/payments/captures/'+cap}]}});
 assert.equal((await run('rewards','member')).points,0);
 db.sql.exec("UPDATE ml_sales SET revoked=NULL WHERE sku='plan:monthly'");
 await run('admin','owner',{...approve,active:false});
 assert.equal((await run('status')).paymentsEnabled,false);
 assert.equal((await run('read?book=0','member')).text,'edition 1');
 db.sql.exec("UPDATE ml_sales SET expires=1");
 assert.equal((await run('read?book=0','rent')).status,403);
 // Recover a completed payment without making another capture, including after checkout closes.
 const lost=await run('check-order','bad',{orderId:[...orders.keys()].at(-1),cents:499});
 assert.equal(lost.status,409);
 const pendingId=[...orders.keys()].at(-1);
 const unit=orders.get(pendingId).purchase_units[0];
 unit.payments.captures[0].amount=unit.amount;
 db.sql.prepare('UPDATE ml_sales SET created=1 WHERE paypal=?').run(pendingId);
 assert.equal((await run('library','bad')).pending.length,1);
 const before=captures;
 for(let i=0;i<2;i++)assert.equal((await run('check-order','bad',{orderId:pendingId,cents:499})).completed,true);
 assert.equal(captures,before);
 assert.equal((await run('library','bad')).pending.length,0);
 assert.equal((await run('read?book=0','bad')).text,'edition 1');
 // Isolated fixture: activate all ten editions and exercise every price without real charges.
 wrong=false;
 for(let book=0;book<10;book++){
  await invoke('v2/admin/text','owner',{bookId:book,kind:'full',text:'Book '+book,confirm:true});
  const catalog=await invoke('v2/admin/catalog','owner');
  const version=catalog.books[book].assets.find(a=>a.kind==='full').updated_at;
  assert.equal((await run('admin','owner',{...approve,book,version})).ok,true);
 }
 const status=await run('status');
 assert.equal(status.books.length,10);
 let count=0;
 async function simulate(body,n){
  const uid='client'+(++count);
  assert.equal((await run('profile',uid,{nickname:uid})).nickname,uid);
  const {orderId}=await run('order',uid,body);
  assert.ok(orderId);
  assert.equal((await run('capture',uid,{orderId,cents:body.cents})).completed,true);
  const library=await run('library',uid);
  assert.equal(library.books.length,n);
  for(const item of library.books)assert.equal((await run('read?book='+item.book_id,uid)).text,'Book '+item.book_id);
 }
 for(const book of status.books){
  await simulate({book,kind:'buy',cents:status.purchasePrices[book]},1);
  for(const [days,cents] of Object.entries(status.rentalPrices))await simulate({book,kind:'rent',days:Number(days),cents},1);
 }
 for(const [plan,{cents}] of Object.entries(status.plans))await simulate({kind:'plan',plan,cents},10);
 assert.equal(count,55);
});

import {loyalty} from '../cloudflare-payments/rewards.js';
test('monthly accrual, leap year, no advance points, lifetime, no expiry of earned points',()=>{
 const paid=Date.UTC(2028,0,31,9),feb=Date.UTC(2028,1,29,9);
 for(const [plan,n] of Object.entries({monthly:1,quarterly:3,semiannual:6,annual:12,lifetime:61})){
  const rows=[{sku:'plan:'+plan,paid}];
  assert.equal(loyalty(rows,paid-1).points,0);
  assert.equal(loyalty(rows,feb-1).months,1);
  assert.equal(loyalty(rows,feb).months,Math.min(2,n));
  assert.equal(loyalty(rows,feb).next,n>2?Date.UTC(2028,2,31,9):null);
  assert.equal(loyalty(rows,Date.UTC(2033,0,31,9)).points,n*1000);
 }
});

test('club: separate users, rewards, gifts, reviews, private posts, reading progress and store imports',async()=>{
 const db=database(),e={...env,DB:db};
 const run=async(path,user,body)=>{
  const headers={Origin:origin,Authorization:'Bearer '+token(user)};
  const r=await worker.fetch(new Request(api+'/commerce/'+path,{method:body?'POST':'GET',headers,body:JSON.stringify(body)}),e);
  return {status:r.status,...await r.json()};
 };
 const member=(body,user='alice')=>run('live/community',user,body);
 const staff=body=>run('live/studio','owner',body);
 await run('v2/admin/setup','owner',{});
 assert.equal((await run('live/studio','alice')).status,403);
 for(const u of ['alice','bob'])await run('live/profile',u,{nickname:u});
 assert.equal((await staff()).status,200);
 assert.equal((await staff({action:'push-check'})).status,503);
 assert.equal((await run('live/studio','alice',{action:'push-check'})).status,403);
 assert.equal((await member({action:'recesso',name:' ',contract:'test'})).status,400);
 const receipt=await member({action:'recesso',name:'Alice Test',contract:'Libro 1'});
 assert.equal(receipt.status,200);
 assert.match(receipt.body,/Alice Test.*Libro 1/);
 assert.equal((await member()).inbox[0].id,receipt.id);
 assert.equal((await staff()).inbox[0].created,receipt.created);
 assert.equal((await member({action:'messaggio',text:'Ciao'})).status,200);
 assert.equal((await member(undefined,'bob')).inbox.length,0);
 assert.equal((await staff()).inbox[0].nickname,'alice');
 assert.equal((await staff({action:'post',category:'Dietro le quinte',text:'Ciao'})).status,200);
 assert.equal((await member()).posts.length,0);
 assert.equal((await member({action:'reward',size:'S',points:10000})).status,403);
 const customer=db.sql.prepare("SELECT customer FROM ml_readers WHERE nickname='alice'").get().customer;
 db.sql.prepare("INSERT INTO ml_sales(id,customer,sku,label,cents,editions,created,paid,capture) VALUES('test',?,'plan:lifetime','Gold',10000,'[]',1,?,'ok')").run(customer,Date.now()-365*86400000);
 assert.equal((await member()).posts.length,1);
 assert.equal((await member({action:'reward',size:'S',points:10000})).status,200);
 assert.equal((await member({action:'reward',size:'S',points:10000})).status,409);
 db.sql.exec("INSERT INTO ml_editions VALUES('ed',0,'L’ombra che nessuno vede','Privato',1)");
 const promo={action:'promo',book:0,code:'GIFT01',quota:1,expires:Date.now()+100000};
 assert.equal((await staff({...promo,book:3})).status,400);
 assert.equal((await staff(promo)).status,200);
 assert.equal((await member({action:'redeem',code:promo.code})).status,200);
 assert.equal((await member({action:'redeem',code:promo.code},'bob')).status,409);
 assert.equal((await run('live/read?book=0','alice')).text,'Privato');
 assert.equal((await run('live/read?book=0','bob')).status,403);
 const pos={action:'progress',book:0,edition:'ed',chapter:3,page:2,mark:null};
 assert.equal((await member(pos)).status,200);
 assert.equal((await member(pos,'bob')).status,400);
 assert.equal(JSON.parse((await run('live/resume?book=0','alice')).position).chapter,3);
 assert.equal((await run('live/resume?book=0','bob')).status,403);
 assert.equal((await staff()).stats[0].started,1);
 assert.equal((await member()).orders.length,1);
 assert.equal((await member(undefined,'bob')).orders.length,0);
 assert.equal((await member({action:'favorite',book:0,fav:true})).status,200);
 assert.equal(JSON.parse((await member()).activity[0].position).chapter,3);
 assert.equal((await member(undefined,'bob')).activity.length,0);
 assert.equal((await member({action:'review',book:0,rating:5,text:'Libro'})).status,200);
 assert.equal((await member()).reviews.length,0);
 const review=(await staff()).inbox.find(m=>m.kind==='review-0');
 assert.equal((await staff({action:'reply',id:review.id,state:'Pubblicata',text:'Grazie'})).status,200);
 assert.equal((await member()).reviews.length,1);
 const shop={action:'shop',rows:[{store:'Hoplix',day:'2025-01-01',ref:'ORD1',cents:100}]};
 await staff(shop);await staff(shop);assert.equal((await staff()).shop.length,1);
});

test('Signed Fourthwall events, test isolation, deduplication and Hoplix read-only sync',async t=>{
 const {overview,hoplix}=await import('../cloudflare-payments/shops.js');
 const env={DB:database(),FOURTHWALL_WEBHOOK_SECRET:'fixture',HOPLIX_API_KEY:'fixture',HOPLIX_SECRET_KEY:'fixture'};
 const event={type:'ORDER_PLACED',testMode:false,createdAt:new Date().toISOString(),data:{id:'abcd',amounts:{total:{value:15,currency:'USD'}}}};
 const send=async (e,key='fixture')=>{
  const body=JSON.stringify(e),sig=(await import('node:crypto')).createHmac('sha256',key).update(body).digest('base64');
  return (await worker.fetch(new Request(api+'/hooks/fourthwall',{method:'POST',body,headers:{'X-Fourthwall-Hmac-SHA256':sig}}),env)).status;
 };
 assert.equal(await send(event,'wrong'),401);
 assert.equal(await send({...event,testMode:true},'wrong'),401);
 assert.equal((await overview(env)).status.length,0);
 assert.equal(await send({...event,testMode:true}),200);
 assert.equal((await overview(env)).status[0].store,'Fourthwall · Test');
 assert.equal((await overview(env)).orders.length,0);
 for(let i=0;i<2;i++)assert.equal(await send(event),200);
 assert.equal((await overview(env)).orders[0].total,'15 USD');
 const original=globalThis.fetch;
 t.after(()=>{globalThis.fetch=original});
 let state='pending';
 globalThis.fetch=async (url,options)=>{
  assert.equal(url,'https://api.hoplix.com/v1/list-orders');
  assert.deepEqual(JSON.parse(options.body),{api:'fixture',secret:'fixture'});
  return Response.json({status:200,'order-list':[{'order-id':'abc','order-status':state,'shipping-code':'private'}]});
 };
 assert.ok(await hoplix(env));state='shipped';await worker.scheduled({},env);
 const result=await overview(env);
 assert.equal(result.orders.length,2);
 assert.equal(result.orders.find(r=>r.store==='Hoplix').state,state);
 assert.ok(!JSON.stringify(result).includes('private'));
});
