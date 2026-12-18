export const api='https://mauro-lucy-payments.mauro-ciofetti-1993.workers.dev';
export async function endpoint(path,{user=null,body}={}) {
  const headers={};
  if(user) headers.Authorization='Bearer '+await user.getIdToken();
  if(body!==undefined) headers['Content-Type']='application/json';
  const response=await fetch(api+path,{method:body===undefined?'GET':'POST',headers,cache:'no-store',...(body===undefined?{}:{body:JSON.stringify(body)})});
  let data;
  try {data=await response.json()} catch {throw Error('Servizio non disponibile');}
  if(!response.ok) throw Error(data.error||'Servizio non disponibile');
  return data;
}
export async function v2Supported(){
  try {const response=await endpoint('/commerce/v2/status');return typeof response.ready==='boolean'&&response.mode==='sandbox'&&response.plans?response:null;}
  catch{return null;}
}
export function approvalLink(url) {
  const value=new URL(url);
  if(value.protocol!=='https:'||value.hostname!=='www.sandbox.paypal.com'||value.username||value.password||value.port) throw Error('Link PayPal di prova non valido');
  const a=document.createElement('a');a.href=value.href;a.target='_blank';a.rel='noopener noreferrer';a.textContent='Apri PayPal Sandbox';
  return a;
}
