import worker from '../dist/server/index.js';
import {createEnv} from '../portable/storage.js';
import {authRoute,authenticatedHeaders,session} from '../portable/auth.js';
import {uploadRoute,restoreMultipart} from '../portable/uploads.js';
const required=['APP_ORIGIN','AUTH_SECRET','GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','DESIGN_HUB_OWNER_EMAIL','CF_ACCOUNT_ID','CF_D1_DATABASE_ID','CF_D1_API_TOKEN','R2_BUCKET','R2_ACCESS_KEY_ID','R2_SECRET_ACCESS_KEY'];
export function makeHandler(config=process.env,envFactory=createEnv){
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
      const env=envFactory(config),identity=session(config,req);
      if(url.pathname==='/api/portable/chunk')return await uploadRoute(req,env,identity,worker);
      if(req.method==='POST'&&['/api/action','/api/chat'].includes(url.pathname)&&req.headers.get('x-hub-upload')==='chunked')return await restoreMultipart(req,env,identity,worker);
      return await worker.fetch(req,env);
    }catch(error){console.error('Portable hosting request failed:',error.name);return Response.json({error:'Workspace temporarily unavailable. Please retry.'},{status:500});}
  };
}
export default {fetch:makeHandler()};
