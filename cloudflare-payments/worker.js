// Sandbox checkout only; no live charges or access grants.
import {purchasePrices} from "./purchase-prices.js";
const prices = Object.freeze({7:99,15:149,30:199,60:299});
const titles = Object.freeze(["L’ombra che nessuno vede","The Keys of Fifth Street","I segreti oscuri della reginetta","MONIQUE","JIKININKI – La speziale dei morti","Jeffrey Dahmer","Al Capone","Lizzie Borden","Ed Gein","Hello Kitty"]);
const origin = "https://maurociofettiautore.github.io";
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const headers = {"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Vary":"Origin"};
    if(request.headers.get("Origin")===origin) Object.assign(headers,{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"GET, POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type, Authorization"});
    const json=(data,status=200)=>Response.json(data,{status,headers});
    if(request.method==="GET" && url.pathname==="/commerce/status"){
      try {
        if(!env.DB) return json({databaseConnected:false,schemaReady:false,paymentsEnabled:false},503);
        const result=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('customers','orders','entitlements','book_assets')").all();
        const schemaReady=result.results.length===4;
        return json({databaseConnected:true,schemaReady,mode:"sandbox",paymentsEnabled:false},schemaReady?200:503);
      } catch { return json({databaseConnected:false,schemaReady:false,paymentsEnabled:false},503); }
    }
    if(request.method==="OPTIONS") return new Response(null,{status:204,headers});
    // Sandbox authentication probe. Never expose credentials or access tokens.
    if(request.method==="GET" && url.pathname==="/paypal/status"){
      if(!env.PAYPAL_CLIENT_ID || !env.PAYPAL_CLIENT_SECRET) return json({mode:"sandbox",connected:false,error:"Credentials missing"},503);
      try {
        const response=await fetch("https://api-m.sandbox.paypal.com/v1/oauth2/token",{
          method:"POST",
          headers:{"Authorization":"Basic "+btoa(env.PAYPAL_CLIENT_ID+":"+env.PAYPAL_CLIENT_SECRET),"Content-Type":"application/x-www-form-urlencoded","Accept":"application/json"},
          body:"grant_type=client_credentials",
          signal:AbortSignal.timeout(10000)
        });
        const result=response.ok?await response.json():null;
        const connected=Boolean(result?.access_token);
        return json({mode:"sandbox",connected,paymentsEnabled:false},connected?200:503);
      } catch { return json({mode:"sandbox",connected:false,paymentsEnabled:false},503); }
    }

    // Isolated sandbox order creation; no capture or entitlement grants.
    if(request.method==="POST" && url.pathname==="/paypal/sandbox/orders"){
      if(env.PAYPAL_SANDBOX_ORDERS!=="true") return json({error:"Sandbox order testing disabled"},403);
      if(request.headers.get("Origin")!==origin) return json({error:"Origin not allowed"},403);
      try {
        const {bookId,days,kind="rental"}=await request.json();
        if(!Number.isInteger(bookId)||!titles[bookId]||!["rental","purchase"].includes(kind)||(kind==="rental"&&(!Number.isInteger(days)||!Object.hasOwn(prices,days)))||(kind==="purchase"&&!Object.hasOwn(purchasePrices,bookId))) return json({error:"Invalid rental"},400);
        const tokenResponse=await fetch("https://api-m.sandbox.paypal.com/v1/oauth2/token",{method:"POST",headers:{"Authorization":"Basic "+btoa(env.PAYPAL_CLIENT_ID+":"+env.PAYPAL_CLIENT_SECRET),"Content-Type":"application/x-www-form-urlencoded"},body:"grant_type=client_credentials",signal:AbortSignal.timeout(10000)});
        if(!tokenResponse.ok) return json({error:"Sandbox authentication failed"},502);
        const {access_token}=await tokenResponse.json();
        const amount=((kind==="purchase"?purchasePrices[bookId]:prices[days])/100).toFixed(2);
        const response=await fetch("https://api-m.sandbox.paypal.com/v2/checkout/orders",{method:"POST",headers:{"Authorization":"Bearer "+access_token,"Content-Type":"application/json","PayPal-Request-Id":crypto.randomUUID()},body:JSON.stringify({intent:"CAPTURE",purchase_units:[{description:titles[bookId]+(kind==="purchase"?" - digital purchase":" - "+days+" days"),amount:{currency_code:"EUR",value:amount}}]}),signal:AbortSignal.timeout(10000)});
        if(!response.ok) return json({error:"Sandbox order creation failed"},502);
        const order=await response.json();
        const approvalUrl=order.links?.find(l=>l.rel==="approve"||l.rel==="payer-action")?.href;
        return json({mode:"sandbox",orderId:order.id,status:order.status,amount,currency:"EUR",kind,approvalUrl,paymentsEnabled:false},201);
      } catch { return json({error:"Sandbox request failed"},400); }
    }
    if(request.method==="GET" && ["/","/health"].includes(url.pathname)) return json({service:"mauro-lucy-payments",status:"ok",paymentsEnabled:false,mode:"quotes-only"});
    if(request.method==="GET" && url.pathname==="/catalog") return json({currency:"EUR",rentals:prices,purchases:purchasePrices,titles:titles.map((title,id)=>({id,title})),paymentsEnabled:false});
    if(request.method==="GET" && url.pathname==="/quote"){
      const id=url.searchParams.get("book"),days=url.searchParams.get("days");
      if(id===null || !/^(0|[1-9][0-9]*)$/.test(id) || !titles[Number(id)] || !Object.hasOwn(prices,days)) return json({error:"Invalid book or rental duration"},400);
      return json({bookId:Number(id),title:titles[Number(id)],days:Number(days),amount:prices[days],currency:"EUR",paymentsEnabled:false});
    }
    return json({error:"Not found"},404);
  }
};
