const STATES=['Pending','Completed'], PRIORITIES=['Low','Medium','High'];
const MAX=20*1024*1024, EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const iso=()=>new Date().toISOString(), date=(n=0)=>{let d=new Date();d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
const lower=v=>String(v||'').trim().toLowerCase(), trim=(v,n=1000)=>String(v||'').trim().slice(0,n);
const safeLink=v=>{if(!v)return '';try{let u=new URL(v);if(['https:','http:'].includes(u.protocol))return u.href}catch{}throw new HttpError(400,'Use a valid HTTP or HTTPS link.')};
function sharedLinks(value,limit=12){
  const links=String(value||'').split(/\r?\n/).map(v=>v.trim()).filter(Boolean);
  if(links.length>limit)err(400,'Too many links. Maximum: '+limit);
  return [...new Set(links.map(v=>{
    if(v.length>4096||!/^https:\/\//i.test(v)||/\s/.test(v))err(400,'Enter one HTTPS URL per line.');
    const url=new URL(safeLink(v));
    if(url.username||url.password)err(400,'Remove credentials from the URL.');
    return url.href;
  }))];
}
class HttpError extends Error{constructor(code,msg){super(msg);this.code=code}}
const err=(code,msg)=>{throw new HttpError(code,msg)};
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const identity=req=>{let id=req.headers.get('oai-authenticated-user-id'),email=lower(req.headers.get('oai-authenticated-user-email'));return id&&email?{id,email}:null};
const adminEmails=(env,db)=>[...new Set([env.DESIGN_HUB_OWNER_EMAIL,...Array.isArray(db?.teamHeads)?db.teamHeads:String(env.DESIGN_HUB_ADDITIONAL_ADMIN_EMAILS||'').split(/[,;\s]+/)].map(lower).filter(e=>EMAIL.test(e)))];
const owner=(u,env,db)=>!!u&&adminEmails(env,db).includes(u.email);
function seed(){let teams=[{id:1,name:'Learners Studio',lead:'Incharge 01',email:''},{id:2,name:'Brand Studio',lead:'Incharge 02',email:''},{id:3,name:'Ad Studio',lead:'Incharge 03',email:''}],people=[{id:1,name:'Arun',team:1},{id:2,name:'Rahul',team:1},{id:3,name:'Anjali',team:2},{id:4,name:'Akhil',team:2},{id:5,name:'Nisha',team:3}].map(x=>({...x,email:'',sample:true})),tasks=[['Christmas Poster',1,'Pending','High',true,2],['Instagram Creative',1,'Completed','Medium',false,-1],['Brochure Design',2,'Pending','Medium',false,4],['Logo Concepts',2,'Pending','Low',false,2],['New Year Poster',3,'Pending','High',true,7],['Campaign Creative',3,'Completed','Medium',false,-1],['Urgent Client Poster',4,'Pending','High',false,1],['YouTube Thumbnail',4,'Completed','Low',false,0],['Certificate Design',5,'Completed','Medium',false,-1],['Admission Campaign',5,'Pending','High',false,3],['Study Material Layout',5,'Pending','Medium',false,6],['Academic Poster',5,'Pending','Low',false,8]].map((a,i)=>({id:i+1,title:a[0],emp:a[1],status:a[2],priority:a[3],special:a[4],date:date(a[5]),by:'Team Leader',desc:'Sample work',ref:'',file:null,created:iso(),history:[{text:'Sample work assigned by Team Leader',at:iso()}],sample:true}));return {teams,people,tasks,nextPerson:6,nextTask:13}}
function ensureDepartments(db){if(!Array.isArray(db.resources))db.resources=[{id:1,title:'Logos',description:'Shared logo assets',url:'https://drive.google.com/drive/folders/1wWGN8qGODdx70L7ik-6Cb_4PYgWgx_lB?usp=sharing'},{id:2,title:'Photos',description:'Shared photo assets',url:'https://drive.google.com/drive/folders/1Wt0o_uoaPceieBg0Ytb-gUR395aK5yUP?usp=sharing'}];if(!Number.isSafeInteger(db.nextResource))db.nextResource=Math.max(0,...db.resources.map(r=>r.id))+1;const categories=['Learners Studio','Brand Studio','Ad Studio'],oldNames={'Team Ads':'Brand Studio','Academic Works':'Ad Studio'};for(let t of db.teams){if(!t.department)t.department='design';if(t.id>=1&&t.id<=6)t.name=categories[(t.id-1)%3]}for(let i=0;i<categories.length;i++){let id=i+4;if(!db.teams.some(t=>t.id===id))db.teams.push({id,name:categories[i],lead:'Video Incharge '+String(i+1).padStart(2,'0'),email:'',department:'video'})}for(let w of db.tasks){if(!w.teamId)w.teamId=pBy(db,w.emp)?.team;if(w.status==='In Progress'||w.status==='Review')w.status='Pending';if(w.submission&&Object.hasOwn(oldNames,w.submission.team))w.submission.team=oldNames[w.submission.team];if(w.status==='Pending'&&w.submission?.state==='Awaiting review'&&String(w.history?.at(-1)?.text||'').startsWith('Work submitted for review by '))w.status='Completed'}ensureTargets(db);
 // Keep one sign-in on the studio's primary team. Do not grant a second legacy address broader rights.
 for(const studio of db.teams.filter(t=>t.department==='design')){
  for(const sibling of db.teams.filter(t=>t.name===studio.name&&t.id!==studio.id)){
   if(!studio.email&&sibling.email){studio.email=sibling.email;studio.lead=sibling.lead}
   sibling.email='';sibling.lead=studio.lead;
  }
 }
 // Keep one sheet per studio. Merge earlier department sheets once, without changing assignments.
 if(db.sheets)for(const t of db.teams){
  const key=studioKey(db,t);
  if(key===t.id||!db.sheets[t.id])continue;
  const a=db.sheets[key],b=db.sheets[t.id];
  db.sheets[key]={version:Math.max(a?.version||0,b.version)+1,rows:[...(a?.rows||[]),...b.rows]};
  delete db.sheets[t.id];
 }
 return db}
async function load(env){let row=await env.DB.prepare('SELECT revision, data FROM workspace_state WHERE id = 1').first();if(!row){await env.DB.prepare('INSERT OR IGNORE INTO workspace_state (id, revision, data) VALUES (1, 0, ?)').bind(JSON.stringify(seed())).run();row=await env.DB.prepare('SELECT revision, data FROM workspace_state WHERE id = 1').first()}if(!row)err(503,'Unable to initialize workspace.');return {db:ensureDepartments(JSON.parse(row.data)),revision:Number(row.revision)}}
const pBy=(db,id)=>db.people.find(p=>p.id===Number(id)),tBy=(db,id)=>db.teams.find(t=>t.id===Number(id)),wBy=(db,id)=>db.tasks.find(t=>t.id===Number(id));
const personTeams=p=>p?(p.teamIds?.length?p.teamIds:[p.team]):[],workTeam=(db,w)=>w?.teamId||pBy(db,w?.emp)?.team;
function membership(db,u,env){if(!u)err(401,'Sign in to access Multimedia Hub.');if(owner(u,env,db))return {role:'admin',heads:adminEmails(env,db),name:'Team Leader',email:u.email};let lead=db.teams.find(t=>t.email&&lower(t.email)===u.email);if(lead)return {role:'lead:'+lead.id,name:lead.lead,team:lead.id,studioIds:db.teams.filter(t=>t.name===lead.name).map(t=>t.id),email:u.email};let p=db.people.find(p=>p.email&&lower(p.email)===u.email);if(p)return {role:'emp:'+p.id,name:p.name,team:p.team,emp:p.id,email:u.email};err(403,'Your email is not configured in Multimedia Hub. Ask your Team Leader to add your login email in Settings and invite you to the site.')}
const admin=m=>m.role==='admin',employee=m=>m.role.startsWith('emp:'),manager=m=>!employee(m);
// Write scope and employee impersonation stay restricted to the assigned team.
const seesPerson=(m,p)=>p&&(admin(m)||personTeams(p).some(id=>m.studioIds?.includes(id))||m.emp===p.id);
const seesWork=(db,m,w)=>w&&(admin(m)||m.emp===w.emp||m.studioIds?.includes(workTeam(db,w)));
function visible(db,m,revision){let people=db.people.filter(p=>manager(m)||seesPerson(m,p)).map(p=>admin(m)?p:(({email,...rest})=>rest)(p));let teams=db.teams.filter(t=>manager(m)||m.team===t.id||employee(m)&&personTeams(pBy(db,m.emp)).includes(t.id)).map(t=>admin(m)?t:(({email,...rest})=>rest)(t));return {...(admin(m)?{heads:m.heads}:{}),db:{...(manager(m)?{sheets:db.sheets||{},dailyNotes:db.dailyNotes||{}}:{}),teams,people,tasks:db.tasks.filter(w=>manager(m)||seesWork(db,m,w)).map(w=>withVideoLink(db,w)),resources:db.resources,teamTargets:visibleTeamTargets(db,m),...visibleTargets(db,m)},role:m.role,name:m.name,email:m.email,revision}}
const record=(w,text)=>w.history.push({text,at:iso()});
function expectedEmail(db,email,env,skipKind,skipId){let e=lower(email);if(!e)return '';if(!EMAIL.test(e))err(400,'Enter a valid login email.');if(adminEmails(env,db).includes(e))err(400,'The Team Leader email is already in use.');if(db.people.some(x=>!(skipKind==='person'&&x.id===skipId)&&lower(x.email)===e)||db.teams.some(x=>!(skipKind==='team'&&x.id===skipId)&&lower(x.email)===e))err(400,'That login email is already assigned.');return e}
// Files the hosting layer has already verified in storage (sent there directly by the browser).
const directFiles=env=>(env.DIRECT_FILES||[]).map(f=>({...f,arrayBuffer(){throw Error('Stored file')}}));
const uploadSize=files=>files.reduce((n,f)=>n+(f.direct?0:f.size),0);
async function discard(env,created){for(const id of created){const f=created.direct?.get(id);await (f?env.BUCKET.release(id,f):env.BUCKET.delete(id)).catch(()=>{})}}
async function storeFile(env,file,kind,created){if(!(file&&typeof file.arrayBuffer==='function'&&file.size))return null;if(!file.direct&&file.size>MAX)err(400,'Maximum file size is 20 MB.');let id=kind+'/'+crypto.randomUUID(),name=trim(file.name,200)||'design-file',type=trim(file.type,100)||'application/octet-stream';if(file.direct){created.push(id);(created.direct??=new Map()).set(id,file.direct);await env.BUCKET.adopt(id,file.direct)}else{await env.BUCKET.put(id,file.stream(),{filename:name,httpMetadata:{contentType:type}});created.push(id)}return {fileId:id,name,type,size:file.size}}
function reviewContent(w,m){if(!w.submission||w.submission.state!=='Awaiting review'||!manager(m))err(403,'This submission is not awaiting your review.')}
function photoDriveLink(value){if(!String(value||'').trim())return '';try{let u=new URL(String(value).trim());if(u.protocol==='https:'&&u.hostname==='drive.google.com'&&!u.username&&!u.password&&(/^\/file\/d\/[A-Za-z0-9_-]+(?:\/|$)/.test(u.pathname)||u.pathname==='/open'&&/^[A-Za-z0-9_-]+$/.test(u.searchParams.get('id')||'')||/^\/drive\/(?:u\/\d+\/)?folders\/[A-Za-z0-9_-]+(?:\/|$)/.test(u.pathname)))return u.href}catch{}err(400,'Enter a valid Google Drive file or folder share link (https://drive.google.com/...).')}
const submissionFiles=w=>Array.isArray(w?.submission?.files)?w.submission.files:w?.submission?.fileId?[w.submission]:[];
const referenceFiles=w=>Array.isArray(w?.references)?w.references:w?.file?.fileId?[w.file]:[];
const targetKinds=['Poster','Own Concept Poster','Carousel','Thumbnail','Video','Own Concept Video','Student Out'];
const validMonth=v=>typeof v==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(v);
function ensureTargets(db){
 if(!Array.isArray(db.targetDefaults))db.targetDefaults=[];
 if(!Array.isArray(db.targetMonths))db.targetMonths=[];
 let matching=db.people.filter(p=>lower(p.name).replace(/\s+/g,' ')==='sainul abid');
 if(matching.length===1&&!db.targetDefaults.some(t=>t.emp===matching[0].id)&&!db.targetMonths.some(t=>t.emp===matching[0].id))db.targetDefaults.push({emp:matching[0].id,from:'2026-12',unit:'files',goals:[{kind:'Poster',count:45},{kind:'Own Concept Poster',count:5}]});
}
function targetPlan(db,emp,month){return db.targetMonths.find(t=>t.emp===emp&&t.month===month)||db.targetDefaults.filter(t=>t.emp===emp&&t.from<=month).sort((a,b)=>b.from.localeCompare(a.from))[0]||null}
function targetWorkMonth(w){return (w.workDate||askDate(w.created||w.history?.[0]?.at)).slice(0,7)}
// Own concept is a tick on posters, carousels and videos; thumbnails and student outs have their own counts.
const ownAllowed=w=>!w.studentOut&&w.workType!=='Thumbnail';
function setOwnConcept(w,x){if(x.ownConcept!==undefined)w.ownConcept=x.ownConcept===true&&ownAllowed(w)}
function ownKind(db,w){return w.ownConcept&&ownAllowed(w)?'Own Concept '+(tBy(db,workTeam(db,w))?.department==='video'?'Video':'Poster'):''}
// An own concept carousel counts once in the Own Concept target, however many slides it has.
const ownCarousel=(db,w,plan)=>w?.workType==='Carousel'&&!!ownKind(db,w)&&plan.goals.some(g=>g.kind===ownKind(db,w));
function targetFiles(db,w,plan){const files=submissionFiles(w).map(f=>f.fileId);return plan.unit==='works'||!files.length?['']:ownCarousel(db,w,plan)?files.slice(0,1):files}
// Without an Own Concept target, a ticked work still counts as an ordinary poster, carousel or video.
function targetWorkKinds(db,w,plan){const own=ownKind(db,w);if(own)return [plan&&!plan.goals.some(g=>g.kind===own)?(w.workType==='Carousel'?'Carousel':own.slice(12)):own];return w.studentOut?['Student Out']:tBy(db,workTeam(db,w))?.department==='video'?['Video','Own Concept Video']:['Carousel','Thumbnail'].includes(w.workType)?[w.workType]:['Poster','Own Concept Poster']}
function targetEligible(db,w,emp,month){return !!w&&w.emp===emp&&w.status==='Completed'&&w.submission&&w.submission.state!=='Changes requested'&&targetWorkMonth(w)===month&&(submissionFiles(w).length||w.submission.link)}
function targetEntryValid(db,plan,entry){let w=wBy(db,entry.workId);if(!targetEligible(db,w,plan.emp,plan.month)||!plan.goals.some(g=>g.kind===entry.kind)||!targetWorkKinds(db,w,plan).includes(entry.kind))return false;return targetFiles(db,w,plan).includes(entry.fileId)}
function posterAutomaticUnits(db,plan){
 if(!plan.goals.some(g=>g.kind==='Poster'))return {entries:[],unsubmitted:0};
 let entries=[],unsubmitted=0;
 for(let w of db.tasks){
  if(w.emp!==plan.emp||w.status!=='Completed'||w.submission?.state==='Changes requested'||targetWorkMonth(w)!==plan.month||!targetWorkKinds(db,w,plan).includes('Poster'))continue;
  if(!targetEligible(db,w,plan.emp,plan.month)){unsubmitted++;continue}
  let files=submissionFiles(w);
  for(let fileId of plan.unit==='works'||!files.length?['']:files.map(f=>f.fileId))entries.push({workId:w.id,fileId,kind:'Poster'})
 }
 return {entries,unsubmitted}
}
// Student outs and ticked own concept works count by themselves; nobody links them by hand.
function markedUnits(db,plan){
 return db.tasks.filter(w=>(w.studentOut||ownKind(db,w))&&plan.goals.some(g=>g.kind===targetWorkKinds(db,w,plan)[0]&&g.kind!=='Poster')&&targetEligible(db,w,plan.emp,plan.month)).flatMap(w=>{
  return targetFiles(db,w,plan).map(fileId=>({workId:w.id,fileId,kind:targetWorkKinds(db,w,plan)[0]}));
 });
}
function targetProgress(db,plan){
 let valid=(plan.entries||[]).filter(e=>targetEntryValid(db,plan,e)),keys=new Set(valid.map(e=>e.workId+'|'+e.fileId)),auto=posterAutomaticUnits(db,plan),entries=[...valid,...[...auto.entries,...markedUnits(db,plan)].filter(e=>!keys.has(e.workId+'|'+e.fileId))];
 let counts=plan.goals.map(g=>({...g,proof:entries.filter(e=>e.kind===g.kind).length,done:entries.filter(e=>e.kind===g.kind).length+(g.kind==='Poster'?auto.unsubmitted:0)})),goal=counts.reduce((n,g)=>n+g.count,0),done=counts.reduce((n,g)=>n+g.done,0),credited=counts.reduce((n,g)=>n+Math.min(g.done,g.count),0),complete=goal>0&&counts.every(g=>g.done>=g.count),proofComplete=goal>0&&counts.every(g=>g.proof>=g.count),covered=new Set(entries.map(e=>e.workId+'|'+e.fileId)),invalid=(plan.entries||[]).filter(e=>!covered.has(e.workId+'|'+e.fileId)&&!(ownCarousel(db,wBy(db,e.workId),plan)&&entries.some(x=>x.workId===e.workId))).length;
 return {counts,goal,done,percent:goal?Math.round(credited/goal*100):0,complete,proofComplete,unsubmittedPoster:auto.unsubmitted,invalid,status:plan.submittedAt?(proofComplete&&!invalid?'Submitted':'Needs update'):proofComplete?'Ready to submit':complete?'Upload remaining files':'In progress'}
}
function visibleTargets(db,m){
 let ids=new Set(db.people.filter(p=>manager(m)||seesPerson(m,p)).map(p=>p.id)),plans=db.targetMonths.filter(t=>ids.has(t.emp)),keys=new Set(plans.map(t=>t.emp+'|'+t.month)),current=askDate(iso()).slice(0,7);
 function add(emp,month){let key=emp+'|'+month;if(!validMonth(month)||keys.has(key))return;keys.add(key);let plan=targetPlan(db,emp,month);if(plan)plans.push({...plan,month,entries:[]})}
 for(let emp of ids)add(emp,current);
 for(let w of db.tasks)if(ids.has(w.emp)&&w.status==='Completed')add(w.emp,targetWorkMonth(w));
 return {targetDefaults:db.targetDefaults.filter(t=>ids.has(t.emp)),targetMonths:plans.map(t=>({...t,entries:admin(m)||m.emp===t.emp?t.entries:[],ownWorks:[...new Set((t.entries||[]).filter(e=>e.kind.startsWith('Own Concept')).map(e=>e.workId))],progress:targetProgress(db,t)}))}
}
function configureTarget(db,m,x){
 if(!admin(m))err(403,'Only the Team Leader can set monthly targets.');
 let emp=Number(x.emp),month=x.month,p=pBy(db,emp),unit=x.unit==='works'?'works':'files';
 if(!p||!validMonth(month)||!Array.isArray(x.goals))err(400,'Choose member, month and targets.');
 let goals=x.goals.map(g=>({kind:g.kind,count:Number(g.count)}));
 if(!goals.length||goals.length>targetKinds.length||new Set(goals.map(g=>g.kind)).size!==goals.length||goals.some(g=>!targetKinds.includes(g.kind)||!Number.isSafeInteger(g.count)||g.count<1||g.count>10000))err(400,'Enter valid positive target counts.');
 if(!p.mentor&&goals.some(g=>g.kind==='Student Out'))err(400,'Mark this member as a mentor before setting a Student Out target.');
 let available=personTeams(p).map(id=>tBy(db,id)?.department);
 if(goals.some(g=>g.kind==='Student Out'?false:g.kind.endsWith('Video')?!available.includes('video'):!available.includes('design')))err(400,'Choose targets for this member’s department.');
 let existing=db.targetMonths.find(t=>t.emp===emp&&t.month===month),next={emp,month,unit,goals,entries:[]};
 if(existing&&existing.unit===unit)next.entries=existing.entries.filter(e=>goals.some(g=>g.kind===e.kind));
 if(existing&&existing.unit===unit&&JSON.stringify(existing.goals)===JSON.stringify(goals))next.submittedAt=existing.submittedAt;
 db.targetMonths=db.targetMonths.filter(t=>!(t.emp===emp&&t.month===month));db.targetMonths.push(next);
 if(x.repeat===true){db.targetDefaults=db.targetDefaults.filter(t=>!(t.emp===emp&&t.from===month));db.targetDefaults.push({emp,from:month,unit,goals})}
}
function saveTargetEntries(db,m,x,submit){
 if(!employee(m))err(403,'You can only submit your own monthly target.');
 let month=x.month,emp=m.emp;if(!validMonth(month))err(400,'Choose a valid month.');
 let current=targetPlan(db,emp,month);if(!current)err(400,'No target configured for this month.');
 let plan={emp,month,unit:current.unit,goals:current.goals,entries:[]},entries=x.entries;
 if(!Array.isArray(entries)||entries.length>10000)err(400,'Select valid submitted works.');
 let used=new Set();
 for(let raw of entries){let e={workId:Number(raw.workId),fileId:String(raw.fileId||''),kind:raw.kind},key=e.workId+'|'+e.fileId;if(used.has(key)||!targetEntryValid(db,plan,e))err(400,'Select each eligible submitted work or file only once.');used.add(key);plan.entries.push(e)}
 if(submit){if(!targetProgress(db,plan).proofComplete)err(400,'Complete and upload works for every target category before submitting.');let auto=[...posterAutomaticUnits(db,plan).entries,...markedUnits(db,plan)];for(let e of auto)if(!used.has(e.workId+'|'+e.fileId))plan.entries.push(e);plan.submittedAt=iso()}
 db.targetMonths=db.targetMonths.filter(t=>!(t.emp===emp&&t.month===month));db.targetMonths.push(plan)
}
// Team targets: a name and a number to reach. Team 0 means every team.
// Done is counted from completed works: all of the type in "auto", or else those put in the target (work.teamTarget).
const autoTeamKinds=['All works',...targetKinds];
function workKind(db,w){
 if(w.studentOut)return 'Student Out';
 const own=ownAllowed(w)&&(w.ownConcept||w.workType!=='Carousel'&&db.targetMonths.some(t=>t.emp===w.emp&&t.month===targetWorkMonth(w)&&t.entries.some(e=>e.workId===w.id&&e.kind.startsWith('Own Concept'))));
 return ownAllowed(w)&&(own||w.workType!=='Carousel')?(own?'Own Concept ':'')+(tBy(db,workTeam(db,w))?.department==='video'?'Video':'Poster'):w.workType;
}
// Same quantities as the report: one per work, unless its title ends with a number of designs.
function workCount(db,w){
 if(w.studentOut)return targetPlan(db,w.emp,targetWorkMonth(w))?.unit==='works'?1:submissionFiles(w).length||1;
 const m=String(w.title||'').match(/\(\s*([1-9]\d{0,2})(?:\s+(?:designs?|slides?|posters?|works?|covers?|pages?|videos?))?(?:,\s*story size (?:excluded|not included))?\s*\)\s*$/i);
 return m?Number(m[1]):1;
}
function teamTargetFits(db,t,teamId,month){const team=tBy(db,teamId);return t.month===month&&(!t.teamId||!!team&&studioKey(db,team)===t.teamId)}
// The target chosen while assigning; a saved choice is dropped when the work moves to another team or month.
function workTeamTarget(db,w,x,teamId,workDate){
 const id=Number(x.teamTarget===undefined?w?.teamTarget:x.teamTarget)||0,t=id&&(db.teamTargets||[]).find(t=>t.id===id),fits=t&&!t.auto&&teamTargetFits(db,t,teamId,workDate.slice(0,7));
 if(id&&!fits&&x.teamTarget!==undefined)err(400,'Choose a target of this team and month.');
 return fits?id:0;
}
function teamTargetDone(db,t){
 if(!t.auto)return db.tasks.filter(w=>w.teamTarget===t.id&&w.status==='Completed'&&teamTargetFits(db,t,workTeam(db,w),targetWorkMonth(w))).length;
 return db.tasks.filter(w=>w.status==='Completed'&&targetWorkMonth(w)===t.month&&(t.auto==='All works'?!w.studentOut:workKind(db,w)===t.auto)).filter(w=>{const team=tBy(db,workTeam(db,w));return !t.teamId||team&&studioKey(db,team)===t.teamId}).reduce((n,w)=>n+workCount(db,w),0);
}
const ownsTeamTarget=(m,teamId)=>admin(m)||manager(m)&&!!m.studioIds?.includes(teamId);
function visibleTeamTargets(db,m){
 const own=employee(m)?personTeams(pBy(db,m.emp)).map(id=>tBy(db,id)).filter(Boolean).map(t=>studioKey(db,t)):null;
 return (db.teamTargets||[]).filter(t=>!own||!t.teamId||own.includes(t.teamId)).map(t=>({...t,done:teamTargetDone(db,t),team:tBy(db,t.teamId)?.name||'',canEdit:ownsTeamTarget(m,t.teamId)}));
}
function changeTeamTarget(db,m,kind,x){
 if(!manager(m))err(403,'Only the Team Leader or team incharge can change team targets.');
 const list=db.teamTargets??=[],count=(v,min)=>{const n=Number(v);if(!Number.isSafeInteger(n)||n<min||n>1000000)err(400,'Enter a valid number.');return n};
 if(kind==='teamTargetCopy'){
  if(!validMonth(x.month)||!validMonth(x.from)||x.from>=x.month)err(400,'Choose a valid month.');
  if(list.some(t=>t.month===x.month&&ownsTeamTarget(m,t.teamId)))err(400,'This month already has team targets.');
  const items=list.filter(t=>t.month===x.from&&ownsTeamTarget(m,t.teamId));
  if(!items.length)err(400,'No team targets to copy.');
  for(const t of items)list.push({...t,id:nextTeamTarget(db),month:x.month});
  return;
 }
 const old=x.id?list.find(t=>t.id===Number(x.id)):null;
 if(x.id&&!old)err(404,'Team target not found.');
 if(old&&!ownsTeamTarget(m,old.teamId))err(403,'You can only change your own team target.');
 if(kind==='teamTargetDelete'){if(!old)err(400,'Choose a team target.');db.teamTargets=list.filter(t=>t!==old);for(const w of db.tasks)if(w.teamTarget===old.id)w.teamTarget=0;return}
 if(kind==='teamTargetWorks'){
  if(!old)err(400,'Choose a team target.');if(old.auto)err(400,'This target counts automatically.');
  const ids=new Set(Array.isArray(x.works)?x.works.map(Number):err(400,'Select works.')),works=db.tasks.filter(w=>ids.has(w.id));
  if(works.length!==ids.size||works.some(w=>!teamTargetFits(db,old,workTeam(db,w),targetWorkMonth(w))))err(400,'Select works of this team and month.');
  for(const w of db.tasks)if(ids.has(w.id))w.teamTarget=old.id;else if(w.teamTarget===old.id)w.teamTarget=0;
  return;
 }
 if(kind!=='teamTarget')err(400,'Invalid action.');
 // Several new targets for one team are saved together, or not at all.
 if(x.items!==undefined){
  if(x.id||!Array.isArray(x.items)||!x.items.length||x.items.length>50)err(400,'Add between 1 and 50 targets at a time.');
  for(const item of x.items)changeTeamTarget(db,m,kind,{month:x.month,teamId:x.teamId,name:item?.name,count:item?.count});
  return;
 }
 const team=Number(x.teamId)?tBy(db,Number(x.teamId)):null,teamId=team?studioKey(db,team):0,name=trim(x.name,120);
 if(Number(x.teamId)&&!team||!ownsTeamTarget(m,teamId))err(403,'Choose your own team.');
 if(!name)err(400,'Enter the team target.');
 if(!old&&!validMonth(x.month))err(400,'Choose a valid month.');
 if(!old&&list.filter(t=>t.month===x.month).length>=300)err(400,'Maximum 300 team targets per month.');
 if(x.auto&&!autoTeamKinds.includes(x.auto))err(400,'Choose what to count.');
 const data={teamId,name,count:count(x.count,1),auto:x.auto||''};
 if(old)Object.assign(old,data);else list.push({id:nextTeamTarget(db),month:x.month,...data});
}
function nextTeamTarget(db){return Math.max(0,...db.teamTargets.map(t=>t.id))+1}
function studioKey(db,team){return Math.min(...db.teams.filter(t=>t.name===team.name).map(t=>t.id))}
function saveTeamSheet(db,m,x){
 const group=tBy(db,Number(x.teamId));
 if(!group)err(400,'Select a team.');
 const id=studioKey(db,group);
 if(!manager(m)||(!admin(m)&&tBy(db,m.team)?.name!==group.name))err(403,'You can only edit your own team sheet.');
 if(!Number.isSafeInteger(id)||!tBy(db,id)||!Array.isArray(x.rows)||x.rows.length>1000)err(400,'Choose a team and up to 1000 rows.');
 db.sheets??={};
 const version=db.sheets[id]?.version||0;
 if(x.version!==version)err(409,'This sheet changed. Reopen it before saving.');
 const book=db.sheets[id]||{rows:[],version:0};
 const tab=x.tab??0,extra=book.extra||[];
 if(!Number.isInteger(tab)||tab<0||tab>extra.length+1||tab>0&&!x.grid)err(400,'Invalid worksheet tab.');
 const previous=tab?extra[tab-1]:book;
 const tabName=x.tabName??previous?.tabName??('Sheet '+(tab+1));
 if(typeof tabName!=='string'||!tabName.trim()||tabName.length>80)err(400,'Enter a sheet name up to 80 characters.');
 function storeSheet(sheet){
  if(x.tabName!==undefined||previous?.tabName)sheet.tabName=tabName.trim();
  if(tab){
   const updated=extra.slice();
   delete sheet.version;
   updated[tab-1]=sheet;
   db.sheets[id]={...book,version:version+1,extra:updated};
  }else db.sheets[id]=extra.length?{...sheet,extra}:sheet;
 }
 if(x.grid){
  const {columns,heights,title}=x.grid;
  const valid=(v,n)=>typeof v==='string'&&v.length<=n;
  const size=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
  if(!valid(title,120)||!Array.isArray(columns)||!size(columns.length,1,60)||
    columns.some(c=>!valid(c?.label,100)||!size(c.width,72,900)||!['text','status','date'].includes(c.kind))||
    !Array.isArray(heights)||heights.length!==x.rows.length||heights.some(h=>!size(h,36,480))||
    x.rows.some(row=>!Array.isArray(row)||row.length!==columns.length||row.some(value=>!valid(value,10000))))err(400,'Invalid worksheet layout or cell length.');
  const sheet={version:version+1,grid:{title,columns:columns.map(({label,width,kind})=>({label,width,kind})),heights},rows:x.rows};
  const {menus,rules,colors,bands}=x.grid;
  if(previous?.grid?.bands?.length&&bands===undefined)err(409,'Refresh to keep group headings.');
  if(bands!==undefined){
   if(!Array.isArray(bands)||bands.length>columns.length)err(400,'Invalid headings.');
   const occupied=new Set();
   sheet.grid.bands=bands.map(h=>{
    if(!valid(h?.name,120)||!valid(h.color,7)||!/^#[0-9a-f]{6}$/i.test(h.color)||!size(h.start,0,columns.length-1)||!size(h.end,h.start,columns.length-1))err(400,'Invalid heading range.');
    for(let i=h.start;i<=h.end;i++){
     if(occupied.has(i))err(400,'Headings cannot overlap.');
     occupied.add(i);
    }
    return {name:h.name,start:h.start,end:h.end,color:h.color};
   });
  }
  if(previous?.grid?.menus&&menus===undefined)err(409,'Refresh to use the latest worksheet.');
  if(menus!==undefined){
   const list=a=>Array.isArray(a)&&a.length<=50&&a.every(v=>valid(v,100)&&v.trim());
   if(!Array.isArray(menus.columns)||menus.columns.length!==columns.length||!menus.columns.every(list)||
      !Array.isArray(menus.rows)||menus.rows.length!==x.rows.length||menus.rows.some(row=>!row||typeof row!=='object'||Array.isArray(row)||Object.entries(row).some(([k,v])=>!/^([0-9]|[1-5][0-9])$/.test(k)||+k>=columns.length||!list(v))))err(400,'Invalid dropdown options.');
   sheet.grid.menus={columns:menus.columns,rows:menus.rows};
   if(menus.manual===true)sheet.grid.menus.manual=true;
  }
  if(previous?.grid?.rules&&rules===undefined)err(409,'Refresh to use the latest worksheet.');
  if(rules!==undefined||colors!==undefined){
   const color=v=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v);
   if(!Array.isArray(rules)||rules.length!==columns.length||rules.some(list=>!Array.isArray(list)||list.some(rule=>!valid(rule?.value,200)||!color(rule.color)))||
      !Array.isArray(colors)||colors.length!==x.rows.length||colors.some(row=>!row||typeof row!=='object'||Array.isArray(row)||Object.entries(row).some(([k,v])=>!/^([0-9]|[1-5][0-9])$/.test(k)||+k>=columns.length||!color(v))))err(400,'Invalid cell color.');
   sheet.grid.rules=rules.map(list=>list.map(({value,color})=>({value,color})));
   sheet.grid.colors=colors;
  }
  if(new TextEncoder().encode(JSON.stringify(sheet)).length>1400000)err(400,'Sheet is too large to save.');
  storeSheet(sheet);
  return;
 }
 if(previous?.grid)err(409,'Refresh to use the editable worksheet.');
 const fields={task:180,type:48,content:500,assigned:100,status:20,link:1500,reach:100,remark:500,date:10,time:60,shoot:180};
 const rows=x.rows.map(raw=>{
  const row={};
  for(const [key,max] of Object.entries(fields)){
   const value=raw?.[key]??'';
   if(typeof value!=='string'||value.length>max)err(400,'Check the '+key+' field.');
   row[key]=value.trim();
  }
  if(!row.task)err(400,'Enter a task for each row.');
  if(!['Pending','In progress','Completed','On hold'].includes(row.status))err(400,'Choose a valid status.');
  if(row.link){
   let url;
   try{url=new URL(row.link)}catch{}
   if(!url||!['https:','http:'].includes(url.protocol))err(400,'Use an HTTP or HTTPS post link.');
  }
  if(row.date&&(!/^\d{4}-\d{2}-\d{2}$/.test(row.date)||!Number.isFinite(Date.parse(row.date))||new Date(row.date).toISOString().slice(0,10)!==row.date))err(400,'Choose a valid shoot date.');
  return row;
 });
 if(new TextEncoder().encode(JSON.stringify(rows)).length>1400000)err(400,'Sheet is too large. Shorten the entries.');
 storeSheet({version:version+1,rows});
}
function validDay(v){return typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v}
// A student out is a mentor's completed upload of student work, filed under a batch.
async function addStudentOut(env,db,m,x,file,created){
 const p=pBy(db,employee(m)?m.emp:x.emp);
 if(!p||!seesPerson(m,p))err(403,'Choose a mentor in your own team.');
 if(!p.mentor)err(403,'Only mentors can upload student outs.');
 const teamId=Number(x.teamId||personTeams(p).find(id=>!m.studioIds||m.studioIds.includes(id)));
 if(!personTeams(p).includes(teamId)||m.studioIds&&!m.studioIds.includes(teamId))err(403,'Choose the mentor’s own team.');
 const batch=trim(x.batch,150),workDate=x.workDate||askDate(iso());
 if(!batch)err(400,'Enter the batch.');
 if(!validDay(workDate))err(400,'Choose a valid date.');
 const links=sharedLinks(x.link),uploads=(Array.isArray(file)?file:[file]).filter(f=>f?.size&&typeof f.arrayBuffer==='function');
 if(!uploads.length&&!links.length)err(400,'Choose a file or work link.');
 if(uploads.length>12)err(400,'Maximum 12 files per submission.');
 if(uploadSize(uploads)>MAX)err(400,'Maximum 20 MB total per upload.');
 const files=[];
 for(const upload of uploads)files.push(await storeFile(env,upload,'submission',created));
 const at=iso();
 db.tasks.push({id:db.nextTask++,studentOut:true,title:batch,workType:'',workDate,emp:p.id,teamId,desc:'',date:'',priority:'Medium',special:false,ref:'',references:[],file:null,by:m.name,status:'Completed',unseen:false,created:at,history:[{text:'Student out uploaded by '+m.name,at}],
  submission:{...(files[0]||{fileId:null,name:'',type:'',size:0}),files,link:links[0]||'',links,notes:trim(x.notes,1000),author:p.name,authorId:p.id,uploadedBy:m.name,uploadedRole:m.role,team:tBy(db,teamId)?.name||'',at,state:'Awaiting review'}});
}
// A thumbnail work can name the video it is for (work.forVideo); completing it finishes that video's thumbnail step.
function videoThumbnail(db,w){const list=db.tasks.filter(t=>t.forVideo===w.id&&t.workType==='Thumbnail');return list.find(t=>t.status==='Completed')||list.at(-1)}
// Members see only their own works, so the other side of the link travels with the work.
function withVideoLink(db,w){
 if(w.workType==='Thumbnail'){const video=w.forVideo&&wBy(db,w.forVideo);return video?{...w,forVideoTitle:video.title}:w}
 const t=videoThumbnail(db,w);return t?{...w,thumbnailWork:{id:t.id,status:t.status,name:pBy(db,t.emp)?.name||'',assigned:t.created||'',at:t.submission?.at||''}}:w;
}
function chosenVideo(db,w,x,workType){
 if(workType!=='Thumbnail')return 0;
 const id=Number(x.forVideo===undefined?w?.forVideo:x.forVideo)||0,video=id&&wBy(db,id),fits=video&&!video.studentOut&&tBy(db,workTeam(db,video))?.department==='video';
 if(id&&!fits&&x.forVideo!==undefined)err(400,'Choose a video from the list.');
 return fits?id:0;
}
// Chooses the thumbnail work of a video from the posting list; 0 leaves the video without one.
function setVideoThumbnail(db,m,w,x){
 if(!manager(m))err(403,'Only the Team Leader or team incharge can update posting.');
 const id=Number(x.work)||0,work=id?wBy(db,id):null;
 if(w.studentOut||tBy(db,workTeam(db,w))?.department!=='video')err(400,'Choose a video.');
 if(id&&work?.workType!=='Thumbnail')err(400,'Choose a thumbnail work.');
 for(const t of db.tasks)if(t.forVideo===w.id)t.forVideo=0;
 if(work)work.forVideo=w.id;
 if(w.posting)delete w.posting.thumbnail;
 record(w,(work?'Thumbnail selected: '+work.title:'Thumbnail removed')+' by '+m.name);
}
// Marks a finished work as posted, with the day and the link of the post.
function setPosting(db,m,w,x){
 if(!manager(m))err(403,'Only the Team Leader or team incharge can update posting.');
 if(w.studentOut||w.workType==='Thumbnail'||x.step!=='posted')err(400,'This step is not used for this work.');
 if(w.status!=='Completed')err(400,'The work is not completed yet.');
 const posting={...w.posting},before=posting.posted;
 if(x.done!==true){if(!before)return;delete posting.posted;w.posting=posting;record(w,'Posted removed by '+m.name);return}
 const today=new Date(Date.now()+19800000).toISOString().slice(0,10),day=x.day||before?.day||today,raw=x.link===undefined?before?.link||'':String(x.link||'').trim();
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day||day>today)err(400,'Choose the day it was posted.');
 if(!raw)err(400,'Add the post link first.');
 let link='';{try{const u=new URL(raw);if(['https:','http:'].includes(u.protocol)&&!u.username&&!u.password&&raw.length<=2000)link=u.href}catch{}if(!link)err(400,'Enter the full post link, starting with https://')}
 posting.posted={day,by:before?.by||m.name,link};w.posting=posting;record(w,(before?'Post details changed':'Posted')+' by '+m.name);
}
// Start fresh: the Team Leader removes every work made so far, a group at a time so file deletion never times out.
// Members, teams, targets, chat, elements and team sheets stay.
function clearWorks(db,m,x,remove){
 if(!admin(m))err(403,'Team Leader access required.');
 if(x.confirm!=='DELETE')err(400,'Type DELETE to confirm.');
 const upTo=Number(x.upTo);if(!Number.isSafeInteger(upTo)||upTo<1)err(400,'Refresh and try again.');
 const gone=new Set();
 for(const w of db.tasks){
  if(w.id>upTo)continue;if(gone.size>=100||remove.length>=20)break;
  gone.add(w.id);for(const f of [...referenceFiles(w),...submissionFiles(w)])if(f?.fileId)remove.push(f.fileId);
 }
 db.tasks=db.tasks.filter(w=>!gone.has(w.id));
 for(const t of db.tasks)if(gone.has(t.forVideo))t.forVideo=0;
 for(const plan of db.targetMonths){
  const entries=(plan.entries||[]).filter(e=>db.tasks.some(w=>w.id===e.workId));
  if(entries.length!==(plan.entries||[]).length||!db.tasks.some(w=>w.emp===plan.emp&&targetWorkMonth(w)===plan.month))delete plan.submittedAt;
  plan.entries=entries;
 }
}
async function action(env,db,m,kind,x,file,created,remove){
 if(kind==='dailyNote'){
  const person=pBy(db,x.emp),day=x.day;
  if(!manager(m)||!person||!seesPerson(m,person))err(403,'Choose a member of your studio.');
  if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day||typeof x.note!=='string'||x.note.length>1200)err(400,'Check the date and note.');
  const key=day+':'+person.id;
  db.dailyNotes??={};
  if((db.dailyNotes[key]||'')!==x.previous)err(409,'This note changed. Reopen it to see the latest version.');
  if(x.note.trim())db.dailyNotes[key]=x.note.trim();else delete db.dailyNotes[key];
  return;
 }
 if(kind==='clearWorks')return clearWorks(db,m,x,remove);
 if(kind.startsWith('teamTarget'))return changeTeamTarget(db,m,kind,x);
 if(kind==='saveStudioSheet')return saveTeamSheet(db,m,x);
 let w=x.id?wBy(db,x.id):null;
 if(['seen','status','submit','approve','changes','delete','editSubmission','deleteSubmission','removeSubmissionFile','posting','videoThumbnail'].includes(kind)&&!seesWork(db,m,w))err(404,'Work not found.');
 if(kind==='addHead'||kind==='removeHead'){
  if(!admin(m))err(403,'Team Head access required.');
  const email=lower(x.email),primary=lower(env.DESIGN_HUB_OWNER_EMAIL);
  if(!email||email.length>254||/[;,]/.test(email)||!EMAIL.test(email))err(400,'Enter one valid Google email.');
  if(kind==='addHead'){
   expectedEmail(db,email,env);
   db.teamHeads=[...m.heads.slice(1),email];
  }else{
   if(email===primary||email===m.email||!m.heads.includes(email))err(403,'Cannot remove this account.');
   db.teamHeads=m.heads.slice(1).filter(e=>e!==email);
  }
  m.heads=adminEmails(env,db);
 }
 else if(kind==='seenAll'){
  if(!employee(m)||!Array.isArray(x.ids))err(403,'You can only mark your own work as seen.');
  const ids=new Set(x.ids.map(Number));
  for(const t of db.tasks)if(t.emp===m.emp&&t.unseen===true&&ids.has(t.id)){t.unseen=false;t.seenAt=iso()}
  return;
 }
 else if(kind==='configureTarget'){configureTarget(db,m,x)}
 else if(kind==='saveTarget'||kind==='submitTarget'){saveTargetEntries(db,m,x,kind==='submitTarget')}
 else if(kind==='seen'){if(!employee(m)||m.emp!==w.emp)err(403,'You can only mark your own work as seen.');if(w.unseen===true){w.unseen=false;w.seenAt=iso()}}
 else if(kind==='posting')setPosting(db,m,w,x);
 else if(kind==='videoThumbnail')setVideoThumbnail(db,m,w,x);
 else if(kind==='status'){if(!STATES.includes(x.status))err(400,'Choose Pending or Completed.');if(x.status==='Completed'&&!w.submission)err(400,'Submit the work to complete it.');if(w.status!==x.status){record(w,w.status+' → '+x.status+' by '+m.name);w.status=x.status}}
 else if(kind==='extraWork'){if(!employee(m))err(403,'Log extra work from your own My Works page.');if(x.id||x.emp!==undefined||x.team!==undefined)err(400,'Extra work is added only to your own account.');let p=pBy(db,m.emp),tid=Number(x.teamId||p.team),title=trim(x.title,150),workDate=x.workDate,workType=x.workType||'';if(!title)err(400,'Enter a work name.');if(typeof workDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(workDate)||!Number.isFinite(Date.parse(workDate+'T00:00:00Z'))||new Date(workDate+'T00:00:00Z').toISOString().slice(0,10)!==workDate)err(400,'Choose a valid work date.');if(!personTeams(p).includes(tid))err(403,'Choose your own team.');let video=tBy(db,tid)?.department==='video';if(video?workType!=='':!['Poster','Carousel','Thumbnail'].includes(workType))err(400,'Choose a valid work type.');let at=iso();db.tasks.push({id:db.nextTask++,title,workType,ownConcept:x.ownConcept===true&&ownAllowed({workType}),workDate,emp:p.id,teamId:tid,desc:trim(x.desc,4000),date:'',priority:'Medium',special:false,ref:'',references:[],file:null,by:m.name,status:'Pending',extra:true,unseen:false,created:at,history:[{text:'Extra work added by '+m.name,at}]})}
 else if(kind==='studentOut'){await addStudentOut(env,db,m,x,file,created)}
 else if(kind==='assign'){if(w?.studentOut)err(400,'Edit this student out from Work Gallery.');if(!manager(m))err(403,'You cannot assign work.');if(x.id&&!seesWork(db,m,w))err(404,'Work not found.');let p=pBy(db,x.emp);if(!seesPerson(m,p))err(403,'Choose a member in your own team.');let tid=Number(x.teamId||(!admin(m)?(w?workTeam(db,w):personTeams(p).find(id=>m.studioIds.includes(id))):w?personTeams(p).find(id=>tBy(db,id)?.department===tBy(db,workTeam(db,w))?.department):p.team));if(!personTeams(p).includes(tid)||!admin(m)&&!m.studioIds.includes(tid))err(403,'Choose a member in the selected team.');if(w?.submission&&workTeam(db,w)!==tid)err(400,'Submitted work cannot change department.');let workType=x.workType===undefined?(w?.workType||''):x.workType;if(!['','Poster','Carousel','Thumbnail'].includes(workType)||workType&&tBy(db,tid)?.department==='video')err(400,'Choose a valid work type for this department.');let workDate=x.workDate===undefined?(w?.workDate||askDate(w?.created||w?.history?.[0]?.at||iso())):x.workDate;if(typeof workDate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(workDate)||!Number.isFinite(Date.parse(workDate+'T00:00:00Z'))||new Date(workDate+'T00:00:00Z').toISOString().slice(0,10)!==workDate)err(400,'Choose a valid work date.');let title=trim(x.title,150),deadline=x.date===undefined?(w?.date||''):x.date,priority=x.priority===undefined?(w?.priority||'Medium'):x.priority;if(!title||deadline&&!/^\d{4}-\d{2}-\d{2}$/.test(deadline)||!PRIORITIES.includes(priority))err(400,'Enter a valid work title, date and priority.');if(w?.submission&&w.emp!==p.id)err(400,'A submitted work cannot be reassigned. Create a new assignment instead.');let refLinks=sharedLinks(x.ref,8),ref=refLinks[0]||'',removeRefs=new Set(Array.isArray(x.removeReferences)?x.removeReferences.map(String):[]),existing=referenceFiles(w),references=existing.filter(f=>!removeRefs.has(f.fileId)),uploads=(Array.isArray(file)?file:[file]).filter(f=>f?.size&&typeof f.arrayBuffer==='function');if(references.length+uploads.length>8)err(400,'Maximum 8 reference attachments per work.');if(uploadSize(uploads)>MAX)err(400,'Maximum 20 MB total per upload.');if(uploads.some(f=>f.size>100*1024*1024))err(400,'Maximum 100 MB per reference file.');for(let f of uploads){let attachment=await storeFile(env,f,'reference',created);if(attachment)references.push(attachment)}for(let f of existing)if(removeRefs.has(f.fileId))remove.push(f.fileId);let data={title,workType,forVideo:chosenVideo(db,w,x,workType),teamTarget:workTeamTarget(db,w,x,tid,workDate),ownConcept:(x.ownConcept===undefined?w?.ownConcept===true:x.ownConcept===true)&&ownAllowed({workType}),workDate,emp:p.id,teamId:tid,desc:trim(x.desc,4000),date:deadline||'',priority,special:Boolean(x.special)&&workType!=='Thumbnail',ref,refLinks,references,file:references[0]||null};if(w){if(p.id!==w.emp){w.unseen=true;delete w.seenAt;w.by=m.name;w.assignerKey=await participantKey(m.email)}record(w,'Work edited by '+m.name+(p.id!==w.emp?' · Reassigned to '+p.name:''));Object.assign(w,data)}else db.tasks.push({...data,id:db.nextTask++,by:m.name,assignerKey:await participantKey(m.email),status:'Pending',unseen:true,created:iso(),history:[{text:'Assigned by '+m.name,at:iso()}]})}
 else if(kind==='submit'){if((employee(m)&&m.emp!==w.emp)||w.submission&&w.submission.state!=='Changes requested')err(403,'This work is not ready for submission.');let links=sharedLinks(x.link),link=links[0]||'',p=pBy(db,w.emp),uploads=(Array.isArray(file)?file:[file]).filter(f=>f?.size&&typeof f.arrayBuffer==='function'),max=!w.studentOut&&tBy(db,workTeam(db,w))?.department==='video'?1:12;if(uploads.length>max)err(400,'Maximum '+max+' files per submission.');if(uploadSize(uploads)>MAX)err(400,'Maximum 20 MB total per upload.');if(!uploads.length&&!link)err(400,'Choose a file or work link.');let files=[];for(let upload of uploads){let f=await storeFile(env,upload,'submission',created);if(f)files.push(f)}for(let f of submissionFiles(w))remove.push(f.fileId);w.submission={...(files[0]||{fileId:null,name:'',type:'',size:0}),files,link,links,notes:trim(x.notes,1000),author:p.name,authorId:p.id,uploadedBy:m.name,uploadedRole:m.role,team:tBy(db,workTeam(db,w))?.name||'',at:iso(),state:'Awaiting review'};w.status='Completed';w.unseen=false;setOwnConcept(w,x);record(w,'Work submitted for review by '+m.name+(manager(m)?' on behalf of '+p.name:''))}
 else if(kind==='editSubmission'){if(!manager(m)&&!(employee(m)&&m.emp===w.emp))err(403,'You can only manage your own submission.');if(!w.submission)err(404,'Submission not found.');let title=trim(x.title,150),links=sharedLinks(x.link),link=links[0]||'',existing=submissionFiles(w),removed=new Set(Array.isArray(x.removeFiles)?x.removeFiles.map(String):[]),files=existing.filter(f=>!removed.has(f.fileId)).map(({fileId,name,type,size})=>({fileId,name,type,size})),uploads=(Array.isArray(file)?file:[file]).filter(f=>f?.size&&typeof f.arrayBuffer==='function'),max=!w.studentOut&&tBy(db,workTeam(db,w))?.department==='video'?1:12;if(!title)err(400,'Enter work name.');if(files.length+uploads.length>max)err(400,'Maximum '+max+' files per submission.');if(uploadSize(uploads)>MAX)err(400,'Maximum 20 MB total per submission.');if(!files.length&&!uploads.length&&!link)err(400,'Keep a file or work link, or delete the submission.');for(let upload of uploads){let f=await storeFile(env,upload,'submission',created);if(f)files.push(f)}for(let f of existing)if(removed.has(f.fileId))remove.push(f.fileId);w.title=title;setOwnConcept(w,x);Object.assign(w.submission,files[0]||{fileId:null,name:'',type:'',size:0},{files,link,links,notes:trim(x.notes,1000),editedAt:iso(),editedBy:m.name});record(w,'Submission edited by '+m.name)}
 else if(kind==='removeSubmissionFile'){if(!manager(m)&&!(employee(m)&&m.emp===w.emp))err(403,'You can only manage your own submission.');if(!w.submission)err(404,'Submission not found.');let existing=submissionFiles(w),file=existing.find(f=>f.fileId===String(x.fileId||''));if(!file)err(404,'Submitted file not found.');let files=existing.filter(f=>f.fileId!==file.fileId).map(({fileId,name,type,size})=>({fileId,name,type,size}));remove.push(file.fileId);if(!files.length&&!w.submission.link){if(w.studentOut){db.tasks=db.tasks.filter(t=>t.id!==w.id);return}delete w.submission;w.status='Pending'}else Object.assign(w.submission,files[0]||{fileId:null,name:'',type:'',size:0},{files,editedAt:iso(),editedBy:m.name});record(w,'Submitted file removed by '+m.name)}
 else if(kind==='deleteSubmission'){if(!manager(m)&&!(employee(m)&&m.emp===w.emp))err(403,'You can only manage your own submission.');if(!w.submission)err(404,'Submission not found.');for(let f of submissionFiles(w))remove.push(f.fileId);if(w.studentOut){db.tasks=db.tasks.filter(t=>t.id!==w.id);return}delete w.submission;w.status='Pending';record(w,'Submission deleted by '+m.name)}
 else if(kind==='approve'||kind==='changes'){reviewContent(w,m);let feedback=kind==='approve'?'Design approved':trim(x.feedback,1000);if(!feedback)err(400,'Feedback is required.');w.submission.state=kind==='approve'?'Approved':'Changes requested';w.submission.reviewer=m.name;w.submission.reviewedAt=iso();w.submission.feedback=feedback;w.status=kind==='approve'?'Completed':'Pending';record(w,(kind==='approve'?'Submission approved by ':'Changes requested by ')+m.name+(kind==='changes'?': '+feedback:''))}
 else if(kind==='delete'){if(!manager(m))err(403,'You cannot delete this work.');for(let f of [...referenceFiles(w),...submissionFiles(w)])if(f?.fileId)remove.push(f.fileId);db.tasks=db.tasks.filter(t=>t.id!==w.id);for(const t of db.tasks)if(t.forVideo===w.id)t.forVideo=0}
 else if(kind==='resource'){if(!admin(m))err(403,'Only the Team Leader can manage elements.');let title=trim(x.title,100),description=trim(x.description,300),url=photoDriveLink(x.url);if(!title||!url)err(400,'Enter an element name and Google Drive link.');let item=x.id?db.resources.find(r=>r.id===Number(x.id)):null;if(x.id&&!item)err(404,'Element not found.');if(db.resources.some(r=>r.id!==item?.id&&r.url===url))err(400,'This link is already in Elements.');if(item)Object.assign(item,{title,description,url});else{if(db.resources.length>=500)err(400,'Elements limit reached (500 links).');db.resources.push({id:db.nextResource++,title,description,url})}}
 else if(kind==='removeResource'){if(!admin(m))err(403,'Only the Team Leader can manage elements.');if(!db.resources.some(r=>r.id===Number(x.id)))err(404,'Element not found.');db.resources=db.resources.filter(r=>r.id!==Number(x.id))}
 else if(kind==='person'){if(!admin(m))err(403,'Team Leader access required.');let p=x.id?pBy(db,x.id):null;if(x.id&&!p)err(404,'Person not found.');let name=trim(x.name,80),ids=[...new Set((Array.isArray(x.teamIds)?x.teamIds:[x.team]).map(Number))],memberships=ids.map(id=>tBy(db,id)),team=memberships[0];if(!name||!team||memberships.some(t=>!t)||new Set(memberships.map(t=>t.department)).size!==ids.length)err(400,'Choose at least one team, at most one per department.');if(p){for(let w of db.tasks.filter(w=>w.emp===p.id)){let old=workTeam(db,w);if(!ids.includes(old)){let replacement=memberships.find(t=>t.department===tBy(db,old)?.department);if(!replacement)err(400,'This department has existing works. Keep its membership.');w.teamId=replacement.id}}}let email=expectedEmail(db,x.email,env,'person',p?.id),photoLink=Object.hasOwn(x,'photoLink')?photoDriveLink(x.photoLink):p?.photoLink||'';if(p){p.name=name;p.team=team.id;p.teamIds=ids;p.email=email;p.photoLink=photoLink;if(x.mentor!==undefined)p.mentor=x.mentor===true}else db.people.push({id:db.nextPerson++,name,team:team.id,teamIds:ids,email,photoLink,mentor:x.mentor===true})}
 else if(kind==='removePerson'){if(!admin(m))err(403,'Team Leader access required.');let p=pBy(db,x.id);if(!p)err(404,'Person not found.');if(db.tasks.some(t=>t.emp===p.id))err(400,'Reassign or remove this member’s works first.');db.people=db.people.filter(x=>x.id!==p.id);db.targetDefaults=db.targetDefaults.filter(t=>t.emp!==p.id);db.targetMonths=db.targetMonths.filter(t=>t.emp!==p.id)}
 else if(kind==='leads'){if(!admin(m))err(403,'Team Leader access required.');for(let t of db.teams){let entry=x.leads?.find(y=>Number(y.id)===t.id);if(!entry||t.department==='video')continue;let name=trim(entry.name,80);if(!name)err(400,'Enter an incharge name.');for(const other of db.teams)if(other.name===t.name)other.lead=name;t.email=expectedEmail(db,entry.email,env,'team',t.id)}}
 else if(kind==='clearSamples'){if(!admin(m))err(403,'Team Leader access required.');let dept=x.department==='video'?'video':'design',inDept=p=>personTeams(p).some(id=>tBy(db,id)?.department===dept),workInDept=w=>tBy(db,workTeam(db,w))?.department===dept;for(let w of db.tasks.filter(t=>t.sample&&workInDept(t)))for(let f of [...referenceFiles(w),...submissionFiles(w)])if(f?.fileId)remove.push(f.fileId);db.tasks=db.tasks.filter(t=>!t.sample||!workInDept(t));db.people=db.people.filter(p=>!inDept(p)||personTeams(p).length>1||!p.sample||p.email||db.tasks.some(w=>w.emp===p.id))}
 else err(400,'Unknown action.');
}
async function mutate(req,env,u){let origin=req.headers.get('Origin');if(origin&&origin!==new URL(req.url).origin)err(403,'Invalid request origin.');let {db,revision}=await load(env),m=membership(db,u,env),x,file=null;let content=req.headers.get('content-type')||'';if(content.startsWith('multipart/form-data')){if(Number(req.headers.get('content-length')||0)>MAX+1024*1024)err(413,'File too large.');let form=await req.formData();x=JSON.parse(String(form.get('action')||'{}'));file=['assign','submit','editSubmission','studentOut'].includes(x.kind)?form.getAll('file'):form.get('file')}else{x=await req.json();const direct=directFiles(env);if(direct.length)file=direct}if(Number(x.revision)!==revision)err(409,'Workspace changed. Refresh and try again.');let created=[],remove=[];try{await action(env,db,m,x.kind,x.data||{},file,created,remove);let result=await env.DB.prepare('UPDATE workspace_state SET data = ?, revision = revision + 1 WHERE id = 1 AND revision = ?').bind(JSON.stringify(db),revision).run();if(result.meta.changes!==1)err(409,'Workspace changed. Refresh and try again.')}catch(e){await discard(env,created);throw e}for(let id of remove)await env.BUCKET.delete(id).catch(()=>{});return json(visible(db,m,revision+1))}
async function fileResponse(req,env,u,url){let {db}=await load(env),m=membership(db,u,env),w=wBy(db,url.searchParams.get('id'));if(!seesWork(db,m,w))err(404,'File not found.');let refKey=url.searchParams.get('refId'),f=url.searchParams.get('kind')==='reference'?(refKey?referenceFiles(w).find(r=>r.fileId===refKey):referenceFiles(w)[0]):(url.searchParams.has('subId')?submissionFiles(w).find(f=>f.fileId===url.searchParams.get('subId')):submissionFiles(w)[0]);if(!f?.fileId)err(404,'File not found.');let inline=url.searchParams.get('preview')==='1'&&['image/jpeg','image/png','image/webp','image/gif','image/avif','video/mp4','video/webm','video/quicktime'].includes(f.type),range=null,rangeHeader=req.headers.get('Range'),size=Number(f.size)||0;if((!inline||f.type.startsWith('video/'))&&rangeHeader&&size){let match=/^bytes=(\d*)-(\d*)$/.exec(rangeHeader);if(!match||(!match[1]&&!match[2]))return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});let start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2])),end=match[1]&&match[2]?Math.min(size-1,Number(match[2])):size-1;if(start>=size||end<start)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});// Large files are sent in parts, so each part finishes within the server time limit.
if(size>MAX)end=Math.min(end,start+8*1024*1024-1);range={offset:start,length:end-start+1}}// A stored file never changes, so the browser may keep previews. Lists ask for a small copy.
const named=url.searchParams.has('subId')||!!refKey,cacheControl=inline&&named?'private, max-age=604800, immutable':'private, no-store';
if(inline&&f.type.startsWith('image/')&&url.searchParams.get('thumb')==='1'&&env.BUCKET.thumb){const small=await env.BUCKET.thumb(f.fileId).catch(()=>null);if(small)return new Response(small,{headers:{'Content-Type':'image/webp','Content-Length':String(small.length),'Content-Disposition':'inline','Cache-Control':cacheControl,'Vary':'Cookie','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}})}
let obj=await env.BUCKET.get(f.fileId,range?{range}:undefined);if(!obj)err(404,'File not found.');let name=String(f.name||'design').replace(/[\r\n"]/g,'_');return new Response(obj.body,{status:range?206:200,headers:{...(inline&&f.type.startsWith('video/')?{'Accept-Ranges':'bytes'}:{}),...(range?{'Content-Range':'bytes '+range.offset+'-'+(range.offset+range.length-1)+'/'+size,'Content-Length':String(range.length)}:size?{'Content-Length':String(size)}:{}),'Content-Type':inline?f.type:'application/octet-stream','Content-Disposition':(inline?'inline':'attachment')+'; filename="download"; filename*=UTF-8\'\''+encodeURIComponent(name),'Cache-Control':cacheControl,'Vary':'Cookie','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}})}
const CHAT_LIMIT=60;
async function participantKey(email){let bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(lower(email)));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')}
function chatDepartment(db,m,requested){return (manager(m)||employee(m)&&personTeams(pBy(db,m.emp)).length>1)?(requested==='all'?'all':requested==='video'?'video':'design'):(tBy(db,m.team)?.department||'design')}
function customGroup(id,name,count){
 return {thread:'group:custom:'+id,name,kind:'group',subtitle:'Private group · '+count+' people'};
}
async function chatDirectory(db,m,env,requested){
 let dept=chatDepartment(db,m,requested),deptTeams=db.teams.filter(t=>dept==='all'||(t.department||'design')===dept),ids=new Set(deptTeams.map(t=>t.id)),mine=await participantKey(m.email);
 let contacts=[];
 for(let email of adminEmails(env,db))contacts.push({email,name:email===lower(env.DESIGN_HUB_OWNER_EMAIL)?'Team Leader':'Team Leader (alternate account)',subtitle:'Management'});
 for(const t of db.teams)if(t.email)contacts.push({email:lower(t.email),name:t.lead,subtitle:t.name+' · Incharge'});
 for(let p of db.people)if(personTeams(p).some(id=>ids.has(id))&&p.email)contacts.push({email:lower(p.email),name:p.name,subtitle:personTeams(p).filter(id=>ids.has(id)).map(id=>tBy(db,id)?.name+(dept==='all'?' · '+(tBy(db,id)?.department==='video'?'Video':'Poster'):'')).join(' / ')+(employee(m)?'':' · Member')});
 let personal=[],seen=new Set();
 for(let p of contacts){if(p.email===m.email||seen.has(p.email))continue;seen.add(p.email);let peer=await participantKey(p.email);personal.push({thread:'dm:'+([mine,peer].sort().join(':')),name:p.name,subtitle:p.subtitle,kind:'personal'})}
 const memberIds=employee(m)?personTeams(pBy(db,m.emp)):m.studioIds||[];
 const groups=db.teams.filter(t=>t.id===studioKey(db,t)&&(admin(m)||memberIds.some(id=>tBy(db,id)?.name===t.name)))
  .map(t=>({thread:'group:studio:'+t.id,name:t.name,subtitle:'Studio group',kind:'group'}));
 if(env.DB.groupsFor)for(const g of await env.DB.groupsFor(mine)){
  if(g.members.includes(mine))groups.push(customGroup(g.id,g.name,g.members.length));
 }
 return {mine,department:dept,personal,groups}
}
async function chatAccess(env,req,url){let u=identity(req);if(!u)err(401,'Sign in to access chat.');let {db}=await load(env),m=membership(db,u,env),dir=await chatDirectory(db,m,env,url.searchParams.get('department'));return {db,m,dir}}
function requireThread(dir,thread){let found=[...dir.personal,...dir.groups].find(x=>x.thread===thread);if(!found)err(403,'You do not have access to this conversation.');return found}
function publicMessage(row,mine){let file=row.file?JSON.parse(row.file):null;const counts={};for(const emoji of Object.values(row.reactions||{}))counts[emoji]=(counts[emoji]||0)+1;return {reply:row.reply||null,starred:!!row.stars?.includes(mine),reactions:counts,reaction:row.reactions?.[mine]||'',id:row.id,sender:row.sender_name,mine:row.sender_key===mine,text:row.body,created:row.created,attachment:file?{name:file.name,size:file.size,type:file.type}:null}}
function workChatContacts(db,m,dir,id){let w=wBy(db,id);if(!employee(m)||!seesWork(db,m,w)||w.extra)err(404,'Assigned work not found.');let contacts=w.assignerKey?dir.personal.filter(c=>c.thread.split(':').includes(w.assignerKey)):dir.personal.filter(c=>lower(c.name)===lower(w.by)||lower(w.by)==='team leader'&&c.subtitle==='Management');return {contacts,mention:'Regarding work: '+w.title+' (#'+w.id+')'} }
async function chatGet(req,env,url){let {db,m,dir}=await chatAccess(env,req,url),thread=url.searchParams.get('thread');if(url.searchParams.has('work'))return json(workChatContacts(db,m,dir,url.searchParams.get('work')));if(!thread){
 const allowed=[...dir.personal,...dir.groups];
 if(env.DB.inbox){
  const summaries=await env.DB.inbox();
  for(const item of allowed){
   const last=summaries[item.thread];
   if(last)item.last={pin:last.pin||null,revision:last.revision||0,id:last.id,text:last.text,created:last.created,mine:last.sender===dir.mine,incoming:last.total-(last.sent?.[dir.mine]||0),read:last.read?.[dir.mine]||0};
  }
 }
 return json({personal:dir.personal,groups:dir.groups,department:dir.department});
}requireThread(dir,thread);
if(env.DB.since&&url.searchParams.has('after')){
  const after=Number(url.searchParams.get('after'));
  if(!Number.isSafeInteger(after)||after<1)err(400,'Invalid message cursor.');
  return json({messages:(await env.DB.since(thread,after)).map(r=>publicMessage(r,dir.mine))});
}
let before=url.searchParams.get('before'),query=before?'SELECT * FROM chat_messages WHERE thread = ? AND id < ? ORDER BY id DESC LIMIT 61':'SELECT * FROM chat_messages WHERE thread = ? ORDER BY id DESC LIMIT 61',params=before?[thread,Number(before)]:[thread];if(before&&(!Number.isSafeInteger(Number(before))||Number(before)<1))err(400,'Invalid message cursor.');let rows=(await env.DB.prepare(query).bind(...params).all()).results||[];return json({messages:rows.slice(0,CHAT_LIMIT).reverse().map(r=>publicMessage(r,dir.mine)),hasOlder:rows.length>CHAT_LIMIT})}
async function authorizedMessage(env,dir,id,source){
 if(!Number.isSafeInteger(id)||id<1)err(400,'Choose a message.');
 if(source)requireThread(dir,source);
 if(env.DB.chatMessage&&!source)err(400,'Choose a conversation.');
 const row=env.DB.chatMessage?await env.DB.chatMessage(source,id):await env.DB.prepare('SELECT * FROM chat_messages WHERE id = ?').bind(id).first();
 if(!row||source&&row.thread!==source)err(404,'Message not found.');
 requireThread(dir,row.thread);
 return row;
}
async function chatSend(req,env,url){let origin=req.headers.get('Origin');if(origin&&origin!==url.origin)err(403,'Invalid request origin.');let {m,dir}=await chatAccess(env,req,url);let body,file=null;let content=req.headers.get('content-type')||'';if(content.startsWith('multipart/form-data')){if(Number(req.headers.get('content-length')||0)>MAX+1024*1024)err(413,'File too large.');let form=await req.formData();body={thread:form.get('thread'),text:form.get('text'),replyId:form.get('replyId')};file=form.get('file')}else{body=await req.json()}
 if(body.action==='createGroup'){
  const name=typeof body.name==='string'?body.name.trim():'';
  if(!name||name.length>80||!Array.isArray(body.contacts)||!body.contacts.length||body.contacts.length>dir.personal.length)err(400,'Enter a group name and select people.');
  const members=new Set([dir.mine]);
  for(const thread of body.contacts){
   if(!dir.personal.some(c=>c.thread===thread))err(403,'Choose people from your chat list.');
   const peer=thread.split(':').slice(1).find(k=>k!==dir.mine);
   if(peer)members.add(peer);
  }
  if(members.size<2)err(400,'Select at least one other person.');
  const id=await env.DB.createGroup(name,[...members]);
  return json({group:customGroup(id,name,members.size)},201);
 }
 let thread=String(body.thread||'');requireThread(dir,thread);let text=String(body.text||'').trim();if(text.length>4000)err(400,'Message must be under 4,000 characters.');let created=[],attachment=null;
 if(body.action==='read'){
  const count=Number(body.incoming);
  if(!Number.isSafeInteger(count)||count<1)err(400,'Invalid action.');
  if(env.DB.chatRead)await env.DB.chatRead(thread,dir.mine,count);
  return json({ok:true});
 }
 if(body.action!==undefined){
  const {action,value}=body,id=Number(body.id);
  if(!env.DB.chatAction||!Number.isSafeInteger(id)||id<1||!['star','pin','react'].includes(action))err(400,'Invalid action.');
  if(action==='react'? !['','👍','❤️','😂','😮','😢','🙏','🔥','👏','😍','🎉','💯','👌','😅','🤔','🙌','✅','👀','💪'].includes(value):typeof value!=='boolean')err(400,'Invalid value.');
  const row=await env.DB.chatAction(thread,id,dir.mine,action,value);
  if(!row)err(404,'Message not found.');
  return json({message:publicMessage(row,dir.mine)});
 }
 let reply=null;
 if(body.replyId){
  const original=await authorizedMessage(env,dir,Number(body.replyId),thread);
  reply={id:original.id,sender:original.sender_name,text:(original.body||JSON.parse(original.file||'null')?.name||'Attachment').slice(0,160)};
 }
 if(body.deleteId!==undefined){
  const row=await authorizedMessage(env,dir,Number(body.deleteId),thread);
  if(row.sender_key!==dir.mine)err(403,'Only the sender can delete this message.');
  const deleted=env.DB.deleteChatMessage
   ?await env.DB.deleteChatMessage(thread,row.id,dir.mine)
   :(await env.DB.prepare('DELETE FROM chat_messages WHERE id = ? AND thread = ? AND sender_key = ?').bind(row.id,thread,dir.mine).run()).meta.changes;
  if(!deleted)err(404,'Message not found.');
  return json({deleted:row.id});
 }
 if(body.forwardId!==undefined){
  const original=await authorizedMessage(env,dir,Number(body.forwardId),String(body.source||''));
  text=original.body;file=null;
  attachment=original.file?JSON.parse(original.file):null;
 }
 if(!text&&!file?.size&&!attachment)err(400,'Enter a message or choose a file.');
 try{attachment??=await storeFile(env,file,'chat',created);let row={thread,sender_key:dir.mine,sender_name:m.name,body:text,file:attachment?JSON.stringify(attachment):null,created:iso()};let result=await env.DB.prepare('INSERT INTO chat_messages (thread, sender_key, sender_name, body, file, created) VALUES (?, ?, ?, ?, ?, ?)').bind(row.thread,row.sender_key,row.sender_name,row.body,row.file,row.created,...(env.DB.chatAction?[reply]:[])).run();return json({message:publicMessage({...row,reply,id:result.meta.last_row_id},dir.mine)},201)}catch(e){for(let id of created)await env.BUCKET.delete(id).catch(()=>{});throw e}
}
async function chatFile(req,env,url){let {db,m,dir}=await chatAccess(env,req,url),id=Number(url.searchParams.get('id'));if(!Number.isSafeInteger(id)||id<1)err(404,'File not found.');let row=await authorizedMessage(env,dir,id,url.searchParams.get('thread'));if(!row?.file)err(404,'File not found.');if(admin(m)){let other=await chatDirectory(db,m,env,dir.department==='design'?'video':'design');dir={personal:[...dir.personal,...other.personal],groups:[...dir.groups,...other.groups]}}requireThread(dir,row.thread);let f=JSON.parse(row.file),type=String(f.type||'').split(';')[0].toLowerCase(),audio=['video/mp4','video/webm','video/quicktime','audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav','audio/x-wav','audio/aac','audio/x-m4a'].includes(type),inline=url.searchParams.get('preview')==='1'&&(audio||['image/jpeg','image/png','image/webp','image/gif','image/avif'].includes(type)),size=Number(f.size)||0,range=null,rangeHeader=req.headers.get('Range');
if(inline&&audio&&rangeHeader&&size){let match=/^bytes=(\d*)-(\d*)$/.exec(rangeHeader);if(!match||(!match[1]&&!match[2]))return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});let start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2])),end=match[1]&&match[2]?Math.min(size-1,Number(match[2])):size-1;if(start>=size||end<start||!Number.isSafeInteger(start)||!Number.isSafeInteger(end))return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});range={offset:start,length:end-start+1}}
let obj=await env.BUCKET.get(f.fileId,range?{range}:undefined);if(!obj)err(404,'File not found.');let name=String(f.name||'shared-file').replace(/[\r\n"]/g,'_');return new Response(obj.body,{status:range?206:200,headers:{'Content-Type':inline?type:'application/octet-stream','Content-Length':String(range?range.length:size),...(inline&&audio?{'Accept-Ranges':'bytes'}:{}),...(range?{'Content-Range':'bytes '+range.offset+'-'+(range.offset+range.length-1)+'/'+size}:{}),'Content-Disposition':(inline?'inline':'attachment')+"; filename=\"download\"; filename*=UTF-8''"+encodeURIComponent(name),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}})}

