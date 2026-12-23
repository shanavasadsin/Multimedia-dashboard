import assert from 'node:assert/strict';
import {createD1,createR2,signedR2Url} from '../portable/storage.js';
import {seal,unseal,session,authenticatedHeaders} from '../portable/auth.js';
import {makeHandler} from '../api/router.js';
const config={APP_ORIGIN:'https://example.com',AUTH_SECRET:'a'.repeat(64),GOOGLE_CLIENT_ID:'id',GOOGLE_CLIENT_SECRET:'secret',DESIGN_HUB_OWNER_EMAIL:'owner@example.com',CF_ACCOUNT_ID:'account',CF_D1_DATABASE_ID:'db',CF_D1_API_TOKEN:'token',R2_BUCKET:'bucket',R2_ACCESS_KEY_ID:'key',R2_SECRET_ACCESS_KEY:'secret'};
const db=createD1(config,async(url,init)=>{assert.match(url,/d1\/database\/db\/query$/);assert.deepEqual(JSON.parse(init.body),{sql:'SELECT ?',params:[42]});return Response.json({success:true,result:[{success:true,results:[{value:42}],meta:{changes:1,last_row_id:8}}]});});
assert.deepEqual(await db.prepare('SELECT ?').bind(42).first(),{value:42});
assert.equal((await db.prepare('SELECT ?').bind(42).run()).meta.last_row_id,8);
let url=new URL(signedR2Url(config,'GET','submission/hello world.jpg',new Date('2026-12-23T00:00:00Z')));
assert.equal(url.pathname,'/bucket/submission/hello%20world.jpg');assert.equal(url.searchParams.get('X-Amz-Date'),'20261223T000000Z');assert.match(url.searchParams.get('X-Amz-Signature'),/^[0-9a-f]{64}$/);
const objects=new Map();
const bucket=createR2(config,async(url,init)=>{
 const k=new URL(url).pathname;
 if(init.method==='PUT'){objects.set(k,init.body);return new Response(null,{status:200});}
 if(init.method==='DELETE'){objects.delete(k);return new Response(null,{status:204});}
 return objects.has(k)?new Response(objects.get(k)):new Response(null,{status:404});
});
await bucket.put('test',new Uint8Array([1,2,3]));assert.deepEqual([...new Uint8Array(await new Response((await bucket.get('test')).body).arrayBuffer())],[1,2,3]);await bucket.delete('test');assert.equal(await bucket.get('test'),null);
const cookie=seal(config,{kind:'session',email:'owner@example.com',sub:'test-id'},60);
assert.equal(unseal(config,cookie).email,'owner@example.com');assert.equal(unseal(config,cookie+'x'),null);
assert.equal(unseal(config,seal(config,{kind:'session'},-1)),null);
const forged=new Request(config.APP_ORIGIN,{headers:{'oai-authenticated-user-id':'fake','oai-authenticated-user-email':'owner@example.com'}});
assert.equal(session(config,forged),null);assert.equal(authenticatedHeaders(config,forged).get('oai-authenticated-user-email'),null);
let row=null;
const env={...config,BUCKET:bucket,DB:{prepare(sql){
 const stmt=(params=[])=>({bind:(...p)=>stmt(p),first:async()=>row,run:async()=>{if(sql.startsWith('INSERT'))row={revision:0,data:params[0]};if(sql.startsWith('UPDATE'))row={revision:row.revision+1,data:params[0]};return {meta:{changes:1}}}});return stmt();
}}};
const handler=makeHandler(config,()=>env);
const signedHeaders={cookie:'hub_session='+cookie,origin:config.APP_ORIGIN};
let r=await handler(new Request(config.APP_ORIGIN+'/api/router?__route=/api/state',{headers:forged.headers}));assert.equal(r.status,401);
r=await handler(new Request(config.APP_ORIGIN+'/api/router?__route=/api/state',{headers:signedHeaders}));assert.equal(r.status,200);const state=await r.json();assert.equal(state.role,'admin');
r=await handler(new Request(config.APP_ORIGIN+'/api/router?__route=/',{headers:signedHeaders}));assert.match(await r.text(),/Multimedia Hub/);
r=await handler(new Request(config.APP_ORIGIN+'/signin-with-google?return_to=/employee/'));assert.equal(r.status,302);assert.equal(new URL(r.headers.get('location')).hostname,'accounts.google.com');assert.ok(r.headers.get('set-cookie').includes('HttpOnly'));
const id=Date.now()+'-'+crypto.randomUUID(),size=3*1024*1024,data=new Uint8Array(size).fill(42);
for(let part=0;part<2;part++){
 r=await handler(new Request(config.APP_ORIGIN+'/api/portable/chunk?id='+id+'&part='+part,{method:'POST',headers:signedHeaders,body:data.slice(part*2*1024*1024,(part+1)*2*1024*1024)}));assert.equal(r.status,200);
}
r=await handler(new Request(config.APP_ORIGIN+'/api/action',{method:'POST',headers:{...signedHeaders,'content-type':'application/json','x-hub-upload':'chunked'},body:JSON.stringify({entries:[{field:'action',value:JSON.stringify({kind:'submit',revision:state.revision,data:{id:1,notes:'Portable upload'}})},{field:'file',id,size,name:'test.jpg',type:'image/jpeg'}]})}));
assert.equal(r.status,200,await r.clone().text());let updated=await r.json();assert.equal(updated.db.tasks.find(x=>x.id===1).status,'Completed');assert.ok([...objects.keys()].every(k=>!k.includes('portable-stage')));
assert.equal([...objects.values()][0].byteLength,size);
console.log('PASS: D1/R2 adapters, signed sessions, spoofed-header rejection, routing, OAuth start, 3 MB split upload and staging cleanup (mock storage).');
const d1Only={...config,R2_BUCKET:'',R2_SECRET_ACCESS_KEY:'',R2_ACCESS_KEY_ID:''};
const linksHandler=makeHandler(d1Only,()=>({...env,BUCKET:undefined}));
const call=(path,opts={})=>linksHandler(new Request(config.APP_ORIGIN+path,{headers:signedHeaders,...opts}));
assert.equal((await call('/')).status,200);
assert.equal((await call('/signin-with-google')).status,302);
assert.equal((await call('/api/state')).status,200);
assert.match(await (await call('/employee/style.css')).text(),/Text and links only/);
for(const path of ['/api/portable/chunk','/api/file','/api/chat/file'])assert.equal((await call(path)).status,503);
const form=new FormData();
form.set('action',JSON.stringify({kind:'submit',revision:updated.revision,data:{id:2,link:'https://example.com/work\nhttps://example.com/work-2'}}));
form.set('file',new Blob(['test']),'test.txt');
for(const path of ['/api/action','/api/chat'])assert.equal((await call(path,{method:'POST',body:form})).status,503);
form.delete('file');
const linked=await call('/api/action',{method:'POST',body:form});
assert.equal(linked.status,200,await linked.clone().text().then(t=>t.slice(0,90)));
const saved=await linked.json();
assert.deepEqual(saved.db.tasks.find(t=>t.id===2).submission.links,['https://example.com/work','https://example.com/work-2']);
for(const link of ['javascript:alert(1)','https://user:pass@example.com','https://example.com/ok\nhttp://example.com/insecure']){
 const res=await call('/api/action',{method:'POST',body:JSON.stringify({kind:'editSubmission',revision:saved.revision,data:{id:2,title:'Work',link}})});
 assert.equal(res.status,400);
}
console.log('PASS: D1-only dashboard, login redirect, link submission and file restrictions.');
