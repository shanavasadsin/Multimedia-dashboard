import assert from 'node:assert/strict';
import fs from 'node:fs';
const {default:worker}=await import('data:text/javascript;base64,'+Buffer.from(fs.readFileSync('dist/server/index.js','utf8')).toString('base64'));
let row=null,files=new Map(),chatRows=[];
const env={
 DESIGN_HUB_OWNER_EMAIL:'owner@example.com',
 DB:{prepare(sql){
  return {
   first:async()=>row,
   bind(...args){return {first:async()=>sql.includes('FROM chat_messages WHERE id')?chatRows.find(r=>r.id===args[0])||null:row,all:async()=>({results:chatRows.filter(r=>r.thread===args[0]&&(args.length===1||r.id<args[1])).sort((a,b)=>b.id-a.id).slice(0,61)}),run:async()=>{
    if(sql.startsWith('INSERT INTO chat_messages')){let [thread,sender_key,sender_name,body,file,created]=args,record={id:(chatRows.at(-1)?.id||0)+1,thread,sender_key,sender_name,body,file,created};chatRows.push(record);return {meta:{changes:1,last_row_id:record.id}}}
    if(sql.startsWith('INSERT')){if(!row)row={revision:0,data:args[0]};return {meta:{changes:1}}}
    if(sql.startsWith('UPDATE')&&row.revision===args[1]){row={revision:row.revision+1,data:args[0]};return {meta:{changes:1}}}
    return {meta:{changes:0}};
   }}}
  }
 }},
 BUCKET:{async put(k,b){files.set(k,new Uint8Array(await new Response(b).arrayBuffer()))},async get(k,opts){if(!files.has(k))return null;let b=files.get(k);return {body:opts?.range?b.slice(opts.range.offset,opts.range.offset+opts.range.length):b}},async delete(k){files.delete(k)}}
};
const who='owner@example.com',a='arun@example.com',b='anjali@example.com',lead='lead@example.com';
const testOrigin='https://test.example';
function req(email,path='/api/state',method='GET',body,content){let headers={};if(email)Object.assign(headers,{'oai-authenticated-user-id':'id-'+email,'oai-authenticated-user-email':email});if(method==='POST')headers.Origin=testOrigin;if(content)headers['Content-Type']=content;return new Request(testOrigin+path,{method,headers,body})}
async function api(email,path,method,body,content){let r=await worker.fetch(req(email,path,method,body,content),env);return {status:r.status,data:await r.json()}}
async function act(email,kind,data,revision,file){let body,content;if(file){body=new FormData();body.append('action',JSON.stringify({kind,data,revision}));for(const f of Array.isArray(file)?file:[file])body.append('file',f)}else{body=JSON.stringify({kind,data,revision});content='application/json'}return api(email,'/api/action','POST',body,content)}
// Works completed before submissions were required.
function completeOld(id){const db=JSON.parse(row.data);db.tasks.find(t=>t.id===id).status='Completed';row.data=JSON.stringify(db)}
let s=await api(who);assert.equal(s.status,200);assert.equal(s.data.db.tasks.length,12);assert.equal(s.data.db.teams.length,6);assert.equal(s.data.db.teams.filter(t=>t.department==='video').length,3);
// Simulate existing live data saved before the rename and status simplification.
let legacy=JSON.parse(row.data);legacy.teams[1].name='Team Ads';legacy.teams[2].name='Academic Works';legacy.tasks[2].status='In Progress';legacy.tasks[3].status='Review';row.data=JSON.stringify(legacy);
s=await api(who);assert.deepEqual(s.data.db.teams.slice(0,3).map(t=>t.name),['Learners Studio','Brand Studio','Ad Studio']);assert.deepEqual(s.data.db.teams.slice(3,6).map(t=>t.name),['Learners Studio','Brand Studio','Ad Studio']);assert.equal(s.data.db.tasks.filter(t=>t.status==='Pending').length,8);assert.equal(s.data.db.tasks.filter(t=>t.status==='Completed').length,4);assert.equal(s.data.db.people.length,5);assert.equal(s.data.db.tasks[2].emp,legacy.tasks[2].emp);
assert.equal((await api(a)).status,403);assert.equal((await api(null)).status,401);
s=await act(who,'person',{id:1,name:'Arun',team:1,email:a},s.data.revision);assert.equal(s.status,200);
s=await act(who,'person',{id:3,name:'Anjali',team:2,email:b},s.data.revision);assert.equal(s.status,200);
s=await act(who,'leads',{leads:[{id:1,name:'Team lead',email:lead}]},s.data.revision);assert.equal(s.status,200);
let sa=await api(a),sb=await api(b),sl=await api(lead);
assert.equal(sa.data.role,'emp:1');assert.equal(sa.data.db.tasks.length,2);assert.equal(sb.data.db.tasks.length,2);assert.equal(sl.data.db.tasks.length,12);
assert.equal(sl.data.db.teams.length,6);
assert(sl.data.db.people.every(p=>!('email' in p)));
assert(sl.data.db.teams.every(t=>!('email' in t)));
const leadPreview=await api(who,'/api/state?previewLead=1');
assert.equal(leadPreview.data.leadPreview,true);
assert.deepEqual(leadPreview.data.db,sl.data.db);
for(const other of [lead,a])assert.equal((await api(other,'/api/state?previewLead=2')).status,403);
for(const kind of ['status','approve','changes','delete','submit','deleteSubmission','editSubmission','removeSubmissionFile','assign']){
 assert.equal((await act(lead,kind,{id:5,emp:1,teamId:1,status:'Completed'},sl.data.revision)).status,404);
}
assert(!JSON.stringify(sa.data).includes(b));assert.equal((await act(a,'status',{id:5,status:'Completed'},sa.data.revision)).status,404);assert.equal((await act(a,'assign',{emp:1,title:'test',priority:'High'},sa.data.revision)).status,403);
let work=await act(lead,'assign',{emp:1,title:'New poster',date:'2026-12-23',priority:'High',special:true},sl.data.revision);assert.equal(work.status,200);let id=work.data.db.tasks.find(x=>x.title==='New poster').id;
const workChat=(email,workId)=>api(email,'/api/chat?department=design&work='+workId);
let route=await workChat(a,id);assert.equal(route.status,200);assert.equal(route.data.contacts.length,1);assert.equal(route.data.contacts[0].name,'Team lead');assert.equal(route.data.mention,'Regarding work: New poster (#'+id+')');
assert.equal((await workChat(b,id)).status,404);assert.equal((await workChat(who,id)).status,404);
env.DESIGN_HUB_ADDITIONAL_ADMIN_EMAILS='alternate@example.com';
let oldRoute=await workChat(a,1);assert.equal(oldRoute.data.contacts.length,2);
let altAssignment=await act('alternate@example.com','assign',{emp:1,title:'Alternate assignment',workDate:'2026-12-23',priority:'Medium'},work.data.revision);assert.equal(altAssignment.status,200);
let altId=altAssignment.data.db.tasks.find(t=>t.title==='Alternate assignment').id;let altRoute=await workChat(a,altId);assert.equal(altRoute.data.contacts.length,1);assert.equal(altRoute.data.contacts[0].name,'Team Leader (alternate account)');
let removeAlt=await act(who,'delete',{id:altId},altAssignment.data.revision);assert.equal(removeAlt.status,200);work=removeAlt;delete env.DESIGN_HUB_ADDITIONAL_ADMIN_EMAILS;
console.log('PASS: Exact assigner route, legacy ambiguous account choice, and authorization.');
assert.equal((await act(lead,'assign',{emp:3,title:'No',priority:'High'},work.data.revision)).status,403);
sa=await api(a);assert(sa.data.db.tasks.some(x=>x.id===id));
assert.equal(sa.data.db.tasks.filter(t=>t.unseen===true).length,1);
assert.equal((await api(a)).data.db.tasks.filter(t=>t.unseen===true).length,1);
assert.equal((await act(b,'seen',{id},sa.data.revision)).status,404);
assert.equal((await act(who,'seen',{id},sa.data.revision)).status,403);
assert.equal((await act(lead,'seen',{id},sa.data.revision)).status,403);
sa=await act(a,'seen',{id},sa.data.revision);assert.equal(sa.status,200);
assert.equal(sa.data.db.tasks.find(t=>t.id===id).unseen,false);
assert.equal(sa.data.db.tasks.find(t=>t.id===id).status,'Pending');
assert.equal((await api(a)).data.db.tasks.filter(t=>t.unseen===true).length,0);
console.log('PASS: Only the assigned employee clears unread work, persisted across reloads without changing work status.');
for(const user of [a,who])assert.equal((await act(user,'status',{id,status:'Completed'},sa.data.revision)).status,400);completeOld(id);let statusChange=await api(a);assert.equal(statusChange.data.db.tasks.find(t=>t.id===id).status,'Completed');assert.equal((await act(b,'status',{id,status:'Pending'},statusChange.data.revision)).status,404);
statusChange=await act(lead,'status',{id,status:'Pending'},statusChange.data.revision);assert.equal(statusChange.status,200);assert.equal(statusChange.data.db.tasks.find(t=>t.id===id).status,'Pending');sa=await api(a);assert.equal((await act(a,'status',{id,status:'In Progress'},sa.data.revision)).status,400);
let upload=await act(a,'submit',{id,notes:'done'},sa.data.revision,new File(['hello'],'art.png',{type:'image/png'}));assert.equal(upload.status,200);assert.equal(upload.data.db.tasks.find(x=>x.id===id).status,'Completed');
assert.equal((await act(a,'approve',{id},upload.data.revision)).status,403);
let uploadedToggle=await act(a,'status',{id,status:'Completed'},upload.data.revision);assert.equal(uploadedToggle.status,200);assert.equal(uploadedToggle.data.db.tasks.find(t=>t.id===id).status,'Completed');assert.equal(uploadedToggle.data.db.tasks.find(t=>t.id===id).submission.state,'Awaiting review');
let ownerToggle=await act(who,'status',{id,status:'Pending'},uploadedToggle.data.revision);assert.equal(ownerToggle.status,200);assert.equal(ownerToggle.data.db.tasks.find(t=>t.id===id).status,'Pending');assert(ownerToggle.data.db.tasks.find(t=>t.id===id).submission.fileId);

