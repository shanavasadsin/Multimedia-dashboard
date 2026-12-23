import {createHmac,createHash} from 'node:crypto';
const hmac=(key,data)=>createHmac('sha256',key).update(data).digest();
const hash=data=>createHash('sha256').update(data).digest('hex');
const enc=s=>encodeURIComponent(String(s)).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
export function createD1(config,request=fetch){
  return {prepare(sql){
    const statement=(params=[])=>{
      async function query(){
        const url='https://api.cloudflare.com/client/v4/accounts/'+enc(config.CF_ACCOUNT_ID)+'/d1/database/'+enc(config.CF_D1_DATABASE_ID)+'/query';
        const response=await request(url,{method:'POST',headers:{Authorization:'Bearer '+config.CF_D1_API_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({sql,params})});
        const data=await response.json();
        if(!response.ok||!data.success||!data.result?.[0]?.success)throw Error('D1 query failed: '+response.status);
        return data.result[0];
      }
      return {bind:(...values)=>statement(values),first:async()=>((await query()).results||[])[0]??null,all:query,run:query};
    };
    return statement();
  }};
}
export function signedR2Url(config,method,key,now=new Date()){
  const host=(config.R2_ACCOUNT_ID||config.CF_ACCOUNT_ID)+'.r2.cloudflarestorage.com';
  const path='/'+[config.R2_BUCKET,...key.split('/')].map(enc).join('/');
  const date=now.toISOString().replace(/[:-]|\.\d{3}/g,'');
  const day=date.slice(0,8),scope=day+'/auto/s3/aws4_request';
  const params={'X-Amz-Algorithm':'AWS4-HMAC-SHA256','X-Amz-Credential':config.R2_ACCESS_KEY_ID+'/'+scope,'X-Amz-Date':date,'X-Amz-Expires':'300','X-Amz-SignedHeaders':'host'};
  const query=Object.keys(params).sort().map(k=>enc(k)+'='+enc(params[k])).join('&');
  const canonical=[method,path,query,'host:'+host+'\n','host','UNSIGNED-PAYLOAD'].join('\n');
  const signing=hmac(hmac(hmac(hmac('AWS4'+config.R2_SECRET_ACCESS_KEY,day),'auto'),'s3'),'aws4_request');
  const signature=hmac(signing,['AWS4-HMAC-SHA256',date,scope,hash(canonical)].join('\n')).toString('hex');
  return 'https://'+host+path+'?'+query+'&X-Amz-Signature='+signature;
}
export function createR2(config,request=fetch){
  async function call(method,key,init={}){
    const response=await request(signedR2Url(config,method,key),{...init,method});
    if(response.status===404&&method==='GET')return null;
    if(!response.ok)throw Error('R2 '+method+' failed: '+response.status);
    return response;
  }
  return {
    async put(key,body,options={}){const bytes=await new Response(body).arrayBuffer();await call('PUT',key,{body:bytes,headers:{'Content-Type':options.httpMetadata?.contentType||'application/octet-stream'}});},
    async get(key,options){const range=options?.range;const response=await call('GET',key,range?{headers:{Range:'bytes='+range.offset+'-'+(range.offset+range.length-1)}}:{});return response?{body:response.body}:null;},
    async delete(key){await call('DELETE',key);}
  };
}
export function createEnv(config){return {...config,DB:createD1(config),BUCKET:createR2(config)};}
