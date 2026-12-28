import {createHmac,createHash,randomBytes,timingSafeEqual} from 'node:crypto';
const b64=b=>Buffer.from(b).toString('base64url');
const sign=(config,value)=>createHmac('sha256',config.AUTH_SECRET).update(value).digest('base64url');
export function seal(config,data,seconds){const payload=b64(JSON.stringify({...data,exp:Date.now()+seconds*1000}));return payload+'.'+sign(config,payload);}
export function unseal(config,value){
  if(typeof value!=='string')return null;
  const [payload,signature,...extra]=value.split('.');if(!payload||!signature||extra.length)return null;
  const a=Buffer.from(signature),b=Buffer.from(sign(config,payload));if(a.length!==b.length||!timingSafeEqual(a,b))return null;
  try{const data=JSON.parse(Buffer.from(payload,'base64url').toString());return data.exp>Date.now()?data:null;}catch{return null;}
}
const cookies=req=>Object.fromEntries((req.headers.get('cookie')||'').split(';').map(s=>s.trim().split(/=(.*)/s)).filter(x=>x[0]&&x[1]!==undefined).map(x=>[x[0],x[1]]));
const cookie=(config,name,value,age)=>name+'='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+age+(config.APP_ORIGIN.startsWith('https:')?'; Secure':'');
const returnPath=p=>p==='/employee/'?p:'/';
const redirect=(config,path,values=[])=>{const headers=new Headers({Location:new URL(path,config.APP_ORIGIN).href,'Cache-Control':'no-store'});for(const v of values)headers.append('Set-Cookie',v);return new Response(null,{status:302,headers});};
export function session(config,req){const s=unseal(config,cookies(req).hub_session);return s?.kind==='session'&&s.email&&s.sub?s:null;}
export async function authRoute(config,req){
  const url=new URL(req.url),path=url.pathname;
  const drive=path==='/connect-drive';
  const owner=session(config,req);
  const allowed=config.FIREBASE_SERVICE_ACCOUNT_B64 && owner && [config.DESIGN_HUB_OWNER_EMAIL,...String(config.DESIGN_HUB_ADDITIONAL_ADMIN_EMAILS||'').split(/[,;\s]+/)].some(email=>email?.trim().toLowerCase()===owner.email);
  if(drive&&!allowed)return new Response('Admin sign-in required.',{status:403});
  if(drive||path==='/signin-with-google'||path==='/signin-with-chatgpt'){
    const state=b64(randomBytes(32)),verifier=b64(randomBytes(48));
    const auth=new URL('https://accounts.google.com/o/oauth2/v2/auth');
    auth.search=new URLSearchParams({client_id:config.GOOGLE_CLIENT_ID,redirect_uri:config.APP_ORIGIN+'/auth/callback',response_type:'code',scope:drive?'openid email https://www.googleapis.com/auth/drive.file':'openid email profile',state,code_challenge:b64(createHash('sha256').update(verifier).digest()),code_challenge_method:'S256',prompt:'select_account'});
    if(drive){auth.searchParams.set('access_type','offline');auth.searchParams.set('prompt','consent select_account')}
    return redirect(config,auth.href,[cookie(config,'hub_oauth',seal(config,{kind:'oauth',driveOwner:drive?owner.sub:null,state,verifier,returnTo:returnPath(url.searchParams.get('return_to'))},600),600)]);
  }
  if(path==='/signout-with-google'||path==='/signout-with-chatgpt')return redirect(config,returnPath(url.searchParams.get('return_to')),[cookie(config,'hub_session','',0),cookie(config,'hub_oauth','',0)]);
  if(path!=='/auth/callback')return null;
  const oauth=unseal(config,cookies(req).hub_oauth),code=url.searchParams.get('code');
  if(oauth?.kind!=='oauth'||oauth.state!==url.searchParams.get('state')||!code)return new Response('Sign-in expired or canceled. Return to the home page and try again.',{status:400});
  const token=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({code,client_id:config.GOOGLE_CLIENT_ID,client_secret:config.GOOGLE_CLIENT_SECRET,redirect_uri:config.APP_ORIGIN+'/auth/callback',grant_type:'authorization_code',code_verifier:oauth.verifier})});
  const tok=await token.json();if(!token.ok||!tok.access_token)return new Response('Google sign-in failed.',{status:403});
  const me=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+tok.access_token}});const user=await me.json();
  if(!me.ok||user.email_verified!==true||!user.email||!user.sub)return new Response('A verified email is required.',{status:403});
  if(oauth.driveOwner){
    if(!allowed||owner.sub!==oauth.driveOwner)return new Response('Admin sign-in required.',{status:403});
    const {firebaseEnv}=await import('./firestore.js');
    const {connectDrive}=await import('./drive.js');
    try{
      const issue=await connectDrive(config,firebaseEnv(config).storageDb,tok,user);
      if(issue)return new Response(issue,{status:400});
    }catch(e){return new Response('Drive connection failed. Check that Google Drive API is enabled and try again from Settings.',{status:503})}
    return redirect(config,'/',[cookie(config,'hub_oauth','',0)]);
  }
  return redirect(config,oauth.returnTo,[cookie(config,'hub_session',seal(config,{kind:'session',email:user.email.toLowerCase(),sub:user.sub},43200),43200),cookie(config,'hub_oauth','',0)]);
}
export function authenticatedHeaders(config,req){
  const headers=new Headers(req.headers);headers.delete('oai-authenticated-user-id');headers.delete('oai-authenticated-user-email');
  const s=session(config,req);if(s){headers.set('oai-authenticated-user-id',s.sub);headers.set('oai-authenticated-user-email',s.email);}return headers;
}