let unauthorized=await worker.fetch(req(b,'/api/file?id='+id+'&kind=submission'),env);assert.equal(unauthorized.status,404);
let dl=await worker.fetch(req(who,'/api/file?id='+id+'&kind=submission'),env);assert.equal(dl.status,200);assert.equal(await dl.text(),'hello');assert(dl.headers.get('Content-Disposition').includes('art.png'));
s=await api(who);s=await act(who,'changes',{id,feedback:'Adjust color'},s.data.revision);assert.equal(s.status,200);assert.equal(s.data.db.tasks.find(t=>t.id===id).status,'Pending');
sa=await api(a);upload=await act(a,'submit',{id,notes:'fixed'},sa.data.revision,new File(['new'],'art-v2.png',{type:'image/png'}));assert.equal(upload.status,200);assert.equal(files.size,1);
s=await api(who);s=await act(who,'approve',{id},s.data.revision);assert.equal(s.status,200);assert.equal(s.data.db.tasks.find(x=>x.id===id).status,'Completed');
let mgr=await act(who,'submit',{id:1,notes:'Uploaded on behalf'},s.data.revision,new File(['manager file'],'manager.png',{type:'image/png'}));assert.equal(mgr.status,200);assert.equal(mgr.data.db.tasks.find(t=>t.id===1).status,'Completed');let managerSubmission=mgr.data.db.tasks.find(t=>t.id===1).submission;assert.equal(managerSubmission.author,'Arun');assert.equal(managerSubmission.uploadedBy,'Team Leader');assert.equal(managerSubmission.state,'Awaiting review');
let denied=await act(lead,'submit',{id:5,notes:'Other team'},mgr.data.revision,new File(['bad'],'other.png'));assert.equal(denied.status,404);
let leadUpload=await act(lead,'submit',{id:2,notes:'Incharge submission'},mgr.data.revision,new File(['lead'],'lead.png'));assert.equal(leadUpload.status,200);assert.equal(leadUpload.data.db.tasks.find(t=>t.id===2).submission.uploadedBy,'Team lead');
s=await api(who);
assert.equal((await act(who,'clearSamples',{},0)).status,409);s=await act(who,'clearSamples',{},s.data.revision);assert.equal(s.status,200);assert.equal(s.data.db.tasks.length,1);
assert.equal((await worker.fetch(req(a,'/employee/'),env)).status,200);assert.equal((await worker.fetch(req(a,'/employee/app.js'),env)).status,200);assert.equal((await worker.fetch(req(a,'/trial/'),env)).status,403);assert.equal((await worker.fetch(req(who,'/trial/'),env)).status,200);
s=await api(who);let videoEmail='editor@example.com',videoLead='videolead@example.com';
s=await act(who,'person',{name:'Video editor',team:4,email:videoEmail},s.data.revision);assert.equal(s.status,200);
let editor=s.data.db.people.find(p=>p.email===videoEmail);
assert.equal((await api(videoLead)).status,403);videoLead=lead;
let vs=await api(videoLead);assert.equal(vs.data.role,'lead:1');assert.equal(vs.data.db.teams.length,6);assert(vs.data.db.people.length>1);
vs=await act(videoLead,'assign',{emp:editor.id,title:'Video edit',date:'2026-12-24',priority:'High'},vs.data.revision);assert.equal(vs.status,200);let vid=vs.data.db.tasks.find(w=>w.emp===editor.id).id;
let ds=await api(lead);assert(ds.data.db.tasks.some(t=>t.id===vid));assert.equal((await act(lead,'assign',{emp:editor.id,teamId:5,title:'Cross-department',priority:'High'},ds.data.revision)).status,403);
let ve=await api(videoEmail);assert.equal(ve.data.db.teams[0].department,'video');assert.equal(ve.data.db.tasks.length,1);
ve=await act(videoEmail,'submit',{id:vid},ve.data.revision,new File(['123456789'],'clip.mp4',{type:'video/mp4'}));assert.equal(ve.status,200);
let headers={'oai-authenticated-user-id':'id-'+who,'oai-authenticated-user-email':who,Range:'bytes=2-5'};
let preview=await worker.fetch(new Request(testOrigin+'/api/file?id='+vid+'&kind=submission&preview=1',{headers}),env);assert.equal(preview.status,206);assert.equal(preview.headers.get('Content-Type'),'video/mp4');assert.equal(preview.headers.get('Content-Range'),'bytes 2-5/9');assert.equal(await preview.text(),'3456');
assert.equal((await worker.fetch(req(a,'/api/file?id='+vid+'&kind=submission'),env)).status,404);
s=await api(who);assert(s.data.db.tasks.some(t=>t.id===id)&&s.data.db.tasks.some(t=>t.id===vid));
console.log('PASS: Video department roles, isolation, assignments, cloud files and video preview ranges.');
console.log('PASS: Owner/employee/incharge authorization, shared assignments, private file download, review/revision, concurrency, sample cleanup and trial isolation.');

const chatDir=(email,dept='design')=>api(email,'/api/chat?department='+dept);
const chatRead=(email,thread,dept='design',extra='')=>api(email,'/api/chat?department='+dept+'&thread='+encodeURIComponent(thread)+extra);
async function chatSend(email,thread,text,file,dept='design'){let body,content;if(file){body=new FormData();body.append('thread',thread);body.append('text',text);body.append('file',file)}else{body=JSON.stringify({thread,text});content='application/json'}return api(email,'/api/chat?department='+dept,'POST',body,content)}
let da=await chatDir(a),dbChat=await chatDir(b),ownerDir=await chatDir(who),videoDir=await chatDir(videoEmail);
assert.equal(da.status,200);assert(da.data.personal.some(c=>c.name==='Anjali'));assert(da.data.personal.some(c=>c.name==='Team Leader'));
assert(!da.data.personal.some(c=>c.name==='Video editor'));assert(!videoDir.data.personal.some(c=>c.name==='Arun'));assert.equal(da.data.groups.length,1);assert.equal(ownerDir.data.groups.length,3);
let combinedChat=await chatDir(who,'all');assert.equal(combinedChat.status,200);assert.equal(combinedChat.data.department,'all');assert(combinedChat.data.personal.some(c=>c.name==='Arun'));assert(combinedChat.data.personal.some(c=>c.name==='Video editor'));assert.deepEqual(combinedChat.data.groups.map(x=>x.name),['Learners Studio','Brand Studio','Ad Studio']);assert.equal(da.data.groups[0].thread,videoDir.data.groups[0].thread);
let unauthorizedMix=await chatDir(a,'all');assert.equal(unauthorizedMix.data.department,'design');assert(!unauthorizedMix.data.personal.some(c=>c.name==='Video editor'));
let editorMix=await chatDir(videoEmail,'all');assert.equal(editorMix.data.department,'video');assert(!editorMix.data.personal.some(c=>c.name==='Arun'));
assert.equal((await chatRead(who,'group:department:video','all')).status,403);assert.equal((await chatRead(a,'group:department:video','all')).status,403);
console.log('PASS: Combined management chat lists both existing departments; employee cross-department restrictions unchanged.');
let dm=da.data.personal.find(c=>c.name==='Anjali').thread;assert.equal(dbChat.data.personal.find(c=>c.name==='Arun').thread,dm);
{
 const groups=[];
 env.DB.createGroup=async(name,members)=>{groups.push({id:'demo',name,members});return 'demo'};
 env.DB.groupsFor=async key=>groups.filter(g=>g.members.includes(key));
 const create=contacts=>api(a,'/api/chat?department=design','POST',JSON.stringify({action:'createGroup',name:'Demo',contacts}),'application/json');
 assert.equal((await create(['dm:invalid'])).status,403);
 const result=await create([dm]);assert.equal(result.status,201);
 const thread=result.data.group.thread;
 assert.equal((await chatRead(b,thread)).status,200);
 assert.equal((await chatRead(who,thread)).status,403);
 assert.equal((await chatRead(a,thread)).status,200);
 delete env.DB.createGroup;delete env.DB.groupsFor;
}
let sent=await chatSend(a,dm,'Private message',new File(['private art'],'private.pdf',{type:'application/pdf'}));assert.equal(sent.status,201);assert.equal(sent.data.message.mine,true);assert.equal(sent.data.message.attachment.name,'private.pdf');
let received=await chatRead(b,dm);assert.equal(received.data.messages[0].text,'Private message');assert.equal(received.data.messages[0].mine,false);
assert.equal((await chatRead(who,dm)).status,403);assert.equal((await chatRead(videoEmail,dm,'video')).status,403);assert.equal((await chatSend(who,dm,'Not allowed')).status,403);
let attachment=await worker.fetch(req(b,'/api/chat/file?id='+sent.data.message.id),env);assert.equal(attachment.status,200);assert.equal(await attachment.text(),'private art');
assert.equal((await worker.fetch(req(who,'/api/chat/file?id='+sent.data.message.id),env)).status,403);
let group=da.data.groups.find(c=>c.thread==='group:studio:1').thread;let shared=await chatSend(a,group,'Team version',new File(['team file'],'team.png',{type:'image/png'}));assert.equal(shared.status,201);
assert.equal((await chatRead(lead,group)).data.messages[0].text,'Team version');assert.equal((await chatRead(who,group)).status,200);assert.equal((await chatRead(b,group)).status,403);assert.equal((await worker.fetch(req(b,'/api/chat/file?id='+shared.data.message.id),env)).status,403);
let deptGroup=group;for(let i=0;i<65;i++)assert.equal((await chatSend(a,deptGroup,'Message '+i)).status,201);
let latest=await chatRead(videoEmail,deptGroup);assert.equal(latest.data.messages.length,60);assert(latest.data.hasOlder);let older=await chatRead(videoEmail,deptGroup,'design','&before='+latest.data.messages[0].id);assert.equal(older.data.messages.length,6);
assert.equal((await chatSend(b,deptGroup,'Blocked',null,'design')).status,403);
assert.equal((await chatDir(null)).status,401);
console.log('PASS: Private chat, group chat, message history pagination, department separation, and attachment authorization.');

let voice=await chatSend(a,dm,'',new File(['0123456789'],'voice-message.webm',{type:'audio/webm'}));
assert.equal(voice.status,201);assert.equal(voice.data.message.attachment.type,'audio/webm');
let voicePath='/api/chat/file?id='+voice.data.message.id;
let audio=await worker.fetch(req(b,voicePath+'&preview=1'),env);assert.equal(audio.status,200);assert.equal(audio.headers.get('Content-Type'),'audio/webm');assert.equal(audio.headers.get('Accept-Ranges'),'bytes');assert.equal(await audio.text(),'0123456789');
let audioRange=await worker.fetch(new Request(testOrigin+voicePath+'&preview=1',{headers:{'oai-authenticated-user-id':'id-'+b,'oai-authenticated-user-email':b,Range:'bytes=2-5'}}),env);assert.equal(audioRange.status,206);assert.equal(audioRange.headers.get('Content-Range'),'bytes 2-5/10');assert.equal(await audioRange.text(),'2345');
assert.equal((await worker.fetch(req(who,voicePath+'&preview=1'),env)).status,403);
assert.equal((await worker.fetch(req(b,voicePath),env)).headers.get('Content-Type'),'application/octet-stream');
{
 const forward=(user,source,forwardId,thread)=>api(user,'/api/chat?department=design','POST',JSON.stringify({source,forwardId,thread}),'application/json');
 const forwarded=await forward(a,dm,sent.data.message.id,group);
 assert.equal(forwarded.status,201);
 assert.equal(forwarded.data.message.text,'Private message');
 assert.equal(forwarded.data.message.attachment.name,'private.pdf');
 assert.equal((await forward(who,dm,sent.data.message.id,group)).status,403);
 assert.equal((await forward(b,dm,sent.data.message.id,group)).status,403);
 const clip=await chatSend(a,group,'Clip',new File(['movie'],'test.mp4',{type:'video/mp4'}));
 const path='/api/chat/file?thread='+encodeURIComponent(group)+'&preview=1&id='+clip.data.message.id;
 env.DB.chatMessage=async(thread,id)=>chatRows.find(r=>r.thread===thread&&r.id===id);
 const sourceCode=fs.readFileSync('portable/firestore.js','utf8');
 const summary={};
 const db={runTransaction:fn=>fn({get:async ref=>({data:()=>ref}),update:Object.assign,set:(ref,v)=>Object.assign(ref,v)})};
 const messages=t=>({doc:id=>chatRows.find(r=>r.thread===t&&r.id===Number(id))});
 env.DB.chatAction=Function('db','messages','inbox','return ({'+sourceCode.slice(sourceCode.indexOf('async chatAction('),sourceCode.indexOf(',async deleteChatMessage'))+'}).chatAction')(db,messages,summary);
 const action=(user,action,value)=>api(user,'/api/chat?department=design','POST',JSON.stringify({thread:group,id:clip.data.message.id,action,value}),'application/json');
 assert.equal((await action(b,'pin',true)).status,403);
 assert.equal((await action(a,'star',true)).data.message.starred,true);
 const reacted=(await action(videoEmail,'react','👍')).data.message;
 assert.equal(reacted.starred,false);assert.equal(reacted.reactions['👍'],1);
 assert.equal((await action(a,'react','👍')).data.message.reactions['👍'],2);
 assert.equal((await action(a,'react','')).data.message.reactions['👍'],1);
 await action(a,'pin',true);assert.equal(summary[group].pin.id,clip.data.message.id);
 await action(a,'pin',false);assert.equal(summary[group].pin,null);
 const reply=await api(a,'/api/chat?department=design','POST',JSON.stringify({thread:group,replyId:clip.data.message.id,text:'Reply'}),'application/json');
 assert.equal(reply.data.message.reply.text,'Clip');
 delete env.DB.chatAction;
 const media=await worker.fetch(req(videoEmail,path),env);
 assert.equal(media.headers.get('Content-Type'),'video/mp4');
 assert.equal(await media.text(),'movie');
 assert.equal((await worker.fetch(req(b,path),env)).status,403);
 assert.equal((await forward(a,group,clip.data.message.id,dm)).status,201);
 env.DB.deleteChatMessage=async(thread,id,sender)=>{
  const i=chatRows.findIndex(r=>r.id===id&&r.thread===thread&&r.sender_key===sender);
  if(i<0)return false;
  chatRows.splice(i,1);return true;
 };
 const remove=user=>api(user,'/api/chat?department=design','POST',JSON.stringify({thread:group,deleteId:clip.data.message.id}),'application/json');
 assert.equal((await remove(videoEmail)).status,403);
 assert.equal((await remove(a)).status,200);
 assert.equal((await forward(a,group,clip.data.message.id,dm)).status,404);
 delete env.DB.deleteChatMessage;
 delete env.DB.chatMessage;
 console.log('PASS: Private forwarding, studio access and video playback');
}
let groupVoice=await chatSend(a,group,'',new File(['mp4 audio'],'voice-message.m4a',{type:'audio/mp4'}));assert.equal(groupVoice.status,201);
assert.equal((await worker.fetch(req(lead,'/api/chat/file?id='+groupVoice.data.message.id+'&preview=1'),env)).headers.get('Content-Type'),'audio/mp4');assert.equal((await worker.fetch(req(b,'/api/chat/file?id='+groupVoice.data.message.id+'&preview=1'),env)).status,403);
console.log('PASS: Voice upload, private playback, MP4 audio, audio byte ranges, downloads and chat permissions.');
const ask=(email,q)=>api(email,'/api/ask?q='+encodeURIComponent(q));
let ownerState=await api(who), arun=ownerState.data.db.people.find(p=>p.email===a);
const drive='https://drive.google.com/file/d/test_photo_id/view';
let photo=await act(who,'person',{id:arun.id,name:arun.name,team:arun.team,email:arun.email,photoLink:drive},ownerState.data.revision);assert.equal(photo.status,200);
assert.equal((await ask(who,'Arun')).data.items[0].photoLink,drive);
assert.equal((await ask(who,'Arun photo')).data.items[0].photoLink,drive);
assert.equal((await ask(a,'Arun photo')).data.items[0].photoLink,drive);
assert.equal((await ask(lead,'Arun photo')).data.items[0].photoLink,drive);
assert.equal((await ask(b,'Arun photo')).data.items.length,0);
assert.equal((await ask(videoEmail,'Arun')).data.items.length,0);
assert.equal((await ask(null,'Arun')).status,401);
assert.equal((await ask(who,'Anjali photo')).data.items[0].photoLink,'');
assert.equal((await ask(who,'Nobody photo')).data.items.length,0);
let bad=await act(who,'person',{id:arun.id,name:arun.name,team:arun.team,email:arun.email,photoLink:'https://drive.google.com.evil.example/file/d/abc/view'},photo.data.revision);assert.equal(bad.status,400);
assert.equal((await act(b,'person',{id:arun.id,name:arun.name,team:arun.team,email:arun.email,photoLink:drive},photo.data.revision)).status,403);
assert((await ask(who,'Completed works')).data.items.every(x=>x.detail.includes('Completed')));
assert((await ask(who,'Video edit')).data.items.some(x=>x.title==='Video edit'));
assert.equal((await ask(a,'Video edit')).data.items.length,0);
assert((await ask(who,'Monthly report')).data.text.includes('matching work'));
assert.equal((await ask(who,'Unknown xyzzzz')).data.items.length,0);
console.log('PASS: Ask assistant name/photo lookup, link validation, authorized search, work/title/report lookup, and no cross-role disclosure.');

