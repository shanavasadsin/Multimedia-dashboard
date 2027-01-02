// In-memory Firestore and Google Drive, enough to exercise portable/drive.js.
export function mockFirestore(){
 const docs=new Map();let n=0;
 const snap=path=>{const d=docs.get(path);return {exists:!!d,data:()=>d&&{...d.v},get:k=>d?.v[k],updateTime:d?.t,ref:doc(path),id:path.split('/').pop()}};
 const doc=path=>({get:async()=>snap(path),
  create:async v=>{if(docs.has(path))throw Error('exists');docs.set(path,{v:{...v},t:++n})},
  update:async v=>{if(!docs.has(path))throw Error('missing');docs.set(path,{v:{...docs.get(path).v,...v},t:++n})},
  delete:async()=>{docs.delete(path)},
  collection:name=>({doc:id=>doc(path+'/'+name+'/'+id),where:(k,op,value)=>({limit:max=>({get:async()=>({docs:[...docs.keys()].filter(p=>p.startsWith(path+'/'+name+'/')&&docs.get(p).v[k]<value).slice(0,max).map(snap)})})})})
 });
 return {docs,doc};
}
export function mockDrive(sessionBase,{limit=15e9}={}){
 const files=new Map(),sessions=new Map();let n=0;
 const stats={origins:[],rejected:0};
 const send=(status,headers={},body='')=>new Response(status===204?null:body,{status,headers});
 // What Drive does with one part of a resumable upload.
 function put(id,range,bytes){
  const s=sessions.get(id);if(!s)return send(404);
  const m=/^bytes (?:(\d+)-(\d+)|\*)\/(\d+)$/.exec(range||'');if(!m||Number(m[3])!==s.size)return send(400);
  const have=()=>s.parts.reduce((t,b)=>t+b.length,0);
  if(m[1]!==undefined){
   if(Number(m[1])!==have()||Number(m[2])-Number(m[1])+1!==bytes.length){stats.rejected++;return send(400)}
   if(Number(m[2])+1<s.size&&bytes.length%262144)return send(400);
   s.parts.push(Buffer.from(bytes));
  }
  if(have()===s.size){if(!files.has(s.id))files.set(s.id,Buffer.concat(s.parts));return send(200,{'content-type':'application/json'},JSON.stringify({id:s.id}))}
  return new Response(null,{status:308,headers:have()?{range:'bytes=0-'+(have()-1)}:{}});
 }
 async function fetchMock(input,options={}){
  const url=new URL(input);
  if(url.href.startsWith(sessionBase))return put(url.pathname.split('/').pop(),new Headers(options.headers).get('content-range'),Buffer.from(options.body||''));
  if(url.hostname==='oauth2.googleapis.com')return Response.json({access_token:'token'});
  if(url.hostname!=='www.googleapis.com')return null;
  if(url.pathname.endsWith('/about'))return Response.json({storageQuota:{usage:'1000',limit:String(limit)}});
  if(url.pathname.endsWith('/generateIds'))return Response.json({ids:['drive'+(++n)]});
  if(url.pathname==='/drive/v3/files'&&options.method==='POST')return Response.json({id:'folder'});
  if(url.searchParams.get('uploadType')==='resumable'){
   const h=new Headers(options.headers),meta=JSON.parse(options.body),id='s'+(++n);
   stats.origins.push(h.get('origin'));sessions.set(id,{id:meta.id,size:Number(h.get('x-upload-content-length')),parts:[]});
   return send(200,{location:sessionBase+id});
  }
  if(url.searchParams.get('uploadType')==='multipart'){
   const body=options.body,mark=Buffer.from('application/octet-stream\r\n\r\n'),start=body.indexOf(mark)+mark.length,boundary=/boundary=(\w+)/.exec(options.headers['Content-Type'])[1];
   const id='drive'+(++n);files.set(id,body.subarray(start,body.length-boundary.length-8));return Response.json({id});
  }
  const id=decodeURIComponent(url.pathname.split('/').pop());if(!files.has(id))return send(404,{},'{}');
  if(options.method==='DELETE'){files.delete(id);return send(204)}
  const data=files.get(id);if(url.searchParams.get('alt')!=='media')return Response.json({size:String(data.length)});
  const range=/bytes=(\d+)-(\d+)/.exec(new Headers(options.headers).get('range')||'');
  return new Response(range?data.subarray(Number(range[1]),Number(range[2])+1):data,{status:range?206:200});
 }
 return {files,sessions,stats,put,fetch:fetchMock};
}
