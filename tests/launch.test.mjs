import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {community} from '../cloudflare-payments/community.js';
import {purchasePrices} from '../cloudflare-payments/purchase-prices.js';
import {rentalPrices} from '../cloudflare-payments/rental-policy.js';
const source=name=>readFile(new URL('../'+name,import.meta.url),'utf8');

test('Only public, allowlisted assets are cached and optional covers cannot prevent installation',async()=>{
 const events={},scope='https://example.test/mauro-lucy-app/';
 let installed=false;
 const cache={addAll:async files=>assert.ok(files.includes('./index.html')),add:async()=>{throw Error('offline')},put:async()=>{}};
 runInNewContext(await source('sw.js'),{
  self:{registration:{scope},location:new URL(scope),addEventListener:(name,fn)=>events[name]=fn,skipWaiting:()=>installed=true},
  URL,caches:{open:async()=>cache},fetch:async()=>new Response('ok'),Response
 });
 let ready;
 events.install({waitUntil:p=>ready=p});await ready;assert.equal(installed,true);
 for(const [url,headers,expected] of [['index.html',{},true],['index.html?token=private',{},false],['index.html',{Authorization:'Bearer test'},false],['admin.html',{},false],['digital-library.html?approved=1',{},false],['https://example.net/',{},false]]){
  let handled=false;
  events.fetch({request:new Request(new URL(url,scope),{headers}),respondWith:()=>handled=true});
  assert.equal(handled,expected);
 }
});
test('Library displays ten catalog prices, four rental durations and no sandbox fallback',async()=>{
 const html=await source('digital-library.html');
 const cards=html.split('<article ').slice(1).filter(x=>x.includes('class="rent-action"'));
 assert.equal(cards.length,10);
 for(const [id,card] of cards.entries()){
  assert.ok(card.includes('disabled class="rent-action" data-book="'+id+'"'));
  assert.ok(card.includes('Acquista digitale — '+(purchasePrices[id]/100).toFixed(2).replace('.',',')+' €'));
  for(const [days,cents] of Object.entries(rentalPrices))assert.ok(card.includes('value="'+(cents/100).toFixed(2).replace('.',',')+'"')&&card.includes('>'+days+' giorni'));
 }
 assert.doesNotMatch(await source('library-client.js'),/sandbox|library-legacy|v2\/plan\/order/);
});
test('OneSignal diagnostics only read notifications for the admin and never expose their contents',async t=>{
 const old=globalThis.fetch;t.after(()=>globalThis.fetch=old);
 let calls=0;
 globalThis.fetch=async (url,options)=>{
  calls++;assert.equal(options.method||'GET','GET');assert.equal(options.redirect,'manual');
  assert.equal(new URL(url).origin,'https://api.onesignal.com');
  return Response.json({notifications:[{contents:'private'}]});
 };
 const check=isAdmin=>community({env:{ONESIGNAL_REST_API_KEY:'fixture'},who:{isAdmin},post:true,path:'studio',b:{action:'push-check'},json:(body,status=200)=>({body,status})});
 assert.equal((await check(false)).status,403);assert.equal(calls,0);
 assert.deepEqual((await check(true)).body,{ok:true});assert.equal(calls,1);
});
test('Admin phone test has one target and no broadcast fallback',async t=>{
 const old=globalThis.fetch;t.after(()=>globalThis.fetch=old);
 const id='12345678-1234-1234-1234-123456789012';
 const calls=[];
 globalThis.fetch=async (url,options)=>{calls.push(JSON.parse(options.body));return Response.json({id:'stub'})};
 const check=(isAdmin,subscription)=>community({env:{ONESIGNAL_REST_API_KEY:'fixture'},who:{isAdmin},post:true,path:'studio',b:{action:'push-device',subscription},json:(body,status=200)=>({body,status})});
 assert.equal((await check(false,id)).status,403);
 for(const invalid of [null,'',[id],id+','+id])assert.equal((await check(true,invalid)).status,400);
 assert.equal(calls.length,0);
 assert.equal((await check(true,id)).status,200);
 assert.equal(calls.length,1);
 assert.deepEqual(calls[0].include_subscription_ids,[id]);
 assert.equal(calls[0].included_segments,undefined);
});