let resState=await api(who);assert.deepEqual(resState.data.db.resources.map(r=>r.title),['Logos','Photos']);assert(resState.data.db.resources[0].url.includes('1wWGN8qGODdx70L7ik-6Cb_4PYgWgx_lB'));assert(resState.data.db.resources[1].url.includes('1Wt0o_uoaPceieBg0Ytb-gUR395aK5yUP'));
for(const email of [a,b,lead,videoEmail]){let r=await api(email);assert.deepEqual(r.data.db.resources,resState.data.db.resources)}
assert.equal((await ask(a,'Logos')).data.items[0].kind,'resource');
assert.equal((await ask(videoEmail,'Photos')).data.items[0].title,'Photos');
assert.equal((await ask(b,'resources')).data.items.length,2);
let data={title:'Brand Guidelines',description:'Asset guide',url:'https://drive.google.com/drive/folders/brand_guide?usp=sharing'};
assert.equal((await act(a,'resource',data,resState.data.revision)).status,403);
assert.equal((await act(lead,'removeResource',{id:1},resState.data.revision)).status,403);
let added=await act(who,'resource',data,resState.data.revision);assert.equal(added.status,200);assert.equal(added.data.db.resources.length,3);
let newRes=added.data.db.resources.find(r=>r.title===data.title);assert(newRes);assert.equal((await ask(a,'Brand Guidelines')).data.items[0].link,data.url);
let edit=await act(who,'resource',{...data,id:newRes.id,title:'Updated Brand Guide'},added.data.revision);assert.equal(edit.status,200);assert.equal((await api(a)).data.db.resources.find(r=>r.id===newRes.id).title,'Updated Brand Guide');
assert.equal((await act(who,'resource',{title:'Unsafe',url:'https://example.com'},edit.data.revision)).status,400);
let deleted=await act(who,'removeResource',{id:newRes.id},edit.data.revision);assert.equal(deleted.status,200);assert.equal((await api(videoEmail)).data.db.resources.length,2);
console.log('PASS: Shared resource seeds, authorized access, owner-only edits, Drive URL validation, persistent changes and assistant lookup.');
assert.equal((await ask(a,'Elements')).data.items.length,2);
console.log('PASS: Elements assistant search alias.');

let briefState=await api(who),employee=briefState.data.db.people.find(p=>p.email===a);
let briefData={title:'Reference sample',desc:'Use approved assets',emp:employee.id,date:'2026-12-23',priority:'Medium',ref:'https://example.com/reference'};
let briefForm=new FormData();briefForm.append('action',JSON.stringify({kind:'assign',data:briefData,revision:briefState.data.revision}));briefForm.append('file',new File(['picture'],'photo.png',{type:'image/png'}));briefForm.append('file',new File(['document'],'reference.pdf',{type:'application/pdf'}));
let brief=await api(who,'/api/action','POST',briefForm);assert.equal(brief.status,200);let assigned=brief.data.db.tasks.find(t=>t.title==='Reference sample');assert.equal(assigned.references.length,2);assert.equal(assigned.desc,briefData.desc);assert.equal(assigned.ref,briefData.ref);
let attachmentPath=f=>'/api/file?id='+assigned.id+'&kind=reference&refId='+encodeURIComponent(f.fileId);
assert.equal(await (await worker.fetch(req(a,attachmentPath(assigned.references[0])),env)).text(),'picture');
assert.equal((await worker.fetch(req(a,attachmentPath(assigned.references[0])+'&preview=1'),env)).headers.get('Content-Type'),'image/png');
assert.equal(await (await worker.fetch(req(a,attachmentPath(assigned.references[1])),env)).text(),'document');
assert.equal((await worker.fetch(req(b,attachmentPath(assigned.references[0])),env)).status,404);
assert.equal((await worker.fetch(req(a,'/api/file?id='+assigned.id+'&kind=reference&refId=unknown'),env)).status,404);
let editBrief=await act(who,'assign',{...briefData,id:assigned.id,desc:'Updated brief',removeReferences:[assigned.references[0].fileId]},brief.data.revision);assert.equal(editBrief.status,200);let updated=editBrief.data.db.tasks.find(t=>t.id===assigned.id);assert.equal(updated.references.length,1);assert.equal(updated.references[0].name,'reference.pdf');assert.equal((await worker.fetch(req(a,attachmentPath(assigned.references[0])),env)).status,404);assert.equal(await (await worker.fetch(req(a,attachmentPath(updated.references[0])),env)).text(),'document');
assert.equal((await act(a,'assign',{...briefData,id:assigned.id},editBrief.data.revision)).status,403);
let deletedBrief=await act(who,'delete',{id:assigned.id},editBrief.data.revision);assert.equal(deletedBrief.status,200);assert.equal((await worker.fetch(req(a,attachmentPath(updated.references[0])),env)).status,404);
console.log('PASS: Multiple photo/reference attachments, private previews and downloads, selective removal, cleanup and manager-only editing.');

// A separately configured management account uses the same shared workspace.
const secondary='secondary@example.com';
assert.equal((await api(secondary)).status,403);
env.DESIGN_HUB_ADDITIONAL_ADMIN_EMAILS=' SECONDARY@example.com ';
let alt=await api(secondary),primary=await api(who);
assert.equal(alt.status,200);assert.equal(alt.data.role,'admin');assert.equal(primary.data.role,'admin');assert.deepEqual(alt.data.db,primary.data.db);
let altRes=await act(secondary,'resource',{title:'Secondary admin test',url:'https://drive.google.com/drive/folders/sample'},alt.data.revision);
assert.equal(altRes.status,200);
let altItem=(await api(who)).data.db.resources.find(r=>r.title==='Secondary admin test');assert(altItem);
assert.equal((await act(who,'removeResource',{id:altItem.id},altRes.data.revision)).status,200);
console.log('PASS: Both configured management accounts access and edit the same shared workspace; unconfigured account denied.');
// Simplified form submits derived title, content and references without a deadline.
let simpleState=await api(who);
let simpleForm=new FormData();
simpleForm.append('action',JSON.stringify({kind:'assign',data:{title:'Simple brief',desc:'Simple brief\nUse approved photos',emp:employee.id,date:'',priority:'Medium',special:false,ref:''},revision:simpleState.data.revision}));
simpleForm.append('file',new File(['photo'],'sample.png',{type:'image/png'}));
let simple=await api(who,'/api/action','POST',simpleForm);
assert.equal(simple.status,200);
let newSimple=simple.data.db.tasks.find(w=>w.title==='Simple brief');assert.equal(newSimple.date,'');assert.equal(newSimple.status,'Pending');assert.equal(newSimple.references.length,1);assert.equal((await worker.fetch(req(a,'/api/file?id='+newSimple.id+'&kind=reference&refId='+encodeURIComponent(newSimple.references[0].fileId)),env)).status,200);
console.log('PASS: Simplified assignment without deadline, securely stored reference, employee download.');

let typeState=await api(who);
let typedData={title:'Carousel assignment',desc:'Carousel brief',emp:employee.id,date:'',priority:'Medium',special:false,workType:'Carousel'};
let typed=await act(who,'assign',typedData,typeState.data.revision);
assert.equal(typed.status,200);
let typedWork=typed.data.db.tasks.find(w=>w.title===typedData.title);
assert.equal(typedWork.workType,'Carousel');
assert.equal((await api(a)).data.db.tasks.find(w=>w.id===typedWork.id).workType,'Carousel');
assert.equal((await act(who,'assign',{...typedData,workType:['Poster','Carousel']},typed.data.revision)).status,400);
let editedType=await act(who,'assign',{...typedData,id:typedWork.id,workType:'Poster'},typed.data.revision);
assert.equal(editedType.status,200);assert.equal(editedType.data.db.tasks.find(w=>w.id===typedWork.id).workType,'Poster');
console.log('PASS: Work type stored and visible to employee, simultaneous selection rejected, type editable.');

let edState=await api(who);
let edCreate=await act(who,'assign',{title:'Edit without metadata',emp:employee.id,date:'2026-12-24',priority:'High',special:true,workType:'Poster'},edState.data.revision);
assert.equal(edCreate.status,200);
let edId=edCreate.data.db.tasks.find(t=>t.title==='Edit without metadata').id;
let edSave=await act(who,'assign',{id:edId,title:'Edited without metadata',emp:employee.id,desc:'Updated brief',special:true,workType:'Poster'},edCreate.data.revision);
assert.equal(edSave.status,200);
let edWork=edSave.data.db.tasks.find(t=>t.id===edId);
assert.equal(edWork.title,'Edited without metadata');assert.equal(edWork.desc,'Updated brief');assert.equal(edWork.date,'2026-12-24');assert.equal(edWork.priority,'High');assert.equal(edWork.special,true);
console.log('PASS: Saving a simplified edit keeps existing deadline and priority metadata, with no team field required.');

