import worker from '../dist/server/index.js';
import {createEnv} from '../portable/storage.js';
import {authRoute,authenticatedHeaders,session} from '../portable/auth.js';
import {uploadRoute,restoreMultipart} from '../portable/uploads.js';
const required=['APP_ORIGIN','AUTH_SECRET','GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','DESIGN_HUB_OWNER_EMAIL','CF_ACCOUNT_ID','CF_D1_DATABASE_ID','CF_D1_API_TOKEN'];
const storageKeys=['R2_BUCKET','R2_ACCESS_KEY_ID','R2_SECRET_ACCESS_KEY'];
const linksOnlyCSS=`
  [data-chat-voice], .chat-attach-label, .chat-hint, .assignment-attachments,
  label:has(input[type=file]), label:has(input[type=file]) + small.note {display:none!important}
  form label:has(input[name=link]) {font-size:0}
  form label:has(input[name=link])::before {content:"Work link · Use a shared URL instead of uploading a file";font-size:14px}
  form label:has(input[name=link]) input {font-size:16px}
  .chat-compose-actions::before {content:"Text and links only";font-size:13px;align-self:center}
`;
function storageUnavailable(){
  return Response.json({error:'File storage is disabled. Share a link instead.'},{status:503});
}
export function makeHandler(config=process.env,envFactory=createEnv){
  const storageEnabled=storageKeys.every(key=>Boolean(config[key]?.trim()));
  return async function handler(incoming){
    try{
      if(required.some(k=>!config[k])||config.AUTH_SECRET.length<32)return Response.json({error:'Workspace hosting configuration is incomplete. See README.md.'},{status:503});
      const input=new URL(incoming.url),requested=input.pathname==='/api/router'?input.searchParams.get('__route'):input.pathname;
      const route=requested||'/';if(!route.startsWith('/')||route.startsWith('//')||route.includes('\\'))return new Response('Invalid route',{status:400});
      input.searchParams.delete('__route');
      const url=new URL(config.APP_ORIGIN);url.pathname=route;url.search=input.search;
      const headers=authenticatedHeaders(config,incoming);
      const req=new Request(url,{method:incoming.method,headers,...(incoming.body?{body:incoming.body,duplex:'half'}:{})});
      const auth=await authRoute(config,req);if(auth)return auth;
      const services=envFactory(config),identity=session(config,req);
      // Cleanup of old attachment metadata must never contact an unconfigured bucket.
      const env=storageEnabled ? services : {...services,BUCKET:{delete:async()=>{}}};
      if(!storageEnabled){
        const path=url.pathname;
        if(['/api/portable/chunk','/api/file','/api/chat/file'].includes(path) ||
           req.headers.get('x-hub-upload')==='chunked')return storageUnavailable();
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
          return new Response(await css.text()+linksOnlyCSS,{headers:css.headers,status:css.status});
        }
      }
      if(url.pathname==='/api/portable/chunk')return await uploadRoute(req,env,identity,worker);
      if(req.method==='POST'&&['/api/action','/api/chat'].includes(url.pathname)&&req.headers.get('x-hub-upload')==='chunked')return await restoreMultipart(req,env,identity,worker);
      return await worker.fetch(req,env);
    }catch(error){console.error('Portable hosting request failed:',error.name);return Response.json({error:'Workspace temporarily unavailable. Please retry.'},{status:500});}
  };
}
export default {fetch:makeHandler()};
