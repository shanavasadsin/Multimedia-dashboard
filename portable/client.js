// Vercel upload transport: retain original FormData contract, split only large requests.
async function portableFetch(url,options={}){
  const original=options.body;
  if(!(original instanceof FormData))return fetch(url,options);
  const files=[...original.values()].filter(v=>v instanceof Blob);
  if(files.reduce((size,file)=>size+file.size,0)<3*1024*1024)return fetch(url,options);
  const entries=[],partSize=2*1024*1024;
  for(const [field,value] of original){
    if(typeof value==='string'){entries.push({field,value});continue;}
    const id=Date.now()+'-'+crypto.randomUUID();
    for(let i=0;i<Math.ceil(value.size/partSize);i++){
      const response=await fetch('/api/portable/chunk?id='+encodeURIComponent(id)+'&part='+i,{method:'POST',body:value.slice(i*partSize,(i+1)*partSize),headers:{'Content-Type':'application/octet-stream'}});
      if(!response.ok)return response;
    }
    entries.push({field,id,name:value.name,type:value.type,size:value.size});
  }
  const headers=new Headers(options.headers);headers.set('Content-Type','application/json');headers.set('x-hub-upload','chunked');
  return fetch(url,{...options,headers,body:JSON.stringify({entries})});
}