// A legacy upload with no later status change is completed; a deliberate reopen remains pending.
let legacyRow=JSON.parse(row.data),legacyUpload=legacyRow.tasks.find(t=>t.id===id);
legacyUpload.status='Pending';legacyUpload.submission.state='Awaiting review';legacyUpload.history.push({text:'Work submitted for review by Arun',at:new Date().toISOString()});row.data=JSON.stringify(legacyRow);
assert.equal((await api(a)).data.db.tasks.find(t=>t.id===id).status,'Completed');
legacyUpload.history.push({text:'Completed → Pending by Arun',at:new Date().toISOString()});row.data=JSON.stringify(legacyRow);
assert.equal((await api(a)).data.db.tasks.find(t=>t.id===id).status,'Pending');
console.log('PASS: Successful submissions auto-complete, including eligible older uploads; explicit reopen remains pending.');


let dateState=await api(who);
let dated=await act(who,'assign',{title:'Dated creative',emp:employee.id,workDate:'2026-12-30',workType:'Poster'},dateState.data.revision);
assert.equal(dated.status,200);
let datedWork=dated.data.db.tasks.find(t=>t.title==='Dated creative');
assert.equal(datedWork.workDate,'2026-12-30');
assert.equal((await api(a)).data.db.tasks.find(t=>t.id===datedWork.id).workDate,'2026-12-30');
assert.equal((await act(who,'assign',{id:datedWork.id,title:'Invalid date',emp:employee.id,workDate:'2026-02-30'},dated.data.revision)).status,400);
let dateEdit=await act(who,'assign',{id:datedWork.id,title:'Dated creative',emp:employee.id,workDate:'2026-12-29'},dated.data.revision);
assert.equal(dateEdit.status,200);
assert.equal(dateEdit.data.db.tasks.find(t=>t.id===datedWork.id).workDate,'2026-12-29');
assert.equal(dateEdit.data.db.tasks.find(t=>t.id===datedWork.id).created,datedWork.created);
console.log('PASS: Selected work date persists, can be edited, rejects invalid calendar dates and leaves original assignment timestamp intact.');

const previewAsk=(email,employeeId,q)=>api(email,'/api/ask?q='+encodeURIComponent(q)+'&previewEmployee='+employeeId);
let actualOwn=await ask(a,'My pending works'),previewOwn=await previewAsk(who,employee.id,'My pending works');
assert.equal(previewOwn.status,200);assert.deepEqual(previewOwn.data,actualOwn.data);
assert.equal((await previewAsk(who,employee.id,'Video edit')).data.items.length,0);
assert.equal((await previewAsk(lead,editor.id,'Pending works')).status,200);
assert.equal((await previewAsk(a,editor.id,'Pending works')).status,403);
assert.equal((await previewAsk(who,employee.id,'Elements')).data.items.length,2);
console.log('PASS: Employee preview search matches actual employee scope, no cross-team preview or employee impersonation.');

let extraState=await api(a);
let extraData={title:'Self-added extra creative',workDate:'2026-12-23',workType:'Poster',desc:'Extra brief'};
assert.equal((await act(a,'extraWork',{...extraData,emp:editor.id},extraState.data.revision)).status,400);
assert.equal((await act(a,'extraWork',{...extraData,workDate:'2026-02-30'},extraState.data.revision)).status,400);
assert.equal((await act(who,'extraWork',extraData,extraState.data.revision)).status,403);
let selfAdded=await act(a,'extraWork',extraData,extraState.data.revision);
assert.equal(selfAdded.status,200);
let extraTask=selfAdded.data.db.tasks.find(t=>t.title===extraData.title);
assert.equal(extraTask.emp,employee.id);assert.equal(extraTask.extra,true);assert.equal(extraTask.status,'Pending');assert.equal(extraTask.unseen,false);
assert.equal((await api(who)).data.db.tasks.find(t=>t.id===extraTask.id).extra,true);
assert.equal((await api(b)).data.db.tasks.some(t=>t.id===extraTask.id),false);
assert((await ask(a,'My extra works')).data.items.some(t=>t.id===extraTask.id));
let submittedExtra=await act(a,'submit',{id:extraTask.id,link:'https://example.com/extra'},selfAdded.data.revision);
assert.equal(submittedExtra.status,200);assert.equal(submittedExtra.data.db.tasks.find(t=>t.id===extraTask.id).status,'Completed');
let extraVideo=await act(videoEmail,'extraWork',{title:'Extra edit',workDate:'2026-12-23'},submittedExtra.data.revision);
assert.equal(extraVideo.status,200);assert.equal(extraVideo.data.db.tasks.find(t=>t.title==='Extra edit').emp,editor.id);
console.log('PASS: Employees add own extra work in either department, management sees it, other employees cannot access it, and submission completes it.');
// Multi-file submission, individually authorized download, replacement and cleanup.
let multiState=await act(a,'extraWork',{title:'Multi-slide carousel',workDate:'2026-12-23',workType:'Carousel'},extraVideo.data.revision);
assert.equal(multiState.status,200);
let multiId=multiState.data.db.tasks.find(t=>t.title==='Multi-slide carousel').id;
let multi=await act(a,'submit',{id:multiId},multiState.data.revision,[new File(['slide-one'],'slide1.png',{type:'image/png'}),new File(['slide-two'],'slide2.png',{type:'image/png'})]);
assert.equal(multi.status,200);
let mt=multi.data.db.tasks.find(t=>t.id===multiId),ids=mt.submission.files.map(f=>f.fileId);
assert.equal(mt.status,'Completed');assert.equal(ids.length,2);assert.equal(mt.submission.fileId,ids[0]);
let second='/api/file?id='+multiId+'&kind=submission&preview=1&subId='+encodeURIComponent(ids[1]);
assert.equal(await (await worker.fetch(req(a,second),env)).text(),'slide-two');
assert.equal((await worker.fetch(req(b,second),env)).status,404);
assert.equal((await worker.fetch(req(who,'/api/file?id='+extraTask.id+'&kind=submission&subId='+encodeURIComponent(ids[1])),env)).status,404);
let returnMulti=await act(who,'changes',{id:multiId,feedback:'Update slides'},multi.data.revision);assert.equal(returnMulti.status,200);
let replacement=await act(a,'submit',{id:multiId},returnMulti.data.revision,[new File(['new-one'],'new1.png'),new File(['new-two'],'new2.png')]);assert.equal(replacement.status,200);
assert(ids.every(id=>!files.has(id)));
let newIds=replacement.data.db.tasks.find(t=>t.id===multiId).submission.files.map(f=>f.fileId);
let removedMulti=await act(who,'delete',{id:multiId},replacement.data.revision);assert.equal(removedMulti.status,200);assert(newIds.every(id=>!files.has(id)));
console.log('PASS: Multi-file carousel submission, auto-completion, scoped download of each file, revision and deletion cleanup.');
let editState=await act(a,'extraWork',{title:'Gallery test',workDate:'2026-12-23',workType:'Poster'},removedMulti.data.revision);
let editId=editState.data.db.tasks.find(t=>t.title==='Gallery test').id;
let editUpload=await act(a,'submit',{id:editId},editState.data.revision,[new File(['keep'],'keep.png'),new File(['remove'],'remove.png')]);
let oldFiles=editUpload.data.db.tasks.find(t=>t.id===editId).submission.files;
assert.equal((await act(b,'deleteSubmission',{id:editId},editUpload.data.revision)).status,404);
assert.equal((await act(b,'editSubmission',{id:editId,title:'Denied'},editUpload.data.revision)).status,404);
let editGallery=await act(a,'editSubmission',{id:editId,title:'Gallery updated',notes:'New notes',removeFiles:[oldFiles[1].fileId]},editUpload.data.revision,new File(['added'],'add.png'));
assert.equal(editGallery.status,200);
let updatedGallery=editGallery.data.db.tasks.find(t=>t.id===editId);
assert.equal(updatedGallery.title,'Gallery updated');assert.equal(updatedGallery.status,'Completed');assert.equal(updatedGallery.submission.notes,'New notes');assert.equal(updatedGallery.submission.files.length,2);assert(files.has(oldFiles[0].fileId));assert(!files.has(oldFiles[1].fileId));
let galleryDeleted=await act(a,'deleteSubmission',{id:editId},editGallery.data.revision);assert.equal(galleryDeleted.status,200);assert.equal(galleryDeleted.data.db.tasks.find(t=>t.id===editId).status,'Pending');assert.equal(galleryDeleted.data.db.tasks.find(t=>t.id===editId).submission,undefined);assert(updatedGallery.submission.files.every(f=>!files.has(f.fileId)));
console.log('PASS: Own-employee gallery edit and delete, other employees denied, selective retention and assignment stays Pending.');
let individual=await act(a,'submit',{id:editId},galleryDeleted.data.revision,[new File(['a'],'first.png',{type:'image/png'}),new File(['b'],'second.png',{type:'image/png'})]);assert.equal(individual.status,200);
let individualFiles=individual.data.db.tasks.find(t=>t.id===editId).submission.files;
assert.equal((await act(b,'removeSubmissionFile',{id:editId,fileId:individualFiles[0].fileId},individual.data.revision)).status,404);
assert.equal((await act(a,'removeSubmissionFile',{id:editId,fileId:'not-a-submitted-file'},individual.data.revision)).status,404);
let oneRemoved=await act(a,'removeSubmissionFile',{id:editId,fileId:individualFiles[0].fileId},individual.data.revision);
assert.equal(oneRemoved.status,200);let oneLeft=oneRemoved.data.db.tasks.find(t=>t.id===editId);assert.equal(oneLeft.status,'Completed');assert.equal(oneLeft.submission.files.length,1);assert.equal(oneLeft.submission.fileId,individualFiles[1].fileId);assert(!files.has(individualFiles[0].fileId));assert(files.has(individualFiles[1].fileId));
let finalRemoved=await act(a,'removeSubmissionFile',{id:editId,fileId:individualFiles[1].fileId},oneRemoved.data.revision);assert.equal(finalRemoved.status,200);let pendingAgain=finalRemoved.data.db.tasks.find(t=>t.id===editId);assert.equal(pendingAgain.status,'Pending');assert.equal(pendingAgain.submission,undefined);assert(!files.has(individualFiles[1].fileId));
console.log('PASS: Individual submitted file removal is authorized, preserves other files and only makes work Pending after final file removal.');
// One account can have two department memberships without sharing work across incharges.
let hybrid=await act(who,'person',{id:1,name:'Arun',teamIds:[1,4],email:a},finalRemoved.data.revision);
assert.equal(hybrid.status,200);
assert.equal(hybrid.data.db.people.filter(p=>p.id===1).length,1);
assert.deepEqual(hybrid.data.db.people.find(p=>p.id===1).teamIds,[1,4]);
let dual=await api(a);assert.deepEqual(dual.data.db.teams.map(t=>t.id),[1,4]);
assert(dual.data.db.tasks.every(w=>w.teamId===1));
let dualAssigned=await act(videoLead,'assign',{emp:1,teamId:4,title:'Hybrid video',workDate:'2026-12-23'},hybrid.data.revision);
assert.equal(dualAssigned.status,200);
let dualVid=dualAssigned.data.db.tasks.find(w=>w.title==='Hybrid video');
assert.equal(dualVid.teamId,4);
assert((await api(lead)).data.db.tasks.some(w=>w.id===dualVid.id));
assert((await api(videoLead)).data.db.tasks.some(w=>w.emp===1&&w.teamId===1));
completeOld(dualVid.id);dualAssigned=await api(lead);assert.equal(dualAssigned.status,200);
assert.equal((await act(lead,'assign',{emp:1,teamId:5,title:'Unauthorized'},dualAssigned.data.revision)).status,403);
assert((await api(a)).data.db.tasks.some(w=>w.id===dualVid.id));
assert.equal((await act(a,'submit',{id:dualVid.id},dualAssigned.data.revision,[new File(['1'],'a.png'),new File(['2'],'b.png')])).status,400);
let dualExtra=await act(a,'extraWork',{title:'Hybrid extra video',teamId:4,workDate:'2026-12-23'},dualAssigned.data.revision);
assert.equal(dualExtra.status,200);
assert.equal(dualExtra.data.db.tasks.find(w=>w.title==='Hybrid extra video').teamId,4);
assert.equal((await act(a,'extraWork',{title:'Unauthorized',teamId:5,workDate:'2026-12-23'},dualExtra.data.revision)).status,403);
assert.equal((await act(who,'person',{id:1,name:'Arun',teamIds:[1],email:a},dualExtra.data.revision)).status,400);
assert.equal((await chatDir(a,'all')).data.department,'all');
assert.equal((await chatDir(a,'video')).data.department,'video');
assert((await ask(lead,'Hybrid video')).data.items.some(w=>w.id===dualVid.id));
assert((await api(lead,'/api/ask?q=Hybrid%20video&previewEmployee=1')).data.items.some(w=>w.id===dualVid.id));
console.log('PASS: Hybrid employee login, work attribution, department access boundaries, extra work, and chat; removal of occupied membership is blocked.');
// Monthly targets: configurable recurring plans, distinct existing file links, and completion validation.
let tstate=await api(who);
let targetConfig=await act(who,'configureTarget',{emp:1,month:'2026-12',unit:'files',goals:[{kind:'Poster',count:1},{kind:'Own Concept Poster',count:1}],repeat:true},tstate.data.revision);
assert.equal(targetConfig.status,200);
assert.equal(targetConfig.data.db.targetDefaults.find(t=>t.emp===1).goals.length,2);
assert.equal((await act(a,'configureTarget',{emp:1,month:'2026-12',goals:[{kind:'Poster',count:1}]},targetConfig.data.revision)).status,403);
let targetWork=await act(a,'extraWork',{title:'Monthly target designs',workDate:'2026-12-23',teamId:1,workType:'Poster'},targetConfig.data.revision);
assert.equal(targetWork.status,200);let tw=targetWork.data.db.tasks.find(t=>t.title==='Monthly target designs');
let targetUpload=await act(a,'submit',{id:tw.id},targetWork.data.revision,[new File(['poster'],'poster.png',{type:'image/png'}),new File(['concept'],'concept.png',{type:'image/png'})]);
assert.equal(targetUpload.status,200);let tf=targetUpload.data.db.tasks.find(t=>t.id===tw.id).submission.files;
let entries=[{workId:tw.id,fileId:tf[0].fileId,kind:'Poster'},{workId:tw.id,fileId:tf[1].fileId,kind:'Own Concept Poster'}];
assert.equal((await act(a,'submitTarget',{month:'2026-12',entries:[entries[0]]},targetUpload.data.revision)).status,400);
assert.equal((await act(a,'saveTarget',{month:'2026-12',entries:[entries[0],{...entries[0],kind:'Own Concept Poster'}]},targetUpload.data.revision)).status,400);
assert.equal((await act(a,'saveTarget',{month:'2027-01',entries},targetUpload.data.revision)).status,400);
let targetDraft=await act(a,'saveTarget',{month:'2026-12',entries:[entries[0]]},targetUpload.data.revision);
assert.equal(targetDraft.status,200);assert.equal(targetDraft.data.db.targetMonths.find(t=>t.emp===1).progress.percent,50);
assert.equal((await api(b)).data.db.targetMonths.some(t=>t.emp===1),false);
let targetSubmit=await act(a,'submitTarget',{month:'2026-12',entries},targetDraft.data.revision);
assert.equal(targetSubmit.status,200);let goal=targetSubmit.data.db.targetMonths.find(t=>t.emp===1);assert.equal(goal.progress.percent,100);assert.equal(goal.progress.status,'Submitted');
assert.equal((await api(who)).data.db.targetMonths.find(t=>t.emp===1).progress.status,'Submitted');
let removeTargetFile=await act(a,'removeSubmissionFile',{id:tw.id,fileId:tf[0].fileId},targetSubmit.data.revision);
assert.equal(removeTargetFile.status,200);let updatedTarget=removeTargetFile.data.db.targetMonths.find(t=>t.emp===1);assert.equal(updatedTarget.progress.percent,100);assert.equal(updatedTarget.progress.status,'Needs update');
let sainul=await act(who,'person',{name:'Sainul Abid',team:1,email:'sainul@example.com'},removeTargetFile.data.revision);assert.equal(sainul.status,200);
let seedTarget=(await api('sainul@example.com')).data.db.targetDefaults[0];assert.deepEqual(seedTarget.goals,[{kind:'Poster',count:45},{kind:'Own Concept Poster',count:5}]);
console.log('PASS: Monthly target plans and recurring defaults, categories, file counts, no double counting, month and employee scope, progress, submit gating, stale submissions and Sainul default.');
const sainulEmail='sainul@example.com',sainulId=sainul.data.db.people.find(p=>p.email===sainulEmail).id;
let fresh=await api(sainulEmail),poster=await act(sainulEmail,'extraWork',{title:'Auto poster',workDate:'2026-12-23',workType:'Poster',teamId:1},fresh.data.revision),autoId=poster.data.db.tasks.find(w=>w.title==='Auto poster').id;
completeOld(autoId);let completed=await api(sainulEmail);
const autoProgress=r=>r.data.db.targetMonths.find(t=>t.emp===sainulId&&t.month==='2026-12')?.progress;
assert.equal(autoProgress(completed).counts[0].done,1);
assert.equal(autoProgress(completed).unsubmittedPoster,1);
assert.equal(autoProgress(await api(who)).counts[0].done,1);
let reopen=await act(sainulEmail,'status',{id:autoId,status:'Pending'},completed.data.revision);
assert.equal(autoProgress(reopen)?.counts[0].done||0,0);
let uploaded=await act(sainulEmail,'submit',{id:autoId},reopen.data.revision,[new File(['1'],'one.png',{type:'image/png'}),new File(['2'],'two.png',{type:'image/png'})]);
assert.equal(autoProgress(uploaded).counts[0].done,2);assert.equal(autoProgress(uploaded).unsubmittedPoster,0);
let concept=uploaded.data.db.tasks.find(w=>w.id===autoId).submission.files[1].fileId;
let classified=await act(sainulEmail,'saveTarget',{month:'2026-12',entries:[{workId:autoId,fileId:concept,kind:'Own Concept Poster'}]},uploaded.data.revision);
assert.equal(autoProgress(classified).counts[0].done,1);assert.equal(autoProgress(classified).counts[1].done,1);
let nextMonth=await act(sainulEmail,'extraWork',{title:'Future poster',workDate:'2027-01-01',workType:'Poster',teamId:1},classified.data.revision);
let futureId=nextMonth.data.db.tasks.find(w=>w.title==='Future poster').id;
completeOld(futureId);let futureDone=await api(sainulEmail);
assert.equal(autoProgress(futureDone).counts[0].done,1);
assert.equal(futureDone.data.db.targetMonths.find(t=>t.month==='2027-01').progress.counts[0].done,1);
console.log('PASS: Regular poster count automatically updates on completion, reopening, multi-file submission and category change; recurring month and management views match.');
assert.deepEqual((await ask(who,'Total members')).data,(await ask(who,'Total employees')).data);
assert(!/\b(employees?|members?)\b/i.test((await ask(a,'Total members')).data.text));

