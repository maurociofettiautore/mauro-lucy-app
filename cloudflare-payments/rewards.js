import {plans,membershipExpiry} from './library-v2.js';

// First instalment on capture, then one per UTC calendar anniversary.
export function loyalty(rows,now){
 let months=0,next=null;
 const history=[];
 for(const {sku,paid} of rows){
  const key=sku.slice(5);
  if(!sku.startsWith('plan:')||!Object.hasOwn(plans,key)||paid>now)continue;
  const plan=plans[key],a=new Date(paid),b=new Date(now);
  let count=12*(b.getUTCFullYear()-a.getUTCFullYear())+b.getUTCMonth()-a.getUTCMonth()+1;
  if(membershipExpiry(paid,count-1)>now)count--;
  count=Math.min(count,plan.months??Infinity);
  if(plan.months===null||count<plan.months){
   const date=membershipExpiry(paid,count);
   next=Math.min(next??date,date);
  }
  months+=count;
  history.push({plan:plan.title,paid,points:count*1000});
 }
 return {months,points:months*1000,next,history};
}
export async function rewards(db,customer,now){
 const rows=await db.prepare(`SELECT sku,paid FROM ml_sales WHERE customer=? AND paid IS NOT NULL
 AND capture IS NOT NULL AND revoked IS NULL AND sku LIKE 'plan:%' ORDER BY paid DESC`).bind(customer).all();
 return loyalty(rows.results,now);
}
