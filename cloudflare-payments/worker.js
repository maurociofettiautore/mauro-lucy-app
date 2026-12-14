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
    if(request.method==="GET"&&url.pathname==="/commerce/config") return json({googleClientId:env.GOOGLE_CLIENT_ID||null,mode:"sandbox",paymentsEnabled:false});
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

    // Authenticated sandbox commerce. No live charges or manuscript delivery.
    if(url.pathname.startsWith("/commerce/sandbox/")){
      if(env.PAYPAL_SANDBOX_ORDERS!=="true"||!env.DB||!env.GOOGLE_CLIENT_ID) return json({error:"Unavailable"},503);
      try {
        const bearer=request.headers.get("Authorization")||"";
        if(!bearer.startsWith("Bearer ")||bearer.length>8192) return json({error:"Sign in required"},401);
        const verification=await fetch("https://oauth2.googleapis.com/tokeninfo?id_token="+encodeURIComponent(bearer.slice(7)),{signal:AbortSignal.timeout(10000)});
        if(!verification.ok) return json({error:"Invalid identity"},401);
        const identity=await verification.json();
        if(identity.aud!==env.GOOGLE_CLIENT_ID||!["accounts.google.com","https://accounts.google.com"].includes(identity.iss)||!identity.sub||Number(identity.exp)<=Date.now()/1000) return json({error:"Invalid identity"},401);
        const customer="google:"+identity.sub;
        const isAdmin=Boolean(env.ADMIN_EMAIL)&&String(identity.email_verified)==="true"&&String(identity.email||"").toLowerCase()===env.ADMIN_EMAIL.trim().toLowerCase()&&String(identity.email||"").toLowerCase().endsWith("@gmail.com");
        if(request.method==="GET"&&url.pathname==="/commerce/sandbox/me") return json({role:isAdmin?"admin":"customer",mode:"sandbox",paymentsEnabled:false});

        await env.DB.prepare("INSERT OR IGNORE INTO customers(id,auth_subject,created_at) VALUES(?,?,?)").bind(customer,customer,Date.now()).run();
        if(request.method==="GET"&&url.pathname==="/commerce/sandbox/access"){
          const raw=url.searchParams.get("book");
          if(raw===null||!/^(0|[1-9][0-9]*)$/.test(raw)||!titles[Number(raw)]) return json({error:"Invalid book"},400);
          if(isAdmin) return json({mode:"sandbox",bookId:Number(raw),authorized:true,role:"admin",expiresAt:null,contentAvailable:false,paymentsEnabled:false});
          const now=Date.now();
          const grant=await env.DB.prepare("SELECT e.expires_at FROM entitlements e JOIN orders o ON o.id=e.order_id AND o.customer_id=e.customer_id AND o.book_id=e.book_id AND o.environment=e.environment WHERE e.customer_id=? AND e.book_id=? AND e.environment='sandbox' AND o.status='completed' AND e.revoked_at IS NULL AND e.starts_at<=? AND (e.expires_at IS NULL OR e.expires_at>?) ORDER BY e.expires_at IS NULL DESC,e.expires_at DESC LIMIT 1").bind(customer,Number(raw),now,now).first();
          return json({mode:"sandbox",bookId:Number(raw),authorized:Boolean(grant),expiresAt:grant?.expires_at??null,contentAvailable:false,paymentsEnabled:false},grant?200:403);
        }
        if(request.method==="GET"&&url.pathname==="/commerce/sandbox/library"){
          if(isAdmin) return json({mode:"sandbox",role:"admin",books:titles.map((title,book_id)=>({book_id,title,expires_at:null})),paymentsEnabled:false});
          const result=await env.DB.prepare("SELECT book_id,starts_at,expires_at FROM entitlements WHERE customer_id=? AND environment='sandbox' AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at>?)").bind(customer,Date.now()).all();
          return json({mode:"sandbox",books:result.results.map(x=>({...x,title:titles[x.book_id]})),paymentsEnabled:false});
        }
        if(request.method!=="POST"||request.headers.get("Origin")!==origin) return json({error:"Not allowed"},403);
        const body=await request.json();
        const tokenResponse=await fetch("https://api-m.sandbox.paypal.com/v1/oauth2/token",{method:"POST",headers:{Authorization:"Basic "+btoa(env.PAYPAL_CLIENT_ID+":"+env.PAYPAL_CLIENT_SECRET),"Content-Type":"application/x-www-form-urlencoded"},body:"grant_type=client_credentials",signal:AbortSignal.timeout(10000)});
        if(!tokenResponse.ok) return json({error:"PayPal unavailable"},502);
        const {access_token}=await tokenResponse.json();
        const pp=async(path,method,payload,key)=>fetch("https://api-m.sandbox.paypal.com/v2/checkout/orders"+path,{method,headers:{Authorization:"Bearer "+access_token,"Content-Type":"application/json","PayPal-Request-Id":key},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});
        if(url.pathname==="/commerce/sandbox/orders"){
          const {bookId,kind,days}=body;
          if(!Number.isInteger(bookId)||!titles[bookId]||!["rental","purchase"].includes(kind)||(kind==="rental"&&!Object.hasOwn(prices,days))) return json({error:"Invalid selection"},400);
          const amount=kind==="purchase"?purchasePrices[bookId]:prices[days],id=crypto.randomUUID();
          const response=await pp("","POST",{intent:"CAPTURE",purchase_units:[{reference_id:id,description:titles[bookId],amount:{currency_code:"EUR",value:(amount/100).toFixed(2)}}]},id);
          if(!response.ok) return json({error:"Order failed"},502);
          const order=await response.json();
          await env.DB.prepare("INSERT INTO orders(id,customer_id,book_id,kind,days,amount_cents,currency,environment,paypal_order_id,status,created_at) VALUES(?,?,?,?,?,?,'EUR','sandbox',?,'pending',?)").bind(id,customer,bookId,kind,kind==="rental"?Number(days):null,amount,order.id,Date.now()).run();
          return json({mode:"sandbox",orderId:order.id,approvalUrl:order.links?.find(x=>x.rel==="approve"||x.rel==="payer-action")?.href,paymentsEnabled:false},201);
        }
        if(url.pathname==="/commerce/sandbox/capture"){
          const order=await env.DB.prepare("SELECT * FROM orders WHERE paypal_order_id=? AND customer_id=? AND environment='sandbox'").bind(String(body.orderId||""),customer).first();
          if(!order) return json({error:"Order not found"},404);
          if(order.status==="completed") return json({mode:"sandbox",completed:true,paymentsEnabled:false});
          if(order.status!=="pending") return json({error:"Invalid status"},409);
          const response=await pp("/"+encodeURIComponent(order.paypal_order_id)+"/capture","POST",{},order.id+"-capture");
          if(!response.ok) return json({error:"Capture not confirmed"},409);
          const result=await response.json(),unit=result.purchase_units?.[0],capture=unit?.payments?.captures?.[0];
          if(result.id!==order.paypal_order_id||result.status!=="COMPLETED"||unit?.reference_id!==order.id||capture?.status!=="COMPLETED"||!capture.id||capture.amount?.currency_code!=="EUR"||capture.amount?.value!==(order.amount_cents/100).toFixed(2)) return json({error:"Payment not verified"},409);
          const now=Date.now();
          await env.DB.batch([env.DB.prepare("UPDATE orders SET status='completed',paypal_capture_id=?,completed_at=? WHERE id=? AND status='pending'").bind(capture.id,now,order.id),env.DB.prepare("INSERT OR IGNORE INTO entitlements(order_id,customer_id,book_id,starts_at,expires_at,environment) SELECT id,customer_id,book_id,completed_at,CASE WHEN kind='rental' THEN completed_at+days*86400000 ELSE NULL END,'sandbox' FROM orders WHERE id=? AND status='completed'").bind(order.id)]);
          return json({mode:"sandbox",completed:true,paymentsEnabled:false});
        }
        return json({error:"Not found"},404);
      } catch {return json({error:"Commerce request failed"},502);}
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