{
 const email='extrahead@example.com';
 const rev=(await api(who)).data.revision;
 assert.equal((await act(a,'addHead',{email},rev)).status,403);
 const added=await act(who,'addHead',{email},rev);
 assert.equal(added.status,200);
 const h=await api(email);
 assert.equal(h.data.role,'admin');
 assert(h.data.heads.includes(email));
 assert.equal((await act(email,'removeHead',{email:who},h.data.revision)).status,403);
 assert.equal((await act(who,'removeHead',{email},h.data.revision)).status,200);
 assert.equal((await api(email)).status,403);
 console.log('PASS: Team Head grant, owner protection and removal');
}

{
 const rev=(await api(who)).data.revision;
 const goals=[{kind:'Video',count:1},{kind:'Own Concept Video',count:2}];
 const plan=await act(who,'configureTarget',{emp:editor.id,month:'2026-12',unit:'works',goals},rev);
 assert.equal(plan.status,200);
 const work=extraVideo.data.db.tasks.find(t=>t.title==='Extra edit');
 const upload=await act(videoEmail,'submit',{id:work.id,link:'https://example.com/concept'},plan.data.revision);
 assert.equal(upload.status,200);
 const saved=await act(videoEmail,'saveTarget',{month:'2026-12',entries:[{workId:work.id,fileId:'',kind:'Own Concept Video'}]},upload.data.revision);
 assert.equal(saved.status,200);
 const progress=saved.data.db.targetMonths.find(t=>t.emp===editor.id&&t.month==='2026-12').progress;
 assert.deepEqual(progress.counts.map(g=>g.done),[0,1]);
 assert.equal(progress.goal,3);
 console.log('PASS: Separate video and own concept video counts');
}

{
 const rev=(await api(who)).data.revision;
 const data={teamId:1,version:0,rows:[{task:'Design',type:'Ad',status:'Pending',link:'https://example.com/post',date:'2026-12-28'}]};
 assert.equal((await act(a,'saveStudioSheet',data,rev)).status,403);
 assert.equal((await act(lead,'saveStudioSheet',{...data,teamId:2},rev)).status,403);
 assert.equal((await act(who,'saveStudioSheet',{...data,rows:[{...data.rows[0],link:'javascript:alert(1)'}]},rev)).status,400);
 const created=await act(lead,'saveStudioSheet',{...data,teamId:4},rev);
 assert.equal(created.status,200);
 assert.equal((await api(who)).data.db.sheets[1].rows[0].task,'Design');
 assert.equal((await api(a)).data.db.sheets,undefined);
 assert.equal((await act(who,'saveStudioSheet',data,created.data.revision)).status,409);
 data.version=1;data.rows[0].status='Completed';
 const edited=await act(who,'saveStudioSheet',data,created.data.revision);
 assert.equal(edited.status,200);
 assert.equal((await api(lead)).data.db.sheets[1].rows[0].status,'Completed');
 assert.equal((await act(who,'saveStudioSheet',{teamId:1,version:2,rows:[]},edited.data.revision)).status,200);
 assert.equal((await api(who)).data.db.sheets[1].rows.length,0);
 console.log('PASS: Team Sheet persistence, access controls, completion, unsafe links, conflict and removal');
}
{
 const sample=JSON.parse(row.data);
 sample.sheets={1:{version:1,rows:[{task:'Poster'}]},4:{version:2,rows:[{task:'Video'}]}};
 row.data=JSON.stringify(sample);
 const combined=(await api(who)).data.db.sheets;
 assert.deepEqual(combined[1].rows.map(r=>r.task),['Poster','Video']);
 assert.equal(combined[4],undefined);
 console.log('PASS: Studio sheet merges both departments');
}
{
 const state=(await api(who)).data;
 const data={teamId:1,version:state.db.sheets[1].version,grid:{title:'Shoot log',columns:[{label:'New name',width:316,kind:'text'},{label:'Notes',width:175,kind:'text'}],heights:[93,48]},rows:[['','Unassigned'],['Video','two\nlines']]};
 assert.equal((await act(a,'saveStudioSheet',data,state.revision)).status,403);
 assert.equal((await act(lead,'saveStudioSheet',{...data,teamId:2},state.revision)).status,403);
 const result=await act(lead,'saveStudioSheet',data,state.revision);
 assert.equal(result.status,200);
 const sheet=(await api(who)).data.db.sheets[1];
 assert.deepEqual(sheet.grid,data.grid);
 assert.deepEqual(sheet.rows,data.rows);
 assert.equal((await act(who,'saveStudioSheet',{...data,version:sheet.version,grid:{...data.grid,heights:[-5,60]}},result.data.revision)).status,400);
 assert.equal((await act(who,'saveStudioSheet',{teamId:1,version:sheet.version,rows:[]},result.data.revision)).status,409);
 console.log('PASS: Editable headings, independent values, layout, access and stale client protection');
}
{
 const snapshot=(await api(who)).data;
 const old=snapshot.db.sheets[1];
 const data={...old,teamId:1};
 data.grid.bands=[{name:'Ads Team',start:0,end:1,color:'#ffffff'}];
 data.grid.menus={columns:[[],['Ad']],rows:[{0:['Completed'],1:[]},{}]};
 data.grid.colors=[{'0':'#aa1122'},{}];
 data.grid.rules=[[],[{value:'ad',color:'#ee1100'}]];
 const res=await act(lead,'saveStudioSheet',data,snapshot.revision);
 assert.equal(res.status,200);
 assert.deepEqual((await api(who)).data.db.sheets[1].grid,data.grid);
 data.version++;
 data.grid.bands.push({name:'Overlap',start:1,end:1,color:'#aa1122'});
 assert.equal((await act(lead,'saveStudioSheet',data,res.data.revision)).status,400);
 data.grid.bands.pop();
 data.grid.menus.rows[0][2]=['Invalid column'];
 assert.equal((await act(lead,'saveStudioSheet',data,res.data.revision)).status,400);
 delete data.grid.menus.rows[0][2];
 data.grid.colors[0]['0']='invalid';
 assert.equal((await act(lead,'saveStudioSheet',data,res.data.revision)).status,400);
 console.log('PASS: Saved cell overrides, value colors and invalid color rejection');
}
{
 const state=(await api(who)).data,base=state.db.sheets[1];
 const second={teamId:1,version:base.version,tab:1,tabName:'March',grid:base.grid,rows:[['Other',''],['','']]};
 const added=await act(lead,'saveStudioSheet',second,state.revision);
 assert.equal(added.status,200);
 const book=added.data.db.sheets[1];
 assert.deepEqual(book.rows,base.rows);
 assert.equal(book.extra[0].tabName,'March');
 const renamed=await act(lead,'saveStudioSheet',{...base,teamId:1,tab:0,version:book.version,tabName:'February'},added.data.revision);
 assert.equal(renamed.status,200);
 assert.deepEqual(renamed.data.db.sheets[1].extra,book.extra);
 assert.equal(renamed.data.db.sheets[1].tabName,'February');
 console.log('PASS: Incharge sheet tabs, independent rows and rename');
}

