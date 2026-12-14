// Payment foundation: quotes only; no charges or access grants.
const prices = Object.freeze({7:99,15:149,30:199,60:299});
const titles = Object.freeze(["L’ombra che nessuno vede","The Keys of Fifth Street","I segreti oscuri della reginetta","MONIQUE","JIKININKI – La speziale dei morti","Jeffrey Dahmer","Al Capone","Lizzie Borden","Ed Gein","Hello Kitty"]);
const origin = "https://maurociofettiautore.github.io";
export default {
  async fetch(request) {
    const url = new URL(request.url);
    const headers = {"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Vary":"Origin"};
    if(request.headers.get("Origin")===origin) Object.assign(headers,{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"GET, OPTIONS","Access-Control-Allow-Headers":"Content-Type, Authorization"});
    const json=(data,status=200)=>Response.json(data,{status,headers});
    if(request.method==="OPTIONS") return new Response(null,{status:204,headers});
    if(request.method==="GET" && ["/","/health"].includes(url.pathname)) return json({service:"mauro-lucy-payments",status:"ok",paymentsEnabled:false,mode:"quotes-only"});
    if(request.method==="GET" && url.pathname==="/catalog") return json({currency:"EUR",rentals:prices,titles:titles.map((title,id)=>({id,title})),paymentsEnabled:false});
    if(request.method==="GET" && url.pathname==="/quote"){
      const id=url.searchParams.get("book"),days=url.searchParams.get("days");
      if(id===null || !/^(0|[1-9][0-9]*)$/.test(id) || !titles[Number(id)] || !Object.hasOwn(prices,days)) return json({error:"Invalid book or rental duration"},400);
      return json({bookId:Number(id),title:titles[Number(id)],days:Number(days),amount:prices[days],currency:"EUR",paymentsEnabled:false});
    }
    return json({error:"Not found"},404);
  }
};
