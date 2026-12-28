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
