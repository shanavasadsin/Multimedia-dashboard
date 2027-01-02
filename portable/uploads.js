import {createHash} from 'node:crypto';
const PART=2*1024*1024, MAX=20*1024*1024;
const prefix=identity=>'portable-stage/'+createHash('sha256').update(identity.sub).digest('hex')+'/';
const fail=(message,status=400)=>Response.json({error:message},{status});
const validId=id=>typeof id==='string'&&/^\d{13}-[0-9a-f-]{36}$/.test(id)&&Math.abs(Date.now()-Number(id.slice(0,13)))<60*60*1000;
const key=(identity,id,n)=>prefix(identity)+id+'/'+n;
export async function uploadRoute(req,env,identity,worker){
  if(req.method!=='POST')return fail('Method not allowed.',405);
  if(!identity)return fail('Sign in first.',401);
  if(req.headers.get('origin')!==new URL(req.url).origin)return fail('Invalid request origin.',403);
  const check=await worker.fetch(new Request(new URL('/api/state',req.url),{headers:req.headers}),env);
  if(!check.ok)return check;
  await check.body?.cancel();
  const url=new URL(req.url),id=url.searchParams.get('id'),n=Number(url.searchParams.get('part'));
  if(!validId(id)||!url.searchParams.has('part')||!Number.isInteger(n)||n<0||n>=10)return fail('Invalid upload part.');
  const bytes=await req.arrayBuffer();
  if(bytes.byteLength<1||bytes.byteLength>PART)return fail('Invalid upload part size.',413);
  await env.BUCKET.put(key(identity,id,n),bytes);
  return Response.json({ok:true});
}
export async function restoreMultipart(req,env,identity,worker){
  if(!identity)return fail('Sign in first.',401);
  if(req.headers.get('origin')!==new URL(req.url).origin)return fail('Invalid request origin.',403);
  const check=await worker.fetch(new Request(new URL('/api/state',req.url),{headers:req.headers}),env);
  if(!check.ok)return check;
  await check.body?.cancel();
  const payload=await req.json();
  if(!Array.isArray(payload.entries)||payload.entries.length>64)return fail('Invalid upload.');
  let total=0;const keys=new Set(),ids=new Set(),form=new FormData();
  for(const item of payload.entries){
    if(typeof item?.field!=='string'||item.field.length>100)return fail('Invalid upload field.');
    if(typeof item.value==='string'){if(item.value.length>1000000)return fail('Text field too large.');continue;}
    if(!validId(item.id)||ids.has(item.id)||!Number.isInteger(item.size)||item.size<1||item.size>MAX||typeof item.name!=='string'||typeof item.type!=='string')return fail('Invalid file.');
    ids.add(item.id);total+=item.size;
    if(total>MAX)return fail('Choose files totaling up to 20 MB.',413);
    for(let i=0;i<Math.ceil(item.size/PART);i++)keys.add(key(identity,item.id,i));
  }
  try{
    for(const item of payload.entries){
      if(typeof item.value==='string'){form.append(item.field,item.value);continue;}
      const buffers=[];
      for(let i=0;i<Math.ceil(item.size/PART);i++){
        const blob=await env.BUCKET.get(key(identity,item.id,i));
        if(!blob)return fail('Upload expired. Please select the files again.');
        const bytes=await new Response(blob.body).arrayBuffer();
        if(bytes.byteLength!==Math.min(PART,item.size-i*PART))return fail('Upload incomplete. Please retry.');
        buffers.push(bytes);
      }
      form.append(item.field,new File(buffers,item.name.slice(0,200),{type:item.type.slice(0,100)}));
    }
    const headers=new Headers(req.headers);for(const h of ['content-type','content-length','x-hub-upload'])headers.delete(h);
    if(env.storageDb){
      await Promise.all([...keys].map(k=>env.BUCKET.delete(k)));
      keys.clear();
    }
    return await worker.fetch(new Request(req.url,{method:'POST',headers,body:form}),env);
  }finally{await Promise.allSettled([...keys].map(k=>env.BUCKET.delete(k)));}
}

async function member(req,env,identity,worker){
  if(!identity)return fail('Sign in first.',401);
  if(req.headers.get('origin')!==new URL(req.url).origin)return fail('Invalid request origin.',403);
  const check=await worker.fetch(new Request(new URL('/api/state',req.url),{headers:req.headers}),env);
  if(!check.ok)return check;
  await check.body?.cancel();
}
// Files above 20 MB: start or resume a browser-to-Drive upload.
export async function directRoute(req,env,identity,worker){
  if(req.method!=='POST')return fail('Method not allowed.',405);
  const refused=await member(req,env,identity,worker);if(refused)return refused;
  if(!env.BUCKET.begin)return fail('Files above 20 MB need connected Google Drive storage. Share a work link instead.',501);
  const body=await req.json().catch(()=>({}));
  try{
    return Response.json(body.uploadId?await env.BUCKET.progress(body.uploadId,identity.sub):await env.BUCKET.begin({name:body.name,size:body.size,sub:identity.sub,origin:new URL(req.url).origin}),{headers:{'Cache-Control':'no-store'}});
  }catch(e){if(e.userMessage)return fail(e.userMessage,e.status);throw e}
}
export async function submitDirect(req,env,identity,worker){
  const refused=await member(req,env,identity,worker);if(refused)return refused;
  if(!env.BUCKET.claim)return fail('Invalid upload.');
  const body=await req.json().catch(()=>({}));
  if(!['submit','editSubmission','studentOut','assign'].includes(body.action?.kind))return fail('Invalid upload.');
  let files;
  try{files=await env.BUCKET.claim(body.uploads,identity.sub)}catch(e){if(e.userMessage)return fail(e.userMessage,e.status);throw e}
  const headers=new Headers(req.headers);for(const h of ['content-length','x-hub-upload'])headers.delete(h);
  const response=await worker.fetch(new Request(req.url,{method:'POST',headers,body:JSON.stringify(body.action)}),{...env,DIRECT_FILES:files});
  // On failure the uploaded files are kept, so the browser can retry without sending them again.
  if(response.ok)await env.BUCKET.finish(files.map(f=>f.direct));
  return response;
}
