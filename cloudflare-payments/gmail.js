const scope = "https://www.googleapis.com/auth/gmail.send";
const redirect = "https://mauro-lucy-payments.mauro-ciofetti-1993.workers.dev/oauth/google/callback";
export function authorizationUrl(env, state, challenge) {
  if (!env.GOOGLE_CLIENT_ID || !state || !challenge) throw new Error("Missing OAuth configuration");
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID,redirect_uri:redirect,response_type:"code",scope,access_type:"offline",prompt:"consent",state,code_challenge:challenge,code_challenge_method:"S256"});
  return url.toString();
}
async function token(env, params) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) throw new Error("Missing OAuth configuration");
  const response = await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({...params,client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET}),signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw new Error("Google token request failed");
  return response.json();
}
// Caller must validate a single-use state bound to the authenticated administrator before exchange.
export function exchangeCode(env, code, verifier) {
  return token(env,{code,code_verifier:verifier,redirect_uri:redirect,grant_type:"authorization_code"});
}
export async function sendGmail(env, raw) {
  if (!env.GOOGLE_REFRESH_TOKEN) throw new Error("Gmail authorization missing");
  const {access_token} = await token(env,{refresh_token:env.GOOGLE_REFRESH_TOKEN,grant_type:"refresh_token"});
  if (!access_token) throw new Error("Google access token missing");
  const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send",{method:"POST",headers:{Authorization:"Bearer "+access_token,"Content-Type":"application/json"},body:JSON.stringify({raw}),signal:AbortSignal.timeout(10000)});
  if (!response.ok) throw new Error("Gmail send failed");
  return response.json();
}
