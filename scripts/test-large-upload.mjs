import assert from 'node:assert/strict';
import worker from '../dist/server/index.js';
import {connectDrive,driveBucket,DIRECT_MAX} from '../portable/drive.js';
import {directRoute,submitDirect} from '../portable/uploads.js';
import {mockFirestore,mockDrive} from './drive-mock.mjs';
const sessionBase='https://upload.example/session/',origin='https://hub.example.com',owner='owner@example.com';
const google=mockDrive(sessionBase),db=mockFirestore(),config={AUTH_SECRET:'a'.repeat(64),GOOGLE_CLIENT_ID:'id',GOOGLE_CLIENT_SECRET:'secret'};
globalThis.fetch=async(url,options)=>await google.fetch(url,options)??assert.fail('unexpected request '+url);
assert.equal(await connectDrive(config,db,{refresh_token:'r',access_token:'t',scope:'https://www.googleapis.com/auth/drive.file'},{sub:'owner',email:owner}),undefined);
const BUCKET=await driveBucket(config,db);
let row=null,lose=false;
const env={DESIGN_HUB_OWNER_EMAIL:owner,BUCKET,DB:{prepare:sql=>({first:async()=>row,bind:(...a)=>({run:async()=>{
 if(sql.startsWith('INSERT'))row??={revision:0,data:a[0]};
 else if(lose||row.revision!==a[1])return {meta:{changes:0}};else row={revision:row.revision+1,data:a[0]};
 return {meta:{changes:1}}}})})}};
