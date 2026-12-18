// The Firebase project is the same one used by the app's public login.
// The Web API key identifies that project; it is not an administrative secret.
const firebaseProject = 'mauro-lucy-official-app';
const firebaseWebKey = 'AIzaSyAaZBqg0VImTICmsmVqXieDL_qKcFLzCeo';

function payloadOf(token) {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const value = parts[1].replace(/-/g,'+').replace(/_/g,'/');
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(value), c=>c.charCodeAt(0))));
  } catch { return null; }
}

export async function identityFor(request, env) {
  const bearer = request.headers.get('Authorization') || '';
  if (!bearer.startsWith('Bearer ') || bearer.length > 8192) return null;
  const token = bearer.slice(7), claims = payloadOf(token), now = Math.floor(Date.now()/1000);
  let subject, email, verified, googleSubject;
  if (claims?.iss === 'https://securetoken.google.com/'+firebaseProject) {
    // accounts:lookup validates the Firebase token against the configured project.
    if (claims.aud !== firebaseProject || typeof claims.sub !== 'string' || !claims.sub ||
        !Number.isFinite(claims.exp) || claims.exp <= now ||
        !Number.isFinite(claims.iat) || claims.iat > now+30 ||
        !Number.isFinite(claims.auth_time) || claims.auth_time > now+30) return null;
    const response = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(firebaseWebKey), {
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({idToken:token}), signal:AbortSignal.timeout(10000)
    });
    if (!response.ok) return null;
    const {users} = await response.json();
    if (!Array.isArray(users) || users.length !== 1) return null;
    const user = users[0];
    if (user.localId !== claims.sub || user.disabled ||
        (user.validSince && claims.auth_time < Number(user.validSince))) return null;
    subject = 'firebase:'+user.localId;
    email = String(user.email||'').toLowerCase();
    verified = user.emailVerified === true;
    const linked = user.providerUserInfo?.find(p=>p.providerId==='google.com' && /^\d+$/.test(p.federatedId||''));
    // Keep previous sandbox grants attached to the same verified Google identity.
    if (linked) { subject = 'google:'+linked.federatedId; if(String(linked.email||'').toLowerCase()===email) googleSubject = linked.federatedId; }
  } else {
    // Existing Google Sign-In sessions remain compatible during rollout.
    if (!env.GOOGLE_CLIENT_ID) return null;
    const response = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token='+encodeURIComponent(token),{signal:AbortSignal.timeout(10000)});
    if (!response.ok) return null;
    const user = await response.json();
    if (user.aud !== env.GOOGLE_CLIENT_ID || !['accounts.google.com','https://accounts.google.com'].includes(user.iss) ||
        typeof user.sub !== 'string' || !user.sub || !Number.isFinite(Number(user.exp)) || Number(user.exp)<=now) return null;
    googleSubject=user.sub; subject='google:'+user.sub;
    email=String(user.email||'').toLowerCase(); verified=String(user.email_verified)==='true';
  }
  // Verified Google identity and an exact server-side allowlist, not a browser flag.
  const isAdmin=Boolean(googleSubject && verified && email.endsWith('@gmail.com') &&
    env.ADMIN_EMAIL && email===env.ADMIN_EMAIL.trim().toLowerCase());
  return {customer:subject,isAdmin,verified};
}
