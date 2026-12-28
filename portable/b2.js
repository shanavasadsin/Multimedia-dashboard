import {createHash} from 'node:crypto';
export const limit=10_000_000_000;
export const full='Storage full. Please contact your Team Leader or submit a file URL.';
const failure=()=>Object.assign(new Error(full),{storageFull:true});
let cached;
export function b2Bucket(config,db){
  const {B2_BUCKET_ID:bucketId,B2_KEY_ID:key,B2_APPLICATION_KEY:secret}=config;
  const meter=db.doc('workspaces/main/counters/storage');
  const record=name=>meter.collection('objects').doc(Buffer.from(name).toString('base64url'));
  async function checked(response){
    if(response.ok)return response;
    const {code}=await response.json().catch(()=>({}));
    if(code==='storage_cap_exceeded')throw failure();
    throw Error('Storage request failed '+response.status);
  }
  async function login(){
    if(cached?.key===key&&cached.until>Date.now())return cached;
    const res=await checked(await fetch('https://api.backblazeb2.com/b2api/v4/b2_authorize_account',{
      headers:{Authorization:'Basic '+Buffer.from(key+':'+secret).toString('base64')}
    }));
    const {authorizationToken,apiInfo:{storageApi}}=await res.json();
    return cached={key,until:Date.now()+3600000,...storageApi,Authorization:authorizationToken};
  }
  async function call(method,data){
    const {apiUrl,Authorization}=await login();
    return (await checked(await fetch(apiUrl+'/b2api/v4/b2_'+method,{
      method:'POST',headers:{Authorization,'Content-Type':'application/json'},body:JSON.stringify(data)
    }))).json();
  }
  async function release(ref,id){
    await db.runTransaction(async tx=>{
      const row=(await tx.get(ref)).data();
      if(!row||row.id!==id)return;
      const used=(await tx.get(meter)).get('used');
      if(!(used>=row.size))throw Error('Invalid storage count');
      tx.update(meter,{used:used-row.size});
      tx.delete(ref);
    });
  }
  return {
    async usage(){return (await meter.get()).get('used')??0},
    async put(name,body){
      const bytes=Buffer.from(await new Response(body).arrayBuffer()),size=bytes.length;
      const ref=record(name);
      // Reserve before sending bytes. Ambiguous network failures stay counted.
      await db.runTransaction(async tx=>{
        const used=(await tx.get(meter)).get('used')??0;
        if(!Number.isSafeInteger(used)||used<0||used+size>limit)throw failure();
        tx.create(ref,{name,size,created:Date.now()});
        tx.set(meter,{used:used+size});
      });
      let target;
      try{target=await call('get_upload_url',{bucketId})}
      catch(e){await release(ref,undefined);throw e}
      const res=await fetch(target.uploadUrl,{method:'POST',body:bytes,headers:{
        Authorization:target.authorizationToken,'Content-Type':'application/octet-stream',
        'X-Bz-File-Name':encodeURIComponent(name),'X-Bz-Content-Sha1':createHash('sha1').update(bytes).digest('hex')
      }});
      if(res.status>=400&&res.status<500)await release(ref,undefined);
      const {fileId}=await (await checked(res)).json();
      if(!fileId)throw Error('Missing storage version');
      await ref.update({id:fileId});
    },
    async get(name,{range}={}){
      const row=(await record(name).get()).data();
      if(!row?.id)return null;
      const {downloadUrl,Authorization}=await login();
      const headers={Authorization};
      if(range)headers.Range='bytes='+range.offset+'-'+(range.offset+range.length-1);
      return checked(await fetch(downloadUrl+'/b2api/v4/b2_download_file_by_id?fileId='+encodeURIComponent(row.id),{headers}));
    },
    async delete(name){
      const ref=record(name),row=(await ref.get()).data();
      if(!row?.id)return;
      await call('delete_file_version',{fileName:name,fileId:row.id});
      await release(ref,row.id);
    }
  };
}
