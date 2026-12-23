import http from 'node:http';
import {Readable} from 'node:stream';
import {spawnSync} from 'node:child_process';
const result=spawnSync(process.execPath,['scripts/build.mjs'],{stdio:'inherit'});if(result.status)process.exit(result.status);
const {default:app}=await import('../api/router.js');
const port=Number(new URL(process.env.APP_ORIGIN||'http://localhost:3000').port)||3000;
http.createServer(async(req,res)=>{
  try{
    const request=new Request(new URL(req.url,process.env.APP_ORIGIN||'http://localhost:'+port),{method:req.method,headers:req.headers,...(['GET','HEAD'].includes(req.method)?{}:{body:Readable.toWeb(req),duplex:'half'})});
    const response=await app.fetch(request);res.statusCode=response.status;
    for(const [k,v] of response.headers)if(k!=='set-cookie')res.setHeader(k,v);
    if(response.headers.getSetCookie().length)res.setHeader('Set-Cookie',response.headers.getSetCookie());
    if(response.body)Readable.fromWeb(response.body).pipe(res);else res.end();
  }catch{res.statusCode=500;res.end('Request failed');}
}).listen(port,'127.0.0.1',()=>console.log('Design Hub: http://localhost:'+port));