const headers=(email=owner)=>({origin,'content-type':'application/json','oai-authenticated-user-id':email,'oai-authenticated-user-email':email});
const identity=(sub='u1')=>({sub});
const post=(path,body,h=headers())=>new Request(origin+path,{method:'POST',headers:h,body:JSON.stringify(body)});
const direct=(body,who=identity(),h)=>directRoute(post('/api/portable/direct',body,h),env,who,worker);
const submit=(kind,data,uploads,who=identity(),h)=>submitDirect(post('/api/action',{action:{kind,data,revision:row.revision},uploads},h),env,who,worker);
const state=async()=>(await worker.fetch(new Request(origin+'/api/state',{headers:headers()}),env)).json();
const MB=1024*1024,size=24*MB,data=Buffer.alloc(size,7);data[size-1]=9;
const push=(url,from,to)=>google.put(url.split('/').pop(),'bytes '+from+'-'+(to-1)+'/'+size,data.subarray(from,to));
await state();
// Who may start an upload, and how large.
assert.equal((await direct({name:'a',size},null)).status,401);
assert.equal((await direct({name:'a',size},identity(),{...headers(),origin:'https://evil.example'})).status,403);
assert.equal((await direct({name:'a',size},identity('x'),headers('stranger@example.com'))).status,403);
for(const bad of [0,-1,1.5,'5',DIRECT_MAX+1])assert.equal((await direct({name:'a',size:bad})).status,413);
const began=await (await direct({name:'poster.psd',size})).json();
assert.deepEqual(Object.keys(began).sort(),['uploadId','url']);assert.deepEqual(google.stats.origins,[origin]);
// Interrupted upload resumes from what Drive has.
assert.equal((await (await direct({uploadId:began.uploadId})).json()).offset,0);
assert.equal(push(began.url,0,16*MB).status,308);
assert.equal((await (await direct({uploadId:began.uploadId})).json()).offset,16*MB);
assert.equal((await direct({uploadId:began.uploadId},identity('u2'))).status,400);
const upload=[{uploadId:began.uploadId,type:'image/vnd.adobe.photoshop'}];
assert.equal((await submit('submit',{id:1},upload)).status,400,'incomplete uploads are refused');
assert.equal(push(began.url,16*MB,size).status,200);
assert.equal((await submit('submit',{id:1},upload,identity('u2'))).status,400,'only the uploader can use an upload');
assert.equal((await submit('delete',{id:1},upload)).status,400);
// Losing a save race keeps the file, so the browser only repeats the save.
lose=true;assert.equal((await submit('submit',{id:1},upload)).status,409);lose=false;
assert.equal(google.files.size,1);
let saved=await submit('submit',{id:1,notes:'big'},upload);assert.equal(saved.status,200,await saved.clone().text());
let task=(await saved.json()).db.tasks.find(t=>t.id===1),file=task.submission.files[0];
assert.equal(task.status,'Completed');assert.equal(file.size,size);assert.equal(file.name,'poster.psd');assert(!('direct' in file));
assert.equal((await submit('submit',{id:2},upload)).status,400,'an upload is used once');
// A client cannot claim stored files through ordinary JSON.
assert.equal((await worker.fetch(post('/api/action',{kind:'submit',revision:row.revision,data:{id:2,notes:''},DIRECT_FILES:[{direct:'x',size:5}]}),env)).status,400);
// Downloads arrive in parts of at most 8 MB.
const url='/api/file?id=1&kind=submission&subId='+encodeURIComponent(file.fileId),got=[];
for(let offset=0;offset<size;){const r=await worker.fetch(new Request(origin+url,{headers:{...headers(),range:'bytes='+offset+'-'}}),env);assert.equal(r.status,206);const b=Buffer.from(await r.arrayBuffer());assert(b.length<=8*MB);assert.equal(r.headers.get('content-range'),'bytes '+offset+'-'+(offset+b.length-1)+'/'+size);got.push(b);offset+=b.length}
assert(Buffer.concat(got).equals(data));
// A large existing file does not block adding a small one, and deleting removes it from Drive.
const form=new FormData();form.append('action',JSON.stringify({kind:'editSubmission',revision:row.revision,data:{id:1,title:'W'}}));form.append('file',new File(['small'],'s.png',{type:'image/png'}));
const {'content-type':_,...plain}=headers();
let edited=await worker.fetch(new Request(origin+'/api/action',{method:'POST',headers:plain,body:form}),env);assert.equal(edited.status,200,await edited.clone().text());assert.equal(google.files.size,2);
assert.equal((await worker.fetch(post('/api/action',{kind:'deleteSubmission',revision:row.revision,data:{id:1}}),env)).status,200);assert.equal(google.files.size,0);
// Reference files on an assignment use the same route, up to 100 MB each.
const ref=await (await direct({name:'brief.psd',size})).json();push(ref.url,0,size);
const assign={id:3,title:'With reference',emp:JSON.parse(row.data).tasks.find(t=>t.id===3).emp};
let assigned=await submit('assign',assign,[{uploadId:ref.uploadId,type:''}]);assert.equal(assigned.status,200,await assigned.clone().text());
const reference=(await assigned.json()).db.tasks.find(t=>t.id===3).references[0];assert.equal(reference.name,'brief.psd');
assert.equal((await worker.fetch(new Request(origin+'/api/file?id=3&kind=reference&refId='+encodeURIComponent(reference.fileId),{headers:{...headers(),range:'bytes=0-'}}),env)).status,206);
const over={...env,DIRECT_FILES:[{direct:'x',name:'o',type:'',size:101*MB}]};
assert.equal((await worker.fetch(post('/api/action',{kind:'assign',revision:row.revision,data:assign}),over)).status,400);
assert.equal((await submit('assign',{...assign,removeReferences:[reference.fileId]},[{uploadId:ref.uploadId}])).status,400);
assert.equal((await worker.fetch(post('/api/action',{kind:'assign',revision:row.revision,data:{...assign,removeReferences:[reference.fileId]}}),env)).status,200);assert.equal(google.files.size,0);
// Uploads never submitted are cleared after a day; submitted ones are never touched.
const left=await (await direct({name:'left.psd',size})).json();push(left.url,0,size);
const kept=await (await direct({name:'kept.psd',size})).json();push(kept.url,0,size);
await BUCKET.adopt('submission/kept',kept.uploadId);
for(const id of [left.uploadId,kept.uploadId])await db.doc('workspaces/main/private/googleDrive/uploads/'+id).update({created:Date.now()-2*86400000});
await direct({name:'next.psd',size});
assert.equal(google.files.size,1);assert(await BUCKET.get('submission/kept'));
console.log('PASS: Large files upload straight to Drive, resume, save once, download in parts and clean up.');
