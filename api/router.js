import {driveBucket} from '../portable/drive.js';
import {b2Bucket,full} from '../portable/b2.js';
import {firebaseEnv} from '../portable/firestore.js';
import worker from '../dist/server/index.js';
import {createEnv} from '../portable/storage.js';
import {authRoute,authenticatedHeaders,session} from '../portable/auth.js';
import {uploadRoute,restoreMultipart,directRoute,submitDirect} from '../portable/uploads.js';
const required=['APP_ORIGIN','AUTH_SECRET','GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','DESIGN_HUB_OWNER_EMAIL'];
const storageKeys=['R2_BUCKET','R2_ACCESS_KEY_ID','R2_SECRET_ACCESS_KEY'];
const linksOnlyCSS=`
  [data-chat-voice], .chat-attach-label, .chat-hint, .assignment-attachments,
  label:has(input[type=file]), label:has(input[type=file]) + small.note {display:none!important}
  .chat-compose-actions::before {content:"Text and links only";font-size:13px;align-self:center}
`;
function storageUnavailable(){
  return Response.json({error:'File storage is disabled. Share a link instead.'},{status:503});
}
export function makeHandler(config=process.env,envFactory=createEnv){
  const firebase=Boolean(config.FIREBASE_SERVICE_ACCOUNT_B64);
  const b2=firebase && Boolean(config.B2_BUCKET_ID && config.B2_KEY_ID && config.B2_APPLICATION_KEY);
  const legacyStorage=b2||!firebase && storageKeys.every(key=>Boolean(config[key]?.trim()));
  return async function handler(incoming){
    try{
      if((!firebase && (!config.CF_D1_API_TOKEN||!config.CF_D1_DATABASE_ID||!config.CF_ACCOUNT_ID))||required.some(k=>!config[k])||config.AUTH_SECRET.length<32)return Response.json({error:'Workspace hosting configuration is incomplete. See README.md.'},{status:503});
      const input=new URL(incoming.url),requested=input.pathname==='/api/router'?input.searchParams.get('__route'):input.pathname;
      const route=requested||'/';if(!route.startsWith('/')||route.startsWith('//')||route.includes('\\'))return new Response('Invalid route',{status:400});
      input.searchParams.delete('__route');
      const url=new URL(config.APP_ORIGIN);url.pathname=route;url.search=input.search;
      const headers=authenticatedHeaders(config,incoming);
      const req=new Request(url,{method:incoming.method,headers,...(incoming.body?{body:incoming.body,duplex:'half'}:{})});
      let authConfig=config;
      if(firebase&&session(config,req)&&['/connect-drive','/auth/callback'].includes(url.pathname)){
        const row=await firebaseEnv(config).DB.prepare('SELECT revision, data FROM workspace_state WHERE id = 1').first();
        const heads=row&&JSON.parse(row.data).teamHeads;
        if(Array.isArray(heads))authConfig={...config,DESIGN_HUB_ADDITIONAL_ADMIN_EMAILS:heads.join(',')};
      }
      const auth=await authRoute(authConfig,req);if(auth)return auth;
      const identity=session(config,req);
      if(!identity && url.pathname==='/api/state')return Response.json({error:'Sign in to access Multimedia Hub.'},{status:401});
      const services=firebase?firebaseEnv(config):envFactory(config);
      // The regular state check skips Google Drive, which only Settings needs.
      const light=url.pathname==='/api/state'&&url.searchParams.get('light')==='1';
      const drive=firebase&&!b2&&identity&&!light&&(/^\/api\//.test(url.pathname)||url.pathname.endsWith('/style.css'))?await driveBucket(config,services.storageDb):null;
      const storageEnabled=legacyStorage||!!drive;
      if(firebase&&!b2&&identity&&url.pathname==='/api/state'){
        const response=await worker.fetch(req,services);
        if(!response.ok)return response;
        const state=await response.json();
        if(state.role==='admin'&&!light){
          state.drive=drive?{email:drive.email,...await drive.usage().catch(()=>({error:true}))}:{};
        }
        return Response.json(state,{headers:{'Cache-Control':'no-store'}});
      }
      // Cleanup of old attachment metadata must never contact an unconfigured bucket.
      const env=storageEnabled ? services : {...services,BUCKET:{delete:async()=>{}}};
      if(b2||drive){
        env.BUCKET=drive||b2Bucket(config,services.storageDb);
        if(url.pathname==='/api/state'){
          const response=await worker.fetch(req,env);
          if(!response.ok)return response;
          const state=await response.json();
          if(state.role==='admin'&&!light)state.storageUsed=await env.BUCKET.usage().catch(()=>null);
          return Response.json(state,{headers:{'Cache-Control':'no-store'}});
        }
      }
      if(!storageEnabled){
        const path=url.pathname;
        if(['/api/portable/chunk','/api/portable/direct','/api/file','/api/chat/file'].includes(path) ||
           ['chunked','direct'].includes(req.headers.get('x-hub-upload')))return storageUnavailable();
        if(req.method==='POST' && ['/api/action','/api/chat'].includes(path) &&
           /^multipart\/form-data/i.test(req.headers.get('content-type')||'')){
          if(!identity)return Response.json({error:'Sign in first.'},{status:401});
          let form;
          try{form=await req.formData()}catch{return Response.json({error:'Invalid form.'},{status:400})}
          for(const entry of form.values())if(typeof entry!=='string' && entry.size)return storageUnavailable();
          const formHeaders=new Headers(headers);
          formHeaders.delete('content-type');
          formHeaders.delete('content-length');
          return await worker.fetch(new Request(url,{method:'POST',headers:formHeaders,body:form}),env);
        }
        if(path==='/style.css'||path==='/employee/style.css'){
          const css=await worker.fetch(req,env);
          const plain=new Headers(css.headers);plain.set('Cache-Control','no-store');
          return new Response(await css.text()+linksOnlyCSS,{headers:plain,status:css.status});
        }
      }
      if(url.pathname==='/api/portable/chunk')return await uploadRoute(req,env,identity,worker);
      if(url.pathname==='/api/portable/direct')return await directRoute(req,env,identity,worker);
      if(req.method==='POST'&&url.pathname==='/api/action'&&req.headers.get('x-hub-upload')==='direct')return await submitDirect(req,env,identity,worker);
      if(req.method==='POST'&&['/api/action','/api/chat'].includes(url.pathname)&&req.headers.get('x-hub-upload')==='chunked')return await restoreMultipart(req,env,identity,worker);
      return await worker.fetch(req,env);
    }catch(error){if(error.storageFull)return Response.json({error:full},{status:507});console.error('Portable hosting request failed:',error.name);return Response.json({error:'Workspace temporarily unavailable. Please retry.'},{status:500});}
  };
}
export default {fetch:makeHandler()};
