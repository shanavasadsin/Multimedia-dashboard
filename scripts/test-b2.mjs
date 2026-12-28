import assert from 'node:assert/strict';
import {b2Bucket,limit} from '../portable/b2.js';
let count={used:limit-3},rows=new Map(),queue=Promise.resolve();
const meter={get:async()=>({get:k=>count[k]}),collection:()=>({doc:id=>({
 id,get:async()=>({data:()=>rows.get(id)}),update:async v=>Object.assign(rows.get(id),v)
})})};
const db={doc:()=>meter,runTransaction(fn){
 const p=queue.then(()=>fn({get:r=>r.get(),set:(r,v)=>count=v,update:(r,v)=>count=v,
 create:(r,v)=>rows.set(r.id,v),delete:r=>rows.delete(r.id)}));
 queue=p.catch(()=>{});return p;
}};
global.fetch=async(url,options)=>{
 if(url.endsWith('authorize_account'))return Response.json({apiInfo:{storageApi:{apiUrl:'https://mock'}}});
 if(url.endsWith('get_upload_url'))return Response.json({uploadUrl:'https://mock/put'});
 if(url.endsWith('delete_file_version')){
  assert.equal(JSON.parse(options.body).fileId,'version');
  return Response.json({});
 }
 assert.equal(url,'https://mock/put');
 return Response.json({fileId:'version'});
};
const bucket=b2Bucket({B2_KEY_ID:'mock'},db);
const [ok,blocked]=await Promise.allSettled([bucket.put('a','abc'),bucket.put('b','d')]);
assert.equal(ok.status,'fulfilled');
assert.equal(blocked.reason.storageFull,true);
assert.equal(await bucket.usage(),limit);
await bucket.delete('a');
assert.equal(await bucket.usage(),limit-3);
await bucket.put('c','abc');
assert.equal(await bucket.usage(),limit);
console.log('PASS: Simulated concurrent uploads, 10 GB cutoff, version deletion and reuse.');
