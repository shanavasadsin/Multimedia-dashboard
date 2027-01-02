import assert from 'node:assert/strict';
import {driveBucket,connectDrive} from '../portable/drive.js';
const records=new Map();
function doc(k){return {collection:()=>({doc}),get:async()=>({exists:records.has(k),get:n=>records.get(k)[n],data:()=>records.get(k)}),create:async v=>records.set(k,v),update:async v=>records.set(k,{...records.get(k),...v}),delete:async()=>records.delete(k)}}
const config={AUTH_SECRET:'a'.repeat(42)},db={doc};
let usage=11e9,picture=null,downloads=0;
global.fetch=async(url,opts)=>{
 if(url.includes('/token'))return Response.json({access_token:'test'});
 if(url.includes('/about'))return Response.json({storageQuota:{usage,limit:15e9}});
 if(url.includes('alt=media')&&picture){downloads++;return new Response(picture)}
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

{
 // Lists get a small copy of a picture, made once and then read from the record.
 usage=11e9;const {default:sharp}=await import('sharp');
 picture=await sharp({create:{width:2400,height:3000,channels:3,background:'#204080'}}).png().toBuffer();
 await bucket.put('poster',picture);const small=await bucket.thumb('poster'),info=await sharp(small).metadata();
 assert.deepEqual([info.format,info.width,info.height],['webp',640,800]);assert.deepEqual(await bucket.thumb('poster'),small);assert.equal(downloads,1);assert.equal(await bucket.thumb('missing'),null);
 picture=Buffer.from('not a picture');await bucket.put('broken',picture);await assert.rejects(bucket.thumb('broken'));
 console.log('PASS: Small picture copies are made once.');
}
