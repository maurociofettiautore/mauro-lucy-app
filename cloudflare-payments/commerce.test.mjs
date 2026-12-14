import test from 'node:test';
import assert from 'node:assert/strict';
import worker from './worker.js';
const origin='https://maurociofettiautore.github.io';
const env={PAYPAL_SANDBOX_ORDERS:'true',PAYPAL_CLIENT_ID:'test',PAYPAL_CLIENT_SECRET:'test'};
const request=(path,body,from=origin)=>new Request('https://worker.example'+path,body===undefined?{}:{method:'POST',headers:{Origin:from,'Content-Type':'application/json'},body:JSON.stringify(body)});
test('catalog and rental quotes remain non-live',async()=>{
 const catalog=await (await worker.fetch(request('/catalog'),env)).json();
 assert.equal(catalog.paymentsEnabled,false);
 assert.equal(catalog.titles.length,10);
 assert.deepEqual(Object.values(catalog.purchases),[499,549,649,749,599,699,849,899,449,399]);
 for(const [days,amount] of [[7,99],[15,149],[30,199],[60,299]]){
 const q=await (await worker.fetch(request('/quote?book=0&days='+days),env)).json();
 assert.equal(q.amount,amount);assert.equal(q.paymentsEnabled,false);
 }
});
test('sandbox rejects disabled flag, foreign origin and invalid selection',async()=>{
 const path='/paypal/sandbox/orders', body={bookId:0,days:7};
 assert.equal((await worker.fetch(request(path,body),{})).status,403);
 assert.equal((await worker.fetch(request(path,body,'https://other.example'),env)).status,403);
 assert.equal((await worker.fetch(request(path,{bookId:0,days:8}),env)).status,400);
});
test('sandbox creates server-priced orders without live charges',async(t)=>{
 const amounts=[];
 t.mock.method(globalThis,'fetch',async(url,options)=>{
 assert.equal(new URL(url).hostname,'api-m.sandbox.paypal.com');
 if(url.endsWith('/token'))return Response.json({access_token:'mock'});
 const order=JSON.parse(options.body);amounts.push(order.purchase_units[0].amount.value);
 return Response.json({id:'TEST',status:'CREATED',links:[{rel:'approve',href:'https://www.sandbox.paypal.com/checkoutnow?token=TEST'}]});
 });
 for(const body of [{bookId:0,days:7,amount:1},{bookId:3,kind:'purchase',amount:1}]){
 const res=await worker.fetch(request('/paypal/sandbox/orders',body),env);
 assert.equal(res.status,201);const q=await res.json();assert.equal(q.paymentsEnabled,false);assert.equal(q.mode,'sandbox');assert.equal(q.orderId,'TEST');
 }
 assert.deepEqual(amounts,['0.99','7.49']);
});