{
 const state=(await api(who)).data, note={day:'2026-12-30',emp:state.db.people[0].id,note:'Edit and shoot',previous:''};
 assert.equal((await act(a,'dailyNote',note,state.revision)).status,403);
 const saved=await act(who,'dailyNote',note,state.revision);
 assert.equal(saved.status,200);
 assert.equal(saved.data.db.dailyNotes[note.day+':'+note.emp],note.note);
 assert.equal(saved.data.db.tasks.length,state.db.tasks.length);
 assert.equal((await api(a)).data.db.dailyNotes,undefined);
 assert.equal((await act(who,'dailyNote',note,saved.data.revision)).status,409);
 assert.equal((await act(who,'dailyNote',{...note,previous:note.note,note:''},saved.data.revision)).status,200);
}

{
 // Mentor chain: tick on the member -> Student Out target -> gallery upload -> automatic count.
 let rev=(await api(who)).data.revision;
 const mentorEmail='mentor@example.com',month='2027-01',ok=r=>{assert.equal(r.status,200,JSON.stringify(r.data.error));rev=r.data.revision;return r.data.db};
 const goals=[{kind:'Student Out',count:3}],base={batch:'Batch 12',workDate:'2027-01-01',notes:'First project'};
 let db=ok(await act(who,'person',{name:'Mentor One',teamIds:[1,4],email:mentorEmail},rev));
 const id=db.people.find(p=>p.email===mentorEmail).id;
 assert.equal((await act(who,'configureTarget',{emp:id,month,unit:'files',goals},rev)).status,400);
 assert.equal((await act(mentorEmail,'studentOut',{...base,link:'https://example.com/a'},rev)).status,403);
 ok(await act(who,'person',{id,name:'Mentor One',teamIds:[1,4],email:mentorEmail,mentor:true},rev));
 db=ok(await act(who,'person',{id,name:'Mentor One',teamIds:[1,4],email:mentorEmail},rev));
 assert.equal(db.people.find(p=>p.id===id).mentor,true,'older clients keep the mentor tick');
 ok(await act(who,'configureTarget',{emp:id,month,unit:'files',goals:[...goals,{kind:'Poster',count:1}]},rev));
 const progress=db=>db.targetMonths.find(t=>t.emp===id&&t.month===month).progress,done=db=>progress(db).counts.map(g=>g.done);
 for(const bad of [{...base},{...base,batch:' ',link:'https://example.com/a'},{...base,workDate:'2027-02-30',link:'https://example.com/a'},{...base,link:'http://example.com'},{...base,teamId:2,link:'https://example.com/a'}])assert((await act(mentorEmail,'studentOut',bad,rev)).status>=400);
 db=ok(await act(mentorEmail,'studentOut',{...base,link:'https://example.com/a'},rev));
 assert.deepEqual(done(db),[1,0]);
 const png=n=>new File([n],n+'.png',{type:'image/png'});
 // The video team normally takes one file; student outs take several.
 db=ok(await act(mentorEmail,'studentOut',{...base,batch:'Batch 13',teamId:4},rev,[png('a'),png('b')]));
 assert.deepEqual(done(db),[3,0],'student outs never count as posters');
 const out=db.tasks.find(t=>t.title==='Batch 13');
 assert.equal(out.studentOut,true);assert.equal(out.status,'Completed');assert.equal(out.submission.notes,'First project');
 assert.equal((await worker.fetch(req(mentorEmail,'/api/file?id='+out.id+'&kind=submission&subId='+encodeURIComponent(out.submission.files[1].fileId)),env)).status,200);
 assert.equal((await act(b,'deleteSubmission',{id:out.id},rev)).status,404);
 assert.equal((await act(who,'assign',{id:out.id,title:'x',emp:id},rev)).status,400);
 assert.deepEqual(done((await api(who)).data.db),[3,0]);
 ok(await act(who,'configureTarget',{emp:id,month,unit:'files',goals},rev));
 db=ok(await act(mentorEmail,'submitTarget',{month,entries:[]},rev));assert.equal(progress(db).status,'Submitted');
 db=ok(await act(mentorEmail,'deleteSubmission',{id:out.id},rev));
 assert(!db.tasks.some(t=>t.id===out.id));assert.deepEqual(done(db),[1]);assert(!files.has(out.submission.files[0].fileId));
 db=ok(await act(who,'studentOut',{...base,emp:id,link:'https://example.com/b'},rev));
 assert.equal(db.tasks.at(-1).submission.uploadedBy,'Team Leader');assert.equal(db.tasks.at(-1).emp,id);
 assert.equal((await act(who,'studentOut',{...base,emp:1,link:'https://example.com/b'},rev)).status,403);
 console.log('PASS: Mentor tick, Student Out target, batch uploads, automatic count, access limits and deletion.');
}

{
 // Thumbnail is its own work type and target, and never counts as a poster.
 let state=await api(who),rev=state.data.revision;const ok=r=>{assert.equal(r.status,200,JSON.stringify(r.data.error));rev=r.data.revision;return r.data.db};
 let db=ok(await act(who,'person',{name:'Thumb One',teamIds:[1],email:'thumb@example.com'},rev));const emp=db.people.at(-1).id,month='2027-03';
 ok(await act(who,'configureTarget',{emp,month,unit:'files',goals:[{kind:'Poster',count:2},{kind:'Thumbnail',count:2}]},rev));
 db=ok(await act(who,'assign',{title:'YouTube cover',emp,teamId:1,workDate:month+'-01',workType:'Thumbnail',desc:'x'},rev));const w=db.tasks.at(-1);assert.equal(w.workType,'Thumbnail');
 db=ok(await act('thumb@example.com','submit',{id:w.id,link:'https://example.com/t'},rev));
 const done=db=>db.targetMonths.find(t=>t.emp===emp&&t.month===month).progress.counts.map(g=>g.done);assert.deepEqual(done(db),[0,0]);
 assert.equal((await act('thumb@example.com','submitTarget',{month,entries:[{workId:w.id,fileId:'',kind:'Poster'}]},rev)).status,400);
 ok(await act(who,'configureTarget',{emp,month,unit:'files',goals:[{kind:'Thumbnail',count:1}]},rev));
 db=ok(await act('thumb@example.com','submitTarget',{month,entries:[{workId:w.id,fileId:'',kind:'Thumbnail'}]},rev));assert.deepEqual(done(db),[1]);
 ok(await act('thumb@example.com','extraWork',{title:'Extra cover',workDate:month+'-02',workType:'Thumbnail'},rev));
 console.log('PASS: Thumbnail work type, extra work and monthly target.');
}
{
 // Reports read which works were submitted as own concept, including for the team incharge.
 let rev=(await api(who)).data.revision;const ok=r=>{assert.equal(r.status,200,JSON.stringify(r.data.error));rev=r.data.revision;return r.data.db};
 let db=ok(await act(who,'person',{name:'Own One',teamIds:[1],email:'own@example.com'},rev));const emp=db.people.at(-1).id,month='2027-04';
 ok(await act(who,'configureTarget',{emp,month,unit:'works',goals:[{kind:'Own Concept Poster',count:1}]},rev));
 db=ok(await act(who,'assign',{title:'Own idea',emp,teamId:1,workDate:month+'-01',workType:'Poster',desc:'x'},rev));const id=db.tasks.at(-1).id;
 ok(await act('own@example.com','submit',{id,link:'https://example.com/o'},rev));
 ok(await act('own@example.com','submitTarget',{month,entries:[{workId:id,fileId:'',kind:'Own Concept Poster'}]},rev));
 for(const email of [who,lead,'own@example.com']){const plan=(await api(email)).data.db.targetMonths.find(t=>t.emp===emp&&t.month===month);assert.deepEqual(plan.ownWorks,[id],email)}
 console.log('PASS: Own concept works are available to reports.');
}

{
 // Own concept tick: counted at once, in its own target, and falls back to Poster without one.
 let rev=(await api(who)).data.revision;const ok=r=>{assert.equal(r.status,200,JSON.stringify(r.data.error));rev=r.data.revision;return r.data.db};
 const email='tick@example.com',month='2027-05',link='https://example.com/o',last=db=>db.tasks.at(-1);
 let db=ok(await act(who,'person',{name:'Tick One',teamIds:[1,4],email},rev));const emp=db.people.at(-1).id;
 const goals=[{kind:'Poster',count:2},{kind:'Own Concept Poster',count:2},{kind:'Own Concept Video',count:1}],plan=db=>db.targetMonths.find(t=>t.emp===emp&&t.month===month).progress,done=db=>plan(db).counts.map(g=>g.done);
 ok(await act(who,'configureTarget',{emp,month,unit:'works',goals},rev));
 const assign=async(x)=>{const db=ok(await act(who,'assign',{title:'W',emp,teamId:1,workDate:month+'-01',workType:'Poster',desc:'x',...x},rev));return last(db)};
 let first=await assign({ownConcept:true});assert.equal(first.ownConcept,true);
 assert.deepEqual(done(ok(await act(email,'submit',{id:first.id,link},rev))),[0,1,0],'a tick made when assigning is kept');
 let second=await assign({});assert.equal(second.ownConcept,false);
 assert.deepEqual(done(ok(await act(email,'submit',{id:second.id,link,ownConcept:true},rev))),[0,2,0]);
 db=ok(await act(email,'editSubmission',{id:second.id,title:'W',link,ownConcept:false},rev));assert.deepEqual(done(db),[1,1,0]);
 let cover=await assign({workType:'Thumbnail',ownConcept:true,special:true});assert.deepEqual([cover.ownConcept,cover.special],[false,false]);
 assert.equal((await assign({workType:'Carousel',special:true})).special,true);
 let video=await assign({teamId:4,workType:'',ownConcept:true});assert.deepEqual(done(ok(await act(email,'submit',{id:video.id,link},rev))),[1,1,1]);
 // Ticking after the work was linked by hand must not leave the target needing an update.
 ok(await act(who,'configureTarget',{emp,month,unit:'works',goals:goals.map(g=>({...g,count:1}))},rev));
 db=ok(await act(email,'submitTarget',{month,entries:[]},rev));assert.equal(plan(db).status,'Submitted');
 ok(await act(who,'configureTarget',{emp,month,unit:'works',goals:[{kind:'Own Concept Poster',count:1}]},rev));
 db=ok(await act(email,'editSubmission',{id:second.id,title:'W',link,ownConcept:true},rev));assert.deepEqual([done(db),plan(db).invalid],[[2],0]);
 db=ok(await act(who,'configureTarget',{emp,month,unit:'works',goals:[{kind:'Poster',count:3}]},rev));assert.deepEqual(done(db),[2],'without an own concept target it counts as a poster');
 db=ok(await act(email,'extraWork',{title:'Mine',teamId:1,workDate:month+'-02',workType:'Poster',ownConcept:true},rev));assert.equal(last(db).ownConcept,true);
 {
  // An own concept carousel counts once, even when the plan counts every file.
  const month='2027-06',get=db=>db.targetMonths.find(t=>t.emp===emp&&t.month===month).progress,counts=db=>get(db).counts.map(g=>g.done),goal=(unit,...kinds)=>act(who,'configureTarget',{emp,month,unit,goals:kinds.map(kind=>({kind,count:2}))},rev);
  const png=n=>new File([Uint8Array.from([137,80,78,71,13,10,26,10,n])],n+'.png',{type:'image/png'});
  ok(await goal('files','Poster','Own Concept Poster','Carousel'));
  let slides=await assign({workType:'Carousel',workDate:month+'-01',ownConcept:true});assert.equal(slides.ownConcept,true);
  db=ok(await act(email,'submit',{id:slides.id},rev,[png(1),png(2),png(3)]));assert.deepEqual(counts(db),[0,1,0]);
  const files=last(db).submission.files.map(f=>f.fileId),entry=(fileId,kind)=>({workId:slides.id,fileId,kind});
  assert.equal((await act(email,'saveTarget',{month,entries:files.map(f=>entry(f,'Own Concept Poster'))},rev)).status,400);
  db=ok(await act(email,'saveTarget',{month,entries:[entry(files[0],'Own Concept Poster')]},rev));assert.deepEqual(counts(db),[0,1,0]);
  db=ok(await act(email,'editSubmission',{id:slides.id,title:'W',link:'',ownConcept:false},rev));assert.equal(counts(db)[1],0);
  db=ok(await act(email,'saveTarget',{month,entries:files.map(f=>entry(f,'Carousel'))},rev));assert.deepEqual(counts(db),[0,0,3]);
  db=ok(await act(email,'editSubmission',{id:slides.id,title:'W',link:'',ownConcept:true},rev));assert.deepEqual([counts(db),get(db).invalid],[[0,1,0],0],'slides linked earlier move to own concept');
  db=ok(await goal('files','Carousel'));assert.deepEqual(counts(db),[3],'without an own concept target it counts as a carousel');
 }
 console.log('PASS: Own concept tick on assign, upload, edit and extra work, with automatic targets.');
}

