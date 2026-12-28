import assert from 'node:assert/strict';
import {driveBucket,connectDrive} from '../portable/drive.js';
const records=new Map();
function doc(k){return {collection:()=>({doc}),get:async()=>({exists:records.has(k),get:n=>records.get(k)[n],data:()=>records.get(k)}),create:async v=>records.set(k,v),delete:async()=>records.delete(k)}}
const config={AUTH_SECRET:'a'.repeat(42)},db={doc};
let usage=11e9;
global.fetch=async(url,opts)=>{
 if(url.includes('/token'))return Response.json({access_token:'test'});
 if(url.includes('/about'))return Response.json({storageQuota:{usage,limit:15e9}});
 if(url.includes('alt=media')){assert.equal(opts.headers.Range,'bytes=1-2');return new Response('bc',{status:206})}
 if(opts.method==='DELETE')return new Response(null,{status:204});
 if(url.includes('uploadType'))assert.ok(opts.body.includes('"parents":["folder"]'));
 return Response.json({id:url.includes('uploadType')?'file':'folder'});
};
assert.equal(await driveBucket(config,db),null);
await connectDrive(config,db,{refresh_token:'test-secret',scope:'https://www.googleapis.com/auth/drive.file'},{sub:'user',email:'test@example.org'});
assert(!JSON.stringify([...records]).includes('test-secret'));
const bucket=await driveBucket(config,db);
await bucket.put('work','abc');
assert.equal(await (await bucket.get('work',{range:{offset:1,length:2}})).text(),'bc');
usage=15e9;
await assert.rejects(bucket.put('more','abc'),{storageFull:true});
await bucket.delete('work');
assert.equal(await bucket.get('work'),null);
console.log('PASS: Simulated Drive folder, upload above 10 GB, range, full account and deletion');
