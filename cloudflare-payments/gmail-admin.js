import {authorizationUrl,exchangeCode} from "./gmail.js";
const enc=new TextEncoder(), dec=new TextDecoder();
const b64=a=>btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const unb64=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(s.length/4)*4,"=")),c=>c.charCodeAt(0));
const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
const key=async secret=>crypto.subtle.importKey("raw",await crypto.subtle.digest("SHA-256",enc.encode(secret)),"AES-GCM",false,["encrypt","decrypt"]);
const headers={"Cache-Control":"no-store","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; form-action 'self'; frame-ancestors 'none'","X-Content-Type-Options":"nosniff"};
const reply=(s,status=200,extra={})=>new Response(s,{status,headers:{...headers,...extra}});
const cookie=(v,age)=>"__Host-gmailsetup="+v+"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age="+age;
export async function gmailAdmin(request,env){
 const u=new URL(request.url);
 if(!["/oauth/google/start","/oauth/google/callback"].includes(u.pathname)) return null;
 if(!env.GMAIL_SETUP_SECRET || env.GMAIL_SETUP_SECRET.length<32 || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return reply("Setup unavailable",503);
 try {
 if(u.pathname.endsWith("/start")){
 if(request.method==="GET") return reply('<form method="post"><label>Setup password <input type="password" name="password" required></label><button>Authorize Gmail</button></form>',200,{"Content-Type":"text/html; charset=utf-8"});
 if(request.method!=="POST" || request.headers.get("Origin")!==u.origin) return reply("Forbidden",403);
 const password=(await request.formData()).get("password");
 const a=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(String(password)))),b=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(env.GMAIL_SETUP_SECRET)));
 let diff=0; for(let i=0;i<a.length;i++)diff|=a[i]^b[i]; if(diff) return reply("Forbidden",403);
 const state=random(),verifier=random(),iv=crypto.getRandomValues(new Uint8Array(12));
 const sealed=await crypto.subtle.encrypt({name:"AES-GCM",iv},await key(env.GMAIL_SETUP_SECRET),enc.encode(JSON.stringify({state,verifier,exp:Date.now()+600000})));
 return reply(null,303,{Location:authorizationUrl(env,state,b64(await crypto.subtle.digest("SHA-256",enc.encode(verifier)))),"Set-Cookie":cookie(b64(iv)+"."+b64(sealed),600)});
 }
 if(request.method!=="GET") return reply("Method not allowed",405);
 const value=(request.headers.get("Cookie")||"").match(/(?:^|; )__Host-gmailsetup=([^;]+)/)?.[1];
 if(!value) return reply("Start authorization again",403);
 const [iv,sealed]=value.split(".");
 const data=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(iv)},await key(env.GMAIL_SETUP_SECRET),unb64(sealed))));
 if(data.exp<Date.now() || data.state!==u.searchParams.get("state") || !u.searchParams.get("code")) return reply("Invalid authorization",403,{"Set-Cookie":cookie("",0)});
 const result=await exchangeCode(env,u.searchParams.get("code"),data.verifier);
 if(!result.refresh_token) return reply("No refresh token returned",400,{"Set-Cookie":cookie("",0)});
 return reply("Copy this token directly into the Cloudflare secret GOOGLE_REFRESH_TOKEN. Do not share it. Then remove GMAIL_SETUP_SECRET.\n\n"+result.refresh_token,200,{"Content-Type":"text/plain; charset=utf-8","Set-Cookie":cookie("",0)});
 }catch{return reply("Authorization failed. Start again.",400,{"Set-Cookie":cookie("",0)});}
}
