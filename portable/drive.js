import {createCipheriv,createDecipheriv,randomBytes,hkdfSync} from 'node:crypto';
const base='https://www.googleapis.com/drive/v3/';
const doc=db=>db.doc('workspaces/main/private/googleDrive');
const key=c=>hkdfSync('sha256',c.AUTH_SECRET,'hub','drive-refresh-v1',32);
const folderMime='application/vnd.google-apps.folder';
function encrypt(config,token){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key(config),iv);
 return Buffer.concat([iv,cipher.update(token,'utf8'),cipher.final(),cipher.getAuthTag()]).toString('base64');
}
function decrypt(config,value){
 const data=Buffer.from(value,'base64');
 const decipher=createDecipheriv('aes-256-gcm',key(config),data.subarray(0,12));
 decipher.setAuthTag(data.subarray(-16));
 return Buffer.concat([decipher.update(data.subarray(12,-16)),decipher.final()]).toString();
}
async function request(token,path,options={}){
 const response=await fetch(path.startsWith('https:')?path:base+path,{...options,headers:{...options.headers,Authorization:'Bearer '+token}});
 if(response.ok)return response;
 const data=await response.json().catch(()=>({}));
 const reason=data.error?.errors?.[0]?.reason;
 if(reason==='storageQuotaExceeded')throw Object.assign(Error('Storage full. Please contact your Team Leader or submit a file URL.'),{storageFull:true});
 throw Object.assign(Error('Drive request failed'),{status:response.status,reason});
}
export async function connectDrive(config,db,tokens,user){
 const ref=doc(db),old=(await ref.get()).data();
 if(old&&old.sub!==user.sub)return 'Reconnect the original storage account to keep existing files accessible.';
 if(!tokens.refresh_token||!tokens.scope?.split(' ').includes('https://www.googleapis.com/auth/drive.file'))return 'Google Drive permission is required. Try again from Settings.';
 const token=tokens.access_token;
 await request(token,'about?fields=storageQuota');
 let folder=old?.folder;
 if(!folder){
  const res=await request(token,'files?fields=id',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:'Multimedia Hub',mimeType:folderMime})});
  folder=(await res.json()).id;
 }
 const data={folder,sub:user.sub,email:user.email,credential:encrypt(config,tokens.refresh_token)};
 if(old)await ref.update(data);else await ref.create(data);
}
let cache;
export async function driveBucket(config,db){
 const ref=doc(db),account=(await ref.get()).data();
 if(!account)return null;
 if(cache?.id!==account.credential)cache={id:account.credential};
 const local=cache;
 async function login(){
  const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({
   grant_type:'refresh_token',refresh_token:decrypt(config,account.credential),client_id:config.GOOGLE_CLIENT_ID,client_secret:config.GOOGLE_CLIENT_SECRET
  })});
  const token=(await r.json()).access_token;
  if(!r.ok||!token)throw Error('Reconnect Google Drive');
  return token;
 }
 const call=async(...args)=>{
  if(!local.pending||Date.now()>local.until){
   local.until=Date.now()+3000000;
   local.pending=login().catch(e=>{local.pending=null;throw e});
  }
  try{return await request(await local.pending,...args)}
  catch(e){if(e.status===401)local.pending=null;throw e}
 };
 const file=name=>ref.collection('files').doc(Buffer.from(name).toString('base64url'));
 async function usage(){
  const {storageQuota:q}=await (await call('about?fields=storageQuota')).json();
  return {used:Number(q.usage||0),limit:Number(q.limit)||null};
 }
 return {usage,email:account.email,
 async put(name,body,options={}){
  const bytes=Buffer.from(await new Response(body).arrayBuffer());
  const {used,limit}=await usage();
  if(limit&&used+bytes.length>limit)throw Object.assign(Error('Storage full. Please contact your Team Leader or submit a file URL.'),{storageFull:true});
  const boundary=randomBytes(24).toString('hex');
  const metadata={parents:[account.folder],name:name.split('/').join('-')+'-'+(options.filename||'part')};
  const payload=Buffer.concat([Buffer.from('--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(metadata)+'\r\n--'+boundary+'\r\nContent-Type: application/octet-stream\r\n\r\n'),bytes,Buffer.from('\r\n--'+boundary+'--\r\n')]);
  const res=await call('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body:payload});
  const {id}=await res.json();
  if(!id)throw Error('Missing Drive file');
  try{await file(name).create({id,name,created:Date.now()})}
  catch(e){
   const existing=(await file(name).get()).data();
   if(existing?.id===id)return;
   await call('files/'+encodeURIComponent(id),{method:'DELETE'});throw e;
  }
 },
 async get(name,{range}={}){
  const record=(await file(name).get()).data();
  if(!record)return null;
  const headers=range?{Range:'bytes='+range.offset+'-'+(range.offset+range.length-1)}:{};
  try{return await call('files/'+encodeURIComponent(record.id)+'?alt=media',{headers})}
  catch(e){if(e.status===404)return null;throw e}
 },
 async delete(name){
  const snapshot=await file(name).get();
  if(!snapshot.exists)return;
  try{await call('files/'+encodeURIComponent(snapshot.get('id')),{method:'DELETE'})}
  catch(e){if(e.status!==404)throw e}
  await file(name).delete({lastUpdateTime:snapshot.updateTime});
 }};
}