{
 // Viewing My Works clears several new works at once, only for their owner; submitting clears them too.
 let rev=(await api(who)).data.revision;const ok=r=>{assert.equal(r.status,200,JSON.stringify(r.data.error));rev=r.data.revision;return r.data.db};
 const email='seen@example.com';let db=ok(await act(who,'person',{name:'Seen One',teamIds:[1],email},rev));const emp=db.people.at(-1).id,ids=[];
 for(let i=0;i<3;i++){db=ok(await act(who,'assign',{title:'N'+i,emp,teamId:1,workDate:'2027-06-01',workType:'Poster',desc:'x'},rev));ids.push(db.tasks.at(-1).id)}
 const fresh=db=>db.tasks.filter(t=>t.emp===emp&&t.unseen).map(t=>t.id);assert.deepEqual(fresh(db),ids);
 assert.deepEqual(fresh(ok(await act(who,'submit',{id:ids[0],link:'https://example.com/n'},rev))),ids.slice(1));
 assert.equal((await act(who,'seenAll',{ids},rev)).status,403);
 ok(await act(a,'seenAll',{ids},rev));assert.deepEqual(fresh((await api(who)).data.db),ids.slice(1),'another member cannot clear them');
 assert.deepEqual(fresh(ok(await act(email,'seenAll',{ids:[ids[1]]},rev))),[ids[2]]);
 assert.deepEqual(fresh(ok(await act(email,'seenAll',{ids},rev))),[]);

 // Read positions are kept per person and never move back or past what has arrived.
 const source=fs.readFileSync('portable/firestore.js','utf8'),me=(await chatDir(a)).data,key='k',thread='t',inboxData={t:{total:9,sent:{k:2},read:{}}};
 const store={runTransaction:fn=>fn({get:async()=>({data:()=>inboxData}),set:(_,v)=>Object.assign(inboxData.t.read,v.t.read)})};
 const read=Function('db','inbox','return ({'+source.slice(source.indexOf('async chatRead('),source.indexOf('async chatMessage('))+'}).chatRead')(store,{});
 await read(thread,key,3);assert.equal(inboxData.t.read.k,3);await read(thread,key,1);assert.equal(inboxData.t.read.k,3);await read(thread,key,99);assert.equal(inboxData.t.read.k,7);await read('none',key,1);
 const contact=me.personal[0].thread,calls=[];const post=(user,body)=>api(user,'/api/chat?department=design','POST',JSON.stringify(body),'application/json');
 env.DB.chatRead=async(...x)=>calls.push(x);
 assert.equal((await post(a,{action:'read',thread:contact,incoming:4})).status,200);assert.deepEqual([calls[0][0],calls[0][2]],[contact,4]);
 assert.equal((await post(a,{action:'read',thread:contact,incoming:0})).status,400);assert.equal((await post('seen@example.com',{action:'read',thread:contact,incoming:4})).status,403);assert.equal(calls.length,1);
 delete env.DB.chatRead;
 console.log('PASS: New works clear when viewed or submitted, and chat read positions are shared safely.');
}

{
 // Each team has its own targets; incharges change only their own team, members only see them.
 let rev=(await api(who)).data.revision;const ok=r=>{assert.equal(r.status,200,JSON.stringify(r.data.error));rev=r.data.revision;return r.data.db},month='2027-07';
 const leadId=Number((await api(lead)).data.role.slice(5)),state=(await api(who)).data.db,mine=state.teams.find(t=>t.id===leadId),other=state.teams.find(t=>t.name!==mine.name);
 const add=(user,x)=>act(user,'teamTarget',{month,name:'Reels',teamId:0,count:10,...x},rev);
 let db=ok(await add(who,{}));const all=db.teamTargets.at(-1);assert.deepEqual([all.name,all.teamId,all.count,all.done,all.canEdit],['Reels',0,10,0,true]);
 for(const bad of [{name:' '},{count:0},{count:1.5},{month:'2027-13'}])assert.equal((await add(who,bad)).status,400);
 assert.equal((await add(a,{})).status,403);assert.equal((await add(lead,{})).status,403);assert.equal((await add(lead,{teamId:other.id})).status,403);
 db=ok(await add(lead,{name:'Showcase',teamId:leadId}));const own=db.teamTargets.at(-1);assert.equal(own.team,mine.name);assert.equal(db.teamTargets.find(t=>t.id===all.id).canEdit,false);
 db=ok(await add(who,{name:'Hidden',teamId:other.id}));const hidden=db.teamTargets.at(-1);
 for(const kind of ['teamTargetWorks','teamTargetDelete']){assert.equal((await act(lead,kind,{id:hidden.id,works:[]},rev)).status,403);assert.equal((await act(a,kind,{id:own.id,works:[]},rev)).status,403)}
 const member=state.people.find(p=>p.email&&[p.team,...(p.teamIds||[])].every(id=>state.teams.find(t=>t.id===id)?.name===mine.name));
 const seen=(await api(member.email)).data.db.teamTargets.filter(t=>t.month===month);assert.deepEqual(seen.map(t=>[t.name,t.done,t.canEdit]),[['Reels',0,false],['Showcase',0,false]]);
 ok(await act(who,'teamTarget',{id:own.id,name:'Showcase 2',teamId:leadId,count:5},rev));
 db=ok(await act(who,'teamTargetCopy',{month:'2027-08',from:month},rev));assert.deepEqual(db.teamTargets.filter(t=>t.month==='2027-08').map(t=>[t.name,t.done]),[['Reels',0],['Showcase 2',0],['Hidden',0]]);
 assert.equal((await act(who,'teamTargetCopy',{month:'2027-08',from:month},rev)).status,400);
 db=ok(await act(who,'teamTargetDelete',{id:hidden.id},rev));assert(!db.teamTargets.some(t=>t.id===hidden.id));assert.equal(new Set(db.teamTargets.map(t=>t.id)).size,db.teamTargets.length);
 console.log('PASS: Team targets are added, updated, copied and protected by team.');
}

{
 // Automatic team targets follow completed works by type, team and month.
 let rev=(await api(who)).data.revision;const ok=r=>{assert.equal(r.status,200,JSON.stringify(r.data.error));rev=r.data.revision;return r.data.db},month='2027-09',link='https://example.com/a';
 const teams=(await api(who)).data.db.teams,one=teams.find(t=>t.id===1),two=teams.find(t=>t.name!==one.name&&t.department!=='video');
 const email='auto@example.com',emps=[];for(const [teamId,mail] of [[1,email],[two.id,'auto2@example.com']])emps.push(ok(await act(who,'person',{name:'Auto '+teamId,teamIds:[teamId],email:mail,mentor:true},rev)).people.at(-1).id);
 const target=(auto,teamId)=>act(who,'teamTarget',{month,name:auto,teamId,count:10,auto},rev);
 for(const [auto,team] of [['Poster',1],['Poster',0],['Own Concept Poster',1],['Carousel',1],['All works',1],['Student Out',1]])ok(await target(auto,team));
 assert.equal((await target('Nonsense',1)).status,400);
 const done=db=>db.teamTargets.filter(t=>t.month===month).map(t=>t.done);
 const work=async(emp,teamId,x,submit=true)=>{const id=ok(await act(who,'assign',{title:'W',emp,teamId,workDate:month+'-05',workType:'Poster',desc:'x',...x},rev)).tasks.at(-1).id;return submit?ok(await act(who,'submit',{id,link},rev)):null};
 await work(emps[0],1,{},false);assert.deepEqual(done(await work(emps[0],1,{})),[1,1,0,0,1,0],'pending works are not counted');
 await work(emps[0],1,{workDate:'2027-10-01'});await work(emps[0],1,{ownConcept:true});await work(emps[0],1,{workType:'Carousel'});await work(emps[0],1,{title:'Covers (3 designs)'});
 let db=await work(emps[1],two.id,{});assert.deepEqual(done(db),[4,5,1,1,6,0]);
 db=ok(await act(email,'studentOut',{batch:'1',workDate:month+'-06',link},rev));
 assert.deepEqual(done(db),[4,5,1,1,6,1],'a member sees whole-team counts');
 const id=db.teamTargets.find(t=>t.month===month).id;assert.equal((await act(who,'teamTargetWorks',{id,works:[]},rev)).status,400);
 db=ok(await act(who,'teamTarget',{id,name:'Poster',teamId:1,count:10,auto:''},rev));assert.equal(done(db)[0],0);
 db=ok(await act(who,'teamTargetCopy',{month:'2027-10',from:month},rev));assert.equal(db.teamTargets.find(t=>t.month==='2027-10'&&t.auto==='Poster').done,1);
 {
  // Each team writes its own list of targets, saved together.
  const month='2027-11',add=(who,teamId,items)=>act(who,'teamTarget',{month,teamId,items},rev),names=db=>db.teamTargets.filter(t=>t.month===month).map(t=>[t.name,t.count,t.done,t.auto]);
  let db=ok(await add(who,1,[{name:'PLACEMENT POSTERS',count:6},{name:'MONTH RECAP',count:1}]));assert.deepEqual(names(db),[['PLACEMENT POSTERS',6,0,''],['MONTH RECAP',1,0,'']]);
  assert.equal((await add(who,1,[{name:'Fine',count:1},{name:'',count:2}])).status,400);assert.equal((await add(who,1,[])).status,400);assert.equal((await add(email,1,[{name:'x',count:1}])).status,403);
  assert.equal(names((await api(who)).data.db).length,2,'a list with a mistake saves nothing');
  const id=db.teamTargets.find(t=>t.name==='MONTH RECAP').id;db=ok(await act(who,'teamTarget',{id,teamId:1,name:'MONTH RECAP VIDEO',count:2,auto:''},rev));assert.deepEqual(names(db)[1],['MONTH RECAP VIDEO',2,0,'']);
  // Works are put in a target from its box, or while assigning them; only completed ones count.
  const [posters,recap]=db.teamTargets.filter(t=>t.month===month).map(t=>t.id),counts=db=>names(db).map(x=>x[2]),date=month+'-05';
  const first=ok(await act(who,'assign',{title:'P1',emp:emps[0],teamId:1,workDate:date,workType:'Poster',desc:'x',teamTarget:posters},rev)).tasks.at(-1);assert.equal(first.teamTarget,posters);
  assert.deepEqual(counts((await api(who)).data.db),[0,0],'a pending work waits');
  db=ok(await act(email,'submit',{id:first.id,link},rev));assert.deepEqual(counts(db),[1,0],'submitting counts it by itself');
  await work(emps[0],1,{workDate:date});const second=(await api(who)).data.db.tasks.at(-1).id;
  await work(emps[1],two.id,{workDate:date});const foreign=(await api(who)).data.db.tasks.at(-1).id;
  assert.equal((await act(who,'teamTargetWorks',{id:recap,works:[foreign]},rev)).status,400);assert.equal((await act(who,'teamTargetWorks',{id:recap,works:[999999]},rev)).status,400);assert.equal((await act(email,'teamTargetWorks',{id:recap,works:[second]},rev)).status,403);
  assert.deepEqual(counts(ok(await act(who,'teamTargetWorks',{id:posters,works:[first.id,second]},rev))),[2,0]);
  assert.deepEqual(counts(ok(await act(who,'teamTargetWorks',{id:recap,works:[second]},rev))),[1,1],'a work is in one target only');
  const edit=x=>act(who,'assign',{id:first.id,title:'P1',emp:emps[0],teamId:1,workType:'Poster',desc:'x',...x},rev);
  assert.deepEqual(counts(ok(await edit({}))),[1,1],'editing keeps the target');assert.equal((await edit({workDate:'2027-12-01',teamTarget:posters})).status,400);
  assert.deepEqual(counts(ok(await edit({workDate:'2027-12-01'}))),[0,1],'another month leaves the target');
  db=ok(await act(who,'teamTargetDelete',{id:recap},rev));assert.equal(db.tasks.find(w=>w.id===second).teamTarget,0);
 }
 console.log('PASS: Automatic team targets count completed works by type, team and month.');
}