// Search only the signed-in user's current, authorized portal data. No external model or Drive API.
const askNorm=v=>String(v||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const askHas=(hay,needle)=>Boolean(needle)&&(' '+hay+' ').includes(' '+needle+' ');
const askDate=timestamp=>{let d=new Date(timestamp);return Number.isNaN(d.getTime())?'':new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(d)};
function askPortal(db,m,question,now=new Date()){
 let v=visible(db,m,0).db,q=askNorm(question).replace(/\bmembers?\b/g,word=>word==='members'?'employees':'employee'),today=askDate(now),result=(text,items=[])=>({text,items}),has=word=>askHas(q,word);
 if(!q)return result('Ask about names, photo links, works, teams, or reports.');
 let dept=has('video')&&!has('poster')?'video':(has('poster team')||has('poster workspace')||has('posters')&&!has('video'))?'design':'';
 if(dept){let ids=new Set(v.teams.filter(t=>t.department===dept).map(t=>t.id)),people=v.people.filter(p=>personTeams(p).some(id=>ids.has(id))),pids=new Set(people.map(p=>p.id));v={teams:v.teams.filter(t=>ids.has(t.id)),people,tasks:v.tasks.filter(w=>ids.has(workTeam(db,w)))}}
 let teamName=id=>v.teams.find(t=>t.id===id)?.name||'',deptName=id=>v.teams.find(t=>t.id===id)?.department==='video'?'Video':'Poster';
 let profile=p=>{let works=v.tasks.filter(t=>t.emp===p.id),done=works.filter(t=>t.status==='Completed').length;return {kind:'employee',title:p.name,detail:personTeams(p).filter(id=>v.teams.some(t=>t.id===id)).map(id=>teamName(id)+' · '+deptName(id)).join(' / ')+' · '+works.length+' total · '+(works.length-done)+' pending · '+done+' completed',photoLink:p.photoLink||'',id:p.id}};
 let work=w=>({kind:'work',title:w.title,detail:(v.people.find(p=>p.id===w.emp)?.name||'—')+' · '+w.status+' · '+w.priority+' priority'+(w.special?' · Special day':'')+(w.date?' · Due '+w.date:''),id:w.id,fileId:w.submission?.fileId?w.id:null,link:w.submission?.link||w.ref||'',department:deptName(workTeam(db,w))});
 let teamMatches=v.teams.filter(t=>askHas(q,askNorm(t.name))),teamIds=new Set(teamMatches.map(t=>t.id)),scope=teamMatches.length?v.people.filter(p=>personTeams(p).some(id=>teamIds.has(id))):v.people;
 let exact=scope.filter(p=>askHas(q,askNorm(p.name))),photo=/\b(photo|photos|pic|picture|image|drive|portrait|dp)\b/.test(q)||q.includes('ഫോട്ടോ'),employeeAsk=photo||/\b(employee|employees|staff|designer|designers|member|members|profile)\b/.test(q)||q.includes('ജീവനക്കാര');
 let terms=q.split(' '),partial=scope.filter(p=>askNorm(p.name).split(' ').some(n=>n.length>=2&&terms.some(t=>!['video','poster','team','studio','employee','employees','work','works','staff'].includes(t)&&(t===n||t.length>=3&&n.startsWith(t)))));
 let matchingTitle=v.tasks.some(t=>askHas(q,askNorm(t.title))),matches=exact.length?exact:matchingTitle&&!photo?[]:partial,workIntent=/\b(work|works|task|tasks|assignment|assignments|pending|completed|complete|priority|special|overdue|deadline|report|reports|today|month|monthly|daily|download|submitted|submission|gallery|status|done)\b/.test(q)||q.includes('വർക്ക്'),status=has('pending')||has('incomplete')||has('not completed')?'Pending':has('completed')||has('complete')||has('done')?'Completed':'';
 let resourceQuery=terms.filter(t=>!['show','me','find','get','open','give','the','a','an','link','links','drive','google','folder','folders','shared','resource','resources','asset','assets','please','for'].includes(t)).join(' '),resourceMatches=(db.resources||[]).filter(r=>q===askNorm(r.title)||resourceQuery===askNorm(r.title)||resourceQuery===askNorm(r.title).replace(/s$/,'')||q===askNorm(r.description));
 let resourceIntent=has('elements')||has('resources')||has('resource library')||has('resource')||has('assets')||has('folder')||has('folders')||has('logos')||has('logo')||has('photos')||has('photo')||has('drive');
 if((!matches.length&&!employeeAsk&&resourceIntent)||(!matches.length&&!workIntent&&resourceMatches.length&&!has('employee')&&!has('employees')&&!has('staff')&&!has('profile'))){
  let list=resourceMatches.length?resourceMatches:has('elements')||has('resources')||has('resource library')||has('assets')||has('folders')?db.resources:[];
  if(list.length)return result('Found '+list.length+' shared element'+(list.length===1?'':'s')+'. Google Drive access permissions still apply.',list.slice(0,30).map(r=>({kind:'resource',title:r.title,detail:r.description||'Shared Drive resource',link:r.url})));
 }
 let photoOnly=photo&&!workIntent;
 if(matches.length&&(photoOnly||!workIntent&&!status)){
   let items=matches.slice(0,30).map(profile);
   return result(matches.length===1?(items[0].photoLink?'Found '+items[0].title+'. The saved Drive photo link is below.':'Found '+items[0].title+'. No photo link is saved yet. The Team Leader can add it in Settings.'):'Found '+matches.length+' matching people. Choose the correct person using their team and workspace.',items)
 }
 if(photoOnly){if(employeeAsk&&(/^(all |employee |staff )?(photos|photo links|pictures|drive links)$/.test(q)||has('all employees')||has('employee photos'))){return result((employee(m)?'Photo links (':'Member photo links (')+scope.length+' visible people).',scope.slice(0,30).map(profile))}return result('No name matched in your accessible workspace. Enter the exact name or a part of it.')}
 if(employeeAsk&&!workIntent&&!matches.length&&(has('all employees')||has('total employees')||has('how many employees')||has('employees')||has('staff')||teamMatches.length)){return result(scope.length+(employee(m)?(scope.length===1?' person':' people'):(scope.length===1?' member':' members'))+' in your accessible workspace'+(teamMatches.length?' · '+teamMatches[0].name:'')+'.',scope.slice(0,30).map(profile))}
 let tasks=v.tasks.filter(t=>!teamMatches.length||teamIds.has(workTeam(db,t)));
 if(matches.length)tasks=tasks.filter(t=>matches.some(p=>p.id===t.emp));
 let namedWorks=tasks.filter(t=>askHas(q,askNorm(t.title)));
 if(namedWorks.length)tasks=namedWorks;
 if(status)tasks=tasks.filter(t=>t.status===status);
 if(has('extra work')||has('extra works'))tasks=tasks.filter(t=>t.extra===true);
 if(has('priority')||has('urgent'))tasks=tasks.filter(t=>t.priority==='High'&&!t.special);
 if(has('special')||has('special day'))tasks=tasks.filter(t=>t.special);
 if(has('overdue'))tasks=tasks.filter(t=>t.status!=='Completed'&&t.date&&t.date<today);
 if(has('download')||has('gallery')||has('submitted')||has('submission')||has('files'))tasks=tasks.filter(t=>t.submission);
 let period='',explicitDate=String(question).match(/\b(20\d{2}-\d{2}-\d{2})\b/),explicitMonth=String(question).match(/\b(20\d{2}-\d{2})\b/);
 if(explicitDate)period=explicitDate[1];else if(explicitMonth)period=explicitMonth[1];else if(has('today')||has('daily'))period=today;else if(has('this month')||has('monthly'))period=today.slice(0,7);
 else if(has('yesterday')){period=askDate(new Date(now.getTime()-86400000))}
 else if(has('last month')){let [y,mo]=today.split('-').map(Number);period=new Date(Date.UTC(y,mo-2,1)).toISOString().slice(0,7)}
 if(!period){let months=['january','february','march','april','may','june','july','august','september','october','november','december'],idx=months.findIndex(m=>has(m));if(idx>=0)period=(terms.find(t=>/^20\d{2}$/.test(t))||today.slice(0,4))+'-'+String(idx+1).padStart(2,'0')}
 if(period)tasks=tasks.filter(t=>(t.workDate||askDate(t.created||t.history?.[0]?.at)).startsWith(period));
 let generic=new Set('show me find search get list give tell what who how many much has have having is are the a an of for in on by from to all total employee employees staff designer designers member members profile work works task tasks assignment assignments assigned extra pending incomplete completed complete done not priority high urgent special day overdue deadline report reports today yesterday this last month monthly daily download submitted submission gallery status files file video poster posters team workspace details link please current my our january february march april may june july august september october november december'.split(' '));
 let knownTokens=new Set([...matches.flatMap(p=>askNorm(p.name).split(' ')),...teamMatches.flatMap(t=>askNorm(t.name).split(' '))]),extra=terms.filter(t=>!generic.has(t)&&!knownTokens.has(t)&&!/^\d+$/.test(t));
 if(!namedWorks.length&&extra.length){let filtered=tasks.filter(t=>{let hay=askNorm([t.title,t.desc,t.submission?.name,t.submission?.notes,t.by,v.people.find(p=>p.id===t.emp)?.name].join(' '));return extra.every(k=>hay.includes(k))});if(filtered.length)tasks=filtered;else if(!matches.length&&!teamMatches.length)return result('No matching person or work found. Try a name, exact work title, pending works, or a monthly report.')}
 if(workIntent||namedWorks.length||matches.length||extra.length&&tasks.length||teamMatches.length){
  let done=tasks.filter(t=>t.status==='Completed').length,caption=(matches.length?matches.map(p=>p.name).join(', '):teamMatches.length?teamMatches.map(t=>t.name+' ('+(t.department==='video'?'Video':'Poster')+')').join(', '):dept?dept==='video'?'Video workspace':'Poster workspace':'Your accessible workspace');
  return result(caption+(period?' · assigned '+period:'')+': '+tasks.length+' matching work'+(tasks.length===1?'':'s')+' · '+(tasks.length-done)+' pending · '+done+' completed.'+(tasks.length>30?' Showing the first 30. Refine your search for more.':''),tasks.slice(0,30).map(work))
 }
 if(has('team')||has('teams'))return result(v.teams.length+' visible teams.',v.teams.map(t=>({kind:'team',title:t.name,detail:(t.department==='video'?'Video':'Poster')+' · Incharge: '+t.lead+' · '+v.people.filter(p=>personTeams(p).includes(t.id)).length+' visible people'})));
 return result('I search the portal records, not the internet. Try a name, a work title, “Pending works”, “Special day works”, or “Monthly report”.')
}
async function askResponse(req,env,url){let u=identity(req);if(!u)err(401,'Sign in to search the workspace.');let {db}=await load(env),m=membership(db,u,env),q=String(url.searchParams.get('q')||'').trim();if(!q||q.length>300)err(400,'Enter a question up to 300 characters.');let preview=url.searchParams.get('previewEmployee');if(preview!==null){if(!manager(m))err(403,'Portal preview requires management access.');let p=pBy(db,preview);if(!seesPerson(m,p))err(404,'Person not found.');if(!admin(m)){db={...db,tasks:db.tasks.filter(w=>seesWork(db,m,w)),teams:db.teams.filter(t=>m.studioIds.includes(t.id))}}m={role:'emp:'+p.id,emp:p.id,team:p.team,name:p.name}}return json(askPortal(db,m,q))}
// The page names its script and styles by version (see scripts/build.mjs), so browsers can keep them until the next change.
function asset(key,version){let data=ASSETS[key];if(data==null)return new Response('Not found',{status:404});let type=key.endsWith('.js')?'text/javascript':key.endsWith('.css')?'text/css':'text/html';return new Response(data,{headers:{'Content-Type':type+'; charset=utf-8','Cache-Control':version&&version===ASSETS.version?'public, max-age=31536000, s-maxage=31536000, immutable':type==='text/html'?'no-cache':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin'}})}
export default {async fetch(req,env){try{let url=new URL(req.url),path=url.pathname,u=identity(req);if(path.startsWith('/trial')){if(!u||!owner(u,env,(await load(env)).db))err(403,'Only Team Leader can access the old trial.');if(path==='/trial')return Response.redirect(url.origin+'/trial/',302);return asset('trial/'+(path==='/trial/'?'index.html':path.slice(7)))}if(path==='/api/state'&&req.method==='GET'){let {db,revision}=await load(env);
 const user=membership(db,u,env);
 if(url.searchParams.has('previewLead')){
   if(!admin(user))err(403,'Only the Team Leader can preview incharges.');
   const selected=tBy(db,Number(url.searchParams.get('previewLead')));
   if(!selected)err(404,'Team not found.');
   return json({...visible(db,{role:'lead:'+studioKey(db,selected),team:studioKey(db,selected),studioIds:db.teams.filter(t=>t.name===selected.name).map(t=>t.id),name:selected.lead},revision),leadPreview:true});
 }
 // The regular check sends nothing when the browser already has this revision.
 if(url.searchParams.get('since')===String(revision)&&url.searchParams.get('role')===user.role)return json({unchanged:true,revision,role:user.role});
 return json(visible(db,user,revision))}if(path==='/api/action'&&req.method==='POST'){if(!u)err(401,'Sign in first.');return await mutate(req,env,u)}if(path==='/api/file'&&req.method==='GET')return await fileResponse(req,env,u,url);if(path==='/api/ask'&&req.method==='GET')return await askResponse(req,env,url);if(path==='/api/chat'&&req.method==='GET')return await chatGet(req,env,url);if(path==='/api/chat'&&req.method==='POST')return await chatSend(req,env,url);if(path==='/api/chat/file'&&req.method==='GET')return await chatFile(req,env,url);if(path.startsWith('/api/'))err(404,'Not found.');if(path==='/employee')return Response.redirect(url.origin+'/employee/',302);if(path==='/employee/')return asset('live/index.html');if(path==='/employee/app.js'||path==='/employee/style.css')return asset('live/'+path.split('/').pop(),url.searchParams.get('v'));if(path==='/'||path==='/index.html')return asset('live/index.html');if(path==='/app.js'||path==='/style.css')return asset('live'+path,url.searchParams.get('v'));return new Response('Not found',{status:404})}catch(e){if(e.storageFull)return json({error:e.message},507);if(!(e instanceof HttpError))console.error(e);return json({error:e instanceof HttpError?e.message:'Workspace is temporarily unavailable. Please try again.'},e instanceof HttpError?e.code:500)}}};