{
 // Posting ticks: posters go straight to Posted, videos need the thumbnail first.
 let rev=(await api(who)).data.revision;const ok=r=>{assert.equal(r.status,200,JSON.stringify(r.data.error));rev=r.data.revision;return r.data.db},link='https://example.com/p';
 const teams=(await api(who)).data.db.teams,video=teams.find(t=>t.department==='video'),email='post@example.com';
 const emp=ok(await act(who,'person',{name:'Post One',teamIds:[1,video.id],email},rev)).people.at(-1).id;
 const add=async(teamId,x={})=>ok(await act(who,'assign',{title:'P',emp,teamId,workDate:'2027-04-02',workType:teamId===1?'Poster':'',desc:'x',...x},rev)).tasks.at(-1).id;
 const tick=(id,step,done=true,user=who)=>act(user,'posting',{id,step,done,link},rev),submit=async id=>ok(await act(who,'submit',{id,link},rev)),steps=(db,id)=>Object.keys(db.tasks.find(w=>w.id===id).posting||{});
 const poster=await add(1),clip=await add(video.id),thumb=await add(1,{workType:'Thumbnail'});
 assert.equal((await tick(poster,'posted')).status,400,'pending work cannot be posted');
 for(const id of [poster,clip,thumb])await submit(id);
 assert.equal((await tick(poster,'posted',true,email)).status,403);assert.equal((await tick(poster,'thumbnail')).status,400);assert.equal((await tick(thumb,'posted')).status,400);assert.equal((await tick(poster,'other')).status,400);
 const saved=ok(await tick(poster,'posted')).tasks.find(w=>w.id===poster).posting.posted;assert.match(saved.day,/^\d{4}-\d{2}-\d{2}$/);assert(saved.by);
 assert.deepEqual(steps(ok(await tick(poster,'posted',false)),poster),[]);
 const post=(id,x)=>act(who,'posting',{id,step:'posted',done:true,...x},rev),posted=db=>db.tasks.find(w=>w.id===clip).posting.posted;
 for(const bad of [{},{link:''},{link:'instagram'},{link:'javascript:alert(1)'},{day:'2026-02-31'},{day:'2999-01-01'}])assert.equal((await post(clip,bad)).status,400);
 let info=posted(ok(await post(clip,{link:' https://www.instagram.com/p/abc/ ',day:'2026-05-04'})));assert.deepEqual([info.link,info.day],['https://www.instagram.com/p/abc/','2026-05-04']);
 info=posted(ok(await post(clip,{})));assert.deepEqual([info.link,info.day],['https://www.instagram.com/p/abc/','2026-05-04'],'details stay unless changed');
 assert.equal((await post(clip,{link:''})).status,400,'a posted work keeps a link');


 // A thumbnail work names its video and finishes that step when it is submitted.
 const film=await add(video.id);await submit(film);const forFilm=x=>act(who,'assign',{title:'T',emp,teamId:1,workDate:'2027-04-03',workType:'Thumbnail',desc:'x',forVideo:film,...x},rev);
 assert.equal((await forFilm({forVideo:poster})).status,400);assert.equal((await forFilm({forVideo:999999})).status,400);
 assert.equal(ok(await forFilm({workType:'Poster'})).tasks.at(-1).forVideo,0,'only thumbnails are linked');
 let now=ok(await forFilm({}));const art=now.tasks.at(-1).id,filmOf=db=>db.tasks.find(w=>w.id===film);assert.deepEqual([now.tasks.at(-1).forVideoTitle,filmOf(now).thumbnailWork.status],['P','Pending']);
 now=await submit(art);assert.equal(filmOf(now).thumbnailWork.status,'Completed');
 assert.deepEqual(steps(ok(await tick(film,'posted')),film),['posted']);
 assert.equal(ok(await act(who,'assign',{id:art,title:'T2',emp,teamId:1,workType:'Thumbnail',desc:'x'},rev)).tasks.find(w=>w.id===art).forVideo,film,'editing keeps the video');
 const stored=filmOf((await api(email)).data.db);assert.equal(stored.thumbnailWork.id,art);
 assert.equal(ok(await act(who,'delete',{id:film},rev)).tasks.find(w=>w.id===art).forVideo,0);

 // The thumbnail work can also be chosen from the video's row.
 const reel=await add(video.id),other=await add(video.id),choose=(id,work,user=who)=>act(user,'videoThumbnail',{id,work},rev),linkOf=(db,id)=>db.tasks.find(w=>w.id===id).thumbnailWork?.id;
 assert.equal((await choose(reel,art,email)).status,403);assert.equal((await choose(reel,poster)).status,400);assert.equal((await choose(poster,art)).status,400);assert.equal((await choose(reel,999999)).status,400);
 assert.equal(linkOf(ok(await choose(reel,art)),reel),art);const moved=ok(await choose(other,art));assert.deepEqual([linkOf(moved,reel),linkOf(moved,other)],[undefined,art],'a thumbnail belongs to one video');
 assert.equal(linkOf(ok(await choose(other,0)),other),undefined);
 console.log('PASS: Posting ticks follow the poster and video steps.');
}

{
 // A deadline is optional and can be added, changed and cleared.
 let rev=(await api(who)).data.revision;const ok=r=>{assert.equal(r.status,200,JSON.stringify(r.data.error));rev=r.data.revision;return r.data.db},p=(await api(who)).data.db.people.find(p=>p.team===1);
 const save=x=>act(who,'assign',{title:'Due',emp:p.id,teamId:1,workDate:'2027-04-02',workType:'Poster',desc:'x',...x},rev);
 const work=ok(await save({date:'2027-04-05'})).tasks.at(-1);assert.equal(work.date,'2027-04-05');const now=db=>db.tasks.find(w=>w.id===work.id).date;
 assert.equal(now(ok(await save({id:work.id,date:'2027-04-09'}))),'2027-04-09');assert.equal(now(ok(await save({id:work.id,date:''}))),'');assert.equal((await save({date:'soon'})).status,400);
 console.log('PASS: Work deadlines are added, changed and cleared.');
}

{
 // Start fresh removes every work and its files, and keeps people and targets. Runs last.
 const before=(await api(who)).data,keep=db=>[db.people,db.teams,db.resources,db.targetDefaults,db.targetMonths.map(t=>[t.emp,t.month,t.goals]),db.teamTargets.map(t=>[t.id,t.name,t.count])],upTo=Math.max(...before.db.tasks.map(t=>t.id));
 let rev=before.revision;const clear=(user,x)=>act(user,'clearWorks',{confirm:'DELETE',upTo,...x},rev);
 assert.equal((await clear(lead)).status,403);assert.equal((await clear(a)).status,403);assert.equal((await clear(who,{confirm:'yes'})).status,400);assert.equal((await clear(who,{upTo:0})).status,400);
 assert.equal((await api(who)).data.db.tasks.length,before.db.tasks.length);
 let now=before,rounds=0;while(now.db.tasks.length&&rounds<200){const r=await clear(who);assert.equal(r.status,200,JSON.stringify(r.data.error));assert(r.data.db.tasks.length<now.db.tasks.length);now=r.data;rev=now.revision;rounds++}
 assert.equal(now.db.tasks.length,0);assert.deepEqual(keep(now.db),keep(before.db));assert(now.db.teamTargets.every(t=>t.done===0));assert(now.db.targetMonths.every(t=>!t.entries.length&&!t.submittedAt));
 const p=now.db.people.find(p=>p.team===1),add=async()=>{const r=await act(who,'assign',{title:'Fresh',emp:p.id,teamId:1,workDate:'2027-05-01',workType:'Poster',desc:'x'},rev);assert.equal(r.status,200);rev=r.data.revision;return r.data.db.tasks};
 const fresh=(await add())[0].id;assert(fresh>upTo,'new works never reuse an old number');
 const r=await clear(who);assert.deepEqual(r.data.db.tasks.map(t=>t.id),[fresh],'works added later stay');
 console.log('PASS: Starting fresh deletes all works and keeps people and targets.');
}

{
 // Pages open fast: versioned files are kept by the browser, unchanged state is not sent again, previews are cached.
 const get=async(path,user=who)=>worker.fetch(req(user,path),env),html=await (await get('/')).text(),version=html.match(/app\.js\?v=(\w+)"/)[1];assert(html.includes('style.css?v='+version));
 assert.match((await get('/app.js?v='+version)).headers.get('cache-control'),/immutable/);assert.match((await get('/employee/style.css?v='+version)).headers.get('cache-control'),/immutable/);
 for(const path of ['/app.js','/app.js?v=old'])assert.equal((await get(path)).headers.get('cache-control'),'no-store');assert.equal((await get('/')).headers.get('cache-control'),'no-cache');
 const state=await (await get('/api/state')).json();
 assert.deepEqual(await (await get('/api/state?light=1&since='+state.revision+'&role=admin')).json(),{unchanged:true,revision:state.revision,role:'admin'});
 for(const query of ['since='+(state.revision-1)+'&role=admin','since='+state.revision+'&role=emp:1'])assert((await (await get('/api/state?'+query)).json()).db);
 let rev=state.revision;const p=state.db.people.find(p=>p.team===1),file=new File([Uint8Array.from([137,80,78,71,13,10,26,10])],'c.png',{type:'image/png'});
 let r=await act(who,'assign',{title:'Cache',emp:p.id,teamId:1,workDate:'2027-05-02',workType:'Poster',desc:'x'},rev);const id=r.data.db.tasks.at(-1).id;r=await act(who,'submit',{id},r.data.revision,file);
 const f=r.data.db.tasks.find(w=>w.id===id).submission.files[0].fileId,url='/api/file?id='+id+'&kind=submission&subId='+encodeURIComponent(f);
 const view=await get(url+'&preview=1&thumb=1');assert.equal(view.status,200);assert.match(view.headers.get('cache-control'),/^private, max-age/);assert.equal(view.headers.get('vary'),'Cookie');
 assert.equal((await get(url)).headers.get('cache-control'),'private, no-store');assert.equal((await get(url+'&preview=1&thumb=1','stranger@example.com')).status,403);
 const plain=env.BUCKET.thumb;env.BUCKET.thumb=async()=>Buffer.from('small');const small=await get(url+'&preview=1&thumb=1');assert.equal(small.headers.get('content-type'),'image/webp');assert.equal(await small.text(),'small');
 env.BUCKET.thumb=async()=>{throw Error('no')};assert.equal((await get(url+'&preview=1&thumb=1')).headers.get('content-type'),'image/png','the original is used when a small copy fails');env.BUCKET.thumb=plain;
 console.log('PASS: Cached files, unchanged state and picture previews.');
}
