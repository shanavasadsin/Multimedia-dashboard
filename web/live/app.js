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

'use strict';
const $=s=>document.querySelector(s), app=$('#app'), modal=$('#modal');
const states=['Pending','Completed'], priorities=['Low','Medium','High'];
const lineIcon=body=>'<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'+body+'</svg>';
const icons={
 Dashboard:lineIcon('<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9v11h14V9M9 20v-7h6v7"/>'),
 Teams:lineIcon('<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>'),
 Members:lineIcon('<circle cx="9" cy="8" r="3.3"/><path d="M2.5 20v-2.5a5.5 5.5 0 0 1 5.5-5.5h2a5.5 5.5 0 0 1 5.5 5.5V20M16 5a3.4 3.4 0 0 1 0 6.5M17 13a5 5 0 0 1 4.5 5v2"/>'),
 'All Works':lineIcon('<rect x="5" y="5" width="14" height="16" rx="2"/><rect x="9" y="2.5" width="6" height="5" rx="1.5"/><path d="m8 12 1.5 1.5L12 11m2 2h2m-8 4h8"/>'),
 Reports:lineIcon('<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M8 16v-4m4 4V8m4 8v-6"/>'),
 Chat:lineIcon('<path d="M20.5 11a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-3.5-.7L4 20l1.2-4A8.5 8.5 0 1 1 20.5 11Z"/><path d="M8.5 11h.01m3.5 0h.01m3.5 0h.01" stroke-width="2.5"/>'),
 'Work Gallery':lineIcon('<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="8.5" cy="9" r="1.5"/><path d="m4 17 5-5 3 3 4-4 5 5"/>'),
 Elements:lineIcon('<path d="M12 3 21 8l-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/>'),
 Settings:lineIcon('<path d="m10 3-.7 2.5-2 .9-2.4-1.2-2 2 1.2 2.4-.9 2L1 12l.3 2.7 2.6.5.9 2-1.2 2.4 2 2 2.4-1.2 2 .9.7 2.5h2.6l.7-2.5 2-.9 2.4 1.2 2-2-1.2-2.4.9-2 2.6-.5.3-2.7-2.2-.4-.9-2 1.2-2.4-2-2L17 6.4l-2-.9-.7-2.5z" transform="translate(1 0) scale(.91)"/><circle cx="12" cy="12" r="3.2"/>'),
 Instagram:lineIcon('<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17 7h.01" stroke-width="2.5"/>'),
 Bell:lineIcon('<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>'),
 Calendar:lineIcon('<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-11 5h4"/>'),
 Bolt:lineIcon('<path d="m13 2-8 12h6l-1 8 9-12h-6l1-8Z"/>'),
 Poster:lineIcon('<rect x="5" y="3" width="14" height="18" rx="2"/><circle cx="9" cy="8" r="1.5"/><path d="m5 16 5-5 4 4 2-2 3 3"/>'),
 Video:lineIcon('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m10 9 5 3-5 3V9Z"/>'),
 Learn:lineIcon('<path d="M12 6C8.5 3 5.5 3 3 4v15c3-1 6-.5 9 2 3-2.5 6-3 9-2V4c-2.5-1-5.5-1-9 2Zm0 0v15"/>'),
 Brand:lineIcon('<path d="m12 3 9 5v8l-9 5-9-5V8l9-5Z"/><path d="m3 8 9 5 9-5m-9 5v8"/>'),
 Ads:lineIcon('<path d="M3 10h5l12-5v14L8 14H3v-4Zm5 4 2 6h3l-2-5"/>'),
 Sun:lineIcon('<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>'),
 Moon:lineIcon('<path d="M20.5 15.7A9 9 0 0 1 8.3 3.5 9 9 0 1 0 20.5 15.7Z"/>'),
 Spark:lineIcon('<path d="m12 3 2.6 6.4L21 12l-6.4 2.6L12 21l-2.6-6.4L3 12l6.4-2.6L12 3Z"/>')
};icons['My Works']=icons['All Works'];icons['Monthly Targets']=icons.Reports;icons.Posting=lineIcon('<path d="M21 11.5V12a9 9 0 1 1-5.3-8.2"/><path d="m8.5 11.5 3 3L21 5"/>');icons['Team Target']=lineIcon('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>');
function relative(days){const d=new Date();d.setDate(d.getDate()+days);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
const themeKey='design-hub-theme';
let darkMode=document.documentElement.dataset.theme==='dark';
function themeButton(){return '<button type="button" class="theme-toggle" data-toggle-theme aria-label="Switch to '+(darkMode?'light':'dark')+' mode" aria-pressed="'+darkMode+'"><span aria-hidden="true">'+(darkMode?icons.Sun:icons.Moon)+'</span> '+(darkMode?'Light mode':'Dark mode')+'</button>'}
function toggleTheme(){darkMode=!darkMode;document.documentElement.dataset.theme=darkMode?'dark':'light';try{localStorage.setItem(themeKey,darkMode?'dark':'light')}catch{}let b=document.querySelector('[data-toggle-theme]');if(b){b.outerHTML=themeButton();document.querySelector('[data-toggle-theme]')?.focus()}}
const leadView=new URLSearchParams(location.search).get('incharge');
const employeePortal=location.pathname==='/employee'||location.pathname.startsWith('/employee/');
let allDb={teams:[],people:[],tasks:[]};let activeDepartment='design';try{let remembered=localStorage.getItem('design-hub-department');if(['design','video','all'].includes(remembered))activeDepartment=remembered}catch{};
let db={teams:[],people:[],tasks:[]},revision=-1,sessionEmail='',sessionName='',busy=false,ready=false,accountRole='',previewData=null,previewId=null,previewMode=false;
let targetMonth=relative(0).slice(0,7);
let role='',page=employeePortal?'My Works':'Dashboard',teamId=null,personId=null,query='',statusFilter='All',teamFilter='All',workEmployeeFilter='All',toastTimer,reportDate=relative(0),reportMonth=relative(0).slice(0,7),reportMode='daily';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const person=id=>db.people.find(x=>x.id===Number(id)),team=id=>db.teams.find(x=>x.id===Number(id)),task=id=>db.tasks.find(x=>x.id===Number(id));
function studioTeams(){return allDb.teams.filter(t=>t.department!=='video')}
function ownStudio(id){
 const list=typeof allDb==='undefined'?db.teams:allDb.teams;
 const own=list.find(t=>role==='lead:'+t.id);
 return !!own&&list.some(t=>t.id===Number(id)&&t.name===own.name)
}
const isAdmin=()=>role==='admin',isEmployee=()=>role.startsWith('emp:'),canAssign=t=>isAdmin()||role.startsWith('lead:')&&(t?ownStudio(workTeam(t)):db.teams.some(team=>ownStudio(team.id)));
const actor=()=>isAdmin()?'Team Leader':isEmployee()?person(role.split(':')[1])?.name:sessionName;
const people=()=>db.people.filter(p=>!isEmployee()||role==='emp:'+p.id);
const teams=()=>db.teams.filter(t=>!isEmployee()||people().some(p=>personTeams(p).includes(t.id)));
const works=()=>db.tasks.filter(t=>people().some(p=>p.id===t.emp));
const unseenWorks=()=>isEmployee()?works().filter(t=>t.unseen===true&&t.status!=='Completed').sort((a,b)=>b.id-a.id):[];
const allowed=t=>t&&works().some(w=>w.id===t.id);
const stat=(ts,status)=>ts.reduce((total,t)=>{
 if(status&&t.status!==status)return total;
 // A trailing quantity represents deliverables in one assignment. Ignore years and other title numbers.
 const match=String(t.title||'').match(/\(\s*([1-9]\d{0,2})(?:\s+(?:designs?|slides?|posters?|works?|covers?|pages?|videos?))?(?:,\s*story size (?:excluded|not included))?\s*\)\s*$/i);
 return total+(match?Number(match[1]):1);
},0);
const cls=s=>({'Pending':'pending','Completed':'completed','High':'high','Medium':'medium','Low':'low'}[s]||'');
const badge=s=>'<span class="badge '+cls(s)+'">'+esc(s)+'</span>';
const fmt=d=>d?new Date(d+'T12:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}):'No deadline';
const initials=n=>n.trim().split(/\s+/).map(s=>s[0]).slice(0,2).join('').toUpperCase();
const options=(list,val)=>list.map(v=>{let [id,name]=Array.isArray(v)?v:[v,v];return '<option value="'+esc(id)+'" '+(String(id)===String(val)?'selected':'')+'>'+esc(name)+'</option>'}).join('');
const nextId=list=>Math.max(0,...list.map(x=>x.id))+1;
const deptOf=t=>t?.department||'design';
const personTeams=p=>p?(p.teamIds?.length?p.teamIds:[p.team]):[],workTeam=(w,source)=>w?.teamId||(source?source.people.find(p=>p.id===w?.emp):person(w?.emp))?.team;

const deptName=d=>d==='all'?'All':d==='video'?'Video':'Poster';
const teamLabel=t=>t?(t.name+(activeDepartment==='all'&&!t.groupIds?' · '+deptName(deptOf(t)):'')):'';
const membershipLabel=p=>personTeams(p).map(id=>team(id)).filter(Boolean).map(teamLabel).join(' / ');
const personLabel=p=>p.name+(activeDepartment==='all'?' · '+personTeams(p).map(id=>team(id)).filter(Boolean).map(t=>deptName(deptOf(t))).join(' + '):'');
function groupedTeams(list){if(activeDepartment!=='all')return list;let groups=new Map();for(let t of list){let key=t.name.trim().toLowerCase();if(!groups.has(key))groups.set(key,{...t,groupIds:[],leads:[]});let g=groups.get(key);g.groupIds.push(t.id);if(t.lead&&!g.leads.some(x=>x===t.lead))g.leads.push(t.lead)}return [...groups.values()].map(g=>({...g,lead:g.leads.join(' / ')}))}
function teamMember(group,actualTeamId){return !!group&&(group.groupIds||[group.id]).some(id=>String(id)===String(actualTeamId))}
function teamMatches(filter,actualTeamId){if(filter==='All')return true;if(activeDepartment!=='all')return String(actualTeamId)===String(filter);return teamMember(groupedTeams(teams()).find(g=>String(g.id)===String(filter)),actualTeamId)}
function scopeDb(source,dept){let teams=source.teams.filter(t=>dept==='all'||deptOf(t)===dept),ids=new Set(teams.map(t=>t.id)),people=source.people.filter(p=>personTeams(p).some(id=>ids.has(id))),pids=new Set(people.map(p=>p.id));return {teams,people,tasks:source.tasks.filter(w=>pids.has(w.emp)&&ids.has(workTeam(w,source)))}}
function setPreview(id){let p=previewData?.people.find(x=>x.id===Number(id));if(!p){db={teams:[],people:[],tasks:[]};role='emp:0';sessionName='Portal preview';return}let same=previewId===p.id&&role==='emp:'+p.id;previewId=p.id;role='emp:'+p.id;sessionName=p.name+' (preview)';let myTeams=previewData.teams.filter(t=>personTeams(p).includes(t.id));activeDepartment=myTeams.length>1?(same?activeDepartment:'all'):deptOf(myTeams[0]);db=scopeDb({teams:myTeams,people:[p],tasks:previewData.tasks.filter(t=>t.emp===p.id)},activeDepartment)}
const dualView=()=>isEmployee()&&(previewMode?previewData?.teams.filter(t=>personTeams(previewData.people.find(p=>p.id===previewId)).includes(t.id)).length>1:allDb.teams.length>1);
function switchDepartment(dept){if(!(isAdmin()&&!previewMode||role.startsWith('lead:')||dualView())||!['design','video','all'].includes(dept)||dept===activeDepartment)return;
 const previous=db.teams,scroll=$('.sidebar')?.scrollTop||0;
 if(page==='Chat'){
  if(chatVoice||chatSending||$('#chatForm [name=attachment]')?.files.length){notify('Finish your message before switching.');return}
  saveChatDraft();
 }
 activeDepartment=dept;if(previewMode&&isEmployee()){let p=previewData.people.find(p=>p.id===previewId);db=scopeDb({teams:previewData.teams.filter(t=>personTeams(p).includes(t.id)),people:[p],tasks:previewData.tasks.filter(t=>t.emp===p.id)},dept)}else{try{if(!previewMode)localStorage.setItem('design-hub-department',dept)}catch{}db=scopeDb(allDb,dept)}
 const studios=groupedTeams(teams());
 function matchStudio(id){
  const old=previous.find(t=>String(t.id)===String(id));
  return old?studios.find(t=>t.name.trim().toLowerCase()===old.name.trim().toLowerCase())?.id:null;
 }
 teamId=matchStudio(teamId)??null;
 teamFilter=String(matchStudio(teamFilter)??'All');
 galleryTeam=String(matchStudio(galleryTeam)??'All');
 if(!person(personId))personId=null;
 if(!person(workEmployeeFilter))workEmployeeFilter='All';
 if(!person(galleryEmployee))galleryEmployee='All';
 if(!person(reportEmployeeId))reportEmployeeId='All';
 render();
 const sidebar=$('.sidebar');if(sidebar)sidebar.scrollTop=scroll;
}
function departmentSwitch(){return isAdmin()&&!previewMode||role.startsWith('lead:')||dualView()?'<div class="department-switch" role="group" aria-label="Select workspace"><button data-department="design" aria-pressed="'+(activeDepartment==='design')+'" class="'+(activeDepartment==='design'?'selected':'')+'">'+icons.Poster+'<span>Poster</span></button><button data-department="video" aria-pressed="'+(activeDepartment==='video')+'" class="'+(activeDepartment==='video'?'selected':'')+'">'+icons.Video+'<span>Video</span></button><button data-department="all" aria-pressed="'+(activeDepartment==='all')+'" class="'+(activeDepartment==='all'?'selected':'')+'">'+icons.Teams+'<span>All</span></button></div>':'<div class="department-label">'+deptName(activeDepartment)+' team</div>'}
var headEmails=[];
function acceptState(s){headEmails=s.heads||[];revision=s.revision;accountRole=s.role;sessionEmail=s.email;ready=true;allDb=s.db;
if(employeePortal&&!s.role.startsWith('emp:')){previewMode=true;previewData=s.db;
if(s.role.startsWith('lead:')){
 const id=Number(s.role.slice(5));
 const ownIds=s.db.teams.filter(t=>t.name===s.db.teams.find(x=>x.id===id)?.name).map(t=>t.id);
 previewData={...s.db,teams:s.db.teams.filter(t=>ownIds.includes(t.id)),people:s.db.people.filter(p=>personTeams(p).some(i=>ownIds.includes(i))),tasks:s.db.tasks.filter(w=>ownIds.includes(workTeam(w,s.db)))};
}
let remembered=previewData.people.find(p=>p.id===previewId),preferred=previewData.people.find(p=>deptOf(previewData.teams.find(t=>t.id===p.team))===activeDepartment);setPreview(remembered?.id||preferred?.id||previewData.people[0]?.id);return}
const changed=role!==s.role;
previewMode=!!s.leadPreview;role=s.role;sessionName=s.name;
if(role.startsWith('lead:')&&changed)activeDepartment='all';
if(!isEmployee())db=scopeDb(s.db,activeDepartment);else if(isEmployee()&&s.db.teams.length>1){db=scopeDb(s.db,activeDepartment)}else{db=s.db;activeDepartment=deptOf(s.db.teams[0])}if(!employeePortal&&isEmployee()){location.replace('/employee/');return}if(page==='Settings'&&!isAdmin())page='Dashboard';if(isEmployee()&&['All Works','Teams','Today Work','Members'].includes(page))page='My Works'}
function showAccessError(message){syncAskWidget(false);app.innerHTML='<div class="access-screen"><div class="panel"><span class="mark">M</span><h1>Media Hub</h1><p>'+esc(message)+'</p><a class="button-link" href="/signin-with-google?return_to='+(employeePortal?'%2Femployee%2F':'%2F')+'" target="_top">Sign in with Google</a><button data-refresh style="margin-left:8px">Try again</button></div></div>'}
let storageUsed=null,driveInfo=null;
// Storage use comes from Google Drive, so it is asked for only when Settings opens.
async function loadStorage(){
 if(!isAdmin()||previewMode||leadView)return;
 try{const r=await fetch('/api/state?since='+revision+'&role='+encodeURIComponent(accountRole),{cache:'no-store'}),v=await r.json();if(!r.ok)return;driveInfo=v.drive??null;storageUsed=v.storageUsed??null;const box=$('#storagePanel');if(box)box.innerHTML=usagePanel()}catch{}
}
function headsPanel(){
 return '<section class="panel" style="margin-top:15px"><div class="section-title" style="margin-top:0"><h2>Team Heads</h2><button class="primary" data-head-add>＋ Add Team Head</button></div><p class="note">Full access to all teams, files, access settings and Google Drive connection.</p>'+headEmails.map((email,i)=>'<div class="settings-row"><span class="avatar">'+esc(email[0].toUpperCase())+'</span><div style="flex:1;min-width:0;overflow-wrap:anywhere"><strong>'+esc(email)+'</strong><div class="sub">'+(i?'Team Head':'Owner')+(email===sessionEmail?' · You':'')+'</div></div>'+(i&&email!==sessionEmail?'<button class="danger" data-head-remove="'+esc(email)+'">Remove</button>':'')+'</div>').join('')+'</section>';
}
function editHead(email){
 showModal(modalHead(email?'Remove Team Head':'Add Team Head')+'<form id="headForm" class="submission-form"><label class="field">Google login email<input name="email" required type="email" maxlength="254" placeholder="name@gmail.com" '+(email?'readonly value="'+esc(email)+'"':'')+'></label><p class="note">'+(email?'This account will lose dashboard access. Existing files and work will remain.':'This account can manage all teams, delete files, grant access and reconnect Google Drive.')+'</p><div class="actions"><button type="button" data-close>Cancel</button><button type="submit" class="'+(email?'danger':'primary')+'">'+(email?'Remove access':'Grant full access')+'</button></div></form>');
}
// Start fresh: a backup of the details first, then DELETE typed by hand, then every work goes.
function startFreshPanel(){const n=allDb.tasks.length;return '<section class="panel" style="margin-top:15px"><div class="section-title" style="margin-top:0"><h2>Start fresh</h2><button class="danger" data-start-fresh '+(n?'':'disabled')+'>Delete all works</button></div><p class="sub">'+(n?n+(n===1?' work':' works')+' in the hub. Members, teams, targets and chat stay.':'There are no works in the hub.')+'</p></section>'}
function startFreshDialog(){
 if(!isAdmin()||previewMode||!allDb.tasks.length)return;
 const files=allDb.tasks.reduce((n,t)=>n+submissionFiles(t.submission).length+briefReferences(t).length,0);
 showModal(modalHead('Delete all works?')+'<p><strong>'+allDb.tasks.length+' works and '+files+' uploaded files</strong> will be permanently deleted, for everyone. This cannot be undone.</p><ul class="fresh-list"><li><strong>Deleted:</strong> pending and completed works, Students Out, gallery files, references, posting status</li><li><strong>Kept:</strong> members, teams, monthly and team targets, team sheets, chat, elements</li></ul><form id="startFreshForm"><p><button type="button" data-fresh-backup>1. Download backup</button></p><p class="note">The backup has the work details and links, not the photos and videos. Download the files you want to keep from Work Gallery first.</p><label class="field">2. Type DELETE<input name="confirm" autocomplete="off" required pattern="DELETE"></label><p role="status" id="freshStatus"></p><div class="actions"><button type="button" data-close>Cancel</button><button type="submit" class="danger" disabled>Delete all works</button></div></form>');
}
function downloadBackup(){
 const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify({saved:new Date().toISOString(),...allDb},null,1)],{type:'application/json'}));
 a.href=url;a.download='media-hub-backup-'+relative(0)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
 const form=$('#startFreshForm');form.dataset.backup='1';$('#freshStatus').textContent='Backup downloaded.';form.querySelector('[type=submit]').disabled=!form.checkValidity();
}
async function startFresh(form){
 if(!form.dataset.backup||!form.checkValidity())return;
 // Works added by someone while this runs have a higher number and stay.
 const upTo=Math.max(...allDb.tasks.map(t=>t.id)),left=()=>allDb.tasks.filter(t=>t.id<=upTo).length,total=left();
 form.querySelectorAll('button,input').forEach(b=>b.disabled=true);let failures=0;
 while(left()){
  const status=$('#freshStatus');if(status)status.textContent='Deleting… '+(total-left())+' / '+total+'. Keep this page open.';
  if(!await apiAction('clearWorks',{confirm:'DELETE',upTo})){if(++failures>4)break;await pause(1500)}else failures=0;
 }
 modal.close();notify(left()?left()+' works are left. Open Delete all works again to finish.':'All works deleted. The hub is ready for a fresh start.',8000);
}
function usagePanel(){
 if(driveInfo){
  const {email,used,limit,error}=driveInfo;
  const gb=n=>(n/1e9).toFixed(2)+' GB';
  const available=limit?Math.max(0,limit-used):null;
  const warning=limit&&used>=limit?'Storage full. Free space or submit a URL.':limit&&used>=limit*.9?'Storage almost full.':'';
  const details=error?'Drive unavailable. Try reconnecting.':!email?'Connect a Google account to store uploads in a private Multimedia Hub folder.':gb(used)+' used across Google services'+(limit?' · '+gb(available)+' free <progress max="'+limit+'" value="'+used+'"></progress> ':' ')+warning;
  return '<div class="callout"><strong>Google Drive '+esc(email||'')+'</strong><p>'+details+'</p><a href="/connect-drive">'+(email?'Reconnect':'Connect')+' Google Drive</a></div>';
 }
 if(!Number.isFinite(storageUsed))return '';
 const message=storageUsed>=1e10?'Storage full. Delete files from Work Gallery or submit a URL.':storageUsed>=9e9?'Storage almost full. Review files in Work Gallery.':'';
 return '<div class="callout"><strong>File storage · '+(storageUsed/1e9).toFixed(3)+' / 10 GB</strong><progress style="display:block;width:100%" max="10000000000" value="'+storageUsed+'"></progress>'+message+'</div>';
}
let manualRefresh=false;
async function refreshWorkspace(b){
 if(busy||manualRefresh){notify('Please wait for the current update.');return}
 manualRefresh=true;b.disabled=true;b.setAttribute('aria-busy','true');notify('Refreshing…');
 try{
  const ok=await loadShared(true,true);
  if(!ok)throw Error();
  if(page==='Chat'&&!previewMode){
   if(!chatDirectory){await loadChatDirectory();if(!chatDirectory)throw Error()}
   else if(!await refreshInbox()||(chatThread&&!await loadChatMessages(false,true)))throw Error()
  }
  if(page!=='Chat')await pollCounts();notify('Workspace refreshed');
 }catch{notify('Refresh failed. Please try again.')}
 finally{manualRefresh=false;b.disabled=false;b.removeAttribute('aria-busy')}
}
async function loadShared(force=false,manual=false){if(busy||manualRefresh&&!manual)return;if(!force&&(!ready||(page==='Chat'&&!isEmployee())||modal.open||document.hidden||['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName)))return;try{const first=window.firstState;window.firstState=null;
const query=leadView&&!employeePortal?'previewLead='+encodeURIComponent(leadView):'light=1'+(!force&&ready?'&since='+revision+'&role='+encodeURIComponent(accountRole):'');
let r=!leadView&&first&&await first||await fetch('/api/state?'+query,{cache:'no-store'}),v=await r.json();if(v.unchanged)return true;if(!r.ok){if(force&&!manual||r.status===403||r.status===401){ready=false;showAccessError(v.error||'Access unavailable.')}return}if(force||v.revision!==revision||v.role!==accountRole){let preserveChat=(!force||manual)&&page==='Chat'&&v.role===accountRole&&!previewMode;acceptState(v);if(preserveChat){let nav=$('.nav');if(nav)nav.innerHTML=sidebarNavigation(isEmployee(),isAdmin(),page,unseenWorks().length);updateCounts()}else render()}return true}catch{if(force&&!manual){ready=false;showAccessError('Could not connect to the shared workspace. Please try again.')}}}
const maxUpload=500*1024*1024,maxReference=100*1024*1024,partUpload=20*1024*1024;
const tooLarge=(file,limit)=>file.name+' is over '+limit/1048576+' MB. Share a link instead.';
const pause=ms=>new Promise(done=>setTimeout(done,ms));
function uploadProgress(text){const b=modal.open&&modal.querySelector('form [type=submit]');if(b)b.textContent=text}
// Sends one part straight to Google Drive. 308 means Drive kept it and wants the next part.
function sendPart(url,file,start,end,onProgress,cancelled){return new Promise(resolve=>{
 const xhr=new XMLHttpRequest();xhr.open('PUT',url);
 xhr.setRequestHeader('Content-Range','bytes '+start+'-'+(end-1)+'/'+file.size);
 const timer=setInterval(()=>{if(cancelled())xhr.abort()},300);
 const finish=status=>{clearInterval(timer);resolve(status)};
 xhr.upload.onprogress=e=>onProgress(start+Math.min(e.loaded,end-start));
 xhr.onload=()=>finish(xhr.status);xhr.onerror=xhr.onabort=()=>finish(0);
 xhr.send(file.slice(start,end));
})}
async function directRequest(body){
 const r=await fetch('/api/portable/direct',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),v=await r.json();
 if(!r.ok)throw Object.assign(Error(v.error||'Upload failed. Please retry.'),{status:r.status,shown:r.status<500||r.status===501||r.status===507});
 return v;
}
// Returns the save response, null when stopped, or 'fallback' when a small upload should go through our server instead.
async function submitLarge(payload,files){
 const inModal=modal.open,total=files.reduce((n,f)=>n+f.size,0),small=total<=partUpload,uploads=[],sent=files.map(()=>0);
 let failed=null,next=0;
 const closed=()=>inModal&&!modal.open,stopped=()=>closed()||!!failed;
 const show=(i,bytes)=>{sent[i]=bytes;if(!stopped())uploadProgress('Uploading '+Math.min(99,Math.floor(sent.reduce((a,b)=>a+b,0)/total*100))+'%')};
 const warn=e=>{e.preventDefault();e.returnValue=''};
 async function uploadOne(i){
  const file=files[i],{uploadId,url}=await directRequest({name:file.name,size:file.size});
  let offset=0,failures=0;
  while(offset<file.size&&!stopped()){
   const end=Math.min(offset+16*1024*1024,file.size),status=await sendPart(url,file,offset,end,bytes=>show(i,bytes),stopped);
   if(stopped())return;
   if(status===200||status===201)offset=file.size;
   else if(status===308){offset=end;failures=0}
   else{
    // Lost connection: ask how much arrived and carry on from there.
    if(++failures>(small?2:6))throw Object.assign(Error('Upload failed. Check your connection, or share a work link instead.'),{shown:true});
    uploadProgress('Reconnecting…');await pause(1000*2**(failures-1));
    try{const saved=(await directRequest({uploadId})).offset;if(saved>offset)failures=0;offset=saved}catch(e){if(e.shown)throw e}
   }
  }
  uploads[i]={uploadId,type:file.type};
 }
 async function worker(){while(next<files.length&&!stopped())try{await uploadOne(next++)}catch(e){failed??=e}}
 window.addEventListener('beforeunload',warn);
 try{
  uploadProgress('Uploading 0%');
  await Promise.all([worker(),worker(),worker()]);
  if(closed()){notify('Upload cancelled');return null}
  if(failed){
   if(small&&failed.status!==507&&failed.status!==401&&failed.status!==403){uploadProgress('Uploading…');return 'fallback'}
   throw failed;
  }
  uploadProgress('Saving…');
  // Others may have saved changes during a long upload, so retry on the latest version.
  for(let tries=0;;tries++){
   const r=await fetch('/api/action',{method:'POST',headers:{'Content-Type':'application/json','x-hub-upload':'direct'},body:JSON.stringify({action:payload,uploads})});
   if(r.status!==409||tries>3)return r;
   const latest=await fetch('/api/state',{cache:'no-store'});if(!latest.ok)return r;
   payload.revision=(await latest.json()).revision;
  }
 }catch(e){if(!e.shown)throw e;notify(e.message);return null}
 finally{window.removeEventListener('beforeunload',warn)}
}
let savingFile=false;
// Large downloads come in parts, because one long response would hit the server time limit.
async function fetchParts(url,size,progress){
 const parts=[];let offset=0,failures=0;
 while(offset<size){
  progress(offset);
  try{
   const r=await fetch(url,{headers:{Range:'bytes='+offset+'-'+Math.min(size-1,offset+8*1024*1024-1)}});
   if(r.status!==206)throw Error();
   const part=await r.blob();if(!part.size)throw Error();
   parts.push(part);offset+=part.size;failures=0;
  }catch(e){if(++failures>4)throw e;await pause(1000*failures)}
 }
 return parts;
}
async function downloadLarge(url,name,size){
 if(savingFile){notify('Another download is running. Please wait.');return}
 savingFile=true;
 try{
  const parts=await fetchParts(url,size,offset=>notify('Downloading '+name+' · '+Math.floor(offset/size*100)+'%',60000));
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(parts));a.download=name;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),60000);notify('Download ready: '+name);
 }catch{notify('Download failed. Please retry.')}finally{savingFile=false}
}
async function apiAction(kind,data={},file=null){if(previewMode){notify('Preview is read-only.');return false}if(busy)return false;busy=true;try{let payload={kind,data,revision},body,headers,r,v;let files=(Array.isArray(file)?file:[file]).filter(f=>f?.size);const total=files.reduce((n,f)=>n+f.size,0),limit=kind==='assign'?maxReference:maxUpload,big=files.find(f=>f.size>limit);if(big){notify(tooLarge(big,limit));return false}const direct=total>=3*1024*1024&&['submit','editSubmission','studentOut','assign'].includes(kind);if(total>partUpload&&!direct){notify('Choose files totaling up to 20 MB.');return false}if(direct){r=await submitLarge(payload,files);if(!r)return false;if(r==='fallback')r=undefined}if(!r&&files.length){body=new FormData();body.append('action',JSON.stringify(payload));for(let f of files)body.append('file',f)}else{body=JSON.stringify(payload);headers={'Content-Type':'application/json'}}r??=await portableFetch('/api/action',{method:'POST',body,headers});v=await r.json();if(!r.ok){notify(v.error||'Could not save changes.');if(r.status===409){busy=false;await loadShared(true);notify('Workspace updated. Please retry your change.')}return false}acceptState(v);render();return true}catch{notify('Connection interrupted. Please retry.');return false}finally{busy=false}}
function notify(s,time=3200){const n=$('#toast');n.textContent=s;n.style.display='block';if(n.showPopover){n.popover='manual';if(n.matches(':popover-open'))n.hidePopover();n.showPopover()}clearTimeout(toastTimer);toastTimer=setTimeout(()=>n.style.display='none',time)}
function goto(p){if(p!=='Chat')chatWorkIntent=null;if(page==='Chat'){saveChatDraft();cancelChatVoice(true);}page=p;resourceQuery='';galleryMode='work';galleryType='All';galleryQuery='';galleryEmployee='All';galleryTeam='All';galleryDate='';teamId=null;personId=null;query='';statusFilter='All';teamFilter='All';workEmployeeFilter='All';render();if(p==='Settings')loadStorage();window.scrollTo({top:0,behavior:'instant'})}
async function updateStatus(id,status){let t=task(id);if(!allowed(t)||role.startsWith('lead:')&&!canAssign(t)||!statusChoices(t).includes(status)||status===t.status||previewMode)return false;if(await apiAction('status',{id:Number(id),status})){notify('Work marked '+status);return true}return false}
// Submitting completes a work. Only older works completed without a submission can still be set back.
function statusButton(t,where='list'){if(role.startsWith('lead:')&&!canAssign(t))return '<span class="sub">View only</span>';if(t.status!=='Completed'||t.submission)return '';return '<button type="button" class="work-toggle mark-pending" data-toggle-work="'+t.id+'" data-next-status="Pending" data-status-origin="'+where+'" aria-label="Mark pending: '+esc(t.title)+'" '+(previewMode?'disabled title="Preview only"':'')+'>Mark pending</button>'}
function overviewWorks(){let ts=works().filter(t=>!t.studentOut);if(page==='Teams'&&teamId)return ts.filter(t=>teamMatches(teamId,workTeam(t)));if(page==='Members'&&personId)return ts.filter(t=>t.emp===personId);if(page==='Reports')return reportWorks();return ts}
function overviewStudentOuts(){return page==='Reports'?reportStudentOuts():memberStudentOuts(personId)}
// filter: All, a status, a work type, or Student Out.
function showOverview(filter){
 const student=filter==='Student Out',status=states.includes(filter),ts=student?overviewStudentOuts():overviewWorks().filter(t=>filter==='All'||(status?t.status:workCategory(t))===filter);
 const title=filter==='All'?'Total works':status?filter+' works':student?'Students Out':filter;
 const rows=ts.slice().sort((a,b)=>assignmentDay(b).localeCompare(assignmentDay(a))||b.id-a.id).map(t=>{
  const files=submissionFiles(t.submission),cover=files.find(previewable),open=t.submission?'data-work-preview':'data-detail';
  return '<article class="overview-row"><button class="overview-thumb" '+open+'="'+t.id+'" aria-label="Open '+esc(workLabel(t))+'">'+(cover?'<img loading="lazy" alt="" src="'+esc(submissionThumb(t,cover))+'">':icons['Work Gallery'])+'</button><div class="overview-work"><button class="textbutton" '+open+'="'+t.id+'">'+esc(workLabel(t))+'</button><small>'+esc(person(t.emp)?.name||'—')+' · '+esc(team(workTeam(t))?.name||'')+' · '+esc(fmt(assignmentDay(t)))+(files.length>1?' · '+files.length+' files':'')+'</small></div><div class="overview-controls">'+badge(t.status)+(student?'':statusButton(t,'overview'))+(t.submission?'<button class="primary" data-work-preview="'+t.id+'">View work</button>':'')+(student?'':'<button data-detail="'+t.id+'">Details</button>')+'</div></article>';
 }).join('');
 showModal(modalHead(title+' · '+(student?studentOutTotal(ts):stat(ts)))+'<div class="overview-popup" data-overview-view="'+filter+'">'+(rows||'<div class="empty">No '+(filter==='All'?'assigned works':status?filter.toLowerCase()+' works':student?'students out':filter.toLowerCase()+' works')+'.</div>')+'</div><div class="actions"><button data-close>Close</button></div>');
}

function stats(ts){return '<div class="stats">'+[['Total works',stat(ts)],...states.map(s=>[s,stat(ts,s)])].map(([s,n])=>'<button type="button" class="card stat" data-overview-filter="'+(s==='Total works'?'All':s)+'" aria-label="View '+s+' · '+n+'"><span class="stat-name"><i class="dot"></i>'+s+'</span><b>'+n+'</b></button>').join('')+'</div>'}
function dashboardAlerts(ts){return {special:ts.filter(t=>t.special&&t.status!=='Completed'),priority:ts.filter(t=>!t.special&&t.priority==='High'&&t.status!=='Completed')}}
function alertPanel(title,items,priority){return '<section class="panel alert-panel '+(priority?'priority':'')+'"><div class="alert-head"><strong><span class="icon">'+(priority?icons.Bolt:icons.Calendar)+'</span>'+title+'</strong><span class="alert-number">'+items.length+' active</span></div><div class="alert-list">'+(items.length?items.map(t=>'<div class="alert-row"><div><button data-detail="'+t.id+'">'+esc(t.title)+'</button><small>'+esc(person(t.emp)?.name)+' · '+esc(fmt(t.date))+(t.date&&t.date<relative(0)?' · Overdue':'')+'</small></div>'+badge(t.status)+'</div>').join(''):'<div class="empty">No active works</div>')+'</div></section>'}
function teamCard(t,source=works().filter(t=>!t.studentOut)){let ps=people().filter(p=>personTeams(p).some(id=>teamMember(t,id))),ts=source.filter(w=>teamMember(t,workTeam(w))),done=stat(ts,'Completed');return '<article class="card team-card"><span class="team-icon">'+[icons.Learn,icons.Brand,icons.Ads][(t.id-1)%3]+'</span><h3>'+esc(teamLabel(t))+'</h3><p class="sub">Incharge: '+esc(t.lead)+'</p><div class="team-track" aria-label="'+done+' completed"><span style="width:'+(ts.length?done/stat(ts)*100:0)+'%"></span></div><div class="team-meta"><span>'+ps.length+(ps.length===1?' member':' members')+'</span><span>'+done+' / '+stat(ts)+' completed</span></div><button data-team="'+t.id+'">View team</button></article>'}
function personCard(p,group=null){let ts=works().filter(t=>!t.studentOut&&t.emp===p.id&&(!group||teamMember(group,workTeam(t))));return '<article class="card employee"><div class="person-info"><span class="avatar">'+esc(initials(p.name))+'</span><div><strong>'+esc(p.name)+'</strong><p class="sub">'+esc(membershipLabel(p))+'</p>'+departmentBadges(p)+(p.photoLink?'<a class="note" href="'+esc(safeLink(p.photoLink))+'" target="_blank" rel="noopener noreferrer">Photo on Drive</a>':'')+'</div></div><div class="mini-stats">'+[['Total',stat(ts)],['Pending',stat(ts,'Pending')],['Completed',stat(ts,'Completed')]].map(([s,n])=>'<div><b>'+n+'</b><small>'+s+'</small></div>').join('')+'</div><button data-person="'+p.id+'">View assigned works</button></article>'}
// Pending works show their deadline; it turns red once the day has passed.
function deadlineBadge(t){if(!t.date||t.status==='Completed')return '';const late=t.date<relative(0);return ' <span class="badge deadline-badge'+(late?' late':'')+'">'+(late?'Overdue · ':t.date===relative(0)?'Due today · ':'Deadline · ')+esc(fmt(t.date))+'</span>'}
function table(ts,{allowSubmit=true,showDate=false,showDelete=false}={}){return ts.length?'<div class="table-wrap"><table><thead><tr><th>Work title</th><th>Assigned to</th>'+(showDate?'<th>Work date</th>':'')+'<th>Status</th><th>Actions</th></tr></thead><tbody>'+ts.map(t=>{let p=person(t.emp);return '<tr data-work-id="'+t.id+'"><td data-label="Work"><button class="textbutton" data-detail="'+t.id+'">'+esc(t.title)+'</button>'+(t.unseen===true&&t.status!=='Completed'&&isEmployee()?' <span class="badge unread-label">New</span>':'')+(['Poster','Carousel','Thumbnail'].includes(t.workType)?' <span class="badge work-type-badge'+(t.workType==='Carousel'?' carousel-badge':t.workType==='Thumbnail'?' thumbnail-badge':'')+'">'+esc(t.workType)+'</span>':'')+(t.ownConcept?' <span class="badge own-badge">Own concept</span>':'')+(t.special?' <span class="badge special">Special day</span>':'')+(t.extra?' <span class="badge extra-work-badge">Extra work</span>':'')+deadlineBadge(t)+'<small>By '+esc(t.by)+'</small></td><td data-label="Assigned to">'+esc(p?.name)+'<small>'+esc(teamLabel(team(workTeam(t))))+'</small></td>'+(showDate?'<td data-label="Work date" class="work-date-cell">'+(assignmentDay(t)?'<time datetime="'+esc(assignmentDay(t))+'">'+esc(fmt(assignmentDay(t)))+'</time>':'—')+'</td>':'')+'<td data-label="Status">'+badge(t.status)+'</td><td data-label="Actions"><div class="work-row-actions">'+statusButton(t)+(allowSubmit&&canSubmit(t)||t.submission?'<button '+(allowSubmit&&canSubmit(t)?'data-submission-view':'data-work-preview')+'="'+t.id+'">'+(allowSubmit&&canSubmit(t)?'Submit work':'View submission')+'</button>':'')+(showDelete&&canAssign(t)&&!previewMode?'<button type="button" class="danger delete-work" data-delete="'+t.id+'" aria-label="Delete work: '+esc(t.title)+'" title="Delete work">Delete</button>':'')+'</div></td></tr>'}).join('')+'</tbody></table></div>':'<div class="panel empty">No works found.</div>'}
const sheetFields=[
 ['task','Task',210,180],['type','Type',135,48],['content','Content',185,500],
 ['assigned','Assigned to',175,100],['status','Status',155,20],['link','Post / Drive link',255,1500],
 ['reach','Performance / Reach',175,100],['remark','Remark',190,500],
 ['date','Date',165,10],['time','Time',155,60],['shoot','Shoot details',190,180]
];
function openTeamSheet(id,tab=0,draft=null){
 const current=allDb.teams.find(t=>t.id===Number(id));
 if(!current||isEmployee())return;
 const ids=allDb.teams.filter(t=>t.name===current.name).map(t=>t.id);
 const studioId=Math.min(...ids);
 const edit=isAdmin()||ids.some(i=>role==='lead:'+i);
 const palette=['#ba1717','#18754b','#2254ac','#693ab8','#f4b840','#e07ca6','#bce2df','#46576f'];
 const types=['Ad','Poster','Video','Carousel','Reel'];
 let book=draft||allDb.sheets?.[studioId]||{version:0,rows:[]};
 const sheets=[book,...(book.extra||[])],fresh=tab===sheets.length;
 if(fresh)sheets.push({rows:[]});
 const saved=sheets[tab];
 let tabName=saved.tabName||'Sheet '+(tab+1);
 const statuses=['Pending','In progress','Completed','On hold'];
 let cols=saved.grid?saved.grid.columns.map(c=>({...c})):sheetFields.map(([key,label,width])=>({label,width,kind:['status','date'].includes(key)?key:'text'}));
 cols.forEach((col,i)=>{
  col.list=saved.grid?.menus?.columns[i]??[];
  // Discard legacy automatic menus once. Explicit choices remain configurable.
  const legacy=col.kind==='status'?statuses:col.label==='Type'?types:null;
  if(!saved.grid?.menus?.manual&&legacy&&JSON.stringify(col.list)===JSON.stringify(legacy))col.list=[];
  col.rules=saved.grid?.rules?.[i]??(col.kind==='status'?[{value:'completed',color:'#18754b'},{value:'complete',color:'#18754b'},{value:'in progress',color:'#2254ac'}]:col.label==='Type'?[{value:'ad',color:'#ba1717'}]:[]);
 });
 let rows=saved.rows.map((r,i)=>({menus:{...saved.grid?.menus?.rows[i]},colors:{...saved.grid?.colors?.[i]},cells:saved.grid?[...r]:sheetFields.map(([key])=>r[key]??''),height:saved.grid?.heights[i]||48}));
 const disabled=edit?'':' readonly';
 const blank=()=>({menus:{},colors:{},cells:cols.map(()=>''),height:48});
 if(!rows.length&&edit)rows=[blank(),blank(),blank()];
 const title=saved.grid?.title??current.name+' · Work Sheet';
 modal.innerHTML='<section class="team-sheet grid-editor"><div class="sheet-top"><input aria-label="Sheet title" maxlength="120" value="'+esc(title)+'"'+disabled+'><button data-exit aria-label="Close team sheet">×</button></div>'+
 '<div class="sheet-tools"><input type="search" placeholder="Search rows" aria-label="Search rows"><select aria-label="Filter status">'+options(['All statuses',...statuses],'All statuses')+'</select>'+
 '<label>Date <input type="date" aria-label="Filter by date"></label><button data-clear hidden>Clear date</button>'+
 (edit?'<button data-row>＋ Add row</button><button data-col>＋ Add column</button><button data-band-add>＋ Add heading</button>':'<strong>View only</strong>')+'</div>'+
 (edit?'<div class="band-tools" hidden><input aria-label="Group heading" maxlength="120" placeholder="Heading"><label>From <select aria-label="From column"></select></label><label>To <select aria-label="To column"></select></label><input type="color" aria-label="Heading color"><button data-band-delete>Remove heading</button><button data-band-close>Done</button></div>':'')+
 (edit?'<div class="sheet-colors" hidden><strong></strong><select aria-label="Apply color to"><option value="cell">This cell</option><option value="matches">Matching values</option></select>'+palette.map(color=>'<button type="button" style="background:'+color+'" data-color="'+color+'" aria-label="Apply '+color+'"></button>').join('')+'<input type="color" aria-label="Custom cell color"><button data-color="">Reset color</button><button data-menu>Dropdown settings</button><div class="menu-options" hidden><select aria-label="Dropdown location"><option>This cell</option><option>Whole column</option></select><select aria-label="Dropdown preset"><option>Custom</option><option>Status</option><option>Type</option><option>None</option></select><input aria-label="Dropdown choices" placeholder="Separate choices with commas"><div class="choice-colors"></div></div></div>':'')+

 '<div popover="auto" class="choice-popup" aria-label="Dropdown options"></div><div class="sheet-scroll"><div role="table" aria-label="Work sheet"></div><p class="empty" hidden>No matching rows.</p></div>'+
 '<div class="book-tabs">'+(edit?'<button data-new-sheet aria-label="Add sheet" title="Add sheet">＋</button>':'')+
 '<div class="book-list" role="group" aria-label="Worksheets">'+sheets.map((item,i)=>'<div class="book-item"><button data-sheet-index="'+i+'" aria-pressed="'+(tab===i)+'">'+esc(item.tabName||'Sheet '+(i+1))+'</button>'+(edit&&i===tab?'<button data-rename-tab aria-label="Rename sheet" title="Rename sheet">✎</button><input hidden maxlength="80" aria-label="Sheet name">':'')+'</div>').join('')+'</div>'+
 '<button data-scroll-tabs="-1" aria-label="Previous sheets">‹</button><button data-scroll-tabs="1" aria-label="Next sheets">›</button></div>'+
 '<div class="sheet-bottom"><span role="status"></span><span class="grid-count"></span><div class="sheet-zoom" role="group" aria-label="Sheet zoom"><button data-zoom="-10" aria-label="Zoom out">−</button><button data-zoom="reset" title="Reset zoom">100%</button><button data-zoom="10" aria-label="Zoom in">+</button><button data-zoom="fit">Fit width</button></div>'+(edit?(previewMode?'<strong>Preview · Changes won’t be saved</strong>':'<button data-retry hidden>Retry save</button>'):'')+'</div></section>';
 const panel=modal.firstElementChild,q=s=>panel.querySelector(s),table=q('[role=table]'),info=q('[role=status]'),search=q('[type=search]'),filter=q('select'),date=q('[type=date]'),heading=q('.sheet-top input');
 let destination=null;
 const rename=q('[aria-label="Sheet name"]'),currentTab=q('[data-sheet-index="'+tab+'"]');
 function startRename(){
  if(!edit)return;
  rename.value=tabName;rename.hidden=false;currentTab.hidden=true;rename.focus();rename.select();
 }
 if(edit){
  currentTab.ondblclick=startRename;
  rename.oninput=e=>e.stopPropagation();
  rename.onkeydown=e=>{
   if(e.isComposing)return;
   if(e.key==='Escape'||e.key==='Enter'){
    e.preventDefault();e.stopPropagation();
    if(e.key==='Escape')rename.value=tabName;
    rename.blur();
   }
  };
  rename.onblur=()=>{
   const value=rename.value.trim();
   rename.hidden=true;currentTab.hidden=false;
   if(value&&value!==tabName){tabName=value;currentTab.textContent=value;changed()}
  };
 }
 const live=edit&&!previewMode,retry=q('[data-retry]');
 let dirty=false,saving=false,timer,closing=false,changes=0;
 function changed(){
  dirty=true;changes++;
  if(!live)return;
  retry.hidden=true;info.textContent='Saving…';
  clearTimeout(timer);timer=setTimeout(saveSheet,750);
 }
 function warn(e){if(dirty){e.preventDefault();e.returnValue=''}}
 if(live)window.addEventListener('beforeunload',warn);
 let zoom=100,fitting=false;
 const viewport=q('.sheet-scroll');
 function updateZoom(){
  if(fitting){
   const width=cols.reduce((w,c)=>w+c.width,edit?90:46);
   zoom=Math.max(1,Math.min(100,Math.floor((viewport.clientWidth-4)*100/width)));
   viewport.scrollLeft=0;
  }
  table.style.zoom=zoom+'%';
  q('[data-zoom=reset]').textContent=zoom+'%';
  q('[data-zoom=fit]').setAttribute('aria-pressed',String(fitting));
  q('[data-zoom="-10"]').disabled=zoom<=10;
  q('[data-zoom="10"]').disabled=zoom>=200;
 }
 const observer=new ResizeObserver(()=>{if(fitting)updateZoom()});
 observer.observe(viewport);
 function layout(){if(fitting)updateZoom();table.style.setProperty('--columns','46px '+cols.map(c=>c.width+'px').join(' ')+(edit?' 44px':''))}
 function grip(axis,i){return edit?'<i tabindex="0" role="separator" aria-label="Resize '+axis+' '+(i+1)+'" data-axis="'+axis+'" data-index="'+i+'" title="Drag or use arrow keys"></i>':''}
 function isoDay(value){
  const m=value.trim().match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  return m?m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0'):value.trim();
 }
 function cell(value,c,r){
  const attr=' data-c="'+c+'" data-r="'+r+'" aria-label="'+esc(cols[c].label||'Column '+(c+1))+' '+(r+1)+'" maxlength="10000"'+disabled;

  return '<div role="cell" class="sheet-cell"><textarea rows="1"'+attr+'>'+esc(value)+'</textarea>'+
   choiceButton(c,r)+
   (edit&&cols[c].kind==='date'?'<input class="sheet-calendar" type="date" aria-label="Pick date '+(r+1)+'" title="Choose date" value="'+esc(isoDay(value))+'">':'')+
   '<a target="_blank" rel="noopener noreferrer" aria-label="Open link" '+(safeLink(value)?'href="'+esc(safeLink(value))+'"':'hidden')+'>↗</a></div>';
 }
 let selected=null;
 const popup=q('.choice-popup');
 function choiceButton(c,r){
  return edit&&(rows[r].menus[c]??cols[c].list).length?'<button type="button" class="pick-choice" aria-label="Choose '+esc(cols[c].label)+' '+(r+1)+'">▾</button>':'';
 }
 function openChoices(button){
  const field=button.previousElementSibling,r=+field.dataset.r,c=+field.dataset.c;
  selectCell(field);
  const list=rows[r].menus[c]??cols[c].list;
  popup.innerHTML=list.map((v,i)=>'<button data-pick="'+i+'" aria-pressed="'+(field.value===v)+'">'+esc(v)+'</button>').join('')+'<button data-pick="-1">Clear selection</button>';
  popup.showPopover();
  const rect=button.getBoundingClientRect();
  popup.style.left=Math.max(6,Math.min(rect.right-popup.offsetWidth,innerWidth-popup.offsetWidth-6))+'px';
  popup.style.top=Math.max(6,Math.min(rect.bottom+3,innerHeight-popup.offsetHeight-6))+'px';
  popup.onclick=e=>{
   e.stopPropagation();
   const d=e.target.closest('button')?.dataset;if(!d)return;
   popup.hidePopover();delete rows[r].colors[c];
   field.value=list[d.pick]??'';field.dispatchEvent(new Event('input',{bubbles:true}));field.focus();
  };
 }
 function showChoiceColors(r,c){
  const list=rows[r].menus[c]??cols[c].list;
  const colors=q('.choice-colors');
  colors.innerHTML=!list.length?'':'<div class="choice-note">Option colors for this column</div>'+list.map((v,i)=>{
   const color=cols[c].rules.find(rule=>rule.value===normalize(v))?.color;
   return '<div class="choice-line"><span><i style="background:'+(color||'transparent')+'"></i>'+esc(v)+'</span><input type="color" aria-label="Custom color for '+esc(v)+'" value="'+(color||'#6a55aa')+'"><button data-reset="'+i+'" title="Reset color" aria-label="Reset color for '+esc(v)+'">↺</button><div>'+palette.map(p=>'<button data-tint="'+i+'" aria-label="'+esc(v)+' '+p+'" style="background:'+p+'" data-shade="'+p+'"></button>').join('')+'</div></div>'
  }).join('');
  colors.querySelectorAll('input').forEach((input,i)=>input.oninput=e=>{e.stopPropagation();tint(i,input.value)});
  function tint(i,color){
   setRule(c,normalize(list[i]),color);
   const line=colors.querySelectorAll('.choice-line')[i];
   line.querySelector('i').style.background=color||'transparent';
   line.querySelector('input').value=color||'#6a55aa';
   table.querySelectorAll('[data-c="'+c+'"]').forEach(paint);
   changed();q('.sheet-colors input[type=color]').value=colorFor(r,c)||'#6a55aa';
  }
  colors.onclick=e=>{
   e.stopPropagation();
   const d=e.target.closest('button')?.dataset;if(!d)return;
   if('tint'in d)return tint(+d.tint,d.shade);
   if('reset'in d)return tint(+d.reset,'');
  };
 }
 function setRule(c,v,color){
  cols[c].rules=cols[c].rules.filter(rule=>rule.value!==v);
  if(color)cols[c].rules.push({value:v,color});
  rows.forEach(row=>{if(normalize(row.cells[c])===v)delete row.colors[c]});
 }
 function syncChoices(){
  if(!selected||!edit)return;
  const c=+selected.dataset.c,r=+selected.dataset.r,box=q('.menu-options');
  const scope=box.querySelector('select'),input=box.querySelector('input');
  const list=[...new Set(input.value.split(',').map(x=>x.trim()).filter(Boolean))];
  if(list.length>50||list.some(x=>x.length>100)){info.textContent='Use up to 50 choices of 100 characters each';return}
  if(scope.selectedIndex){cols[c].list=list;rows.forEach(row=>delete row.menus[c])}
  else rows[r].menus[c]=list;
  const fields=scope.selectedIndex?table.querySelectorAll('[data-c="'+c+'"]'):[selected];
  fields.forEach(field=>{
   field.parentElement.querySelector('.pick-choice')?.remove();
   field.insertAdjacentHTML('afterend',choiceButton(c,+field.dataset.r));paint(field);
  });
  showChoiceColors(r,c);changed();
 }
 const normalize=v=>v.trim().toLowerCase();
 function colorFor(r,c){
  const v=normalize(rows[r].cells[c]);
  return rows[r].colors[c]||cols[c].rules.find(rule=>rule.value===v)?.color;
 }
 function paint(el){
  const r=+el.dataset.r,c=+el.dataset.c,color=colorFor(r,c);
  const pill=(rows[r].menus[c]??cols[c].list).length>0;
  const container=el.parentElement;
  container.classList.toggle('has-choice',pill);
  el.title=pill?el.value:'';
  if(!/^#[a-f0-9]{6}$/i.test(color||'')){el.style.background=pill?'#e8eaed':'';el.style.color=pill?'#343640':'';syncArrow();return}
  const rgb=color.slice(1).match(/../g).map(h=>parseInt(h,16)/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4);
  el.style.background=color;
  el.style.color=rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722>.179?'#111111':'#ffffff';
  syncArrow();
  function syncArrow(){
   const arrow=container.querySelector('.pick-choice');
   if(arrow){arrow.style.background=el.style.background;arrow.style.color=el.style.color}
  }
 }
 function selectCell(el){
  if(!edit)return;
  if(el)hideBand();
  q('.cell-picked')?.classList.remove('cell-picked');
  q('.menu-options').hidden=true;
  selected=el;
  const bar=q('.sheet-colors');bar.hidden=!el;
  if(!el)return;
  el.parentElement.classList.add('cell-picked');
  const r=+el.dataset.r,c=+el.dataset.c;
  const text=rows[r].cells[c].trim();
  bar.querySelector('strong').textContent=(cols[c].label||'Column '+(c+1))+' · '+(r+1);
  const mode=bar.querySelector('select');
  mode.options[1].textContent='All “'+text.slice(0,30)+'” in this column';
  mode.options[1].disabled=!text||text.length>150;
  if(mode.options[1].disabled)mode.selectedIndex=0;
  bar.querySelector('input').value=colorFor(r,c)||'#6a55aa';
 }
 function applyColor(color){
  if(!selected||!edit)return;
  const r=+selected.dataset.r,c=+selected.dataset.c,v=normalize(rows[r].cells[c]);
  if(q('.sheet-colors select').value==='matches'&&v){
   setRule(c,v,color);
  }else if(color)rows[r].colors[c]=color;
  else delete rows[r].colors[c];
  table.querySelectorAll('[data-c="'+c+'"]').forEach(paint);
  changed();selectCell(selected);
 }
 panel.onfocusin=e=>{if(e.target.dataset.r!==undefined)selectCell(e.target)};
 let bands=(saved.grid?.bands||[]).map(b=>({...b})),activeBand=null;
 const tools=q('.band-tools');
 function hideBand(){if(tools)tools.hidden=true;activeBand=null}
 function renderBands(){
  const box=q('.sheet-bands');
  box.hidden=!bands.length;
  box.innerHTML=bands.map(({start,end,name,color},i)=>{
   const [r,g,b]=color.slice(1).match(/../g).map(x=>parseInt(x,16));
   const ink=r*.299+g*.587+b*.114>148?'#211f24':'#fff';
   return '<button data-band="'+i+'" '+(edit?'':'disabled')+' style="grid-column:'+(start+2)+' / '+(end+3)+';grid-row:1;background:'+color+';color:'+ink+'" title="'+esc(name)+'">'+esc(name||'Heading')+'</button>';
  }).join('');
 }
 function ranges(){
  const [from,to]=tools.querySelectorAll('select');
  const labels=cols.map((col,i)=>[i,(i>=26?String.fromCharCode(64+Math.floor(i/26)):'')+String.fromCharCode(65+i%26)+' · '+col.label]);
  const free=(a,b)=>!bands.some(h=>h!==activeBand&&h.start<=b&&h.end>=a);
  from.innerHTML=options(labels.filter(([i])=>free(i,i)),activeBand.start);
  to.innerHTML=options(labels.filter(([i])=>i>=activeBand.start&&free(activeBand.start,i)),activeBand.end);
 }
 function editBand(band){
  selectCell(null);activeBand=band;tools.hidden=false;
  const input=tools.querySelector('input');
  input.value=band.name;tools.querySelector('[type=color]').value=band.color;
  ranges();input.select();
 }
 function draw(){
  hideBand();
  selectCell(null);layout();
  table.innerHTML='<div class="sheet-headings"><div class="sheet-bands" role="row"></div><div role="row" class="sheet-row sheet-labels"><span>#</span>'+cols.map((c,i)=>'<span role="columnheader"><input aria-label="Heading '+(i+1)+'" data-heading="'+i+'" maxlength="100" value="'+esc(c.label)+'"'+disabled+'>'+(edit&&cols.length>1?'<button title="Remove column" aria-label="Remove column '+(i+1)+'" data-remove-col="'+i+'">×</button>':'')+grip('column',i)+'</span>').join('')+'</div></div>'+
   rows.map((row,r)=>'<div role="row" class="sheet-row" style="height:'+row.height+'px"><span class="sheet-index" role="rowheader">'+(r+1)+grip('row',r)+'</span>'+row.cells.map((v,c)=>cell(v,c,r)).join('')+(edit?'<button data-remove-row="'+r+'" aria-label="Remove row '+(r+1)+'">×</button>':'')+'</div>').join('');
  renderBands();table.querySelectorAll('[data-r]').forEach(paint);refresh();
 }
 function refresh(){
  const si=cols.findIndex(c=>c.kind==='status'),di=cols.findIndex(c=>c.kind==='date');
  filter.hidden=si<0;date.parentElement.hidden=di<0;q('[data-clear]').hidden=di<0||!date.value;
  let visible=0;
  rows.forEach(({cells},i)=>{
   const el=table.children[i+1];
   el.dataset.state=cells[si]||'';
   el.hidden=(si>=0&&filter.selectedIndex>0&&cells[si]!==filter.value)||(di>=0&&!!date.value&&date.value!==isoDay(cells[di]))||!cells.join(' ').toLowerCase().includes(search.value.trim().toLowerCase());
   if(!el.hidden)visible++;
  });
  q('.grid-count').textContent=visible+' / '+rows.length+' rows';
  q('.empty').hidden=!!visible;
 }
 function focus(r,c){q('[data-r="'+r+'"][data-c="'+c+'"]')?.focus()}
 function addColumn(){cols.push({label:'Column '+(cols.length+1),width:180,kind:'text',list:[],rules:[]});rows.forEach(r=>r.cells.push(''))}
 function append(){
  if(rows.length>=1000){info.textContent='Maximum 1,000 rows';return}
  search.value='';filter.selectedIndex=0;
  const row=blank(),di=cols.findIndex(c=>c.kind==='date');
  if(di>=0)row.cells[di]=date.value;
  rows.push(row);changed();draw();focus(rows.length-1,0);
 }
 function resize(handle,value){
  const i=+handle.dataset.index,col=handle.dataset.axis==='column';
  const n=Math.round(Math.min(col?900:480,Math.max(col?72:36,value)));
  if(col){cols[i].width=n;layout()}else{rows[i].height=n;table.children[i+1].style.height=n+'px'}
  changed();
 }
 function dimension(h){return h.dataset.axis==='column'?cols[h.dataset.index].width:rows[h.dataset.index].height}
 panel.onpointerdown=e=>{
  const h=e.target;if(!edit||!h.dataset.axis)return;
  e.preventDefault();h.setPointerCapture(e.pointerId);
  const key=h.dataset.axis==='column'?'clientX':'clientY',start=e[key],size=dimension(h);
  h.onpointermove=ev=>resize(h,size+(ev[key]-start)*100/zoom);
  h.onlostpointercapture=()=>{h.onpointermove=null};
 };
 panel.onkeydown=e=>{
  const h=e.target,d=h.dataset;
  if(!edit||e.isComposing)return;
  if(d.axis&&e.key.startsWith('Arrow')){e.preventDefault();resize(h,dimension(h)+(/Right|Down/.test(e.key)?10:-10))}
  if(d.r!==undefined&&e.key==='Enter'&&!e.shiftKey){e.preventDefault();const next=+d.r+1;if(next<rows.length)focus(next,+d.c);else if(rows.length<1000){append();focus(next,+d.c)}}
 };
 panel.onpaste=e=>{
  const d=e.target.dataset,text=e.clipboardData.getData('text/plain');
  if(!edit||d.r===undefined||!text.includes('\t'))return;
  e.preventDefault();
  const data=text.replace(/\r\n?/g,'\n').replace(/\n$/,'').split('\n').map(s=>s.split('\t'));
  const r=+d.r,c=+d.c;
  if(data.length+r>1000||data.some(row=>row.length+c>60||row.some(v=>v.length>10000))){info.textContent='Pasted range is too large.';return}
  if(search.value||filter.selectedIndex||date.value){info.textContent='Clear filters before pasting multiple cells.';return}
  while(rows.length<r+data.length)rows.push(blank());
  data.forEach((values,i)=>{while(cols.length<c+values.length)addColumn();values.forEach((v,j)=>rows[r+i].cells[c+j]=v)});
  changed();draw();focus(r,c);
 };
 panel.oninput=e=>{
  const t=e.target,d=t.dataset;

  if(edit&&t.matches('.sheet-calendar')){
   const field=t.parentElement.querySelector('textarea');
   field.value=t.value.split('-').reverse().join('/');
   field.dispatchEvent(new Event('input',{bubbles:true}));return
  }
  if(activeBand&&tools.contains(t)){
   if(t.type==='color')activeBand.color=t.value;
   else if(t.tagName==='SELECT'){
    if(t===tools.querySelector('select')){
     activeBand.start=+t.value;
     if(activeBand.end<activeBand.start||bands.some(h=>h!==activeBand&&h.start<=activeBand.end&&h.end>=activeBand.start))activeBand.end=activeBand.start;
    }else activeBand.end=+t.value;
    ranges();
   }else activeBand.name=t.value;
   renderBands();changed();return
  }
  if(t.matches('[aria-label="Dropdown preset"]')){
   const input=q('.menu-options input');
   input.value=([[],statuses,types,[]][t.selectedIndex]).join(', ');
   input.disabled=t.selectedIndex===3;if(t.selectedIndex!==0)syncChoices();return
  }
  if(t.closest('.menu-options')){
   if(t.tagName==='INPUT'||q('.menu-options input').value||q('.menu-options input').disabled)syncChoices();
   return;
  }
  if(t.closest('.sheet-colors')){if(t.type==='color')applyColor(t.value);return}
  if(t===search||t===date||t===filter){selectCell(null);refresh();return}
  if(!edit)return;
  if(d.heading!==undefined)cols[d.heading].label=t.value;
  if(d.r!==undefined){
   rows[d.r].cells[d.c]=t.value;paint(t);selectCell(t);
   const picker=t.parentElement.querySelector('.sheet-calendar');
   if(picker&&picker.value!==isoDay(t.value))picker.value=isoDay(t.value);
   const a=t.parentElement.querySelector('a'),url=safeLink(t.value);
   a.hidden=!url;if(url)a.href=url;else a.removeAttribute('href');
   if(cols[d.c].kind==='status')t.closest('.sheet-row').dataset.state=t.value;
  }
  changed();
 };
 function navigateSheet(index){
  if(index===tab||!Number.isInteger(index)||index<0||index>sheets.length||(!edit&&index===sheets.length))return;
  if(live&&dirty){destination=index;saveSheet();return}
  if(!live&&dirty){
   const {grid,rows:values}=snapshot();
   const copy=structuredClone({grid,rows:values,tabName});
   if(!tab)book={...book,...copy};
   else{const extra=[...(book.extra||[])];extra[tab-1]=copy;book={...book,extra}}
  }
  cleanup();
  openTeamSheet(id,index,book);
 }
 function leave(){
  destination=null;
  if(!dirty){modal.close();return}
  if(!live||!retry.hidden){
   if(confirm('Discard unsaved sheet changes?'))modal.close();
   return;
  }
  closing=true;saveSheet();
 }
 modal.oncancel=e=>{e.preventDefault();leave()};
 modal.onclose=cleanup;
 function cleanup(){
  observer.disconnect();clearTimeout(timer);window.removeEventListener('beforeunload',warn);
  modal.oncancel=null;modal.onclose=null;
 };
 panel.onclick=async e=>{
  e.stopPropagation();
  if(e.target.matches('.sheet-calendar')&&e.target.showPicker){
   e.preventDefault();e.target.showPicker();return
  }
  const b=e.target.closest('button');if(!b)return;
  const d=b.dataset;
  if('scrollTabs'in d){q('.book-list').scrollBy({left:Number(d.scrollTabs)*240,behavior:'smooth'});return}
  if('sheetIndex'in d)return navigateSheet(Number(d.sheetIndex));
  if(edit&&'newSheet'in d)return navigateSheet(sheets.length);
  if(edit&&'renameTab'in d)return startRename();
  if('zoom'in d){
   fitting=d.zoom==='fit';
   if(!fitting)zoom=d.zoom==='reset'?100:Math.max(10,Math.min(200,zoom+Number(d.zoom)));
   updateZoom();return;
  }
  if('exit'in d)return leave();
  if('retry'in d)return saveSheet();
  if('clear'in d){date.value='';refresh();return}
  if(!edit)return;
  if('bandAdd'in d){
   const start=cols.findIndex((_,i)=>!bands.some(h=>h.start<=i&&h.end>=i));
   if(start<0){info.textContent='Shorten a heading or add a column first.';return}
   const band={start,end:start,name:'New heading',color:bands.length?'#8200df':'#ffffff'};
   bands.push(band);renderBands();changed();editBand(band);return
  }
  if('band'in d)return editBand(bands[d.band]);
  if('bandClose'in d)return hideBand();
  if('bandDelete'in d&&activeBand){
   bands=bands.filter(h=>h!==activeBand);hideBand();renderBands();changed();return
  }
  if(b.matches('.pick-choice'))return openChoices(b);
  if(selected&&'menu'in d){
   const r=+selected.dataset.r,c=+selected.dataset.c,box=q('.menu-options');
   const [scope,preset]=box.querySelectorAll('select'),input=box.querySelector('input');
   box.hidden=!box.hidden;scope.selectedIndex=0;preset.selectedIndex=0;
   input.disabled=false;input.value=(rows[r].menus[c]??cols[c].list).join(', ');showChoiceColors(r,c);return
  }
  if('color'in d){applyColor(d.color);return}
  if('row'in d)return append();
  if('col'in d){
   if(cols.length>=60){info.textContent='Maximum 60 columns';return}
   addColumn();changed();draw();q('[data-heading="'+(cols.length-1)+'"]').select();
  }
  if('removeRow'in d&&confirm('Remove this row and its contents when saved?')){rows.splice(+d.removeRow,1);changed();draw()}
  if('removeCol'in d&&cols.length>1&&confirm('Remove this column and its contents when saved?')){
   const idx=+d.removeCol;
   bands=bands.filter(h=>h.start!==idx||h.end!==idx);
   for(const h of bands){if(h.start>idx)h.start--;if(h.end>=idx)h.end--}
   cols.splice(+d.removeCol,1);rows.forEach(row=>{
    const i=+d.removeCol;row.cells.splice(i,1);
    row.menus=Object.fromEntries(Object.entries(row.menus).filter(([k])=>+k!==i).map(([k,v])=>[+k>i?+k-1:k,v]));
    row.colors=Object.fromEntries(Object.entries(row.colors).filter(([k])=>+k!==i).map(([k,v])=>[+k>i?+k-1:k,v]));
   });changed();draw();
  }
 };
 function snapshot(){
   return {teamId:studioId,tab,tabName,version:book.version,grid:{title:heading.value,bands,menus:{manual:true,columns:cols.map(c=>c.list),rows:rows.map(r=>r.menus)},columns:cols.map(({rules,list,...rest})=>rest),rules:cols.map(c=>c.rules),colors:rows.map(r=>r.colors),heights:rows.map(r=>r.height)},rows:rows.map(r=>r.cells)};
 }
 async function saveSheet(){
   if(!live||!dirty||saving)return;
   clearTimeout(timer);const sent=changes;
   let success=false; saving=true;retry.hidden=true;info.textContent='Saving…';
   const data=snapshot();
   try{
    const response=await fetch('/api/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'saveStudioSheet',revision,data})});
    const state=await response.json();
    if(!response.ok){
     info.textContent=state.error||'Save failed';
     if(response.status===409)await loadShared(true);
     return;
    }
    book=state.db.sheets[studioId];acceptState(state);render();
    success=true;dirty=changes!==sent;
    if(!dirty)info.textContent='All changes saved';
   }catch{info.textContent='Save failed. Please retry.'}
   finally{
    saving=false;
    if(!success){
     clearTimeout(timer);closing=false;destination=null;retry.hidden=false;
    }else if(dirty){
     clearTimeout(timer);timer=setTimeout(saveSheet,closing?0:500);
    }else if(closing)modal.close();
    else if(destination!==null)navigateSheet(destination);
   }
 }
 info.textContent=live?'Autosave on':edit?'Preview':'View only';
 draw();if(!modal.open)modal.showModal();
 currentTab.scrollIntoView({block:'nearest',inline:'nearest'});
 if(fresh){changed();startRename()}
}
function pageHead(title,sub,btn=true,sheetId=null){return '<header class="pagehead"><div><h1>'+esc(title)+'</h1><p>'+esc(sub)+'</p></div><div class="sheet-actions">'+(sheetId?'<button data-team-sheet="'+sheetId+'">▦ Team Sheet</button>':'')+(btn&&canAssign()&&(!role.startsWith('lead:')||(!teamId||ownStudio(teamId))&&(!personId||personTeams(person(personId)).some(ownStudio)))?'<button class="primary" data-assign>＋ Assign work</button>':'')+'</div></header>'}
function localDate(timestamp){let d=new Date(timestamp);if(Number.isNaN(d.getTime()))return '';return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
function assignmentDay(t){if(t.workDate)return t.workDate;let at=t.created||t.history?.[0]?.at;return at?localDate(at):''}
function groupMyWorks(ts,today=relative(0),yesterday=relative(-1)){
 let groups=new Map([[today,[]],[yesterday,[]]]);
 for(let t of ts){let day=assignmentDay(t);if(!groups.has(day))groups.set(day,[]);groups.get(day).push(t)}
 let dates=[today,yesterday,...Array.from(groups.keys()).filter(d=>d&&d!==today&&d!==yesterday).sort((a,b)=>b.localeCompare(a)),...(groups.has('')?['']:[])];
 return dates.map(day=>({day,label:day===today?"Today's Works":day===yesterday?"Yesterday's Works":day?fmt(day):'Date not recorded',works:groups.get(day).slice().sort((a,b)=>(Date.parse(b.created||b.history?.[0]?.at)||0)-(Date.parse(a.created||a.history?.[0]?.at)||0)||b.id-a.id)}))
}
function groupedMyWorks(ts){return groupMyWorks(ts).map(g=>'<section class="my-work-day"><div class="section-title"><h2>'+esc(g.label)+' · '+stat(g.works)+'</h2></div>'+table(g.works,{allowSubmit:true,showDate:true})+'</section>').join('')}
// Long lists draw 40 at a time; the next ones come as you scroll.
let listShown=40,listKey='';
function firstItems(items,...filters){const key=JSON.stringify([page,activeDepartment,...filters]);if(key!==listKey){listKey=key;listShown=40}return items.slice(0,listShown)}
const loadMore=total=>total>listShown?'<div class="load-more"><button type="button" data-load-more>Show more ('+(total-listShown)+')</button></div>':'';
function showMore(){
 const box=$(page==='Work Gallery'?'#galleryResults':'#workResults'),list=box?.querySelector('.gallery-grid,tbody');if(!list)return;
 listShown+=40;const next=document.createElement('div');next.innerHTML=page==='Work Gallery'?galleryResults():workResults();
 list.append(...[...next.querySelector('.gallery-grid,tbody').children].slice(list.children.length));
 const more=next.querySelector('.load-more'),old=box.querySelector('.load-more');if(more)old.replaceWith(more);else old.remove();
}
function workResults(){let ts=filtered();return page==='My Works'?groupedMyWorks(ts):table(firstItems(ts,query,statusFilter,teamFilter,workEmployeeFilter),{showDate:true,showDelete:true})+loadMore(ts.length)}
let reportEmployeeId="All",monthlyExportBusy=false;
function reportPeriod(){return reportMode==='monthly'?reportMonth:reportDate}
function reportMatches(day){let period=reportPeriod();return Boolean(day&&period)&&(reportMode==='monthly'?day.slice(0,7)===period:day===period)}
function reportMember(t){return isEmployee()||reportEmployeeId==='All'||String(t.emp)===reportEmployeeId}
function reportWorks(){return works().filter(t=>!t.studentOut&&reportMember(t)&&reportMatches(assignmentDay(t)))}
// Own concept works are ticked on the work, or were linked to an Own Concept target for that month.
function workCategory(t){
 const month=String(assignmentDay(t)||'').slice(0,7),own=t.ownConcept===true||t.workType!=='Carousel'&&(allDb.targetMonths||[]).some(m=>m.emp===t.emp&&m.month===month&&m.ownWorks?.includes(t.id));
 if(deptOf(team(workTeam(t)))==='video')return own?'Own Concept Video':'Video';
 return t.workType==='Thumbnail'?'Thumbnail':own?'Own Concept Poster':t.workType==='Carousel'?'Carousel':'Poster';
}
// Each work falls in exactly one type, so the types add up to Total works.
function typeGroups(ts,scope){
 const depts=new Set(scope.flatMap(p=>personTeams(p).map(id=>team(id)).filter(Boolean).map(deptOf)));
 const usual=[...(depts.has('design')?['Poster','Carousel']:[]),...(depts.has('video')?['Video']:[])];
 return ['Poster','Own Concept Poster','Carousel','Thumbnail','Video','Own Concept Video'].map(type=>[type,ts.filter(t=>workCategory(t)===type)]).filter(([type,list])=>list.length||usual.includes(type));
}
function typeCards(ts,scope,outs){
 const card=(name,count,note)=>'<button type="button" class="card type-card" data-overview-filter="'+name+'" aria-label="View '+name+' · '+count+'"><span>'+name+'</span><b>'+count+'</b><small>'+note+'</small></button>';
 return '<div class="type-cards">'+typeGroups(ts,scope).map(([type,list])=>card(type,stat(list),stat(list,'Pending')+' pending · '+stat(list,'Completed')+' completed')).join('')+(outs&&(scope.some(p=>p.mentor)||outs.length)?card('Student Out',studentOutTotal(outs),'Not in total works'):'')+'</div>';
}
function memberStudentOuts(id){return works().filter(t=>t.studentOut&&t.emp===id&&t.status==='Completed'&&t.submission)}
function reportTypes(ts,scope){return typeCards(ts,scope,reportMode==='monthly'&&reportStudentOuts())}
function reportStudentOuts(){return works().filter(t=>t.studentOut&&reportMember(t)&&t.status==='Completed'&&t.submission&&reportMatches(assignmentDay(t)))}
function studentOutReport(){
 const ts=reportStudentOuts();
 if(!ts.length&&!people().some(p=>p.mentor&&reportMember({emp:p.id})))return '';
 const rows=ts.slice().sort((a,b)=>(person(a.emp)?.name||'').localeCompare(person(b.emp)?.name||'')||assignmentDay(a).localeCompare(assignmentDay(b))||a.id-b.id);
 return '<div class="section-title"><h2>Students Out · '+studentOutTotal(ts)+'</h2></div>'+(rows.length?'<div class="table-wrap report-table"><table><thead><tr><th>Batch</th>'+(isEmployee()?'':'<th>Mentor</th>')+'<th>Date</th><th>Students out</th><th>Actions</th></tr></thead><tbody>'+rows.map(t=>'<tr><td data-label="Batch"><strong>'+esc(batchLabel(t))+'</strong>'+(t.submission.notes?'<small>'+esc(t.submission.notes)+'</small>':'')+'</td>'+(isEmployee()?'':'<td data-label="Mentor">'+esc(person(t.emp)?.name)+'<small>'+studentOutTotal(ts.filter(x=>x.emp===t.emp))+' this month</small></td>')+'<td data-label="Date">'+esc(fmt(assignmentDay(t)))+'</td><td data-label="Students out"><strong>'+studentOutCount(t)+'</strong></td><td data-label="Actions"><button data-work-preview="'+t.id+'">View</button></td></tr>').join('')+'</tbody></table></div>':'<div class="panel empty">No students out this month.</div>');
}
function reportBreakdown(items,ts,kind){return '<div class="table-wrap report-table"><table><thead><tr><th>'+kind+'</th><th>Total</th>'+states.map(s=>'<th>'+s+'</th>').join('')+'</tr></thead><tbody>'+items.map(x=>{let group=ts.filter(t=>kind==='Team'?teamMember(x,workTeam(t)):t.emp===x.id);return '<tr><td data-label="'+kind+'"><strong>'+esc(kind==='Team'?teamLabel(x):x.name)+'</strong>'+(kind==='Member'?'<small>'+esc(teamLabel(team(x.team)))+'</small>':'')+'</td><td data-label="Total"><strong>'+stat(group)+'</strong></td>'+states.map(st=>'<td data-label="'+st+'">'+stat(group,st)+'</td>').join('')+'</tr>'}).join('')+'</tbody></table></div>'}
function renderReports(){let monthly=reportMode==='monthly',label=monthly?new Date(reportMonth+'-01T12:00:00').toLocaleDateString('en-IN',{month:'long',year:'numeric'}):fmt(reportDate),mode=monthly?'Monthly':'Daily';if(reportEmployeeId!=='All'&&!people().some(p=>String(p.id)===reportEmployeeId))reportEmployeeId='All';
const ts=reportWorks(),scope=people().filter(p=>reportMember({emp:p.id})),single=reportEmployeeId!=='All'&&!isEmployee();
return pageHead('Reports','Daily and monthly work reports.',false)+'<div class="report-toolbar panel"><div class="report-tabs" role="group" aria-label="Report period"><button data-report-mode="daily" aria-pressed="'+!monthly+'" class="'+(!monthly?'primary':'')+'">Daily</button><button data-report-mode="monthly" aria-pressed="'+monthly+'" class="'+(monthly?'primary':'')+'">Monthly</button></div><label class="field report-picker">'+(monthly?'Select month<input type="month" id="reportMonth" value="'+esc(reportMonth)+'">':'Select date<input type="date" id="reportDate" value="'+esc(reportDate)+'">')+'</label>'+(!isEmployee()?'<label class="field">Report member<select id="reportEmployee">'+options([['All','All members'],...people().map(p=>[String(p.id),personLabel(p)])],reportEmployeeId)+'</select></label>':'')+'<button data-export '+(monthlyExportBusy?'disabled':'')+'>'+(monthly?(monthlyExportBusy?'Preparing PDF…':'Export Monthly Report'):'Export daily PDF')+'</button></div><div class="section-title"><h2>'+esc(label)+(single?' · '+esc(scope[0].name):'')+'</h2></div><p class="report-note">Works dated '+(monthly?'during this month':'on this date')+' · current status</p>'+stats(ts)+reportTypes(ts,scope)+(!isEmployee()&&!single?'<div class="section-title"><h2>Team breakdown</h2></div>'+reportBreakdown(groupedTeams(teams()),ts,'Team')+'<div class="section-title"><h2>Member breakdown</h2></div>'+reportBreakdown(people(),ts,'Member'):'')+(monthly?studentOutReport():'')+'<div class="section-title"><h2>Assigned works · '+stat(ts)+'</h2></div>'+table(ts,{allowSubmit:false,showDate:true})}
let galleryMode='work',galleryType='All';
let galleryQuery='',galleryEmployee='All',galleryTeam='All',galleryDate='';
function safeLink(value){try{let u=new URL(value);return ['https:','http:'].includes(u.protocol)?u.href:''}catch{return ''}}
function fileSizeLabel(n){return n>=1024*1024?(n/1024/1024).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB'}
function submissionState(t){return t.submission?.state||''}
function submissionBadge(t){return badge(t.status)}
function canSubmit(t){return allowed(t)&&(canAssign(t)||role==='emp:'+t.emp)&&(!t.submission||submissionState(t)==='Changes requested')}
function statusChoices(t){return states}
function previewable(s){return s?.fileId&&!(s.size>20*1024*1024)&&['image/jpeg','image/png','image/webp','image/gif','image/avif'].includes(s.type)}
function submissionFiles(s){return Array.isArray(s?.files)?s.files:s?.fileId?[s]:[]}
function submissionUrl(t,f,preview=false){return '/api/file?id='+encodeURIComponent(t.id)+'&kind=submission'+(preview?'&preview=1':'')+'&subId='+encodeURIComponent(f.fileId)}
const submissionThumb=(t,f)=>submissionUrl(t,f,true)+'&thumb=1';
function multiSubmission(t){return t.studentOut||team(workTeam(t))?.department!=='video'}
function filePreview(t){
 let files=submissionFiles(t.submission),visible=files.slice(0,4),n=visible.length;
 const shared=urlList(t.submission);
 if(!files.length&&shared.length){
   const first=shared[0],image=/^https:\/\/[^?#]+\.(?:jpg|jpeg|png|webp|gif|avif)(?:[?#]|$)/i.test(first);
   return '<button type="button" class="work-preview gallery-cover single-cover" data-work-preview="'+t.id+'">'+(image?'<span class="gallery-cover-tile"><img referrerpolicy="no-referrer" loading="lazy" alt="Shared work" src="'+esc(first)+'"></span>':'<span class="gallery-file-placeholder">↗<small>Shared work</small></span>')+'<span class="gallery-file-count">'+shared.length+(shared.length===1?' link':' links')+'</span></button>';
 }
 let tiles=visible.map(f=>{let kind=submittedPreviewKind(f),url=esc(kind==='image'?submissionThumb(t,f):submissionUrl(t,f,true));return '<span class="gallery-cover-tile">'+(kind==='image'?'<img src="'+url+'" alt="'+esc(f.name)+'" loading="lazy">':kind==='video'?'<video playsinline muted preload="none" aria-label="'+esc(f.name)+'" data-src="'+url+'"></video>':'<span class="gallery-file-placeholder">▤<small>'+esc(f.name||'File')+'</small></span>')+'</span>'}).join('');
 return '<button type="button" class="work-preview gallery-cover '+(n>1?'multi-cover cover-'+n:'single-cover')+'" data-work-preview="'+t.id+'" aria-label="Open '+esc(t.title)+'">'+(tiles||'<span class="gallery-file-placeholder">↗<small>External work link</small></span>')+(files.length>1?'<span class="gallery-file-count">'+files.length+' files</span>':'')+'</button>'
}
function clearPreviews(){}
function hydratePreviews(root){root?.querySelectorAll('[data-sub-preview]').forEach(img=>{let t=works().find(w=>w.submission?.fileId===img.dataset.subPreview);if(!t)return;img.onload=()=>{img.hidden=false;img.nextElementSibling.hidden=true};img.onerror=()=>{img.nextElementSibling.textContent='Preview unavailable'};img.src='/api/file?id='+t.id+'&kind=submission&preview=1&v='+encodeURIComponent(t.submission.fileId)})}
function submittedPreviewKind(s){return previewable(s)?'image':s?.fileId&&['video/mp4','video/webm','video/quicktime'].includes(s.type)?'video':''}
function submissionActions(t){let s=t.submission;if(!s)return '';return '<div class="submission-actions">'+(submissionFiles(s).length===1&&submissionFiles(s).some(submittedPreviewKind)?'<button data-work-preview="'+t.id+'">Preview work</button>':'')+(submissionFiles(s).length===1?'<button class="primary" data-sub-download="'+t.id+'">↓ Download work</button>':submissionFiles(s).length>1?'<button data-work-preview="'+t.id+'">View all '+submissionFiles(s).length+' files</button>':'')+linkButtons(s)+'</div>'}
function submissionSection(t,{showActions=true}={}){let s=t.submission,content='<section class="submission-section"><div class="section-title"><h2>Work submission</h2>'+(s?submissionBadge(t):'')+'</div>';
if(s){content+='<div class="submission-summary">'+(s.state==='Awaiting review'?'<p class="note">File uploaded. '+(t.status==='Completed'?'Work completed.':'Work is pending.')+' Feedback can still be requested.</p>':'')+'<strong>'+esc(submissionFiles(s).length>1?submissionFiles(s).length+' submitted files':s.name||'Work link')+'</strong><p class="sub">Created by '+esc(s.author)+' · '+esc(s.team)+' · '+esc(fmt(localDate(s.at)))+(s.size?' · '+fileSizeLabel(submissionFiles(s).reduce((n,f)=>n+(f.size||0),0)):'')+'</p>'+(s.uploadedBy&&s.uploadedBy!==s.author?'<p class="sub">Uploaded by '+esc(s.uploadedBy)+'</p>':'')+(s.notes?'<p class="submission-notes">'+esc(s.notes)+'</p>':'')+(s.feedback?'<div class="review-feedback"><strong>'+esc(s.state==='Approved'?'Approved by':'Feedback from')+' '+esc(s.reviewer)+'</strong><p>'+esc(s.feedback)+'</p></div>':'')+(showActions?submissionActions(t):'')+'</div>'}
if(canSubmit(t)){content+=(canAssign()?'<p class="note">Submit work on behalf of the assigned member. Your account will be recorded as the uploader.</p>':'')+'<form id="submissionForm" data-id="'+t.id+'" class="submission-form"><label class="field">Upload completed work<input type="file" name="output" '+(multiSubmission(t)?'multiple ':'')+'accept="image/*,video/*,.pdf,.psd,.ai,.eps,.svg,.zip,.indd,.fig,.webp,.mp4,.mov,.prproj,.aep,.webm"></label><small class="note">'+(multiSubmission(t)?'Select up to 12 files · up to 500 MB each.':'Up to 500 MB. For larger videos, share a work link below.')+'</small><label class="field">Work URLs<textarea name="link" rows="3" placeholder="https://…"></textarea><small class="note">One HTTPS link per line, up to 12. Give the team access before submitting.</small></label>'+(ownAllowed(t)?ownConceptField(t.ownConcept):'')+'<label class="field">Submission notes<textarea name="notes" rows="2" maxlength="1000" placeholder="Submission notes"></textarea></label><button type="submit" class="primary" '+(previewMode?'disabled':'')+'>'+ (previewMode?'Preview only':isEmployee()?'Submit completed work':'Submit work')+'</button></form>'}
else if(s&&s.state==='Awaiting review'&&canAssign(t)){content+='<div class="actions"><button data-request-changes="'+t.id+'">Request changes</button><button class="primary" data-approve="'+t.id+'">Approve work</button></div>'}
else if(!s){content+='<p class="note">'+(t.status==='Completed'?'This work was marked completed without a submitted file.':canAssign()?'The assigned member can submit a shared link from their account.':'No submission yet.')+'</p>'}
return content+'</section>'}
function galleryEmployeeChoices(){return people().filter(p=>(galleryMode!=='students'||p.mentor||works().some(t=>t.studentOut&&t.emp===p.id))&&personTeams(p).some(id=>teamMatches(galleryTeam,id))).slice().sort((a,b)=>a.name.localeCompare(b.name))}
// Batch names are often just a number; show them as "Batch 38".
function batchLabel(t){return /batch/i.test(t.title)?t.title:'Batch '+t.title}
function workLabel(t){return t.studentOut?batchLabel(t):t.title}
function studentOutCount(t){return (targetPersonPlan(t.emp,assignmentDay(t).slice(0,7))?.unit==='works'?0:submissionFiles(t.submission).length)||1}
const studentOutTotal=ts=>ts.reduce((n,t)=>n+studentOutCount(t),0);
// Older poster works have no saved type, so they are shown as posters.
function galleryTypeMatches(t){return galleryMode==='students'||galleryType==='All'||deptOf(team(workTeam(t)))==='design'&&(t.workType||'Poster')===galleryType}
function galleryItems(){return works().filter(t=>{let s=t.submission;return s&&!!t.studentOut===(galleryMode==='students')&&galleryTypeMatches(t)&&(!galleryDate||assignmentDay(t)===galleryDate)&&(galleryEmployee==='All'||String(t.emp)===galleryEmployee)&&(teamMatches(galleryTeam,workTeam(t)))&&[t.studentOut?batchLabel(t):t.title,s.author,s.team,s.name].join(' ').toLowerCase().includes(galleryQuery.toLowerCase())}).sort((a,b)=>String(b.submission.at).localeCompare(String(a.submission.at)))}
function mayManageSubmission(t){return allowed(t)&&!!t.submission&&(canAssign(t)||role==='emp:'+t.emp)}
function galleryResults(){let items=galleryItems();if(!items.length&&galleryMode==='students'){let any=works().some(t=>t.studentOut);return '<div class="panel empty gallery-empty"><span aria-hidden="true" class="empty-art">'+icons['Work Gallery']+'</span><h3>'+(any?'No matching students out':'No students out yet')+'</h3><p>'+(any?'Try changing the search or filters.':'Uploaded student work will appear here.')+'</p></div>'}
if(!items.length)return '<div class="panel empty gallery-empty"><span aria-hidden="true" class="empty-art">'+icons['Work Gallery']+'</span><h3>'+(works().some(t=>!t.studentOut&&t.submission)?'No matching designs':'No submitted '+(activeDepartment==='all'?'works':activeDepartment==='video'?'videos':'designs')+' yet')+'</h3><p>'+(works().some(t=>!t.studentOut&&t.submission)?'Try changing the search or filters.':'Submitted work will appear here.')+'</p><button data-page="'+(isEmployee()?'My Works':'All Works')+'">View assigned works</button>'+(works().some(t=>!t.studentOut&&canSubmit(t))?' <button class="primary" data-gallery-upload>Upload work</button>':'')+'</div>';
return '<div class="gallery-grid">'+firstItems(items,galleryMode,galleryType,galleryQuery,galleryEmployee,galleryTeam,galleryDate).map(t=>{let s=t.submission,files=submissionFiles(s);return '<article class="card gallery-card" data-gallery-card="'+t.id+'">'+filePreview(t)+'<div class="gallery-info"><div class="gallery-heading"><button class="textbutton" data-work-preview="'+t.id+'">'+esc(workLabel(t))+'</button>'+submissionBadge(t)+'</div>'+(isEmployee()?'<small>'+esc(teamLabel(team(workTeam(t)))||s.team)+'</small>':'<div class="person-info"><span class="avatar">'+esc(initials(s.author||'—'))+'</span><div><strong>'+esc(s.author)+'</strong><small>'+esc(activeDepartment==='all'?teamLabel(team(workTeam(t)))||s.team:s.team)+'</small></div></div>')+'<p class="sub gallery-meta">'+(s.uploadedBy&&s.uploadedBy!==s.author?'Uploaded by '+esc(s.uploadedBy)+'<br>':'')+esc(fmt(localDate(s.at)))+(files.length?' · '+fileSizeLabel(files.reduce((n,f)=>n+(f.size||0),0)):'')+(assignmentDay(t)?'<br>Work date: '+esc(fmt(assignmentDay(t))):'')+'</p>'+'<div class="gallery-card-actions">'+(files.length?'<button class="primary gallery-download" data-gallery-download="'+t.id+'">↓ '+(files.length>1?'Download all files':'Download')+'</button>'+(instagramFiles(t).length?'<button class="gallery-instagram" data-instagram="'+t.id+'">'+icons.Instagram+'Post on Instagram</button>':''):linkButtons(s))+(mayManageSubmission(t)?'<button data-gallery-edit="'+t.id+'" '+(previewMode?'disabled title="Preview only"':'')+'>Edit</button><button class="danger" data-gallery-delete="'+t.id+'" '+(previewMode?'disabled title="Preview only"':'')+'>Delete</button>':'')+'</div>'+'</div></article>'}).join('')+'</div>'+loadMore(items.length)}
function galleryUpload(){let eligible=works().filter(t=>!t.studentOut&&canSubmit(t));if(!eligible.length){showModal(modalHead('Submit work')+'<p>No assigned works are ready for submission. '+(canAssign()?'Assign a new work first, or open a returned submission to submit a revision.':'Ask your incharge to assign a new work, or check your returned submissions.')+'</p><div class="actions"><button data-close>Close</button>'+(canAssign()?'<button class="primary" data-assign>Assign work</button>':'')+'</div>');return}showModal(modalHead('Submit work')+'<form id="submissionForm" class="submission-form"><label class="field">Select assigned work<select name="workId" id="galleryUploadWork" required>'+options([['','Select work'],...eligible.map(t=>[t.id,t.title+(isEmployee()?'':' — '+person(t.emp)?.name)+' · '+teamLabel(team(workTeam(t)))])],'')+'</select></label><label class="field">Work file<input type="file" name="output" required '+(activeDepartment!=='video'?'multiple ':'')+'accept="image/*,video/*,.pdf,.psd,.ai,.eps,.svg,.zip,.indd,.fig,.webp,.mp4,.mov,.prproj,.aep,.webm"></label><small class="note">'+(activeDepartment==='all'?'Select up to 12 files · up to 500 MB each. Video works accept one file.':activeDepartment==='design'?'Select up to 12 files · up to 500 MB each.':'Up to 500 MB per file.')+'</small>'+ownConceptField(false,true)+'<label class="field">Submission notes<textarea name="notes" rows="2" maxlength="1000"></textarea></label>'+(canAssign()?'<p class="note">The selected member is recorded as the designer. Your account is recorded as the uploader.</p>':'')+'<div class="actions"><button type="button" data-close>Cancel</button><button type="submit" class="primary" '+(previewMode?'disabled':'')+'>'+ (previewMode?'Preview only':'Submit work')+'</button></div></form>')}
function studentOutMentors(){return people().filter(p=>p.mentor&&(!role.startsWith('lead:')||personTeams(p).some(ownStudio)))}
function studentOutDialog(){
 const mentors=studentOutMentors();if(!mentors.length)return;
 const batches=[...new Set(works().filter(t=>t.studentOut).sort((a,b)=>b.id-a.id).map(t=>t.title))];
 showModal(modalHead('Upload student out')+'<form id="studentOutForm" class="submission-form">'+
 (isEmployee()?'':'<label class="field">Mentor<select name="emp" required>'+options([...(mentors.length>1?[['','Select mentor']]:[]),...mentors.map(p=>[p.id,personLabel(p)])],'')+'</select></label>')+
 '<label class="field">Batch<input name="batch" required maxlength="150" list="studentBatches" autocomplete="off" placeholder="e.g. Graphic Design – Batch 12"></label><datalist id="studentBatches">'+batches.map(b=>'<option value="'+esc(b)+'"></option>').join('')+'</datalist>'+
 '<label class="field">Date<input name="workDate" type="date" required value="'+esc(relative(0))+'"></label>'+
 '<label class="field">Upload work<input type="file" name="output" multiple accept="image/*,video/*,.pdf,.psd,.ai,.eps,.svg,.zip,.indd,.fig,.webp,.mp4,.mov,.prproj,.aep,.webm"></label><small class="note">Select up to 12 files · up to 500 MB each.</small>'+
 '<label class="field">Work link<textarea name="link" rows="2" placeholder="https://…"></textarea><small class="note">One HTTPS link per line, up to 12. Add a file, a link or both.</small></label>'+
 '<label class="field">Note<textarea name="notes" rows="3" maxlength="1000" placeholder="Student names or other details (optional)"></textarea></label>'+
 '<div class="actions"><button type="button" data-close>Cancel</button><button type="submit" class="primary" '+(previewMode?'disabled':'')+'>'+(previewMode?'Preview only':'Upload student out')+'</button></div></form>');
}
async function submitStudentOut(form,f){
 if(previewMode)return;
 const batch=String(f.get('batch')||'').trim(),link=String(f.get('link')||'').trim(),files=f.getAll('output').filter(x=>x?.size);
 const mentor=studentOutMentors().find(p=>isEmployee()||p.id===Number(f.get('emp')));
 if(!mentor){notify('Select a mentor.');return}
 if(!batch){notify('Enter the batch.');return}
 if(!files.length&&!link){notify('Choose a file or paste a work link.');return}
 if(files.length>12){notify('Too many files selected.');return}
 const teamId=personTeams(mentor).find(id=>teams().some(t=>t.id===id)&&(!role.startsWith('lead:')||ownStudio(id)));
 const b=form.querySelector('[type=submit]');b.disabled=true;b.textContent='Uploading…';
 if(await apiAction('studentOut',{emp:mentor.id,teamId,batch,workDate:f.get('workDate'),link,notes:String(f.get('notes')||'').trim()},files)){
  modal.close();galleryMode='students';galleryQuery='';galleryEmployee='All';galleryTeam='All';galleryDate='';render();notify('Student out uploaded');
 }else{b.disabled=false;b.textContent='Upload student out'}
}
function galleryFilters(){if(isEmployee()){galleryEmployee='All';galleryTeam='All'}let employees=galleryEmployeeChoices();if(galleryEmployee!=='All'&&!employees.some(p=>String(p.id)===galleryEmployee))galleryEmployee='All';return '<div class="filters gallery-filters"><input id="gallerySearch" aria-label="Search designs" placeholder="'+(galleryMode==='students'?(isEmployee()?'Search batch':'Search batch or mentor'):isEmployee()?'Search your works':'Search design or creator')+'" value="'+esc(galleryQuery)+'">'+(!isEmployee()?'<select id="galleryEmployee" aria-label="Filter by member">'+options([['All',galleryMode==='students'?'All mentors':'All Works'],...employees.map(p=>[p.id,personLabel(p)])],galleryEmployee)+'</select><select id="galleryTeam" aria-label="Filter by team">'+options([['All','All teams'],...groupedTeams(teams()).map(t=>[t.id,teamLabel(t)])],galleryTeam)+'</select>':'')+'<label class="gallery-date-filter"><span>Work date</span><input id="galleryDate" aria-label="Filter by work date" type="date" value="'+esc(galleryDate)+'"></label><button id="galleryDateClear" data-gallery-clear-date '+(galleryDate?'':'hidden')+'>Clear date</button></div>'}
function gallerySwitch(){
 const button=(mode,label)=>'<button data-gallery-mode="'+mode+'" aria-pressed="'+(galleryMode===mode)+'" class="'+(galleryMode===mode?'primary':'')+'">'+label+'</button>';
 return '<div class="report-tabs gallery-switch" role="group" aria-label="Gallery section">'+button('work','Works')+button('students','Students Out')+'</div>';
}
function galleryTypeSwitch(){
 return '<div class="report-tabs gallery-switch" role="group" aria-label="Work type">'+['All','Poster','Carousel','Thumbnail'].map(type=>'<button data-gallery-type="'+type+'" aria-pressed="'+(galleryType===type)+'" class="'+(galleryType===type?'primary':'')+'">'+type+'</button>').join('')+'</div>';
}
function renderGallery(){
const split=studentOutMentors().length||works().some(t=>t.studentOut);if(!split)galleryMode='work';
const types=galleryMode==='work'&&activeDepartment!=='video';if(!types)galleryType='All';
return '<header class="pagehead"><div><h1>Work Gallery</h1><p>'+(galleryMode==='students'?'Student work uploaded by mentors, by batch.':'Submitted '+(activeDepartment==='all'?'works':activeDepartment==='video'?'videos':'designs')+(isEmployee()?', files and shared links.':', creators, files and shared links.'))+'</p></div>'+(galleryMode==='students'?(studentOutMentors().length?'<button class="primary" data-student-out>＋ Student Out</button>':''):'<button class="primary" data-gallery-upload>＋ Upload work</button>')+'</header>'+(split||types?'<div class="gallery-switches">'+(split?gallerySwitch():'')+(types?galleryTypeSwitch():'')+'</div>':'')+galleryFilters()+'<div id="galleryResults">'+galleryResults()+'</div><p class="note">Shared links may require permission from the file owner.</p>'}
function setGalleryDate(value){galleryDate=value||'';let field=$('#galleryDate'),clear=$('#galleryDateClear');if(field)field.value=galleryDate;if(clear)clear.hidden=!galleryDate;refreshGallery()}
function refreshGallery(){let target=$('#galleryResults');if(!target)return;clearPreviews();target.innerHTML=galleryResults();hydratePreviews(target)}
// A website cannot fill in Instagram's post screen by itself. A phone can hand the files to the
// Instagram app; a computer saves the files and opens Instagram, where they are chosen.
let instagramReady=null;
function instagramFiles(t){return t.studentOut?[]:submissionFiles(t.submission).filter(f=>f.fileId&&(['image/jpeg','image/png','image/webp'].includes(f.type)||['video/mp4','video/quicktime'].includes(f.type)))}
const canShareFiles=()=>(/Android|iPhone|iPad/i.test(navigator.userAgent)||/Mac/.test(navigator.userAgent)&&navigator.maxTouchPoints>1)&&!!navigator.canShare;
async function postOnInstagram(id){
 const t=task(id);if(!allowed(t)||!t.submission)return;const files=instagramFiles(t);if(!files.length)return;
 if(!canShareFiles()){
  window.open('https://www.instagram.com/','_blank','noopener');
  const many=files.length>1;
  showModal(modalHead('Post on Instagram')+'<ol class="instagram-steps"><li>'+(many?files.length+' files are':'The file is')+' downloading to this computer.</li><li>In the Instagram tab, click <strong>Create</strong> → <strong>Post</strong>.</li><li>Choose the downloaded '+(many?'files, in order':'file')+', then add the caption and share.</li>'+(canPost(t)?'<li>Copy the post link and paste it here.</li>':'')+'</ol><p><a class="instagram-open" href="https://www.instagram.com/" target="_blank" rel="noopener noreferrer">Open Instagram</a></p>'+(canPost(t)?postLinkForm(t):'<div class="actions"><button type="button" data-close>Close</button></div>'));
  await downloadGalleryWork(id,files);return;
 }
 const ready=instagramReady={id,files:[]};
 showModal(modalHead('Post on Instagram')+'<p id="instagramStatus" role="status">Preparing files…</p><p class="note">Choose Instagram on the next screen, then Post, Reel or Story.</p><div class="actions"><button type="button" data-close>Cancel</button><button type="button" class="primary" data-instagram-share disabled>Open Instagram</button></div>');
 const status=text=>{if(instagramReady===ready&&$('#instagramStatus'))$('#instagramStatus').textContent=text},total=files.reduce((n,f)=>n+f.size,0);let done=0;
 try{
  for(const f of files){
   const parts=f.size>20*1024*1024?await fetchParts(submissionUrl(t,f),f.size,offset=>status('Preparing files… '+Math.floor((done+offset)/total*100)+'%')):[await fetch(submissionUrl(t,f)).then(r=>{if(!r.ok)throw Error();return r.blob()})];
   if(instagramReady!==ready||!modal.open)return;
   ready.files.push(new File(parts,f.name||'work',{type:f.type}));done+=f.size;status('Preparing files… '+Math.floor(done/total*100)+'%');
  }
 }catch{status('Could not prepare the files. Please close this and retry.');return}
 if(!navigator.canShare({files:ready.files})){status('This phone cannot send these files to Instagram. Use Download, then post from the Instagram app.');return}
 status(files.length>1?files.length+' files are ready.':'The file is ready.');
 const button=$('[data-instagram-share]');if(button)button.disabled=false;
 // Short waits keep the first tap valid, so the share screen opens without a second tap.
 if(navigator.userActivation?.isActive)await shareToInstagram();
}
async function shareToInstagram(){
 if(!instagramReady?.files.length)return;
 try{await navigator.share({files:instagramReady.files});if(canPost(task(instagramReady.id)))postDialog(instagramReady.id);else modal.close()}
 catch(e){if(!['AbortError','NotAllowedError','InvalidStateError'].includes(e.name))notify('Could not open the share screen. Use Download, then post from the Instagram app.')}
}
function downloadFile(id,kind){let a=document.createElement('a');a.href='/api/file?id='+encodeURIComponent(id)+'&kind='+kind;a.download='';document.body.appendChild(a);a.click();a.remove()}
function downloadSubmission(id){let t=task(id);if(!allowed(t)||!t.submission?.fileId)return;const f=submissionFiles(t.submission)[0];if(f.size>20*1024*1024)downloadLarge(submissionUrl(t,f),f.name||'work',f.size);else downloadFile(t.id,'submission')}
async function downloadGalleryWork(id,only){
 let t=task(id);if(!allowed(t)||!t.submission)return;let files=Array.isArray(only)?only:submissionFiles(t.submission);if(!files.length)return;
 const large=files.filter(f=>f.size>20*1024*1024),count=files.length;
 files=files.filter(f=>!large.includes(f));
 // One file at a time: browsers drop downloads that all start at the same moment.
 for(const [i,f] of files.entries()){
  if(i)await new Promise(done=>setTimeout(done,700));
  if(count>1)notify('Downloading '+(i+1)+' of '+count+'. If your browser asks, allow multiple downloads.');
  let a=document.createElement('a');a.href=submissionUrl(t,f);a.download=f.name||'';document.body.appendChild(a);a.click();a.remove();
 }
 for(const f of large)await downloadLarge(submissionUrl(t,f),f.name||'work',f.size);
}
async function approveSubmission(id){if(await apiAction('approve',{id})){showSubmission(id);notify('Work approved and completed')}}
function requestChanges(id){let t=task(id);if(!canAssign(t)||!allowed(t)||submissionState(t)!=='Awaiting review')return;showModal(modalHead('Request changes')+'<form id="changesForm" data-id="'+t.id+'"><label class="field">Feedback for the member<textarea name="feedback" required rows="4" maxlength="1000" placeholder="What needs to change?"></textarea></label><div class="actions"><button type="button" data-close>Cancel</button><button class="primary">Send feedback</button></div></form>')}
async function submitOutput(form,f){if(previewMode)return;let id=Number(form.dataset.id||f.get('workId')),t=task(id);if(!canSubmit(t)){notify('Select an assigned work that is ready for submission.');return;}let file=f.getAll('output').filter(f=>f?.size),link=String(f.get('link')||'').trim(),notes=String(f.get('notes')||'').trim();if(!file.length&&!link){notify(f.has('link')?'Choose a file or paste a shared work URL.':'Choose a work file.');return}if(file.length>(multiSubmission(t)?12:1)){notify('Too many files selected.');return}let b=form.querySelector('[type=submit]');b.disabled=true;b.textContent='Submitting…';if(await apiAction('submit',{id,link,notes,...(form.querySelector('.own-check')?{ownConcept:f.has('ownConcept')}:{})},file)){modal.close();if(page==='Work Gallery'){galleryType='All';galleryQuery='';galleryEmployee='All';galleryTeam='All';galleryDate='';render()}notify('Work submitted and marked completed.')}else{b.disabled=false;b.textContent='Submit work'}}
let chatDirectory=null,chatScope='',chatTab='personal',chatThread='',chatMessages=[],chatHasOlder=false,chatLoading=false,chatSending=false,chatReadVersion=0,chatError='',chatDrafts={};
let chatVoice=null,chatWorkIntent=null;
const chatAudioTypes=['audio/webm','audio/ogg','audio/mp4','audio/mpeg','audio/wav','audio/x-wav','audio/aac','audio/x-m4a'];
function chatEndpoint(extra=''){return '/api/chat?department='+encodeURIComponent(activeDepartment)+extra}
const currentChat=()=>[...(chatDirectory?.personal||[]),...(chatDirectory?.groups||[])].find(c=>c.thread===chatThread);
function workChatButton(t){return isEmployee()&&!t.extra?'<button class="primary message-assigner" data-message-assigner="'+t.id+'" '+(previewMode?'disabled title="Sign in to send messages"':'')+'>'+icons.Chat+' Message assigner</button>':''}
function enterWorkChat(contact,mention){chatWorkIntent={thread:contact.thread,mention};modal.close();goto('Chat')}
async function messageAssigner(id,button){if(previewMode||!isEmployee())return;let t=task(id);if(!allowed(t)||t.extra)return;button.disabled=true;try{let r=await fetch(chatEndpoint('&work='+encodeURIComponent(id)),{cache:'no-store'}),v=await r.json();if(!r.ok)throw Error(v.error||'Could not find the assigner.');if(!v.contacts.length){notify('The assigner is not available in personal chat.');return}if(v.contacts.length===1){enterWorkChat(v.contacts[0],v.mention);return}showModal(modalHead('Choose the assigner')+'<p>This older work does not identify which account assigned it. Select the correct person.</p><div class="actions">'+v.contacts.map((c,i)=>'<button data-work-contact="'+i+'">'+esc(c.name)+'</button>').join('')+'</div>');modal.querySelectorAll('[data-work-contact]').forEach(b=>{b.onclick=()=>enterWorkChat(v.contacts[Number(b.dataset.workContact)],v.mention)})}catch(e){notify(e.message||'Could not open personal chat.')}finally{button.disabled=false}}
function workChatDraft(mention,draft){let existing=draft||'';return existing.includes(mention)?existing:mention+'\n\n'+existing}
async function deleteSentMessage(id){
 const thread=chatThread;
 if(!chatMessages.some(m=>m.id===id&&m.mine)||!confirm('Delete this message for everyone in this chat? Forwarded copies will remain.'))return;
 try{
  const response=await fetch(chatEndpoint(),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({thread,deleteId:id})});
  const result=await response.json();
  if(!response.ok||result.deleted!==id)throw Error(result.error||'Could not delete message');
  if(chatThread===thread){chatReadVersion++;chatMessages=chatMessages.filter(m=>m.id!==id);chatMessagesDraw('auto')}
  notify('Message deleted');await refreshInbox();
 }catch(e){notify(e.message)}
}
function forwardDialog(id){
 const source=chatThread,message=chatMessages.find(m=>m.id===id);
 if(!message)return;
 const targets=[...chatDirectory.groups,...chatDirectory.personal].filter(c=>c.thread!==source);
 const endpoint=chatEndpoint();
 targets.sort((a,b)=>(b.last?.id||0)-(a.last?.id||0));
 const rows=targets.map((c,i)=>'<label class="forward-row"><input type="checkbox" value="'+i+'"><span class="avatar">'+(c.kind==='group'?icons.Teams:esc(initials(c.name)))+'</span><span>'+esc(c.name)+'<small>'+esc(c.subtitle||'')+'</small></span></label>');
 const list=[true,false].map(recent=>{
  const items=rows.filter((_,i)=>!!targets[i].last===recent);
  return items.length?'<section><p>'+(recent?'Recent chats':'Other chats')+'</p>'+items.join('')+'</section>':'';
 }).join('');
 showModal('<form id="forwardForm"><header><button type="button" data-close aria-label="Close">×</button>Forward message to</header><input autofocus type="search" placeholder="Search people or groups" aria-label="Search people or groups"><div class="forward-list">'+list+'<p hidden>No matching chats</p></div><div role="status"></div><footer><span></span><button type="submit" disabled class="primary">Forward ↗</button></footer></form>');
 const form=$('#forwardForm'),search=form.querySelector('[type=search]'),submit=form.querySelector('[type=submit]'),checks=[...form.querySelectorAll('[type=checkbox]')],status=form.querySelector('[role=status]');
 let busy=false;
 function update(){
  const selected=checks.filter(c=>c.checked);
  form.querySelector('footer span').textContent=selected.length+' selected';
  submit.disabled=busy||!selected.length;
 }
 search.oninput=()=>{
  const q=search.value.trim().toLowerCase();
  for(const check of checks)check.parentElement.hidden=!check.parentElement.textContent.toLowerCase().includes(q);
  for(const section of form.querySelectorAll('section'))section.hidden=!section.querySelector('label:not([hidden])');
  form.querySelector('.forward-list>p').hidden=checks.some(c=>!c.parentElement.hidden);
 };
 search.oninput();form.onchange=update;update();
 form.onsubmit=async event=>{
  event.preventDefault();event.stopPropagation();
  if(busy||submit.disabled)return;
  busy=true;update();checks.forEach(c=>c.disabled=true);
  const selected=checks.filter(c=>c.checked);let failed=0;
  for(const check of selected){
   try{
    const thread=targets[Number(check.value)].thread;
    const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({source,forwardId:id,thread})});
    if(!r.ok)throw Error();
    check.checked=false;
   }catch{failed++}
  }
  busy=false;checks.forEach(c=>c.disabled=false);update();
  if(failed)status.textContent=failed+' failed. Only unsent chats remain selected.';
  else {if(form.isConnected&&modal.open)modal.close();notify('Forwarded to '+selected.length+' chat(s)')}
  await refreshInbox();
 };
}
function chatHeader(){return '<h1 class="inbox-title">Chats</h1>'}
function newChatGroup(){
 if(!chatDirectory||previewMode)return;
 const peers=chatDirectory.personal.slice(),scope=chatScope;
 showModal(modalHead('New group')+'<form id="newChatGroup"><label class="field">Group name<input name="groupName" required maxlength="80" placeholder="Enter a group name" autofocus></label><input type="search" aria-label="Search people" placeholder="Search people"><div class="forward-list">'+peers.map((c,i)=>'<label class="forward-row"><input type="checkbox" value="'+i+'"><span class="avatar">'+esc(initials(c.name))+'</span><span>'+esc(c.name)+'<small>'+esc(c.subtitle)+'</small></span></label>').join('')+'<p hidden>No matching people</p></div><small>You are included automatically.</small><div role="status"></div><button class="primary" type="submit" disabled>Create group</button></form>');
 const form=$('#newChatGroup'),search=form.querySelector('[type=search]'),submit=form.querySelector('[type=submit]'),status=form.querySelector('[role=status]'),checks=[...form.querySelectorAll('[type=checkbox]')];
 let saving=false;
 const selected=()=>checks.filter(c=>c.checked).map(c=>peers[Number(c.value)].thread);
 form.oninput=()=>{
  for(const c of checks)c.parentElement.hidden=!c.parentElement.textContent.toLowerCase().includes(search.value.trim().toLowerCase());
  form.querySelector('.forward-list p').hidden=checks.some(c=>!c.parentElement.hidden);
  const n=selected().length;
  submit.disabled=saving||!n||!form.elements.groupName.value.trim();
  submit.textContent=saving?'Creating…':'Create group'+(n?' ('+(n+1)+')':'');
 };
 form.oninput();
 form.onsubmit=async e=>{
  e.preventDefault();e.stopPropagation();if(submit.disabled||scope!==chatScope)return;
  saving=true;form.oninput();
  try{
   const r=await fetch(chatEndpoint(),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'createGroup',name:form.elements.groupName.value,contacts:selected()})});
   const v=await r.json();if(!r.ok)throw Error(v.error||'Could not create group.');
   if(!form.isConnected||page!=='Chat'||scope!==chatScope)return;
   modal.close();
   if(!chatDirectory.groups.some(c=>c.thread===v.group.thread))chatDirectory.groups.unshift(v.group);
   $('#chatSearch').value='';chatListDraw();notify('Group created');
   if(!chatVoice&&!chatSending&&!$('#chatForm [name=attachment]')?.files.length)await selectChatThread(v.group.thread);
  }catch(error){status.textContent=error.message;saving=false;form.oninput()}
 };
}
function renderChat(){if(previewMode)return chatHeader()+'<div class="panel empty"><h3>Chat is not available in preview</h3><p>Sign in with your own account to send messages, or open the management portal to chat as yourself.</p><a class="button-link" href="/">Back to management</a></div>';return chatHeader()+'<section class="chat-shell panel"><aside class="chat-sidebar"><div class="chat-tools"><input type="search" id="chatSearch" placeholder="Search chats" aria-label="Search chats"><button type="button" data-new-group title="New group" aria-label="New group">＋</button></div><div id="chatList" class="chat-list"><p class="note">Loading conversations…</p></div></aside><div class="chat-main" id="chatMain"><div class="chat-no-thread"><span class="empty-art" aria-hidden="true">▤</span><h3>Select a conversation</h3><p class="sub">Start a private message or open a group.</p></div></div></section>'}
function saveChatDraft(){let el=$('#chatText');if(el&&chatThread)chatDrafts[chatThread]=el.value}
function readKey(c){return 'hub-read:'+sessionEmail+':'+c.thread}
function unreadChat(c){
 if(!c.last)return 0;
 let local=0;try{local=Number(localStorage.getItem(readKey(c))||0)}catch{}
 return Math.max(0,c.last.incoming-Math.max(local,c.last.read||0));
}
// The server keeps the read position too, so other devices and browsers agree.
const sentReads=new Map();
function shareRead(c,count){
 if(count<=Math.max(c.last?.read||0,sentReads.get(readKey(c))||0))return;
 const key=readKey(c);sentReads.set(key,count);
 fetch(chatEndpoint(),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'read',thread:c.thread,incoming:count})}).then(r=>{if(!r.ok)throw 0}).catch(()=>sentReads.delete(key));
}
// Chats read earlier on this browser, before read positions were shared.
function shareOldReads(dir){
 let left=5;
 for(const c of [...(dir?.groups||[]),...(dir?.personal||[])]){
  if(!c.last||!left)continue;
  let local=0;try{local=Number(localStorage.getItem(readKey(c))||0)}catch{}
  const count=Math.min(local,c.last.incoming);
  if(count>Math.max(c.last.read||0,sentReads.get(readKey(c))||0)){left--;shareRead(c,count)}
 }
}
// seen: messages that had arrived before the open conversation was loaded. It covers a deleted last message.
function markChatRead(seen=0){
 const c=currentChat();
 if(!c?.last||document.hidden||page!=='Chat')return false;
 const count=Math.min(c.last.incoming,chatMessages.some(m=>m.id===c.last.id)?c.last.incoming:seen);
 if(!count||!unreadChat(c)||c.last.incoming-unreadChat(c)>=count)return false;
 try{localStorage.setItem(readKey(c),String(count))}catch{}
 shareRead(c,count);return true;
}
// Opening My Works counts as seeing the new works. The New labels stay until the page is drawn again.
let markingWorks=false;
async function markWorksSeen(){
 const fresh=unseenWorks();
 if(page!=='My Works'||previewMode||document.hidden||busy||markingWorks||!fresh.length)return;
 markingWorks=true;busy=true;
 try{
  const r=await fetch('/api/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'seenAll',revision,data:{ids:fresh.map(t=>t.id)}})});
  if(r.ok){revision=(await r.json()).revision;fresh.forEach(t=>{t.unseen=false});updateCounts()}
 }catch{}finally{markingWorks=false;busy=false}
}
function chatListDraw(){
 if(page==='Chat'&&chatDirectory&&!previewMode){noticeDirectory=chatDirectory;noticeScope=noticeKey();noticeRequest++;updateCounts()}
 const target=$('#chatList'),search=$('#chatSearch');if(!target)return;
 if(search)search.oninput=chatListDraw;
 const query=(search?.value||'').trim().toLowerCase();
 const items=[...(chatDirectory?.groups||[]),...(chatDirectory?.personal||[])]
 .filter(c=>(c.name+' '+c.subtitle).toLowerCase().includes(query))
 .sort((a,b)=>(b.last?.id||0)-(a.last?.id||0));
 target.innerHTML=chatError?'<p class="note">'+esc(chatError)+'</p><button data-chat-retry>Retry</button>':items.map(c=>{
  const group=c.kind==='group',n=unreadChat(c),last=c.last;
  const time=last?new Date(last.created).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'}):'';
  return '<button class="chat-contact '+(group?'studio-chat ':'')+(c.thread===chatThread?'active':'')+'" data-chat-thread="'+esc(c.thread)+'"><span class="avatar">'+esc(group?'#':initials(c.name))+'</span><span class="contact-copy"><strong>'+esc(c.name)+'</strong><small>'+esc(last?(last.mine?'You: ':'')+last.text:c.subtitle)+'</small></span><span class="contact-meta"><time>'+esc(time)+'</time>'+(n?'<b aria-label="'+n+' unread">'+n+'</b>':'')+'</span></button>'
 }).join('')||'<p class="note">No matching chats</p>';
}
async function refreshInbox(){
 if(page!=='Chat'||previewMode||document.hidden||!chatDirectory)return;
 const scope=chatScope;
 try{
  const r=await fetch(chatEndpoint(),{cache:'no-store'}),v=await r.json();
  if(!r.ok||scope!==chatScope||page!=='Chat')return;
  const revision=currentChat()?.last?.revision||0;
  chatDirectory=v;
  if(chatThread&&currentChat()&&(currentChat().last?.revision||0)>revision){
   drawPin();
   const ids=chatMessages.map(m=>m.id),thread=chatThread;
   if(ids.length){
    const response=await fetch(chatEndpoint('&thread='+encodeURIComponent(thread)),{cache:'no-store'});
    if(response.ok){
     const data=await response.json();
     if(thread===chatThread&&page==='Chat'){
      const latest=new Map(data.messages.map(x=>[x.id,x]));
      for(const id of ids){
       const bubble=$('#bubble-'+id),i=chatMessages.findIndex(x=>x.id===id);
       if(i<0)continue;
       if(latest.has(id)){
        const updated=latest.get(id);
        if(JSON.stringify(updated)!==JSON.stringify(chatMessages[i])&&bubble){bubble.outerHTML=chatBubble(updated);initPlayers()}
        chatMessages[i]=updated;
       }else if(!data.hasOlder||id>=data.messages[0]?.id){bubble?.closest('article')?.remove();chatMessages.splice(i,1)}
      }
     }
    }
   }
  }
  if(chatThread&&!currentChat()){chatThread='';chatMessages=[];chatThreadDraw()}
  markChatRead();chatListDraw();return true;
 }catch{}
}
const emojiSets=[
 ['Smileys & People','😀grin 😃happy 😄smile 😁grin 😆laugh 🥹tears 😅sweat 😂laugh 🤣laugh 🥲tear ☺️smile 😊smile 😇angel 🙂smile 🙃upside 😉wink 😌relieved 😍love 🥰love 😘kiss 😗kiss 😚kiss 😙kiss 😋yum 😛tongue 😝tongue 😜wink 🤪crazy 🤨doubt 🧐look 🤓nerd 😎cool 🥸disguise 🤩star 🥳party 😏smirk 😒annoyed 😞sad 😔sad 😟worried 😕confused 🙁sad ☹️sad 😣sad 😖sad 😫tired 😩tired 🥺please 😢cry 😭cry 😤angry 😠angry 😡angry 🤯mind 😳blush 🥵hot 🥶cold 😱scared 😨fear 😰sweat 😓sweat 🤗hug 🤔think 🫣peek 🤭laugh 🫡salute 🤫quiet 🫠melt 😐neutral 😮wow 😲shock 🥱yawn 😴sleep 🤤drool 🤢sick 🤧sneeze 😷mask 🤠cowboy 👻ghost 💀skull 🤖robot 👋wave 👍like 👎dislike 👌ok ✌️peace 🤞luck 🙌yay 👏clap 🤝handshake 🙏thanks 💪strong 🫶love 👀eyes'],
 ['Animals & Nature','🐶dog 🐱cat 🐭mouse 🐹hamster 🐰rabbit 🦊fox 🐻bear 🐼panda 🦁lion 🐯tiger 🐵monkey 🙈hide 🐧penguin 🐝bee 🦋butterfly 🌹rose 🌸flower 🌻flower 🌿leaf 🌳tree 🌈rainbow ☀️sun 🌙moon ⭐star 🔥fire ✨sparkles 🌊water'],
 ['Food & Drink','🍎apple 🍊orange 🍋lemon 🍉melon 🍇grapes 🍓berry 🍒cherry 🍌banana 🥭mango 🍔burger 🍕pizza 🍟fries 🥪sandwich 🍗chicken 🍚rice 🍦icecream 🍩donut 🎂birthday 🍰cake ☕coffee 🍵tea 🥤drink'],
 ['Activities','⚽football 🏀basketball 🏏cricket 🏸badminton 🎾tennis 🏆trophy 🥇medal 🎯target 🎮game 🎨art 🎤mic 🎵music 🎸guitar 🎉party 🎊party'],
 ['Travel & Places','🚗car 🚕taxi 🚌bus 🚲bike 🏍️bike 🚆train ✈️plane 🚀rocket 🚢ship 🏠home 🏢office 🏖️beach 🏔️mountain 🌍earth 🗺️map'],
 ['Objects','💡idea 📱phone 💻laptop 🖥️computer 📷camera 🎥video 🎬movie 📸photo 📌pin 📎clip 📁folder 📄document ✏️pencil 📝note 📅calendar ⏰alarm 🔔bell 🔑key 🔒lock 🔍search 🎁gift'],
 ['Symbols','❤️heart 🧡heart 💛heart 💚heart 💙heart 💜heart 🖤heart 🤍heart 💔heart 💕love 💯hundred ✅check ❌cross 🛑stop ⚠️warning ❗important ❓question ➕plus ➡️right ⬅️left ⬆️up ⬇️down'],
 ['Flags','🇮🇳india 🇦🇪uae 🇸🇦saudi 🇶🇦qatar 🇴🇲oman 🇧🇭bahrain 🇰🇼kuwait 🇬🇧uk 🇺🇸usa 🇨🇦canada 🇦🇺australia 🇩🇪germany 🇫🇷france 🇯🇵japan 🏁finish 🚩red']
].map(([name,list])=>[name,list.split(' ').map(item=>[item.replace(/[a-z]+$/,''),item.match(/[a-z]+$/)[0]])]);
function openEmojiPicker(anchor){
 const input=$('#chatText'),key='chatEmoji:'+sessionEmail,pop=document.createElement('div');
 let recent=[];
 try{const saved=JSON.parse(localStorage.getItem(key));if(Array.isArray(saved))recent=saved.filter(e=>emojiSets.some(([,rows])=>rows.some(([icon])=>icon===e))).slice(0,24)}catch{}
 const groups=[['Recent',recent.map(e=>[e,'recent'])],...emojiSets];
 pop.className='emoji-picker';pop.setAttribute('popover','auto');
 pop.innerHTML='<header>'+groups.map(([name,rows],i)=>'<button type="button" data-category="'+i+'" title="'+name+'" aria-label="'+name+'">'+(i?rows[0][0]:'◷')+'</button>').join('')+'</header><input type="search" placeholder="Search emoji" aria-label="Search emoji"><div class="emoji-list"></div>';
 app.append(pop);
 const search=pop.querySelector('input'),list=pop.querySelector('.emoji-list');
 function draw(){
  const q=search.value.trim().toLowerCase();
  list.innerHTML=groups.map(([title,rows],i)=>{
   const matches=rows.filter(([icon,name])=>(title+' '+name+' '+icon).toLowerCase().includes(q));
   if(!matches.length&&(q||i))return '';
   return '<section><h4>'+title+'</h4>'+ (matches.map(([icon,name])=>'<button type="button" data-insert="'+icon+'" title="'+name+'">'+icon+'</button>').join('')||'<small>No recent emoji</small>')+'</section>';
  }).join('')||'No matching emoji';
  list.scrollTop=0;
 }
 search.oninput=draw;draw();
 pop.onclick=event=>{
  const d=event.target.closest('button')?.dataset;if(!d)return;
  if(d.category){search.value='';draw();list.scrollTop=list.children[Number(d.category)].offsetTop;return}
  if(!d.insert)return;
  if(input.value.length-input.selectionEnd+input.selectionStart+d.insert.length>4000)return notify('Message too long');
  input.setRangeText(d.insert,input.selectionStart,input.selectionEnd,'end');
  input.dispatchEvent(new Event('input',{bubbles:true}));
  try{localStorage.setItem(key,JSON.stringify([d.insert,...recent.filter(e=>e!==d.insert)].slice(0,24)))}catch{}
  pop.hidePopover();input.focus();
 };
 pop.ontoggle=()=>{if(!pop.matches(':popover-open'))pop.remove()};
 pop.showPopover();
 const rect=anchor.getBoundingClientRect();
 pop.style.left=Math.max(6,Math.min(rect.left-40,innerWidth-pop.offsetWidth-6))+'px';
 pop.style.top=Math.max(6,rect.top-pop.offsetHeight-10)+'px';
}
const waveCache=new Map();
function voicePlayer(m,href){
 return '<div class="voice-player" data-size="'+m.attachment.size+'"><audio preload="none" src="'+href+'&amp;preview=1"></audio><span class="voice-avatar">'+esc(initials(m.sender||'You'))+'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4"/></svg></span><button aria-label="Play voice message" type="button">▶</button><div class="wave-track"><canvas width="360" height="50"></canvas><input aria-label="Seek voice message" type="range" min="0" max="1000" value="0"></div><small>–:––</small><time>'+esc(new Date(m.created).toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'}))+'</time><a hidden download href="'+href+'"></a></div>';
}
function setupPlayer(box){
 const audio=box.querySelector('audio'),play=box.querySelector('button'),range=box.querySelector('input'),clock=box.querySelector('small'),canvas=box.querySelector('canvas'),ctx=canvas.getContext('2d');
 let info=waveCache.get(audio.src);
 const duration=()=>info?.duration||(Number.isFinite(audio.duration)?audio.duration:0);
 let frame=0,lastTime='',bars;
 range.max='10000';
 function update(){
  const len=duration(),pos=len?Math.min(1,Math.max(0,audio.currentTime/len)):0;
  range.value=Math.round(pos*10000);
  const label=len?voiceTime(1000*(audio.paused&&!audio.currentTime?Math.ceil(len):audio.currentTime)):'–:––';
  if(label!==lastTime){clock.textContent=label;lastTime=label}
  if(!bars){
   bars=new Path2D();
   for(let i=0;i<45;i++){const h=info?.bars[i]||5;bars.rect(i*8,25-h/2,5,h)}
  }
  ctx.clearRect(0,0,360,50);
  ctx.fillStyle='#71a69d';ctx.fill(bars);
  ctx.save();ctx.beginPath();ctx.rect(0,0,360*pos,50);ctx.clip();
  ctx.fillStyle='#58bcea';ctx.fill(bars);ctx.restore();
 }
 function animate(){
  if(!box.isConnected){audio.pause();return}
  update();
  if(!audio.paused&&!audio.ended)frame=requestAnimationFrame(animate);
 }
 update();
 audio.onseeked=audio.ondurationchange=update;
 audio.onplay=()=>{play.textContent='Ⅱ';play.setAttribute('aria-label','Pause voice message');cancelAnimationFrame(frame);animate()};
 audio.onpause=()=>{cancelAnimationFrame(frame);update();play.textContent='▶';play.setAttribute('aria-label','Play voice message')};
 audio.onended=()=>{cancelAnimationFrame(frame);audio.currentTime=0;update()};
 play.onclick=async()=>{
  if(!audio.paused)return audio.pause();
  document.querySelectorAll('#chatMessages audio,#chatMessages video').forEach(a=>{if(a!==audio)a.pause()});
  try{await audio.play()}catch{notify('Could not play voice message. Use Download in the message menu.')}
 };
 range.oninput=()=>{if(duration()){audio.currentTime=duration()*Number(range.value)/10000;update()}};
 if(info)return;
 const observer=new IntersectionObserver(async entries=>{
  if(!entries.some(e=>e.isIntersecting))return;
  observer.disconnect();
  if(Number(box.dataset.size)>6*1024*1024){audio.preload='metadata';return}
  try{
   const r=await fetch(audio.src);if(!r.ok)throw Error();
   const decoded=await new OfflineAudioContext(1,1,16000).decodeAudioData(await r.arrayBuffer());
   const samples=decoded.getChannelData(0),peaks=Array(45).fill(0);
   for(let i=0;i<samples.length;i+=4){const j=Math.floor(i*45/samples.length);peaks[j]=Math.max(peaks[j],Math.abs(samples[i]))}
   const max=Math.max(.001,...peaks);
   info={duration:decoded.duration,bars:peaks.map(n=>5+40*n/max)};
   if(waveCache.size>=100)waveCache.delete(waveCache.keys().next().value);
   waveCache.set(audio.src,info);bars=null;update();
  }catch{audio.preload='metadata'}
 });
 observer.observe(box);
}
function initPlayers(){
 document.querySelectorAll('.voice-player:not([data-ready])').forEach(box=>{box.dataset.ready='1';setupPlayer(box)});
}

function chatAttachment(m){let f=m.attachment;if(!f)return '';let href='/api/chat/file?id='+encodeURIComponent(m.id)+'&amp;thread='+encodeURIComponent(chatThread)+'&amp;department='+encodeURIComponent(activeDepartment),type=String(f.type||'').split(';')[0].toLowerCase(),image=['image/png','image/jpeg','image/webp','image/gif','image/avif'].includes(type),audio=chatAudioTypes.includes(type);if(audio)return voicePlayer(m,href);return '<div class="chat-attachment">'+(image?'<img loading="lazy" src="'+href+'&amp;preview=1" alt="'+esc(f.name)+'">':['video/mp4','video/webm','video/quicktime'].includes(type)?'<video controls playsinline preload="none" src="'+href+'&amp;preview=1"></video>':'')+'<a href="'+href+'" download class="chat-file"><span aria-hidden="true">▤</span><span><strong>'+esc(f.name)+'</strong><small>'+esc(fileSizeLabel(f.size))+' · Download</small></span><span aria-hidden="true">↓</span></a></div>'}
function chatTime(d){let date=new Date(d);return Number.isNaN(date.getTime())?'':date.toLocaleString('en-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})}
function chatBubble(m){
 const quote=m.reply?'<div class="chat-quote"><b>'+esc(m.reply.sender)+'</b><br>'+esc(m.reply.text)+'</div>':'';
 const reactions=Object.entries(m.reactions||{}).map(([emoji,n])=>'<button data-chat-emoji="'+esc(emoji)+'" data-msg="'+m.id+'" aria-pressed="'+(emoji===m.reaction)+'">'+esc(emoji)+(n>1?' '+n:'')+'</button>').join('');
 return '<div class="chat-bubble" id="bubble-'+m.id+'"><button class="quick-react" data-popup="react" data-msg="'+m.id+'" aria-label="React to message"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M7 14q5 7 10 0M8 9h2m4 0h2"/></svg></button><button class="msg-arrow" data-popup="menu" data-msg="'+m.id+'" aria-label="Message options"><svg width="17" height="17" viewBox="0 0 16 16"><path d="M3 6l5 5 5-5" stroke="currentColor" stroke-width="2" fill="none"/></svg></button>'+quote+(m.text?'<p>'+messageLinks(m.text)+'</p>':'')+chatAttachment(m)+(m.starred?'<span title="Starred">★</span>':'')+(reactions?'<div class="msg-reactions">'+reactions+'</div>':'')+'</div>';
}
function showMessageMenu(anchor,m,mode){
 const thread=chatThread,rect=anchor.getBoundingClientRect(),pop=document.createElement('div');
 const pin=currentChat()?.last?.pin?.id===m.id;
 pop.className='msg-pop '+mode;pop.setAttribute('popover','auto');
 const actions=[['reply','↩','Reply'],['copy','▢','Copy'],['react','☺','React'],['forward','↪','Forward'],['pin','⚑',pin?'Unpin':'Pin'],['star','☆',m.starred?'Unstar':'Star']];
 if($('#bubble-'+m.id+' .voice-player'))actions.push(['download','↓','Download']);if(m.mine)actions.push(['delete','⌫','Delete']);
 pop.innerHTML=mode==='menu'?actions.map(([key,icon,label])=>'<button data-act="'+key+'"><span aria-hidden="true">'+icon+'</span>'+label+'</button>').join(''):
 (mode==='more'?['🔥','👏','😍','🎉','💯','👌','😅','🤔','🙌','✅','👀','💪']:['👍','❤️','😂','😮','😢','🙏']).map(e=>'<button data-emoji="'+e+'" aria-pressed="'+(m.reaction===e)+'">'+e+'</button>').join('')+(mode==='more'?'':'<button data-act="more" aria-label="More reactions">+</button>');
 app.append(pop);
 pop.ontoggle=()=>{if(!pop.matches(':popover-open'))pop.remove()};
 pop.showPopover();
 pop.style.left=Math.max(8,Math.min(innerWidth-pop.offsetWidth-8,rect.left-pop.offsetWidth/2))+'px';
 pop.style.top=Math.max(8,Math.min(innerHeight-pop.offsetHeight-8,rect.top>pop.offsetHeight+10?rect.top-pop.offsetHeight-6:rect.bottom+6))+'px';
 pop.onclick=async event=>{
  const b=event.target.closest('button');if(!b)return;
  pop.hidePopover();if(chatThread!==thread||page!=='Chat')return;
  const a=b.dataset.act;
  if(a==='more'||a==='react')return showMessageMenu(anchor,m,a);
  if(a==='download')return $('#bubble-'+m.id+' .voice-player a')?.click();if(a==='forward')return forwardDialog(m.id);
  if(a==='delete')return deleteSentMessage(m.id);
  if(a==='copy'){
   try{await navigator.clipboard.writeText(m.text||m.attachment?.name||'');notify(m.text?'Message copied':'File name copied')}catch{notify('Clipboard access unavailable')}
   return;
  }
  if(a==='reply'){
   const form=$('#chatForm');form.querySelector('.reply-draft')?.remove();
   form.insertAdjacentHTML('afterbegin','<div class="reply-draft"><input type="hidden" name="replyId" value="'+m.id+'"><span><b>Reply to '+esc(m.mine?'yourself':m.sender)+'</b><br>'+esc((m.text||m.attachment?.name||'').slice(0,120))+'</span><button type="button" aria-label="Cancel reply">×</button></div>');
   form.querySelector('.reply-draft button').onclick=e=>e.currentTarget.parentElement.remove();$('#chatText').focus();return;
  }
  await changeMessage(m,a||'react',a==='pin'?!pin:a==='star'?!m.starred:b.dataset.emoji);
 };
}
async function changeMessage(m,action,value){
 const thread=chatThread;
 if(action==='react'&&m.reaction===value)value='';
 try{
  const r=await fetch(chatEndpoint(),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({thread,id:m.id,action,value})}),v=await r.json();
  if(!r.ok)throw Error(v.error||'Update failed');
  if(thread!==chatThread||page!=='Chat')return;
  const i=chatMessages.findIndex(x=>x.id===m.id);
  if(i>=0){chatMessages[i]=v.message;const bubble=$('#bubble-'+m.id);if(bubble){bubble.outerHTML=chatBubble(v.message);initPlayers()}}
  if(action==='pin')await refreshInbox();
 }catch(e){notify(e.message)}
}
function drawPin(){
 const target=$('#chatMain'),pin=currentChat()?.last?.pin;
 target?.querySelector('.pin-strip')?.remove();
 if(pin&&target)target.querySelector('.chat-thread-header')?.insertAdjacentHTML('afterend','<button class="pin-strip" data-pin-jump="'+pin.id+'">⚑ Pinned · '+esc(pin.text)+'</button>');
}
function chatMessagesDraw(scroll='bottom'){let list=$('#chatMessages');if(!list)return;let oldHeight=list.scrollHeight,oldTop=list.scrollTop,nearBottom=oldHeight-oldTop-list.clientHeight<100;list.innerHTML=(chatHasOlder?'<div class="chat-older"><button data-chat-older>Load older messages</button></div>':'')+(chatMessages.length?chatMessages.map(m=>'<article class="chat-message '+(m.mine?'mine':'')+'"><div class="chat-meta"><strong>'+esc(m.mine?'You':m.sender)+'</strong><time>'+esc(chatTime(m.created))+'</time></div>'+chatBubble(m)+'</article>').join(''):'<div class="chat-no-thread"><h3>No messages yet</h3><p class="sub">Send the first message or share a file.</p></div>');initPlayers();if(scroll==='older')list.scrollTop=list.scrollHeight-oldHeight+oldTop;else if(scroll==='bottom'||nearBottom)list.scrollTop=list.scrollHeight}
function chatThreadDraw(){let target=$('#chatMain'),c=currentChat();if(!target)return;target.closest('.chat-shell')?.classList.toggle('thread-open',!!c);if(!c){target.innerHTML='<div class="chat-no-thread"><span class="empty-art" aria-hidden="true">'+icons.Chat+'</span><h3>Select a conversation</h3><p class="sub">Start a private message or open a group.</p></div>';return}target.innerHTML='<header class="chat-thread-header"><button data-chat-back aria-label="Back to chats">‹</button><span class="avatar">'+esc(c.kind==='group'?'#':initials(c.name))+'</span><div><h2>'+esc(c.name)+'</h2><p class="sub">'+esc(c.subtitle)+(c.kind==='personal'?' · Private conversation':'')+'</p></div>'+'<button data-chat-refresh aria-label="Refresh messages" title="Refresh messages">↻</button></header><div id="chatMessages" class="chat-messages" role="log" aria-live="polite" aria-label="Conversation messages"></div><form id="chatForm" class="chat-composer"><button type="button" class="emoji-open" data-emoji-open aria-label="Choose emoji" title="Emoji"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M7 14q5 7 10 0M8 9h2m4 0h2"/></svg></button><label class="field chat-text-label"><span class="sr-only">Message</span><textarea id="chatText" name="text" rows="1" maxlength="4000" placeholder="Type a message…">'+esc(chatDrafts[chatThread]||'')+'</textarea></label><div id="chatVoicePanel" class="chat-voice-panel" hidden></div><div class="chat-compose-actions"><button type="button" data-chat-voice class="chat-mic" aria-label="Record voice message" title="Record voice message"><svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4"/></svg></button><div class="chat-attach-label"><button type="button" data-pick-file="" aria-label="Upload file" title="Upload file · Up to 20 MB">+</button><input name="attachment" hidden type="file" aria-label="Attach file"></div></div><button class="primary chat-send" type="submit">Send</button><div class="selected-chat-file" hidden><span></span><button type="button" data-clear-file>Remove</button></div><p class="note chat-hint">Up to 20 MB per file. Share a link for larger files.</p></form>';const input=target.querySelector('[name=attachment]'),chosen=target.querySelector('.selected-chat-file');
 input.onchange=()=>{
  let file=input.files[0];
  if(file&&(!file.size||file.size>20*1024*1024)){notify('Choose a non-empty file up to 20 MB.');input.value='';file=null}
  chosen.hidden=!file;chosen.querySelector('span').textContent=file?file.name+' · '+fileSizeLabel(file.size):'';
 };
 drawPin();chatMessagesDraw()}
function voiceTime(ms){let sec=Math.floor(ms/1000);return String(Math.floor(sec/60)).padStart(2,'0')+':'+String(sec%60).padStart(2,'0')}
function recordingBar(v){
 const paused=v.state==='paused',busy=v.state==='stopping';
 const icon=path=>'<svg width="21" height="21" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-linecap="round" stroke-width="2" aria-hidden="true"><path d="'+path+'"/></svg>';
 const button=(key,label,path)=>'<button type="button" data-voice-'+key+' aria-label="'+label+'" title="'+label+'" '+(busy?'disabled':'')+'>'+icon(path)+'</button>';
 return '<div class="record-strip">'+button('cancel','Discard recording','M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7')+'<i aria-hidden="true"></i><strong id="voiceClock" aria-label="Recording time">'+voiceTime((v.pausedAt||Date.now())-v.started)+'</strong><canvas width="420" height="60" aria-hidden="true" id="voiceWave"></canvas>'+button('pause',paused?'Resume recording':'Pause recording',paused?'M7 4l12 8-12 8Z':'M8 5v14M16 5v14')+button('send','Send voice message','M3 4l18 8-18 8 3-8Z M6 12h14')+'</div>';
}
function toggleRecording(){
 const v=chatVoice;if(!v)return;
 if(v.state==='recording'){v.recorder.pause();v.pausedAt=Date.now();v.state='paused'}
 else if(v.state==='paused'){v.recorder.resume();v.started+=Date.now()-v.pausedAt;v.pausedAt=null;v.state='recording'}
 drawChatVoice();
}
function voiceMeter(v){
 v.levels=Array(44).fill(0);
 try{
  v.context=new AudioContext();v.analyser=v.context.createAnalyser();v.analyser.fftSize=512;
  v.context.createMediaStreamSource(v.stream).connect(v.analyser);
  v.samples=new Uint8Array(512);
 }catch{v.analyser=null}
 v.waveTimer=setInterval(()=>{
  if(chatVoice!==v)return;
  const canvas=$('#voiceWave');if(!canvas)return;
  if(v.state==='recording'&&v.analyser){
   v.analyser.getByteTimeDomainData(v.samples);
   let peak=0;for(const n of v.samples)peak=Math.max(peak,Math.abs(n-128));
   v.levels.shift();v.levels.push(Math.min(25,peak*.65));
  }
  const ctx=canvas.getContext('2d');ctx.clearRect(0,0,420,60);ctx.lineCap='round';ctx.strokeStyle=getComputedStyle(canvas).color;ctx.lineWidth=5;
  v.levels.forEach((n,i)=>{ctx.beginPath();ctx.moveTo(6+i*9.45,29-n);ctx.lineTo(6+i*9.45,31+n);ctx.stroke()});
 },80);
}
function voiceTracksOff(v){clearInterval(v.waveTimer);v.context?.close().catch(()=>{});v.context=null;v.stream?.getTracks().forEach(t=>t.stop());clearInterval(v.timer);v.timer=null}
function cancelChatVoice(announce=false){let v=chatVoice;if(!v)return;chatVoice=null;v.cancelled=true;if(v.recorder&&v.recorder.state!=='inactive')try{v.recorder.stop()}catch{}voiceTracksOff(v);if(v.url)URL.revokeObjectURL(v.url);drawChatVoice();if(announce)notify('Unsent voice recording discarded.')}
function drawChatVoice(){let panel=$('#chatVoicePanel'),mic=$('[data-chat-voice]'),form=$('#chatForm');if(!panel||!mic||!form)return;let v=chatVoice,sending=chatSending,attach=form.querySelector('[name=attachment]'),send=form.querySelector('[type=submit]');mic.disabled=!!v||sending;attach.disabled=!!v||sending;send.disabled=sending||!!v&&v.state!=='ready';panel.hidden=!v;
if(!v){panel.innerHTML='';return}if(v.state==='requesting')panel.innerHTML='<span>Waiting for microphone permission…</span><button type="button" data-voice-cancel>Cancel</button>';else if(['recording','paused','stopping'].includes(v.state))panel.innerHTML=recordingBar(v);else panel.innerHTML='<div class="voice-preview"><span class="voice-label">Voice recording · '+voiceTime(v.duration)+'</span><audio controls src="'+esc(v.url)+'" aria-label="Preview recording"></audio></div><button type="button" data-voice-cancel '+(sending?'disabled':'')+'>Discard</button>'}
function stopChatVoice(){let v=chatVoice;if(!v||!['recording','paused'].includes(v.state))return;v.state='stopping';v.duration=(v.pausedAt||Date.now())-v.started;drawChatVoice();try{v.recorder.stop();voiceTracksOff(v)}catch{cancelChatVoice();notify('Recording could not be finished. Try again.')}}
async function startChatVoice(){if(chatVoice||chatSending||!currentChat()||previewMode)return;if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){notify('Recording is unavailable here. Open the website directly in a supported browser, or attach an audio file.');return}if($('#chatForm')?.querySelector('[name=attachment]')?.files?.length){notify('Remove the selected attachment before recording.');return}let v={state:'requesting',thread:chatThread,department:activeDepartment,chunks:[],size:0};chatVoice=v;drawChatVoice();try{let stream=await navigator.mediaDevices.getUserMedia({audio:true});v.stream=stream;if(chatVoice!==v||page!=='Chat'||chatThread!==v.thread||activeDepartment!==v.department){voiceTracksOff(v);return}let mime=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus','audio/webm'].find(t=>MediaRecorder.isTypeSupported?.(t));let r=v.recorder=mime?new MediaRecorder(stream,{mimeType:mime}):new MediaRecorder(stream);r.ondataavailable=e=>{if(!e.data?.size||v.cancelled)return;v.size+=e.data.size;v.chunks.push(e.data);if(v.size>=19*1024*1024&&v.state==='recording')stopChatVoice()};r.onerror=()=>{if(chatVoice===v){cancelChatVoice();notify('Recording failed. Please try again.')}};r.onstop=()=>{voiceTracksOff(v);if(chatVoice!==v||v.cancelled)return;let type=String(r.mimeType||v.chunks[0]?.type||'').split(';')[0].toLowerCase();if(!chatAudioTypes.includes(type)||!v.size||v.size>20*1024*1024){cancelChatVoice();notify('Recording could not be saved. Try a shorter recording or attach an audio file.');return}let ext=({'audio/webm':'webm','audio/mp4':'m4a','audio/ogg':'ogg','audio/wav':'wav','audio/x-wav':'wav','audio/mpeg':'mp3','audio/aac':'aac','audio/x-m4a':'m4a'})[type];v.file=new File(v.chunks,'voice-message-'+Date.now()+'.'+ext,{type});v.url=URL.createObjectURL(v.file);v.chunks=[];v.duration=v.duration||Date.now()-v.started;v.state='ready';drawChatVoice();if(v.sendNow&&v.thread===chatThread&&v.department===activeDepartment)$('#chatForm')?.requestSubmit()};r.start(250);v.started=Date.now();v.state='recording';drawChatVoice();voiceMeter(v);v.timer=setInterval(()=>{if(chatVoice!==v||v.state==='paused')return;let elapsed=Date.now()-v.started,clock=$('#voiceClock');if(clock)clock.textContent=voiceTime(elapsed);if(elapsed>=300000)stopChatVoice()},250)}catch(e){if(chatVoice===v){cancelChatVoice();notify('Microphone unavailable. Allow microphone access in your browser, or attach an audio file.')}else voiceTracksOff(v)}}
async function loadChatDirectory(){if(previewMode||page!=='Chat')return;let scope=accountRole+':'+activeDepartment;if(chatScope!==scope){chatScope=scope;chatDirectory=null;chatThread='';chatMessages=[];chatHasOlder=false;chatError='';chatTab='personal';chatReadVersion++}try{let r=await fetch(chatEndpoint(),{cache:'no-store'}),v=await r.json();if(page!=='Chat'||scope!==chatScope)return;if(!r.ok)throw Error(v.error||'Chat unavailable.');chatDirectory=v;chatError='';if(chatWorkIntent){let intent=chatWorkIntent;chatWorkIntent=null;let contact=v.personal.find(c=>c.thread===intent.thread);if(contact){chatDrafts[contact.thread]=workChatDraft(intent.mention,chatDrafts[contact.thread]);await selectChatThread(contact.thread);let input=$('#chatText');if(page==='Chat'&&chatThread===contact.thread&&input){input.focus();input.setSelectionRange(input.value.length,input.value.length)}return}notify('The assigner is no longer available in personal chat.');chatThread='';chatListDraw();chatThreadDraw();return}if(!v.personal.length&&chatTab==='personal')chatTab='group';if(!currentChat())chatThread='';chatListDraw();chatThreadDraw();if(chatThread)await loadChatMessages(false,true)}catch(e){if(page==='Chat'&&scope===chatScope){chatError=e.message||'Chat unavailable.';chatListDraw()}}}
async function selectChatThread(thread){saveChatDraft();cancelChatVoice(true);chatThread=thread;chatReadVersion++;chatMessages=[];chatHasOlder=false;let c=currentChat();if(c)chatTab=c.kind;chatListDraw();chatThreadDraw();if(c)await loadChatMessages(false,true)}
async function loadChatMessages(older=false,force=false){if(page!=='Chat'||previewMode||!chatThread||!currentChat()||chatLoading&&!force||document.hidden||!force&&[...document.querySelectorAll('#chatMessages audio,#chatMessages video')].some(a=>!a.paused&&!a.ended))return;let thread=chatThread,version=chatReadVersion,dept=activeDepartment,arrived=currentChat().last?.incoming||0;chatLoading=true;try{let before=older&&chatMessages.length?'&before='+encodeURIComponent(chatMessages[0].id):!force&&chatMessages.length?'&after='+encodeURIComponent(chatMessages.at(-1).id):'',r=await fetch(chatEndpoint('&thread='+encodeURIComponent(thread)+before),{cache:'no-store'}),v=await r.json();if(page!=='Chat'||thread!==chatThread||version!==chatReadVersion||dept!==activeDepartment)return;if(!r.ok){if(r.status===403){chatThread='';await loadChatDirectory();return}throw Error(v.error||'Could not load messages')}let merged=new Map(chatMessages.map(m=>[m.id,m]));for(let m of v.messages)merged.set(m.id,m);let next=[...merged.values()].sort((a,b)=>a.id-b.id),changed=next.length!==chatMessages.length||(older||chatMessages.length===0)&&chatHasOlder!==v.hasOlder;if(older||chatMessages.length===0)chatHasOlder=v.hasOlder;chatMessages=next;let marked=markChatRead(older||!force&&v.messages.length>=60?0:arrived);if(changed||force||marked)chatListDraw();if(changed||force)chatMessagesDraw(older?'older':force?'bottom':'auto');return true}catch(e){if(force)notify(e.message||'Could not load messages')}finally{chatLoading=false}}
async function sendChat(form,f){if(previewMode||chatSending||!currentChat()||chatVoice&&chatVoice.state!=='ready')return;let voice=chatVoice,text=String(f.get('text')||'').trim(),file=voice?.file||f.get('attachment');if(!text&&!file?.size){notify('Type a message or attach a file.');return}if(file?.size>20*1024*1024){notify('File exceeds 20 MB. Share a link instead.');return}let thread=chatThread,dept=activeDepartment,button=form.querySelector('[type=submit]');button.disabled=true;button.textContent=file?.size?'Uploading…':'Sending…';chatSending=true;drawChatVoice();try{let body,headers;if(file?.size){body=new FormData();body.append('thread',thread);body.append('text',text);body.append('file',file);if(f.get('replyId'))body.append('replyId',f.get('replyId'))}else{body=JSON.stringify({thread,text,replyId:f.get('replyId')});headers={'Content-Type':'application/json'}}let r=await portableFetch(chatEndpoint(),{method:'POST',headers,body}),v=await r.json();if(!r.ok)throw Error(v.error||'Could not send message.');delete chatDrafts[thread];if(voice&&chatVoice===voice)cancelChatVoice();if(page==='Chat'&&chatThread===thread&&activeDepartment===dept){form.reset();form.querySelector('.reply-draft')?.remove();form.querySelector('.selected-chat-file').hidden=true;let map=new Map(chatMessages.map(m=>[m.id,m]));map.set(v.message.id,v.message);chatMessages=[...map.values()].sort((a,b)=>a.id-b.id);chatMessagesDraw('bottom');await refreshInbox();await loadChatMessages(false,true)}else notify('Message sent')}catch(e){notify(e.message||'Message could not be sent.')}finally{chatSending=false;button.disabled=false;button.textContent='Send';drawChatVoice()}}

let resourceQuery='';
const resources=()=>allDb.resources||[];
function resourceResults(){
 let q=resourceQuery.toLowerCase().trim(),items=resources().filter(r=>[r.title,r.description].join(' ').toLowerCase().includes(q));
 return items.length?'<div class="resource-grid">'+items.map(r=>'<article class="panel resource-card"><div class="resource-top"><span class="resource-icon" aria-hidden="true">'+(r.title.toLowerCase().includes('logo')?icons.Brand:r.title.toLowerCase().includes('photo')?icons['Work Gallery']:icons.Elements)+'</span><div><h3>'+esc(r.title)+'</h3><p class="sub">'+esc(r.description||'Shared Drive resource')+'</p></div></div><div class="resource-actions"><a class="button-link resource-open" href="'+esc(safeLink(r.url))+'" target="_blank" rel="noopener noreferrer">Open in Google Drive</a><button data-resource-copy="'+r.id+'">Copy link</button></div>'+(isAdmin()&&!previewMode?'<div class="resource-admin"><button data-resource-edit="'+r.id+'">Edit</button><button class="danger" data-resource-delete="'+r.id+'">Remove</button></div>':'')+'</article>').join('')+'</div>':'<div class="panel empty">'+(resources().length?'No matching elements.':'No element links yet.')+'</div>';
}
function renderResources(){return '<header class="pagehead"><div><h1>Elements</h1><p>Quick access to shared logos, photos and brand assets for both workspaces.</p></div>'+(isAdmin()&&!previewMode?'<button class="primary" data-resource-add>＋ Add element</button>':'')+'</header><div class="filters"><input type="search" id="resourceSearch" aria-label="Search elements" placeholder="Search element names" value="'+esc(resourceQuery)+'"></div><div id="resourceResults">'+resourceResults()+'</div><p class="note">Opens directly in Google Drive. Folder permissions are managed by the Drive owner.</p>'}
function editResource(id){if(!isAdmin()||previewMode)return;let r=resources().find(a=>a.id===Number(id));showModal(modalHead(r?'Edit element':'Add element')+'<form id="resourceForm" data-id="'+(r?.id||'')+'"><div class="form-grid"><label class="field full">Element name<input required name="title" maxlength="100" placeholder="e.g. Brand guidelines" value="'+esc(r?.title||'')+'"></label><label class="field full">Google Drive link<input type="url" required name="url" placeholder="https://drive.google.com/drive/folders/…" value="'+esc(r?.url||'')+'"></label><label class="field full">Description (optional)<textarea name="description" maxlength="300" rows="3" placeholder="What is inside this folder?">'+esc(r?.description||'')+'</textarea></label></div><div class="actions"><button type="button" data-close>Cancel</button><button class="primary" type="submit">Save element</button></div></form>')}
async function copyResource(id){let r=resources().find(a=>a.id===Number(id));if(!r)return;try{await navigator.clipboard.writeText(r.url);notify('Drive link copied')}catch{showModal(modalHead('Copy Drive link')+'<label class="field">Element link<input readonly value="'+esc(r.url)+'"></label><div class="actions"><button data-close>Close</button></div>')}}
let askOpen=false,askMessages=[],askBusy=false,askIdentity='',askGeneration=0;
const askExamples=()=>isEmployee()?['Elements','My pending works','My completed works','My extra works','Today report','Monthly report','Submitted works']:['Elements','Pending works','Completed works','Special day works','Priority works','Monthly report','Member photos'];
function syncAskWidget(allowed=true){
 let root=$('#askWidget');if(!allowed||!ready||(previewMode&&(!previewId||role.startsWith('lead:')))){if(root)root.remove();askOpen=false;askMessages=[];askBusy=false;askIdentity='';askGeneration++;return}
 let key=sessionEmail+':'+accountRole+(previewMode?':preview:'+previewId:'');if(askIdentity!==key){askIdentity=key;askMessages=[];askOpen=false;askBusy=false;askGeneration++;if(root)root.remove();root=null}
 if(!root){root=document.createElement('div');root.id='askWidget';document.body.appendChild(root);drawAskWidget()}
}
function drawAskWidget(){
 let root=$('#askWidget');if(!root)return;
 if(!askOpen){root.innerHTML='<button type="button" class="ask-launch" data-ask-open aria-label="Open Ask Media Hub"><span class="ask-spark" aria-hidden="true">'+icons.Spark+'</span> Ask Media Hub</button>';return}
 root.innerHTML='<section class="ask-panel" role="region" aria-label="Ask Media Hub search assistant"><header class="ask-head"><span class="ask-spark" aria-hidden="true">'+icons.Spark+'</span><div><h2>Ask Media Hub</h2><p>Search your accessible workspace</p></div><button type="button" data-ask-reset title="Clear conversation" aria-label="Clear conversation">↻</button><button type="button" data-ask-close title="Close" aria-label="Close assistant">×</button></header><div id="askHistory" class="ask-history" role="log" aria-live="polite"></div><div class="ask-suggestions">'+askExamples().map(q=>'<button type="button" data-ask-query="'+esc(q)+'">'+esc(q)+'</button>').join('')+'</div><div id="directoryMatches" hidden></div><form id="askForm" class="ask-form"><input id="askInput" name="question" required maxlength="300" aria-label="Search question" placeholder="'+(isEmployee()?'e.g. My pending works':'e.g. Muhsin, Brand Studio or pending works')+'"><button class="primary" type="submit" aria-label="Send search question">Send</button></form><p class="ask-footnote">Portal records only · Drive access may be required</p></section>';drawAskHistory();
}
function askResultItem(item){
 let photo=safeLink(item.photoLink),link=safeLink(item.link);
 return '<article class="ask-result"><strong>'+esc(item.title)+'</strong><small>'+esc(item.detail)+'</small><div class="ask-result-actions">'+(item.kind==='employee'?(photo?'<a href="'+esc(photo)+'" target="_blank" rel="noopener noreferrer">Open photo on Drive</a>':'<span class="note">Photo link not added</span>'):'')+(item.kind==='work'&&item.fileId?'<a href="/api/file?id='+encodeURIComponent(item.fileId)+'&amp;kind=submission" download>Download work</a>':'')+((item.kind==='work'||item.kind==='resource')&&link?'<a href="'+esc(link)+'" target="_blank" rel="noopener noreferrer">'+(item.kind==='resource'?'Open in Google Drive':'Open work link')+'</a>':'')+'</div></article>'
}
function drawAskHistory(){
 let el=$('#askHistory');if(!el)return;el.innerHTML=askMessages.length?askMessages.map(m=>m.kind==='user'?'<div class="ask-user">'+esc(m.text)+'</div>':'<div class="ask-answer"><p>'+esc(m.text)+'</p>'+(m.items||[]).map(askResultItem).join('')+'</div>').join(''):'<div class="ask-welcome"><h3>What are you looking for?</h3><p>'+(isEmployee()?'Search your assigned works, submissions, reports or shared Elements.':'Search for a member by name to find their photo link and work totals, or search a work title, team, or report.')+'</p><div class="ask-starters">'+(isEmployee()?['My pending works','My completed works','Elements','Today report']:['Total members','Pending works','Member photos','Today’s report']).map(q=>'<button type="button" data-ask-query="'+esc(q==='Today’s report'?'Today report':q)+'">'+esc(q)+'</button>').join('')+'</div></div>';
 if(askBusy)el.innerHTML+='<div class="ask-answer"><p>Searching workspace…</p></div>';let form=$('#askForm');if(form)form.querySelector('[type=submit]').disabled=askBusy;el.scrollTop=el.scrollHeight;
}
function directoryMatches(value){
 if(isEmployee()||previewMode||!ready)return [];
 const norm=s=>String(s||'').trim().toLowerCase().replace(/\s+/g,' ');
 const q=norm(value);
 if(!q)return [];
 const choices=[
  ...allDb.people.map(p=>({id:p.id,type:'person',name:p.name,detail:'Member · '+personTeams(p).map(id=>allDb.teams.find(t=>t.id===id)?.name).filter(Boolean).join(' / ')})),
  ...allDb.teams.map(t=>({id:t.id,type:'team',name:t.name,detail:'Team · '+deptName(deptOf(t)),department:deptOf(t)}))
 ];
 const exact=choices.filter(c=>norm(c.name)===q);
 return exact.length?exact:choices.filter(c=>norm(c.name).split(' ').some((_,i,a)=>a.slice(i).join(' ').startsWith(q)));
}
function drawDirectory(matches){
 const box=$('#directoryMatches');if(!box)return;
 box.hidden=!matches.length;
 box.innerHTML=matches.map(c=>'<button type="button" data-directory="'+c.type+':'+c.id+'"><strong>'+esc(c.name)+'</strong><small>'+esc(c.detail)+'</small></button>').join('');
}
function openDirectory(match){
 if(!match||isEmployee()||previewMode)return;
 askOpen=false;drawAskWidget();
 const teamMatch=match.type==='team';
 const dept=teamMatch?match.department:'all';
 if(activeDepartment!==dept)switchDepartment(dept);
 page=teamMatch?'Teams':'Members';teamId=teamMatch?match.id:null;personId=teamMatch?null:match.id;
 render();window.scrollTo(0,0);
}
async function sendAsk(question){
 question=String(question||'').trim();if(!question||askBusy||!ready||(previewMode&&!previewId))return;
 const matches=directoryMatches(question);
 if(matches.length===1)return openDirectory(matches[0]);
 drawDirectory(matches);if(matches.length)return;
 let gen=askGeneration;askMessages.push({kind:'user',text:question});askBusy=true;let input=$('#askInput');if(input)input.value='';drawAskHistory();
 try{let r=await fetch('/api/ask?q='+encodeURIComponent(question)+(previewMode?'&previewEmployee='+encodeURIComponent(previewId):''),{cache:'no-store'}),data=await r.json();if(gen!==askGeneration)return;if(!r.ok)throw Error(data.error||'Search unavailable.');askMessages.push({kind:'answer',text:data.text,items:data.items||[]})}catch(e){if(gen===askGeneration)askMessages.push({kind:'answer',text:e.message||'Search unavailable. Please retry.'})}finally{if(gen===askGeneration){askBusy=false;if(askMessages.length>40)askMessages=askMessages.slice(-40);drawAskHistory()}}
}
function sidebarNavigation(employee,admin,current,unread=0,mode="desktop"){
 const groups=employee?[['Dashboard'],['My Works','Chat'],['Work Gallery','Elements'],['Monthly Targets','Reports']]:[['Dashboard'],['Teams','Today Work','Chat'],['Members','All Works','Posting'],['Work Gallery','Elements'],['Monthly Targets','Team Target','Reports'],...(admin?[['Settings']]:[])];
 const item=n=>'<button data-page="'+n+'" class="'+(current===n?'active':'')+'" '+(current===n?'aria-current="page"':'')+'><span class="icon" aria-hidden="true">'+(n==='Today Work'?icons.Calendar:icons[n])+'</span>'+(n==='Dashboard'?'Overview':n)+(employee&&n==='My Works'&&unread?'<span class="unread-count" aria-label="'+unread+' unseen works">'+unread+'</span>':'')+'</button>';
 const primary=['Dashboard',employee?'My Works':'Teams','Chat','Work Gallery','Reports'];
 if(mode==='bottom')return primary.map(item).join('');
 return groups.map(group=>group.length===1?item(group[0]):'<div class="nav-group" role="group" aria-label="'+esc(group.join(' and '))+'">'+group.map(item).join('')+'</div>').join('');
}
function newWorkNotice(count){
 return count?'<button type="button" class="new-work-notice" data-new-works aria-label="View '+count+' new assigned '+(count===1?'work':'works')+'"><span class="notice-bell">'+icons.Bell+'</span><span><strong>'+count+' new '+(count===1?'work':'works')+' assigned</strong><small>Go to new assignments</small></span><span class="unread-count">'+count+'</span></button>':''
}
function showNewWorks(){if(!isEmployee())return;let target=unseenWorks()[0];goto('My Works');if(!target)return;let row=$('#workResults [data-work-id="'+target.id+'"]');if(row){row.classList.add('new-work-target');row.querySelector('[data-detail]')?.focus({preventScroll:true});row.scrollIntoView({block:'center',behavior:'instant'})}}
function extraWorkSection(){return '<div class="extra-work-section"><button type="button" class="primary" data-extra-work>＋ Add extra work</button></div>'}
const monthlyTargetKinds=['Poster','Own Concept Poster','Carousel','Thumbnail','Video','Own Concept Video','Student Out'];
const autoTargetKind=(kinds,w)=>w?.ownConcept&&kinds[0]||['Poster','Student Out'].find(k=>kinds.includes(k))||'';
function employeeDepartments(p){let source=typeof allDb!=='undefined'?allDb.teams:[];return [...new Set(personTeams(p).map(id=>source.find(t=>t.id===id)||team(id)).filter(Boolean).map(deptOf))]}
function departmentBadges(p){return '<span class="department-badges">'+employeeDepartments(p).map(d=>'<span class="department-badge '+d+'">'+deptName(d)+'</span>').join('')+(p?.mentor?'<span class="department-badge mentor">Mentor</span>':'')+'</span>'}
function monthTitle(month){return new Date(month+'-01T12:00:00').toLocaleDateString('en-IN',{month:'long',year:'numeric'})}
function targetPersonPlan(emp,month){let source=allDb;return (source.targetMonths||[]).find(t=>t.emp===emp&&t.month===month)||(source.targetDefaults||[]).filter(t=>t.emp===emp&&t.from<=month).sort((a,b)=>b.from.localeCompare(a.from))[0]||null}
function targetNumbers(plan){if(!plan)return null;if(plan.progress)return plan.progress;let counts=plan.goals.map(g=>({...g,done:0}));return {counts,goal:counts.reduce((n,g)=>n+g.count,0),done:0,percent:0,complete:false,status:'In progress',invalid:0}}
function targetMeter(counts,percent){return '<div class="target-meter" aria-label="'+percent+'% target achieved"><span style="width:'+Math.min(100,percent)+'%"></span></div><div class="target-counts">'+counts.map(g=>'<div><span>'+esc(g.kind)+'</span><strong>'+g.done+' / '+g.count+'</strong><small>'+Math.max(0,g.count-g.done)+' remaining</small></div>').join('')+'</div>'}
function targetSummary(p,month,compact=false){
 if(!p)return '';let plan=targetPersonPlan(p.id,month),n=targetNumbers(plan);
 return '<section class="panel target-card '+(compact?'target-compact':'')+'"><div class="target-head"><div><h3>'+esc(compact?'Monthly target':p.name)+'</h3>'+(compact?'<p class="sub">'+esc(monthTitle(month))+'</p>':departmentBadges(p))+'</div>'+(n?'<div class="target-percent">'+n.percent+'<small>%</small></div>':'')+'</div>'+(n?targetMeter(n.counts.some(g=>g.kind==='Video')&&!n.counts.some(g=>g.kind==='Own Concept Video')?[...n.counts,{kind:'Own Concept Video',count:0,done:0}]:n.counts,n.percent)+'<div class="target-foot"><span class="target-status '+(n.status==='Submitted'?'target-done':'')+'">'+esc(n.status)+'</span><span class="sub">'+n.done+' achieved / '+n.goal+' target</span></div>':'<p class="note">Monthly target not configured yet.</p>')+'<div class="target-actions">'+(compact?'<button data-target-page="'+esc(month)+'">View monthly targets</button>':(n&&(isEmployee()||isAdmin())?'<button data-target-entries="'+p.id+'">'+(isEmployee()?'Add submitted works':'View linked works')+'</button>':'')+(isAdmin()?'<button class="'+(n?'':'primary')+'" data-target-config="'+p.id+'">'+(n?'Edit target':'Set target')+'</button>':''))+'</div></section>'
}
function renderTargets(){
 let ps=people(),plans=ps.map(p=>targetNumbers(targetPersonPlan(p.id,targetMonth))).filter(Boolean),goal=plans.reduce((n,p)=>n+p.goal,0),credited=plans.reduce((n,p)=>n+p.counts.reduce((sum,g)=>sum+Math.min(g.done,g.count),0),0);
 return pageHead(isEmployee()?'Monthly Targets':'Monthly Performance','Track completed posters automatically and classify submitted works for other targets.',false)+'<div class="panel target-toolbar"><label class="field">Select month<input type="month" id="targetMonth" value="'+esc(targetMonth)+'"></label>'+(!isEmployee()?'<div><strong>'+plans.length+' / '+ps.length+'</strong><small>Members with targets</small></div><div><strong>'+credited+' / '+goal+'</strong><small>Target units achieved</small></div><div><strong>'+(goal?Math.round(credited/goal*100):0)+'%</strong><small>Overall achievement</small></div>':'')+'</div><div class="target-grid">'+ps.map(p=>targetSummary(p,targetMonth)).join('')+'</div>'
}
function teamTargetItems(){
 const mine=isEmployee()?new Set(people().flatMap(p=>personTeams(p)).map(id=>allDb.teams.find(t=>t.id===id)?.name)):null;
 return (allDb.teamTargets||[]).filter(t=>!mine||!t.teamId||mine.has(t.team));
}
// One card for each team, in the same form as the member cards.
function teamStudios(){
 const mine=isEmployee()?new Set(people().flatMap(p=>personTeams(p)).map(id=>allDb.teams.find(t=>t.id===id)?.name)):null,found=new Map();
 for(const t of allDb.teams){if(mine&&!mine.has(t.name))continue;if(!found.has(t.name))found.set(t.name,{id:t.id,name:t.name,departments:[]});const d=found.get(t.name).departments;if(!d.includes(deptOf(t)))d.push(deptOf(t))}
 return [...found.values()];
}
function teamTargetCard(studio,items,title=''){
 const canEdit=!isEmployee()&&!previewMode&&(isAdmin()||!!studio.id&&ownStudio(studio.id)),goal=items.reduce((n,t)=>n+t.count,0),done=items.reduce((n,t)=>n+Math.min(t.done,t.count),0),percent=goal?Math.floor(done/goal*100):0,complete=items.length&&items.every(t=>t.done>=t.count);
 const boxes=items.map(t=>{
  const name=esc(t.name);
  return '<div class="team-target"><span>'+name+'</span><strong>'+t.done+' / '+t.count+'</strong><small>'+(t.done>=t.count?'Achieved':t.count-t.done+' remaining')+'</small>'+(canEdit?'<div class="team-target-actions">'+(t.auto?'':'<button data-team-target-works="'+t.id+'" aria-label="Add works to '+name+'">Add works</button>')+'<button class="team-target-edit" data-team-target="'+t.id+'" aria-label="Edit '+name+'">Edit</button></div>':'')+'</div>';
 }).join('');
 return '<section class="panel target-card team-target-card"><div class="target-head"><div><h3>'+esc(title||studio.name)+'</h3>'+(title?'<p class="sub">'+esc(monthTitle(targetMonth))+'</p>':'<span class="department-badges">'+studio.departments.map(d=>'<span class="department-badge '+d+'">'+deptName(d)+'</span>').join('')+'</span>')+'</div>'+(items.length?'<div class="target-percent">'+percent+'<small>%</small></div>':'')+'</div>'+(items.length?'<div class="target-meter" aria-label="'+percent+'% target achieved"><span style="width:'+percent+'%"></span></div><div class="target-counts">'+boxes+'</div><div class="target-foot"><span class="target-status '+(complete?'target-done':'')+'">'+(complete?'Achieved':'In progress')+'</span><span class="sub">'+done+' achieved / '+goal+' target</span></div>':'<p class="note">No targets added yet.</p>')+(!isEmployee()&&items.length||canEdit&&studio.id?'<div class="target-actions">'+(!isEmployee()&&items.length?'<button data-team-linked="'+studio.id+'">View linked works</button>':'')+(canEdit&&studio.id?'<button class="primary" data-team-target="" data-studio="'+studio.id+'">＋ Add target</button>':'')+'</div>':'')+'</section>';
}
// Posting: each work is one row with its own chain. Videos go Video, Thumbnail, Post;
// posters and carousels go straight to Post.
let postingVideo=null,postingTeam='All';
const isVideoWork=w=>deptOf(allDb.teams.find(t=>t.id===workTeam(w,allDb)))==='video';
const isPosted=w=>w.status==='Completed'&&!!w.posting?.posted;
function postingWorks(video){
 return allDb.tasks.filter(w=>!w.studentOut&&isVideoWork(w)===video&&(video||w.workType!=='Thumbnail')&&String(assignmentDay(w)).slice(0,7)===targetMonth&&(postingTeam==='All'||allDb.teams.find(t=>t.id===workTeam(w,allDb))?.name===postingTeam)).sort((a,b)=>isPosted(a)-isPosted(b)||(b.status==='Completed')-(a.status==='Completed')||assignmentDay(b).localeCompare(assignmentDay(a))||b.id-a.id);
}
const canPost=w=>!previewMode&&(isAdmin()||role.startsWith('lead:')&&ownStudio(workTeam(w,allDb)));
// A carousel has one page for each uploaded file.
const pageCount=w=>{const n=w.workType==='Carousel'?submissionFiles(w.submission).length:0;return n?n+(n===1?' page':' pages'):''};
function postingParts(w){
 const f=submissionFiles(w.submission).find(previewable),p=w.posting||{},open=w.submission?'data-work-preview':'data-detail',name=esc(workLabel(w)),done=isPosted(w),edit=canPost(w);
 return {
  edit,thumb:f?'<button class="posting-thumb" '+open+'="'+w.id+'" aria-label="Open '+name+'"><img loading="lazy" alt="" src="'+esc(submissionThumb(w,f))+'"></button>':'',
  name:'<button class="textbutton posting-name" '+open+'="'+w.id+'">'+name+'</button>',
  meta:'<small>'+esc([allDb.people.find(x=>x.id===w.emp)?.name,isVideoWork(w)?'':w.workType||'Poster',pageCount(w),fmt(assignmentDay(w))].filter(Boolean).join(' · '))+'</small>',
  link:done&&safeLink(p.posted.link)?'<a class="posting-link" href="'+esc(p.posted.link)+'" target="_blank" rel="noopener noreferrer" aria-label="View post: '+name+'">View post</a>':'',
  post:(ready,label)=>'<button type="button" class="posting-tick '+(done?'on':ready?'now':'')+'" data-post-work="'+w.id+'" '+(edit&&ready?'':'disabled')+' aria-label="'+(done?'Edit post details: ':'Mark as posted: ')+name+'">'+(done?'✓ Posted':label)+'</button>'
 };
}
function postLinkForm(w){
 const p=w.posting?.posted;
 return '<form id="postLinkForm" data-id="'+w.id+'"><div class="form-grid"><label class="field full">Post link<input type="url" name="link" required pattern="\\s*https?://.+" maxlength="2000" autocomplete="off" placeholder="https://www.instagram.com/p/…" value="'+esc(p?.link||'')+'"></label><label class="field">Post date<input type="date" name="day" required max="'+relative(0)+'" value="'+esc(p?.day||relative(0))+'"></label></div><p class="note">In Instagram, open the post and choose Share → Copy link.</p><div class="actions">'+(p?'<button type="button" class="danger" data-unpost="'+w.id+'">Not posted</button>':'')+'<button type="button" data-close>Cancel</button><button type="submit" class="primary" '+(p?.link?'':'disabled')+'>'+(p?'Save':'Mark as posted')+'</button></div></form>';
}
function postDialog(id){
 const w=allDb.tasks.find(w=>w.id===Number(id));if(!w||!canPost(w)||w.status!=='Completed')return;
 showModal(modalHead('Post · '+workLabel(w))+postLinkForm(w));
}
// The day in India of a saved time; plain dates stay as they are.
const stepDay=at=>at.length>10?new Date(Date.parse(at)+19800000).toISOString().slice(0,10):at;
function postingRow(w){
 const x=postingParts(w),p=w.posting||{},ready=w.status==='Completed',video=isVideoWork(w),name=video?'Video':w.workType||'Poster',pages=pageCount(w),t=w.thumbnailWork,auto=t?.status==='Completed',thumb=auto||!!p.thumbnail,art=t&&allDb.tasks.find(a=>a.id===t.id&&a.submission),cover=art&&submissionFiles(art.submission).find(previewable),arrow='<span class="posting-arrow" aria-hidden="true">→</span>';
 const step=(tick,status,at,view,link='')=>'<div class="posting-step">'+tick+'<strong>'+status+'</strong><small>'+esc(at?fmt(stepDay(at)):'—')+'</small>'+(view?'<button type="button" class="posting-view" data-work-preview="'+view.id+'" aria-label="View '+esc(workLabel(view))+'">View</button>':'')+link+'</div>';
 return '<article class="posting-row"><div class="posting-row-work">'+(cover?'<button class="posting-thumb" data-work-preview="'+art.id+'" aria-label="View thumbnail: '+esc(workLabel(w))+'"><img loading="lazy" alt="" src="'+esc(submissionThumb(art,cover))+'"></button>':x.thumb||'<span class="posting-thumb">'+icons['All Works']+'</span>')+'<div>'+x.name+x.meta+(t?'<small>'+(auto?'Thumbnail by ':'Thumbnail assigned to ')+esc(t.name)+'</small>':'')+'</div></div><div class="posting-steps">'+[
  step('<span class="posting-tick '+(ready?'on':'now')+'" title="Ticked when the work is submitted"><input type="checkbox" disabled '+(ready?'checked':'')+' aria-label="'+name+' submitted"><span>'+name+(pages?' · '+pages:'')+'</span></span>',ready?'Completed':'Assigned',ready?w.submission?.at:w.created,w.submission?w:null),
  video&&step('<button type="button" class="posting-tick '+(thumb?'on':t?'assigned':'now')+'" data-video-thumbnail="'+w.id+'" '+(x.edit?'':'disabled')+' aria-label="Select thumbnail for '+esc(workLabel(w))+'">'+(thumb?'✓ Thumbnail':t?'Thumbnail':'Select thumbnail')+'</button>',thumb?'Completed':t?'Assigned':'Not assigned',auto?t.at:thumb?p.thumbnail.day:t?.assigned,art),
  step(x.post(ready&&(!video||thumb||!!p.posted),'Post'),isPosted(w)?'Posted':'Not posted',isPosted(w)?p.posted.day:'',null,x.link)
 ].filter(Boolean).join(arrow)+'</div></article>';
}
function videoThumbnailDialog(id){
 const video=allDb.tasks.find(w=>w.id===Number(id));if(!video||isEmployee()||previewMode)return;
 const works=allDb.tasks.filter(w=>w.workType==='Thumbnail').sort((a,b)=>(b.forVideo===video.id)-(a.forVideo===video.id)||!!a.forVideo-!!b.forVideo||String(assignmentDay(b)).localeCompare(String(assignmentDay(a)))||b.id-a.id);
 const rows=works.map(w=>'<label class="target-work-row"><input type="radio" name="work" required value="'+w.id+'" '+(w.forVideo===video.id?'checked':'')+'>'+targetWorkInfo(w,w.forVideo&&w.forVideo!==video.id?{name:w.forVideoTitle||'another video'}:null)+'</label>').join('');
 const linked=video.thumbnailWork||video.posting?.thumbnail;
 showModal(modalHead('Select thumbnail · '+video.title)+'<form id="videoThumbnailForm" data-id="'+video.id+'">'+(rows?'<input type="search" id="targetWorkSearch" aria-label="Search works" placeholder="Search work or member">':'')+'<div class="target-work-list">'+(rows||'<div class="empty">No thumbnail works yet.</div>')+'</div><div class="actions">'+(linked?'<button type="button" class="danger" data-clear-thumbnail="'+video.id+'">Remove</button>':'')+'<button type="button" data-new-thumbnail="'+video.id+'">＋ Assign new thumbnail</button><button type="submit" class="primary" '+(rows?'':'disabled')+'>Save</button></div></form>');
}
// Shows another department while a dialog needs it, and goes back when the dialog closes.
function borrowDepartment(dept){
 if(page==='Posting')postingVideo??=activeDepartment==='video';
 const back=activeDepartment;if(back===dept)return;switchDepartment(dept);
 const restore=()=>{if(modal.open)modal.addEventListener('close',restore,{once:true});else if(activeDepartment===dept)switchDepartment(back)};
 setTimeout(()=>{if(modal.open)modal.addEventListener('close',restore,{once:true})});
}
function assignThumbnail(id){
 const video=allDb.tasks.find(w=>w.id===Number(id));if(!video)return;
 if(modal.open)modal.close();borrowDepartment('design');openAssignment(undefined,'','',relative(0));
 const form=$('#assignForm'),type=form?.querySelector('[name=workType][value=Thumbnail]');if(!type)return;
 type.checked=true;form.elements.forVideo.value=String(video.id);form.elements.title.value=video.title+' – Thumbnail';
}
function renderPosting(){
 const video=postingVideo??activeDepartment==='video',works=postingWorks(video);
 const tab=(on,label)=>'<button data-posting-view="'+(on?'video':'design')+'" aria-pressed="'+(video===on)+'" class="'+(video===on?'primary':'')+'">'+label+'</button>';
 return pageHead('Posting','Tick each finished work once it is posted.',false)+'<div class="gallery-switches"><div class="report-tabs gallery-switch" role="group" aria-label="Work section">'+tab(false,'Poster &amp; Carousel')+tab(true,'Video')+'</div></div><div class="panel target-toolbar"><label class="field">Select month<input type="month" id="targetMonth" value="'+esc(targetMonth)+'"></label>'+(isEmployee()?'':'<label class="field">Team<select id="postingTeam">'+options([['All','All teams'],...[...new Set(allDb.teams.map(t=>t.name))].map(n=>[n,n])],postingTeam)+'</select></label>')+'<div><strong>'+works.filter(isPosted).length+' / '+works.length+'</strong><small>Posted</small></div></div>'+'<div class="panel posting-rows">'+(works.map(postingRow).join('')||'<div class="empty">No '+(video?'videos':'posters or carousels')+' in '+esc(monthTitle(targetMonth))+'.</div>')+'</div>';
}
// This month's targets on the team's own page.
function teamTargetSection(name){
 const studio=teamStudios().find(x=>x.name===name);if(!studio)return '';
 targetMonth=relative(0).slice(0,7);
 return '<div class="team-page-target">'+teamTargetCard(studio,teamTargetItems().filter(t=>t.month===targetMonth&&t.teamId&&t.team===name),'Team Target')+'</div>';
}
function renderTeamTargets(){
 const all=teamTargetItems(),items=all.filter(t=>t.month===targetMonth),manage=!isEmployee()&&!previewMode;
 const last=manage&&!items.some(t=>t.canEdit)?all.filter(t=>t.canEdit&&t.month<targetMonth).map(t=>t.month).sort().at(-1):'';
 const shared=items.filter(t=>!t.teamId);
 return pageHead('Team Target','Monthly targets for each team.',false)+'<div class="panel target-toolbar"><label class="field">Select month<input type="month" id="targetMonth" value="'+esc(targetMonth)+'"></label><div><strong>'+items.filter(t=>t.done>=t.count).length+' / '+items.length+'</strong><small>Targets achieved</small></div>'+(last?'<button data-team-target-copy="'+last+'">Copy targets from '+esc(monthTitle(last))+'</button>':'')+'</div><div class="target-grid">'+teamStudios().map(x=>teamTargetCard(x,items.filter(t=>t.teamId&&t.team===x.name))).join('')+(shared.length?teamTargetCard({id:0,name:'All teams',departments:[]},shared):'')+'</div>';
}
function teamTargetDialog(id,studioId){
 if(isEmployee()||previewMode)return;
 const t=id?teamTargetItems().find(t=>t.id===Number(id)&&t.canEdit):null;if(id&&!t)return;
 const studio=teamStudios().find(x=>t?x.name===t.team:x.id===Number(studioId));if(!t&&!studio)return;
 const head=modalHead((t?'Edit target · ':'Add targets · ')+(studio?.name||'All teams'))+'<p class="sub">'+esc(monthTitle(t?.month||targetMonth))+'</p><form id="teamTargetForm" data-id="'+(t?.id||'')+'" data-team="'+(studio?.id||0)+'">';
 if(!t){showModal(head+'<div id="teamTargetRows">'+teamTargetRow()+'</div><button type="button" data-target-row-add>＋ Add box</button><p class="note">Have a list? Paste it in the first box. A number at the end, like (4), becomes the target number.</p><div class="actions"><button type="button" data-close>Cancel</button><button type="submit" class="primary">Save targets</button></div></form>');$('#teamTargetRows [name=name]')?.focus();return}
 const departments=studio?.departments||['design','video'],kinds=monthlyTargetKinds.filter(k=>k===t.auto||k==='Student Out'||departments.includes(k.endsWith('Video')?'video':'design'));
 showModal(head+'<div class="form-grid"><label class="field full">Target<input name="name" required maxlength="120" autocomplete="off" value="'+esc(t.name)+'"></label><label class="field">Target number<input type="number" name="count" required min="1" max="1000000" step="1" value="'+t.count+'"></label><label class="field full">Count<select name="auto" id="teamTargetAuto">'+options([['','Works I select'],...kinds.map(k=>[k,'Automatic: '+k]),['All works','Automatic: all completed works']],t.auto)+'</select><small class="note auto-note">Completed works of this type are counted automatically.</small></label></div><div class="actions"><button type="button" class="danger" data-team-target-delete="'+t.id+'">Delete</button><button type="button" data-close>Cancel</button><button type="submit" class="primary">Save target</button></div></form>');
}
function targetWorkInfo(w,other){
 const f=submissionFiles(w.submission)[0];
 return (f&&previewable(f)?'<img loading="lazy" src="'+esc(submissionThumb(w,f))+'" alt="">':'<span class="target-file-placeholder">'+icons['All Works']+'</span>')+'<span class="target-work-name"><strong>'+esc(workLabel(w))+'</strong><small>'+esc([allDb.people.find(p=>p.id===w.emp)?.name,w.studentOut?'Student Out':w.workType,fmt(assignmentDay(w))].filter(Boolean).join(' · '))+'</small>'+(other?'<small>Now in: '+esc(other.name)+'</small>':'')+'</span><span class="badge '+(w.status==='Completed'?'completed':'pending')+'">'+esc(w.status)+'</span>';
}
function teamTargetPool(t){return allDb.tasks.filter(w=>String(assignmentDay(w)).slice(0,7)===t.month&&(!t.teamId||allDb.teams.find(x=>x.id===workTeam(w,allDb))?.name===t.team))}
// The works behind each number: those put in the target, or all completed works of an automatic target's type.
function teamTargetLinked(t){return teamTargetPool(t).filter(w=>!t.auto?w.teamTarget===t.id:w.status==='Completed'&&(t.auto==='All works'?!w.studentOut:w.studentOut?t.auto==='Student Out':workCategory(w)===t.auto)).sort((a,b)=>(b.status==='Completed')-(a.status==='Completed')||b.id-a.id)}
function teamLinkedDialog(studioId){
 if(isEmployee())return;
 const id=Number(studioId),name=id?teamStudios().find(x=>x.id===id)?.name:'All teams',items=teamTargetItems().filter(t=>t.month===targetMonth&&(id?t.teamId&&t.team===name:!t.teamId));
 showModal(modalHead('Linked works · '+name)+'<p class="sub">'+esc(monthTitle(targetMonth))+'</p><div class="target-linked">'+items.map(t=>{
  const works=teamTargetLinked(t);
  return '<section><h3>'+esc(t.name)+'<span>'+t.done+' / '+t.count+'</span></h3>'+(works.map(w=>w.submission?'<button type="button" class="target-work-row" data-work-preview="'+w.id+'">'+targetWorkInfo(w)+'</button>':'<div class="target-work-row">'+targetWorkInfo(w)+'</div>').join('')||'<p class="note">No works linked yet.</p>')+'</section>';
 }).join('')+'</div><div class="actions"><button type="button" data-close>Close</button></div>');
}
// Works of this team and month. Completed ones count at once; pending ones count when they are submitted.
function teamTargetWorksDialog(id){
 const t=teamTargetItems().find(t=>t.id===Number(id)&&t.canEdit&&!t.auto);if(!t||isEmployee()||previewMode)return;
 const works=teamTargetPool(t).sort((a,b)=>(b.teamTarget===t.id)-(a.teamTarget===t.id)||(b.status==='Completed')-(a.status==='Completed')||b.id-a.id);
 const rows=works.map(w=>{
  const other=w.teamTarget&&w.teamTarget!==t.id?teamTargetItems().find(x=>x.id===w.teamTarget):null;
  return '<label class="target-work-row"><input type="checkbox" name="works" value="'+w.id+'" '+(w.teamTarget===t.id?'checked':'')+'>'+targetWorkInfo(w,other)+'</label>';
 }).join('');
 showModal(modalHead('Add works · '+t.name)+'<p class="sub">'+esc((t.team||'All teams')+' · '+monthTitle(t.month))+'</p><form id="teamTargetWorksForm" data-id="'+t.id+'">'+(rows?'<input type="search" id="targetWorkSearch" aria-label="Search works" placeholder="Search work or member">':'')+'<div class="target-work-list">'+(rows||'<div class="empty">No works for this team in '+esc(monthTitle(t.month))+'.</div>')+'</div><p class="note">Each selected work counts as 1. Pending works count when they are submitted.</p><div class="actions"><button type="button" data-close>Cancel</button><button type="submit" class="primary" '+(rows?'':'disabled')+'>Save works</button></div></form>');
}
function deadlineField(t){return '<label class="field">Deadline (optional)<input name="date" type="date" value="'+esc(t?.date||'')+'"></label>'}
// Videos without a finished thumbnail, newest first, for the assign form; ones already assigned say so.
function videoField(t){
 const videos=allDb.tasks.filter(w=>!w.studentOut&&isVideoWork(w)&&(w.id===t?.forVideo||!isPosted(w)&&!w.posting?.thumbnail&&w.thumbnailWork?.status!=='Completed')).sort((a,b)=>!!a.thumbnailWork-!!b.thumbnailWork||String(assignmentDay(b)).localeCompare(String(assignmentDay(a)))||b.id-a.id);
 return '<label class="field full video-pick">For video<select name="forVideo" id="forVideo">'+options([[0,videos.length?'Select video':'No videos waiting for a thumbnail'],...videos.map(w=>[w.id,[w.title,allDb.people.find(p=>p.id===w.emp)?.name,fmt(assignmentDay(w)),w.thumbnailWork&&w.id!==t?.forVideo?'Thumbnail assigned to '+w.thumbnailWork.name:''].filter(Boolean).join(' · ')])],t?.forVideo||0)+'</select></label>';
}
// Lets a work go straight into a team target while it is assigned.
function workTargetSelect(tid,date,selected=0){
 const studio=allDb.teams.find(t=>t.id===Number(tid))?.name,items=studio?teamTargetItems().filter(t=>!t.auto&&t.month===String(date||'').slice(0,7)&&(!t.teamId||t.team===studio)):[];
 return items.length?'<label class="field">Team target<select name="teamTarget">'+options([[0,'None'],...items.map(t=>[t.id,t.name+' ('+t.done+' / '+t.count+')'])],items.some(t=>t.id===Number(selected))?Number(selected):0)+'</select></label>':'';
}
function updateWorkTarget(){
 const form=$('#assignForm'),box=$('#workTeamTarget');if(!form||!box)return;
 const f=form.elements,t=form.dataset.id?task(form.dataset.id):null,p=person(f.emp.value),tid=t?p&&personTeams(p).find(id=>teams().some(x=>x.id===id)&&deptOf(team(id))===deptOf(team(workTeam(t)))):f.team.value;
 box.innerHTML=workTargetSelect(tid,f.workDate.value,f.teamTarget?f.teamTarget.value:t?.teamTarget);
}
function teamTargetRow(name='',count=''){return '<div class="team-target-row"><label class="field">Target<input name="name" maxlength="120" autocomplete="off" placeholder="e.g. Placement posters" value="'+esc(name)+'"></label><label class="field">Number<input type="number" name="count" min="1" max="1000000" step="1" placeholder="1" value="'+esc(count)+'"></label><button type="button" data-target-row-remove aria-label="Remove this box">×</button></div>'}
// "PLACEMENT POSTERS (6)" or a name and number copied from a sheet; without a number the target is 1.
function parseTargetList(text){
 return String(text).split(/\r?\n/).map(x=>x.trim()).filter(Boolean).map(line=>{const m=line.match(/^(.*\S)\s*(?:\(\s*(\d+)\s*\)|\t\s*(\d+))$/);return m?{name:m[1].trim(),count:m[2]||m[3]}:{name:line,count:''}});
}
function configureTargetDialog(id){if(!isAdmin()||previewMode)return;let p=person(id),plan=targetPersonPlan(p.id,targetMonth),kinds=monthlyTargetKinds.filter(k=>k==='Student Out'?p.mentor:employeeDepartments(p).includes(k.endsWith('Video')?'video':'design'));showModal(modalHead('Monthly target · '+p.name)+'<p class="sub">'+esc(monthTitle(targetMonth))+'</p><form id="targetConfigForm" data-emp="'+p.id+'" data-month="'+esc(targetMonth)+'"><div class="form-grid">'+kinds.map(k=>'<label class="field">'+esc(k)+'<input type="number" name="target_'+esc(k)+'" min="0" max="10000" step="1" value="'+(plan?.goals.find(g=>g.kind===k)?.count||0)+'"></label>').join('')+'<label class="field full">Count each<select name="unit">'+options([['files','Individual submitted files'],['works','Submitted work (one per assignment)']],plan?.unit||'files')+'</select></label><label class="check full"><input type="checkbox" name="repeat" checked> Repeat this target for future months</label></div><div class="actions"><button type="button" data-close>Cancel</button><button type="submit" class="primary">Save target</button></div></form>')}
function targetCandidates(p,plan,month){
 let source=allDb,goals=plan.goals.map(g=>g.kind);
 return source.tasks.filter(w=>w.emp===p.id&&w.status==='Completed'&&w.submission&&w.submission.state!=='Changes requested'&&assignmentDay(w).slice(0,7)===month).flatMap(w=>{
 let department=deptOf(source.teams.find(t=>t.id===workTeam(w,source))),base=department==='video'?'Video':'Poster',ownKind='Own Concept '+base,kinds=(w.ownConcept?[goals.includes(ownKind)?ownKind:w.workType==='Carousel'?'Carousel':base]:w.studentOut?['Student Out']:department==='video'?['Video','Own Concept Video']:['Carousel','Thumbnail'].includes(w.workType)?[w.workType]:['Poster','Own Concept Poster']).filter(k=>goals.includes(k)),files=submissionFiles(w.submission);
 if(w.workType==='Carousel'&&kinds[0]===ownKind)files=files.slice(0,1);
 if(!kinds.length||!files.length&&!w.submission.link)return [];
 return (plan.unit==='works'?[{fileId:'',preview:files[0]}]:files.length?files.map(f=>({fileId:f.fileId,preview:f})): [{fileId:''}]).map(f=>({w,fileId:f.fileId,preview:f.preview,kinds}));
 }).sort((a,b)=>b.w.id-a.w.id)
}
function targetEntriesDialog(id){
 let p=person(id),plan=p&&targetPersonPlan(p.id,targetMonth);if(!plan)return;
 let own=isEmployee()&&!previewMode,view=isAdmin()||isEmployee(),all=targetCandidates(p,plan,targetMonth),saved=plan.entries||[];
 let items=own?all:all.filter(a=>autoTargetKind(a.kinds,a.w)||saved.some(e=>e.workId===a.w.id&&e.fileId===a.fileId)),readonly=!own;
 let rows=items.map(a=>{let selected=saved.find(e=>e.workId===a.w.id&&e.fileId===a.fileId)?.kind||autoTargetKind(a.kinds,a.w),f=a.preview;if(a.w.ownConcept)selected=a.kinds[0];return '<div class="target-file-row">'+(f&&previewable(f)?'<img loading="lazy" src="'+esc(submissionThumb(a.w,f))+'" alt="">':'<div class="target-file-placeholder">'+(f?icons['Work Gallery']:icons['All Works'])+'</div>')+'<div><strong>'+esc(workLabel(a.w))+'</strong><small>'+esc(f?.name||'Submitted work link')+' · '+esc(fmt(assignmentDay(a.w)))+'</small></div>'+(readonly?'<span class="badge">'+esc(selected)+'</span>':'<select class="target-link-select" aria-label="Target category for '+esc(a.w.title)+'" data-work-id="'+a.w.id+'" data-file-id="'+esc(a.fileId)+'">'+options([...(autoTargetKind(a.kinds,a.w)?[]:[['','Not added']]),...a.kinds.map(k=>[k,k])],selected)+'</select>')+'</div>'}).join('');
 let n=targetNumbers(plan);showModal(modalHead((own?'Add submitted works':'Monthly target works')+' · '+p.name)+'<p class="sub">'+esc(monthTitle(targetMonth))+' · '+(plan.unit==='works'?'One count per work':'One count per submitted file')+'</p><form id="targetEntriesForm" data-emp="'+p.id+'" data-month="'+esc(targetMonth)+'"><div id="targetDraftMeter">'+targetMeter(n.counts,n.percent)+'</div>'+(n.unsubmittedPoster?'<p class="note">'+n.unsubmittedPoster+' completed poster work(s) count towards progress but still need uploaded files or links before they can be submitted as target evidence.</p>':'')+(n.invalid?'<p class="note">Some previously linked works are no longer eligible. Update the selection.</p>':'')+(readonly?'':'<p class="note">Completed posters, works ticked as Own concept'+(plan.goals.some(g=>g.kind==='Student Out')?' and student outs':'')+' are added automatically. No re-upload is needed.</p>')+'<div class="target-file-list">'+(rows||'<div class="empty">'+(readonly?'No linked works yet.':'No eligible completed submissions for this month.')+'</div>')+'</div><div class="actions"><button type="button" data-close>Close</button>'+(own?'<button type="submit" name="mode" value="save">Save progress</button><button type="submit" name="mode" value="submit" id="submitTarget" class="primary" disabled>Submit target</button>':'')+'</div></form>');if(own)refreshTargetDraft();
}
function collectTargetEntries(form){return [...form.querySelectorAll('.target-link-select')].filter(s=>s.value).map(s=>({workId:Number(s.dataset.workId),fileId:s.dataset.fileId,kind:s.value}))}
function refreshTargetDraft(){let form=$('#targetEntriesForm');if(!form)return;let p=targetPersonPlan(Number(form.dataset.emp),form.dataset.month),entries=collectTargetEntries(form),counts=p.goals.map(g=>({...g,proof:entries.filter(e=>e.kind===g.kind).length,done:entries.filter(e=>e.kind===g.kind).length+(g.kind==='Poster'?(p.progress?.unsubmittedPoster||0):0)})),total=counts.reduce((n,g)=>n+g.count,0),credit=counts.reduce((n,g)=>n+Math.min(g.done,g.count),0);$('#targetDraftMeter').innerHTML=targetMeter(counts,total?Math.round(credit/total*100):0);$('#submitTarget').disabled=!counts.every(g=>g.proof>=g.count)}

function leadBanner(){
 const current=allDb.teams.find(t=>role==='lead:'+t.id);
 const title=t=>t.name;
 const note='<p class="sub">Editing access covers '+esc(title(current))+' only. Other teams are view only.</p>';
 if(!previewMode)return '<div class="panel preview-banner"><div><strong>'+esc(title(current))+' incharge</strong>'+note+'</div></div>';
 return '<div class="panel preview-banner"><div><strong>Incharge preview · Read only</strong>'+note+'</div><label class="field">Preview incharge<select id="previewLead">'+options(studioTeams().map(t=>[t.id,title(t)+' · '+t.lead]),current.id)+'</select></label><a class="button-link" href="/">Back to management</a></div>';
}
let noticeDirectory=null,noticeScope='',noticeRequest=0;
const noticeKey=()=>sessionEmail+':'+accountRole+':'+activeDepartment;
function notificationRows(){
 const dir=page==='Chat'&&chatScope===accountRole+':'+activeDepartment?chatDirectory:noticeScope===noticeKey()?noticeDirectory:null;
 const chats=[...(dir?.groups||[]),...(dir?.personal||[])].filter(c=>unreadChat(c)>0).sort((a,b)=>b.last.id-a.last.id);
 const rows=chats.map(c=>({thread:c.thread,title:c.name,n:unreadChat(c),key:'hub-bell:'+readKey(c),version:c.last.incoming}));
 for(const t of unseenWorks())if(!t.extra)rows.push({id:t.id,title:t.title,n:1,key:'hub-assigned:'+sessionEmail+':'+t.id,version:t.assignedAt||t.created||t.title});
 return rows;
}
function updateCounts(){
 if(!ready||previewMode)return;
 let count=0,chat=0;
 for(const row of notificationRows()){
  if(row.thread)chat+=row.n;
  let prior=null;
  try{prior=localStorage.getItem(row.key)}catch{}
  count+=row.thread?Math.min(row.n,Math.max(0,row.version-Number(prior||0))):Number(prior!==String(row.version));
 }
 const bell=$('[data-phone-alerts]');
 if(bell){bell.setAttribute('aria-label','Notifications ('+count+')');bell.innerHTML=icons.Bell+(count?'<span>'+count+'</span>':'')}
 for(const button of document.querySelectorAll('[data-page="Chat"],[data-page="My Works"]')){
  const n=button.dataset.page==='Chat'?chat:unseenWorks().length;
  button.querySelector('.unread-count')?.remove();
  if(n)button.insertAdjacentHTML('beforeend','<span class="unread-count" aria-label="'+n+' unread">'+n+'</span>');
 }
}
async function pollCounts(){
 if(!ready||previewMode||document.hidden||page==='Chat')return;
 const scope=noticeKey(),seq=++noticeRequest;
 try{
  const res=await fetch(chatEndpoint(),{cache:'no-store'});
  if(!res.ok)return;
  const value=await res.json();
  if(seq!==noticeRequest||scope!==noticeKey()||page==='Chat')return;
  noticeDirectory=value;noticeScope=scope;updateCounts();shareOldReads(value);
 }catch{}
}
function showNotifications(){
 const rows=notificationRows();
 showModal(modalHead('Notifications')+(rows.map(row=>'<button class="notice-entry" '+(row.thread?'data-notice-chat="'+esc(row.thread)+'"':'data-detail="'+row.id+'"')+'><strong>'+esc(row.title)+'</strong><small>'+(row.thread?row.n+' unread message'+(row.n===1?'':'s'):'New assignment')+'</small></button>').join('')||'<p class="sub">No new notifications</p>'));
 for(const row of rows)try{localStorage.setItem(row.key,String(row.version))}catch{}
 updateCounts();
}
function phoneBell(){return previewMode?'':'<button class="phone-action" data-phone-alerts aria-label="Notifications">'+icons.Bell+'</button>'}
let boardDay='',boardDays=7;
function dailyBoard(){
 const today=relative(0),yesterday=relative(-1),start=boardDay||today;
 const source=previewMode?previewData:allDb;
 const assignments=new Map();
 for(const t of source.tasks){
  if(t.extra||t.studentOut)continue;
  const key=assignmentDay(t)+':'+t.emp;
  if(!assignments.has(key))assignments.set(key,[]);
  assignments.get(key).push(t);
 }
 const roster=source.people.map(p=>{
  const names=source.teams.filter(t=>personTeams(p).includes(t.id)).map(t=>t.name);
  return {id:p.id,assignable:!isEmployee()&&personTeams(p).some(id=>isAdmin()||ownStudio(id)),label:'<div><strong>'+esc(p.name)+'</strong><small>'+esc([...new Set(names)].join(' · '))+'</small></div>'};
 });
 const cursor=new Date(start+'T00:00:00Z');
 let panels='';
 for(let i=0;i<boardDays&&cursor.getUTCFullYear()>0;i++){
  const day=cursor.toISOString().slice(0,10);
  const label=day===today?'Today · ':day===yesterday?'Yesterday · ':'';
  const rows=roster.map(p=>{
   const jobs=assignments.get(day+':'+p.id)||[];
   return '<li>'+p.label+'<div class="day-jobs">'+(jobs.map(t=>'<div>'+esc(t.title)+' <small>'+esc(t.status)+'</small></div>').join('')||'<small>No assigned work</small>')+'</div>'+(p.assignable?'<button type="button" class="day-assign" data-board-assign="'+p.id+'" data-work-day="'+day+'">+ Assign work</button>':'')+'</li>';
  }).join('');
  panels+='<section class="panel day-board"><h2>'+label+fmt(day)+'</h2><ol>'+rows+'</ol></section>';
  cursor.setUTCDate(cursor.getUTCDate()-1);
 }
 return pageHead('Today Work','Daily assignments for all employees · Poster & Video',false)+
 '<div class="day-tools"><button data-board-day="'+today+'" aria-pressed="'+(start===today)+'">Today</button><input aria-label="Work list date" id="boardDate" type="date" max="9999-12-31" value="'+start+'"></div>'+
 panels+(cursor.getUTCFullYear()>0?'<button data-board-more>Show 7 earlier days</button>':'');
}

function render(){cancelChatVoice(true);clearPreviews();let ts=works().filter(t=>!t.studentOut),ps=people(),tt=teams(),groups=groupedTeams(tt),body='';
if(role.startsWith('lead:'))groups=[...groups].sort((a,b)=>Number(ownStudio(b.id))-Number(ownStudio(a.id)));
if(page==='Dashboard'){
let alerts=dashboardAlerts(ts);body=(isEmployee()?'<header class="employee-hero"><h1>'+esc(actor()||'My workspace')+'</h1>'+departmentBadges(ps[0])+'</header>'+newWorkNotice(unseenWorks().length)+extraWorkSection():pageHead('Overview','Welcome, '+actor()+'. Here is your work overview.'))+(isEmployee()||!alerts.special.length?'':'<div class="alerts">'+alertPanel(activeDepartment==='all'?'Special Day Works':activeDepartment==='video'?'Special Day Videos':'Special Day Posters',alerts.special,false)+'</div>')+'<div class="section-title"><h2>Work overview</h2></div>'+stats(ts);
if(!isEmployee())body+='<div class="section-title"><h2>Teams</h2><button data-page="Teams">View all teams</button></div><div class="team-grid">'+groups.map(t=>teamCard(t)).join('')+'</div><div class="section-title"><h2>Total members · '+ps.length+'</h2><button data-page="Members">View members</button></div><div class="employee-grid">'+ps.map(p=>personCard(p)).join('')+'</div>';
body+='<div class="section-title"><h2>'+ (isEmployee()?'My works':'All works')+'</h2><button data-page="'+(isEmployee()?'My Works':'All Works')+'">View all works</button></div>'+table((isEmployee()?ts.slice().sort((a,b)=>Number(b.unseen===true)-Number(a.unseen===true)||b.id-a.id):ts).slice(0,5),{allowSubmit:!isEmployee(),showDate:true});
}else if(page==='Teams'){let t=groups.find(x=>x.id===teamId);if(t){let group=ps.filter(p=>personTeams(p).some(id=>teamMember(t,id))),tworks=ts.filter(w=>teamMember(t,workTeam(w)));body='<div class="subnav"><button data-page="Teams">All teams</button><span class="sub">/ '+esc(teamLabel(t))+'</span></div>'+pageHead(teamLabel(t),'Incharge: '+t.lead+' · '+group.length+(group.length===1?' member':' members'),true,t.groupIds?.find(id=>role==='lead:'+id)||t.id)+stats(tworks)+teamTargetSection(t.name)+'<div class="section-title"><h2>Members</h2></div><div class="employee-grid">'+group.map(p=>personCard(p,t)).join('')+'</div><div class="section-title"><h2>Team works</h2></div>'+table(tworks,{showDate:true})}else body=pageHead('Teams',deptName(activeDepartment)+' teams, incharges and assigned work.')+'<div class="team-grid">'+groups.map(t=>teamCard(t)).join('')+'</div>';
}else if(page==='Members'){let p=person(personId);if(p&&ps.some(x=>x.id===p.id)){let pt=ts.filter(t=>t.emp===p.id);body='<div class="subnav"><button data-page="Members">All members</button><span class="sub">/ '+esc(p.name)+'</span></div>'+pageHead(p.name,membershipLabel(p))+departmentBadges(p)+targetSummary(p,relative(0).slice(0,7),true)+stats(pt)+typeCards(pt,[p],memberStudentOuts(p.id))+'<div class="section-title"><h2>Assigned works</h2></div>'+table(pt,{allowSubmit:true,showDate:true,showDelete:true})}else body=pageHead('Total members · '+ps.length,'View every member and their workload.')+'<div class="employee-grid">'+ps.map(p=>personCard(p)).join('')+'</div>'+(ps.length?'':isAdmin()?'<div class="panel empty">No members in this workspace yet. <button class="primary" data-page="Settings">Add members</button></div>':'<div class="panel empty">No members in this team yet.</div>');
}else if(page==='All Works'||page==='My Works'){body=pageHead(page,'Search, filter and track assigned tasks.')+(isEmployee()?extraWorkSection():'')+'<div class="filters"><input id="search" aria-label="Search works" placeholder="'+(isEmployee()?'Search my works':'Search work or member')+'" value="'+esc(query)+'"><select id="statusFilter" aria-label="Filter by status">'+options(['All',...states,'Overdue'],statusFilter)+'</select><select id="teamFilter" aria-label="Filter by team">'+options([['All','All teams'],...groups.map(t=>[t.id,teamLabel(t)])],teamFilter)+'</select>'+(page==='All Works'&&!isEmployee()?'<select id="workEmployeeFilter" aria-label="Filter by member">'+workEmployeeOptions()+'</select>':'')+'</div><div id="workResults">'+workResults()+'</div>';
}else if(page==='Elements'){body=renderResources();
}else if(page==='Work Gallery'){body=renderGallery();
}else if(page==='Today Work'&&!isEmployee()){body=dailyBoard();
}else if(page==='Chat'){body=renderChat();
}else if(page==='Monthly Targets'){body=renderTargets();
}else if(page==='Team Target'&&!isEmployee()){body=renderTeamTargets();
}else if(page==='Posting'&&!isEmployee()){body=renderPosting();
}else if(page==='Reports'){body=renderReports();
}else if(page==='Settings'&&isAdmin()){body=pageHead('Settings','Manage team members and secure sign-in.',false)+'<div id="storagePanel">'+usagePanel()+'</div>'+'<div class="callout"><strong>Set up team access</strong><p style="margin:6px 0">Add each person’s Google login email below. Share the member link with members and the incharge link with incharges. Incharges can view all teams and edit only their own team’s work.</p><div class="actions" style="justify-content:flex-start;flex-wrap:wrap;margin-top:10px"><button class="primary" data-copy-employee>Copy member link</button><a class="button-link" href="/employee/">Preview member portal</a><button type="button" class="primary" data-copy-incharge>Copy incharge link</button><a class="button-link" href="/?incharge='+db.teams[0].id+'">Preview incharge portal</a><button data-copy-link>Copy Team Leader link</button></div></div><section class="panel"><div class="section-title" style="margin-top:0"><h2>Members</h2><button class="primary" data-add-person>＋ Add member</button></div>'+db.people.map(p=>'<div class="settings-row"><span class="avatar">'+esc(initials(p.name))+'</span><div style="flex:1;min-width:0"><strong>'+esc(p.name)+'</strong><p class="sub">'+esc(personTeams(p).map(id=>allDb.teams.find(t=>t.id===id)).filter(Boolean).map(t=>t.name+' · '+deptName(deptOf(t))).join(' / '))+'</p>'+departmentBadges(p)+'<p class="note" style="overflow-wrap:anywhere">'+esc(p.email||'No login email yet')+'</p><p class="note">'+(p.photoLink?'<a href="'+esc(safeLink(p.photoLink))+'" target="_blank" rel="noopener noreferrer">Open Drive photo</a>':'No photo link yet')+'</p></div><button data-edit-person="'+p.id+'">Edit</button><button class="danger" data-remove-person="'+p.id+'">Remove</button></div>').join('')+'</section><section class="panel" style="margin-top:15px"><h2 style="font-size:19px;margin-top:0">Team incharges</h2><form id="leadForm">'+studioTeams().map(t=>'<div class="form-grid" style="margin-bottom:16px"><label class="field">'+esc(t.name)+' incharge<input required name="lead'+t.id+'" value="'+esc(t.lead)+'"></label><label class="field">Google login email<input type="email" name="email'+t.id+'" value="'+esc(t.email)+'" placeholder="name@example.com"></label></div>').join('')+'<button class="primary">Save incharges</button></form></section>'+headsPanel()+'<section class="panel" style="margin-top:15px"><h2 style="font-size:19px;margin-top:0">Sample data</h2><p class="note">Remove sample works and unconfigured sample members when you are ready. Real assignments and configured accounts are kept. Your previous local trial is separate.</p><div class="actions"><a class="button-link" href="/trial/">Open old local trial</a>'+(activeDepartment==='all'?'<span class="note">Select Poster or Video to clear that department’s samples.</span>':'<button class="danger" data-reset>Clear sample data</button>')+'</div></section>'+startFreshPanel()}
app.innerHTML='<div class="layout"><aside class="sidebar"><div class="brand"><span class="mark">M</span><div><strong>MEDIA HUB</strong><small>'+(employeePortal?'My workspace':'Poster & video workspace')+'</small></div></div>'+departmentSwitch()+'<div class="nav-label">WORKSPACE</div><nav class="nav" aria-label="Main navigation">'+sidebarNavigation(isEmployee(),isAdmin(),page,unseenWorks().length)+'</nav><div class="sidebar-bottom"><button class="button-link" type="button" data-sign-out><svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 4H4v16h6M9 12h12m-5-5 5 5-5 5"/></svg>Sign out</button></div></aside><main class="main"><div class="topbar"><button class="phone-menu" aria-label="Open menu" aria-haspopup="dialog" data-phone-menu>☰</button><strong class="phone-brand">Media Hub</strong>'+(previewMode&&role.startsWith('lead:')?'':'<button class="phone-action" data-ask-open aria-label="Search workspace">'+lineIcon('<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>')+'</button>')+'<div class="crumb">'+deptName(activeDepartment)+' / <b>'+esc(page==='Dashboard'?'Overview':page)+'</b></div><div class="role live-account '+(isEmployee()?'employee-account':'')+'"><div><strong>'+esc(sessionName)+'</strong>'+(isEmployee()?'':'<small>'+esc(isAdmin()?'Team Leader':'Team Incharge')+'</small>')+'</div><button data-refresh title="Refresh workspace" aria-label="Refresh workspace">↻</button></div>'+themeButton()+phoneBell()+'</div><div class="content">'+(role.startsWith('lead:')?leadBanner():previewMode?'<div class="panel preview-banner"><div><strong>Portal preview</strong><p class="sub">View this workspace without submitting or changing work.</p></div><label class="field">Preview as<select id="previewEmployee">'+options(previewData.people.map(p=>[p.id,p.name+' · '+previewData.teams.filter(t=>personTeams(p).includes(t.id)).map(t=>deptName(deptOf(t))).join(' + ')]),previewId)+'</select></label><a class="button-link" href="/">Back to management</a></div>':'')+body+'<footer class="footer">MEDIA HUB · Live shared workspace</footer></div></main><nav class="phone-tabs" aria-label="Quick navigation">'+sidebarNavigation(isEmployee(),isAdmin(),page,unseenWorks().length,'bottom')+'</nav></div>';if(role.startsWith('lead:')&&!canAssign())app.querySelector('[data-gallery-upload]')?.remove();
if(page==='Work Gallery')hydratePreviews(app);if(page==='Chat'&&!previewMode)loadChatDirectory();syncAskWidget();updateCounts();if(page==='My Works'&&isEmployee())setTimeout(markWorksSeen,1200);if(noticeScope!==noticeKey())pollCounts();let navEl=$('.nav'),active=navEl?.querySelector('[aria-current=page]');if(active&&navEl.scrollWidth>navEl.clientWidth){let a=active.getBoundingClientRect(),n=navEl.getBoundingClientRect();if(a.right>n.right)navEl.scrollLeft+=a.right-n.right+8;}
}
function workEmployeeChoices(){return people().filter(p=>personTeams(p).some(id=>teamMatches(teamFilter,id))).slice().sort((a,b)=>a.name.localeCompare(b.name))}
function workEmployeeOptions(){let employees=workEmployeeChoices();if(workEmployeeFilter!=='All'&&!employees.some(p=>String(p.id)===workEmployeeFilter))workEmployeeFilter='All';return options([['All','All members'],...employees.map(p=>[p.id,personLabel(p)])],workEmployeeFilter)}
function filtered(){return works().filter(t=>{let p=person(t.emp);return !t.studentOut&&(workEmployeeFilter==='All'||String(t.emp)===workEmployeeFilter)&&(teamMatches(teamFilter,workTeam(t)))&&(statusFilter==='All'||t.status===statusFilter||statusFilter==='High Priority'&&!t.special&&t.priority==='High'||statusFilter==='Special Day'&&t.special||statusFilter==='Overdue'&&t.status!=='Completed'&&t.date&&t.date<relative(0))&&(t.title+' '+p?.name+' '+team(workTeam(t))?.name).toLowerCase().includes(query.toLowerCase())})}
function showModal(html){if(modal.open)modal.close();modal.innerHTML=html;if(previewMode&&role.startsWith('lead:'))modal.querySelectorAll('[type=submit],[data-delete],[data-approve],[data-request-changes]').forEach(el=>el.disabled=true);modal.showModal()}
function modalHead(s){return '<div class="modal-head"><h2>'+esc(s)+'</h2><button data-close aria-label="Close">×</button></div>'}
const briefReferences=t=>Array.isArray(t?.references)?t.references:t?.file?.fileId?[t.file]:[];
function referenceUrl(t,f,preview=false){return '/api/file?id='+encodeURIComponent(t.id)+'&kind=reference&refId='+encodeURIComponent(f.fileId)+(preview?'&preview=1':'')}
function urlList(item,ref=false){
 const list=ref?item?.refLinks:item?.links;
 return (list?.length?list:[ref?item?.ref:item?.link]).map(safeLink).filter(Boolean);
}
function linkButtons(item,ref=false){
 const list=urlList(item,ref);
 return list.map((href,i)=>'<a class="button-link" target="_blank" rel="noopener noreferrer" href="'+esc(href)+'">Open '+(ref?'reference':'work')+' link'+(list.length>1?' '+(i+1):'')+'</a>').join(' ');
}
function messageLinks(text){
 return text.split(/(https:\/\/[^\s<>"']+)/ig).map((part,i)=>i%2&&safeLink(part)?'<a style="color:inherit;text-decoration:underline;overflow-wrap:anywhere" rel="noopener noreferrer" target="_blank" href="'+esc(safeLink(part))+'">'+esc(part)+'</a>':esc(part)).join('');
}
function referenceCards(t){let files=briefReferences(t),link=safeLink(t.ref);return '<div class="brief-reference"><h3>Photos &amp; references</h3>'+linkButtons(t,true)+(files.length?'<div class="brief-files">'+files.map(f=>'<article class="brief-file">'+(['image/png','image/jpeg','image/webp','image/gif','image/avif'].includes(f.type)&&!(f.size>20*1024*1024)?'<a href="'+esc(referenceUrl(t,f,true))+'" target="_blank" rel="noopener noreferrer"><img src="'+esc(referenceUrl(t,f,true))+'" alt="'+esc(f.name)+'" loading="lazy"></a>':'<div class="brief-file-symbol" aria-hidden="true">▤</div>')+'<strong>'+esc(f.name)+'</strong><small>'+esc(fileSizeLabel(f.size))+'</small>'+(f.size>20*1024*1024?'<button data-large-download="'+t.id+'" data-reference data-file="'+esc(f.fileId)+'">Download</button>':'<a class="button-link" href="'+esc(referenceUrl(t,f))+'" download>Download</a>')+'</article>').join('')+'</div>':!link?'<p class="note">No reference attached.</p>':'')+'</div>'}
function referenceEditFields(t){let files=briefReferences(t);return '<div class="brief-edit-box field full"><label class="field">Content<textarea name="desc" rows="5" placeholder="Poster copy, brief, instructions…">'+esc(t?.desc||'')+'</textarea></label><h3>Photos &amp; references</h3><label class="field">Attach photos or reference files<input name="file" type="file" multiple accept="image/*,video/*,.pdf,.txt,.zip,.psd,.ai,.prproj,.aep,.doc,.docx"><small class="note">Up to 8 files per work · up to 100 MB each.</small></label><label class="field">Reference URLs<textarea name="ref" rows="3" placeholder="One HTTPS URL per line">'+esc(urlList(t,true).join('\n'))+'</textarea></label>'+(files.length?'<div class="existing-references"><p class="note">Existing attachments (tick to remove):</p>'+files.map(f=>'<label class="check"><input type="checkbox" name="removeReferences" value="'+esc(f.fileId)+'"> Remove '+esc(f.name)+'</label>').join('')+'</div>':'')+'</div>'}
// Takes one uploaded file out of a work; the work stays open with the remaining files.
function removeUploadedFile(id,fileId){
 const t=task(id),f=submissionFiles(t?.submission).find(f=>f.fileId===fileId);if(!f||previewMode||!mayManageSubmission(t))return;
 confirmAction('Remove this file?','“'+(f.name||'Submitted work')+'” will be permanently removed from this work.',async()=>{
  if(await apiAction('removeSubmissionFile',{id:t.id,fileId})){notify('File removed');showSubmittedPreview(t.id)}
 },{no:'Cancel',yes:'Remove'});
}
function showSubmittedPreview(id){let t=task(id);if(!allowed(t)||!t.submission)return;let files=submissionFiles(t.submission),mayRemove=!previewMode&&mayManageSubmission(t),content=files.map((f,i)=>{let kind=submittedPreviewKind(f),url=esc(submissionUrl(t,f,true));return '<article class="submitted-file-item">'+(kind?'<div class="submitted-preview">'+(kind==='image'?'<img src="'+url+'" alt="'+esc(t.title)+' — '+esc(f.name)+'">':'<video controls playsinline preload="metadata" aria-label="'+esc(t.title)+'" src="'+url+'"></video>')+'</div>':'<div class="note">'+(f.size>20*1024*1024?'File is too large to preview':'File preview not supported')+'</div>')+'<p class="note">'+(files.length>1?(i+1)+' / '+files.length+' · ':'')+esc(f.name||'Submitted work')+'</p>'+(f.size>20*1024*1024?'<button data-large-download="'+t.id+'" data-file="'+esc(f.fileId)+'">Download work · '+fileSizeLabel(f.size)+'</button>':'<a class="button-link" href="'+esc(submissionUrl(t,f))+'" download>Download work</a>')+(mayRemove&&files.length>1?'<button class="danger" data-remove-upload="'+t.id+'" data-file="'+esc(f.fileId)+'" aria-label="Remove '+esc(f.name||'this file')+'">Remove this file</button>':'')+'</article>'}).join(''),link=safeLink(t.submission.link);showModal(modalHead(t.studentOut?batchLabel(t):t.title)+(files.length>1?'<div class="slides"><div class="submitted-file-list" tabindex="0" role="group" aria-label="'+files.length+' files">'+content+'</div><button type="button" class="slide-button" data-slide="-1" aria-label="Previous" disabled>‹</button><button type="button" class="slide-button next" data-slide="1" aria-label="Next">›</button></div>':'<div class="submitted-file-list">'+content+'</div>')+linkButtons(t.submission)+submissionSection(t,{showActions:false})+'<div class="actions">'+(mayRemove?'<button class="danger" data-remove-uploaded="'+t.id+'">Remove uploaded work</button>':'')+'<button data-close>Close</button></div>')}
function galleryEditFiles(t){
 let files=submissionFiles(t.submission);if(!files.length)return '<p class="note">No submitted files.</p>';
 return '<strong>Submitted files</strong><div class="gallery-edit-files">'+files.map(f=>{let kind=submittedPreviewKind(f),url=esc(submissionUrl(t,f,true)),last=files.length===1&&!t.submission.link;return '<article class="gallery-edit-file"><div class="gallery-edit-thumb">'+(kind==='image'?'<img src="'+url+'" alt="'+esc(f.name)+'" loading="lazy">':kind==='video'?'<video src="'+url+'" muted playsinline preload="metadata" aria-label="'+esc(f.name)+'"></video>':'<span>▤</span>')+'</div><strong>'+esc(f.name)+'</strong><button type="button" class="danger" data-file-remove>Remove</button><div class="file-remove-confirm" hidden><p>'+(last?(t.studentOut?'Remove final file? This student out will be deleted.':'Remove final file? The work becomes Pending and unsaved edits will be discarded.'):'Remove this file permanently?')+'</p><div class="file-remove-actions"><button type="button" data-file-no>No</button><button type="button" class="danger" data-file-yes="'+esc(f.fileId)+'">Yes</button></div></div></article>'}).join('')+'</div>'
}
function toggleFileRemoval(button,show){let card=button.closest('.gallery-edit-file');if(!card)return;card.querySelector('[data-file-remove]').hidden=show;card.querySelector('.file-remove-confirm').hidden=!show;if(show)card.querySelector('[data-file-no]')?.focus();else card.querySelector('[data-file-remove]')?.focus()}
async function removeGalleryFile(button){
 let form=button.closest('#galleryEditForm'),t=task(form?.dataset.id);if(!form||previewMode||!mayManageSubmission(t))return;
 let fileId=button.dataset.fileYes;if(!submissionFiles(t.submission).some(f=>f.fileId===fileId))return;
 let card=button.closest('.gallery-edit-file'),no=card.querySelector('[data-file-no]');button.disabled=true;no.disabled=true;
 if(await apiAction('removeSubmissionFile',{id:t.id,fileId})){
  let updated=task(t.id);if(!updated?.submission){modal.close();notify(t.studentOut?'Student out deleted':'File removed. Work is now Pending.')}else{form.querySelector('#galleryEditFiles').innerHTML=galleryEditFiles(updated);notify('File removed')}
 }else{button.disabled=false;no.disabled=false}
}
function editGallerySubmission(id){let t=task(id);if(previewMode||!mayManageSubmission(t))return;let s=t.submission,files=submissionFiles(s);showModal(modalHead('Edit submission')+'<form id="galleryEditForm" data-id="'+t.id+'" class="submission-form"><label class="field">'+(t.studentOut?'Batch':'Work name')+'<input name="title" maxlength="150" required value="'+esc(t.title)+'"></label>'+'<div id="galleryEditFiles" class="existing-references">'+galleryEditFiles(t)+'</div>'+'<label class="field">Add files<input type="file" name="output" '+(multiSubmission(t)?'multiple ':'')+'accept="image/*,video/*,.pdf,.psd,.ai,.eps,.svg,.zip,.indd,.fig,.webp,.mp4,.mov,.prproj,.aep,.webm"></label><small class="note">'+(multiSubmission(t)?'Up to 12 files':'One file')+' · up to 500 MB each</small><label class="field">Work URLs<textarea name="link" rows="3" placeholder="https://…">'+esc(urlList(s).join('\n'))+'</textarea><small class="note">One HTTPS link per line, up to 12. Give the team access before submitting.</small></label>'+(ownAllowed(t)?ownConceptField(t.ownConcept):'')+'<label class="field">Submission notes<textarea name="notes" maxlength="1000" rows="3">'+esc(s.notes||'')+'</textarea></label><div class="actions"><button type="button" data-close>Cancel</button><button type="submit" class="primary">Save changes</button></div></form>')}
function deleteGallerySubmission(id){let t=task(id);if(previewMode||!mayManageSubmission(t))return;confirmAction(t.studentOut?'Delete student out?':'Delete submission?',t.studentOut?'This upload will be removed and will no longer count towards the target.':'The uploaded files will be removed. The assigned work will remain and become Pending.',async()=>{if(await apiAction('deleteSubmission',{id:t.id}))notify('Submission deleted')},{no:'No',yes:'Yes'})}
function showSubmission(id){let t=task(id);if(!allowed(t))return;showModal(modalHead(t.title)+submissionSection(t)+'<div class="actions"><button data-close>Close</button></div>')}
const ownAllowed=t=>!!t&&!t.studentOut&&t.workType!=='Thumbnail';
function ownConceptField(checked=false,hidden=false){return '<label class="check full own-check" '+(hidden?'hidden':'')+'><input type="checkbox" name="ownConcept" '+(checked?'checked':'')+'> Own concept</label>'}
function workTypeFields(selected='',required=false){return '<fieldset class="work-type field full"><legend>Work type</legend><div class="work-type-options">'+['Poster','Carousel','Thumbnail'].map(type=>'<label class="work-type-option"><input type="radio" name="workType" value="'+type+'" '+(selected===type?'checked ':'')+(required?'required':'')+'><span>'+type+'</span></label>').join('')+'</div></fieldset>'}
function combinedTypeFields(teamId,selected='',required=false){return '<div id="combinedWorkType" class="full">'+(teamId&&deptOf(team(teamId))==='design'?workTypeFields(selected,required):'')+'</div>'}
function updateCombinedWorkType(tid,required){
 let special=$('#specialDayOption');
 if(special){let poster=tid&&deptOf(team(tid))==='design';special.style.display=poster?'':'none';if(!poster)special.querySelector('input').checked=false}
 let target=$('#combinedWorkType');if(!target)return;let previous=target.querySelector('[name=workType]:checked')?.value||'';target.innerHTML=tid&&deptOf(team(tid))==='design'?workTypeFields(previous,required):''}
function assign(id){return openAssignment(id,personId,teamId,relative(0))}
function openAssignment(id,personId,teamId,workDay){
 if(!canAssign())return;
 let t=task(id);if(t&&!allowed(t))return;
 if(t){editAssignment(t.id);return}
 let tt=teams().filter(t=>!role.startsWith('lead:')||ownStudio(t.id)),ps=people().filter(p=>personTeams(p).some(id=>tt.some(t=>t.id===id))),selected=ps.find(p=>p.id===Number(personId)),combined=activeDepartment==='all'&&teamId?groupedTeams(tt).find(t=>t.id===Number(teamId)):null;if(combined){ps=ps.filter(p=>personTeams(p).some(id=>teamMember(combined,id)));tt=tt.filter(t=>teamMember(combined,t.id))}let tid=(selected&&personTeams(selected).filter(id=>tt.some(t=>t.id===id)).length===1?personTeams(selected).find(id=>tt.some(t=>t.id===id)):null)||(!combined&&tt.find(t=>t.id===Number(teamId))?.id)||'';
 showModal(modalHead('Assign new work')+'<form id="assignForm" data-id=""><div class="form-grid"><label class="field full">Work name<input name="title" required maxlength="150" placeholder="e.g. Social media creative"></label><label class="field">Assign to<select name="emp" id="assignEmployee" required>'+options([['','Select member'],...ps.filter(p=>!tid||personTeams(p).includes(tid)).map(p=>[p.id,personLabel(p)])],selected?.id||'')+'</select></label><label class="field">Team<select id="assignTeam" name="team" required>'+options([['','Select team'],...tt.map(x=>[x.id,teamLabel(x)])],tid)+'</select></label><label class="field">Work date<input name="workDate" type="date" required value="'+esc(workDay)+'"></label>'+deadlineField()+(activeDepartment==='all'?combinedTypeFields(tid,'',true):activeDepartment==='design'?workTypeFields('',true):'')+(activeDepartment==='video'?'':'<label id="specialDayOption" class="check full special-check" '+(activeDepartment==='all'&&(!tid||deptOf(team(tid))!=='design')?'style="display:none"':'')+'><input type="checkbox" name="special"> Special Day Poster</label>')+ownConceptField()+videoField()+'<div id="workTeamTarget" class="full">'+workTargetSelect(tid,workDay)+'</div><div class="brief-edit-box field full"><label class="field">Content<textarea name="desc" required maxlength="4000" rows="6" placeholder="Write the work content or instructions…"></textarea></label><label class="field">Photos &amp; references<input name="file" type="file" multiple accept="image/*,video/*,.pdf,.txt,.zip,.psd,.ai,.prproj,.aep,.doc,.docx"><small class="note">Up to 8 files · up to 100 MB each</small></label><label class="field">Reference URLs<textarea name="ref" rows="3" placeholder="One HTTPS URL per line, up to 8"></textarea></label></div></div><div class="actions"><button type="button" data-close>Cancel</button><button class="primary" type="submit">Assign work</button></div></form>')
}
function editAssignment(id){if(!canAssign())return;let t=task(id);if(t&&(!allowed(t)||!canAssign(t)))return;let ps=people().filter(p=>!role.startsWith('lead:')||personTeams(p).some(ownStudio));let emp=t?.emp||personId||'';showModal(modalHead(t?'Edit work':'Assign new work')+'<form id="assignForm" data-id="'+(t?.id||'')+'"><div class="form-grid"><label class="field full">Work name<input required name="title" maxlength="150" value="'+esc(t?.title)+'" placeholder="'+(activeDepartment==='video'?'e.g. Instagram reel':'e.g. Social media poster')+'"></label><label class="field full">Assign to one member<select name="emp" id="assignEditEmployee" required>'+options([['','Select member'],...ps.filter(p=>personTeams(p).some(id=>deptOf(team(id))===deptOf(team(workTeam(t))))).map(p=>[p.id,personLabel(p)])],emp)+'</select></label><label class="field">Work date<input name="workDate" type="date" required value="'+esc(t?assignmentDay(t)||relative(0):relative(0))+'"></label>'+deadlineField(t)+'<label class="check full special-check"><input type="checkbox" name="special" '+(t?.special?'checked':'')+'> Special Day '+(activeDepartment==='all'?'Work':activeDepartment==='video'?'Video':'Poster')+'</label>'+(activeDepartment==='all'?combinedTypeFields(workTeam(t),t?.workType||'',false):activeDepartment==='design'||t?.workType?workTypeFields(t?.workType||''):'')+ownConceptField(t?.ownConcept)+videoField(t)+'<div id="workTeamTarget" class="full">'+(t?workTargetSelect(workTeam(t),assignmentDay(t),t.teamTarget):'')+'</div>'+referenceEditFields(t)+'</div><div class="actions">'+(t?'<button type="button" class="danger" data-delete="'+t.id+'">Delete work</button>':'')+'<button type="button" data-close>Cancel</button><button class="primary" type="submit">'+(t?'Save changes':'Assign work')+'</button></div></form>')}
function addExtraWork(){if(!isEmployee())return;let tt=teams(),tid=tt.length===1?tt[0].id:'';showModal(modalHead('Add extra work')+'<form id="extraWorkForm"><div class="form-grid"><label class="field full">Work name<input name="title" required maxlength="150" placeholder="e.g. Additional social media creative"></label>'+(tt.length>1?'<label class="field full">Department &amp; team<select name="teamId" id="extraTeam" required>'+options([['','Select team'],...tt.map(t=>[t.id,teamLabel(t)])],tid)+'</select></label>':'<input type="hidden" name="teamId" value="'+tid+'">')+'<label class="field full">Work date<input name="workDate" type="date" required value="'+esc(relative(0))+'"></label>'+(activeDepartment==='all'?combinedTypeFields(tid,'',true):activeDepartment==='design'?workTypeFields('',true):'')+ownConceptField()+'<label class="field full">Content<textarea name="desc" maxlength="4000" rows="4" placeholder="Work details (optional)"></textarea></label></div><p class="note">This work is added to your own account and is visible to your team leader.</p><div class="actions"><button type="button" data-close>Cancel</button><button class="primary" type="submit" '+(previewMode?'disabled':'')+'>'+(previewMode?'Preview only':'Add work')+'</button></div></form>')}
function detail(id){let t=task(id);if(!allowed(t))return;showModal(modalHead(t.title)+'<p class="brief-assigned"><strong>'+(t.extra?'Added By:':'Assigned By:')+'</strong> '+esc(t.by)+'</p>'+(t.date?'<p class="brief-assigned"><strong>Deadline:</strong> '+esc(fmt(t.date))+(t.status!=='Completed'&&t.date<relative(0)?' · Overdue':'')+'</p>':'')+(t.forVideoTitle?'<p class="brief-assigned"><strong>For video:</strong> '+esc(t.forVideoTitle)+'</p>':'')+(['Poster','Carousel','Thumbnail'].includes(t.workType)?'<p class="brief-assigned"><strong>Work type:</strong> '+esc(t.workType)+'</p>':'')+'<section class="brief-content"><h2>Content</h2><p class="brief-copy">'+esc(t.desc||'No content added yet.')+'</p>'+referenceCards(t)+'</section><div class="actions">'+(canAssign(t)?'<button class="primary" data-edit="'+t.id+'">Edit content</button>':'')+workChatButton(t)+'</div>');if(t.unseen===true&&isEmployee()&&!previewMode)void apiAction('seen',{id:t.id})}
function editPerson(id){if(!isAdmin())return;let p=person(id);showModal(modalHead(p?'Edit member':'Add member')+'<form id="personForm" data-id="'+(p?.id||'')+'"><div class="form-grid"><label class="field full">Member name<input name="name" required maxlength="80" value="'+esc(p?.name)+'"></label><label class="field full">Google login email<input name="email" type="email" value="'+esc(p?.email)+'" placeholder="name@example.com"><small class="note">Invite this same email to the private Site after saving.</small></label><label class="field full">Member photo – Google Drive link<input name="photoLink" type="url" value="'+esc(p?.photoLink||'')+'" placeholder="https://drive.google.com/file/d/…/view"><small class="note">Paste the share link to this member’s photo or photo folder. Google Drive permissions still apply.</small></label>'+['design','video'].map(dept=>'<label class="field full">'+deptName(dept)+' team<select name="membership">'+options([['','Not a member'],...allDb.teams.filter(t=>deptOf(t)===dept).map(t=>[t.id,t.name])],personTeams(p).find(id=>allDb.teams.some(t=>t.id===id&&deptOf(t)===dept))||(!p&&activeDepartment===dept?allDb.teams.find(t=>deptOf(t)===dept)?.id:''))+'</select></label>').join('')+'<label class="check full mentor-check"><input type="checkbox" name="mentor" '+(p?.mentor?'checked':'')+'><span><strong>Mentor</strong><small>Adds a Student Out target and a Student Out upload in Work Gallery.</small></span></label></div><div class="actions"><button type="button" data-close>Cancel</button><button class="primary">Save member</button></div></form>')}
function confirmAction(title,description,run,labels={no:'Cancel',yes:'Confirm'}){showModal(modalHead(title)+'<p>'+esc(description)+'</p><div class="actions"><button data-close autofocus>'+esc(labels.no)+'</button><button class="danger" id="confirmAction">'+esc(labels.yes)+'</button></div>');$('#confirmAction').onclick=()=>{modal.close();run()}}
function confirmWorkDelete(id){let t=task(id);if(!canAssign(t)||previewMode||!allowed(t))return;confirmAction('Delete work?','Delete “'+t.title+'”? This permanently removes the work and its uploaded files from the workspace.',async()=>{if(await apiAction('delete',{id:t.id}))notify('Work deleted')},{no:'No',yes:'Yes'})}
// The monthly PDF covers finished work only; the daily one also shows what is pending.
function monthlyReportGroups(daily=false){
 let scope=people().filter(p=>isEmployee()||reportEmployeeId==='All'||String(p.id)===reportEmployeeId),ts=reportWorks(),outs=daily?[]:reportStudentOuts();
 return scope.map(p=>({emp:p.id,name:p.name,teamName:membershipLabel(p),mentor:!!p.mentor,students:outs.filter(t=>t.emp===p.id).sort((a,b)=>String(assignmentDay(a)).localeCompare(String(assignmentDay(b)))||a.id-b.id),items:ts.filter(t=>t.emp===p.id&&(daily||t.status==='Completed')).sort((a,b)=>String(assignmentDay(a)).localeCompare(String(assignmentDay(b)))||a.id-b.id)}));
}
function buildReportPdf(pages){
 const parts=[],offsets=[0],encoder=new TextEncoder();let offset=0;
 const write=value=>{let bytes=typeof value==='string'?encoder.encode(value):value;parts.push(bytes);offset+=bytes.byteLength};
 const obj=(id,content)=>{offsets[id]=offset;write(id+' 0 obj\n');write(content);write('\nendobj\n')};
 write('%PDF-1.4\n');
 obj(1,'<< /Type /Catalog /Pages 2 0 R >>');
 obj(2,'<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');
 pages.forEach((page,i)=>{
  let id=3+i*3,cmd='q\n595.28 0 0 841.89 0 0 cm\n/Im0 Do\nQ\n';
  obj(id,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 '+(id+1)+' 0 R >> >> /Contents '+(id+2)+' 0 R >>');
  offsets[id+1]=offset;write((id+1)+' 0 obj\n<< /Type /XObject /Subtype /Image /Width '+page.width+' /Height '+page.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+page.bytes.byteLength+' >>\nstream\n');write(page.bytes);write('\nendstream\nendobj\n');
  obj(id+2,'<< /Length '+encoder.encode(cmd).byteLength+' >>\nstream\n'+cmd+'endstream');
 });
 let xref=offset;write('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');for(let i=1;i<offsets.length;i++)write(String(offsets[i]).padStart(10,'0')+' 00000 n \n');write('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
 return new Blob(parts,{type:'application/pdf'});
}
async function monthlyPreview(t,f=t.submission){
 let kind=submittedPreviewKind(f);if(!kind)return null;
 const url=submissionUrl(t,f,true);
 return new Promise(resolve=>{
  let done=false,media=kind==='image'?new Image():document.createElement('video');
  const finish=ok=>{if(done)return;done=true;clearTimeout(timer);resolve(ok?media:null)};
  let timer=setTimeout(()=>finish(false),12000);
  media.onerror=()=>finish(false);
  if(kind==='image')media.onload=()=>finish(true);
  else{media.muted=true;media.preload='auto';media.playsInline=true;media.onloadeddata=()=>finish(true)}
  media.src=url;
 });
}
async function makeMonthlyReport(groups,month,onProgress=()=>{}){
 const pages=[],W=1190,H=1684,M=80,END=H-120;
 const daily=month.length===10,monthLabel=daily?fmt(month):new Date(month+'-01T12:00:00').toLocaleDateString('en-IN',{month:'long',year:'numeric'});
 let c,ctx,y,group,pageNo=0,completed=0,total=groups.reduce((n,g)=>n+g.items.length+(g.students||[]).length,0);
 const font=(size,bold=false)=>{ctx.font=(bold?'700 ':'400 ')+size+'px Arial, sans-serif'};
 const text=(value,x,top,size=26,bold=false,color='#272723')=>{font(size,bold);ctx.fillStyle=color;ctx.fillText(String(value??''),x,top)};
 const rect=(x,top,w,h,color)=>{ctx.fillStyle=color;ctx.fillRect(x,top,w,h)};
 function lines(value,width,size,bold=false){
  font(size,bold);const result=[];let line='';
  for(let word of String(value??'').trim().split(/\s+/)){
   if(ctx.measureText(line+(line?' ':'')+word).width<=width){line+=(line?' ':'')+word;continue}
   if(line){result.push(line);line=''}
   for(let ch of Array.from(word)){if(line&&ctx.measureText(line+ch).width>width){result.push(line);line=''}line+=ch}
  }
  if(line||!result.length)result.push(line);return result;
 }
 function writeLines(ls,x,top,size,bold=false,color='#272723',leading=size*1.25){ls.forEach((l,i)=>text(l,x,top+i*leading,size,bold,color));return ls.length*leading}
 function start(section,first=false){
  c=document.createElement('canvas');c.width=W;c.height=H;ctx=c.getContext('2d');ctx.textBaseline='top';
  rect(0,0,W,H,'#fcfbf8');rect(0,0,W,16,'#b8e5d5');
  y=M;
  if(first){
   text('MEDIA HUB',M,56,24,true);text(daily?'DAILY WORK REPORT':'MONTHLY WORK REPORT',M,98,24,true,'#655784');
   y=165;
   y+=writeLines(lines(group.name,W-2*M,64,true),M,y,64,true,'#302a3e')+18;
   y+=writeLines(lines([monthLabel,group.teamName].filter(Boolean).join('  ·  '),W-2*M,27),M,y,27,false,'#625f5a')+36;
  }
  if(section){text(section,M,y,34,true);y+=58}
 }
 async function save(){
  text('Page '+(++pageNo),W-180,H-70,20,false,'#716c66');
  const blob=await new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(new Error('Unable to create report page')),'image/jpeg',0.89));
  pages.push({width:W,height:H,bytes:new Uint8Array(await blob.arrayBuffer())});c.width=1;c.height=1;
 }
 const type=t=>[t.workType,t.ownConcept?'Own concept':'',t.special?'Special day':'',t.extra?'Extra work':''].filter(Boolean).join(' · ');
 for(group of groups){
  const works=group.items,students=group.students||[];
  start('',true);
  text('Work overview',M,y,34,true);y+=56;
  const types=typeGroups(works,[person(group.emp)].filter(Boolean)),ownWork=types.filter(([name])=>name.startsWith('Own Concept')).flatMap(([,list])=>list);
  const cards=daily?[['Total works',stat(works),'#ded6f3'],['Pending',stat(works,'Pending'),'#f9dfc0'],['Completed',stat(works,'Completed'),'#bce7d8'],['Extra work',stat(works.filter(t=>t.extra)),'#eed4d8']]:
   [['Total works',stat(works),'#ded6f3'],['Own concept',stat(ownWork),'#f9dfc0'],...types.filter(([name])=>!name.startsWith('Own Concept')).map(([name,list])=>[name,stat(list),({Poster:'#bce7d8',Carousel:'#eed4d8',Thumbnail:'#f3e6b8'})[name]||'#dfe7d2']),...(group.mentor||students.length?[['Students out',studentOutTotal(students),'#cfe3f8']]:[])];
  const gapX=cards.length>5?12:18,cw=(W-2*M-(cards.length-1)*gapX)/cards.length,pad=cards.length>5?12:18,size=cards.length>6?15:cards.length>5?19:21;
  cards.forEach(([label,count,color],i)=>{let x=M+i*(cw+gapX);rect(x,y,cw,134,color);text(label,x+pad,y+20,size,true);text(count,x+pad,y+57,47,true)});y+=daily?152:186;
  if(daily&&types.length){
   const tw=(W-2*M-(types.length-1)*14)/types.length;
   types.forEach(([name,list],i)=>{let x=M+i*(tw+14);rect(x,y,tw,112,'#efece6');const used=writeLines(lines(name,tw-24,18,true).slice(0,2),x+14,y+14,18,true,'#4d4943',22);text(stat(list),x+14,y+14+Math.max(used,30)+4,34,true)});y+=158;
  }
  if(!daily){
   const progress=targetNumbers(targetPersonPlan(group.emp,month));
   rect(M,y,W-2*M,88,'#ede9f8');
   text('Monthly target',M+22,y+29,26,true,'#503e78');
   if(progress){
    text('Total target: '+progress.goal,M+330,y+29,26,true);
    text('Completed: '+progress.done,M+674,y+29,26,true,'#166048');
   }else text('Not set',M+330,y+29,26,false,'#625f5a');
   y+=130;
  }
  const parts=[{ts:works,name:'Work'},...(students.length?[{ts:students,name:'Students out'}]:[])];
  for(const {ts,name:part} of parts){
  if(ts===works){text('Work list',M,y,34,true);y+=60}else start(part+' list');
  if(!ts.length){text(daily?'No works recorded for this date.':'No completed works for this month.',M,y,27,false,'#625f5a');await save();continue}
  for(let i=0;i<ts.length;i++){
   let t=ts[i],name=lines((i+1)+'. '+(t.studentOut?batchLabel(t):t.title),760,27,true),meta=lines([fmt(assignmentDay(t)),type(t),t.studentOut?t.submission.notes:''].filter(Boolean).join('  ·  '),760,22);
   let h=Math.max(96,name.length*34+meta.length*28+34);
   if(y+h>END){await save();start(part+' list — continued')}
   rect(M,y,W-2*M,h,i%2?'#f1eee9':'#ffffff');
   writeLines(name,M+20,y+14,27,true,'#272723',34);
   writeLines(meta,M+20,y+18+name.length*34,22,false,'#625f5a',28);
   text(t.studentOut?studentOutCount(t)+' out':t.status,W-M-180,y+18,24,true,t.status==='Completed'?'#24644c':'#825414');
   y+=h+4;
  }
  await save();
  start(part+' gallery');
  for(let i=0;i<ts.length;i++){
   let t=ts[i],files=submissionFiles(t.submission),items=files.length?files:[null],perRow=t.studentOut?2:Math.max(2,items.length),gap=perRow>2?12:26,w=(W-2*M-gap*(perRow-1))/perRow,ih=Math.min(440,Math.round(w*1.25)+24),inset=w<220?5:12,named=perRow<4;
   let title=lines((i+1)+'. '+(t.studentOut?batchLabel(t):t.title),W-2*M,29,true),meta=lines([fmt(assignmentDay(t)),t.status,type(t),files.length>1?files.length+' submitted files':''].filter(Boolean).join(' · '),W-2*M,21);
   // All slides of a carousel stay together in one row.
   for(let k=0;k<items.length;k+=perRow){
    let pair=items.slice(k,k+perRow),headH=title.length*37+meta.length*27+20,h=ih+(named?75:34);
    if(y+headH+h>END){await save();start(part+' gallery — continued')}
    writeLines(title,M,y,29,true,'#272723',37);
    writeLines(meta,M,y+title.length*37,21,false,'#625f5a',27);y+=headH;
    const images=await Promise.all(pair.map(f=>monthlyPreview(t,f)));
    for(let j=0;j<pair.length;j++){
     let f=pair[j],x=M+j*(w+gap);
     rect(x,y,w,h,'#f1eee9');rect(x+inset,y+inset,w-2*inset,ih-2*inset,'#e7e2dc');
     let img=images[j];
     if(img){
      let iw=img.naturalWidth||img.videoWidth,hh=img.naturalHeight||img.videoHeight,scale=Math.min((w-2*inset-(named?8:0))/iw,(ih-2*inset-(named?8:0))/hh);
      if(iw&&hh)ctx.drawImage(img,x+(w-iw*scale)/2,y+(ih-hh*scale)/2,iw*scale,hh*scale);else img=null;
     }
     if(!img){let msg=!t.submission?'No submission yet':submittedPreviewKind(f)?'Preview unavailable':f?.fileId?'File preview not supported':'External work link';const size=named?24:13,side=named?30:8;writeLines(lines(msg,w-2*side,size,true),x+side,y+ih/2-(named?35:24),size,true,'#625f5a')}
     let label=(files.length>1?'File '+(k+j+1)+' of '+files.length+' · ':'')+(f?.name||'');
     if(named)writeLines(lines(label,w-40,20).slice(0,2),x+20,y+ih+10,20,false,'#625f5a',25);else text(k+j+1,x+inset+2,y+ih+6,18,true,'#625f5a');
     if(img?.tagName==='VIDEO'){img.pause();img.removeAttribute('src');img.load()}
    }
    y+=h+28;
   }
   onProgress(++completed,total);
  }
  await save();
  }
 }
 return buildReportPdf(pages);
}
async function exportMonthlyReport(button){
 if(monthlyExportBusy)return;
 const daily=reportMode==='daily',label=daily?'Daily':'Monthly';
 let groups=monthlyReportGroups(daily),month=reportPeriod();if(!month){notify('Select a date first');return}if(!groups.length){notify('No members to export');return}
 if(daily){
  const active=groups.filter(g=>g.items.length);
  groups=active.length?active:[{name:groups.length===1?groups[0].name:'All members',teamName:'',items:[]}];
 }
 monthlyExportBusy=true;button.disabled=true;button.textContent='Preparing PDF…';
 try{
  let pdf=await makeMonthlyReport(groups,month,(done,total)=>{let b=document.querySelector('[data-export]');if(b&&page==='Reports'&&reportPeriod()===month)b.textContent='Preparing PDF '+done+'/'+total+'…'});
  let url=URL.createObjectURL(pdf),a=document.createElement('a');
  let name=groups.length===1?groups[0].name.replace(/[\\/:*?"<>|]/g,'-').trim():'All members';
  a.href=url;a.download=label+' Report - '+name+' - '+month+'.pdf';a.textContent='Download '+label+' PDF · '+month;
  a.className='button-link';a.dataset.reportReady='';
  const toolbar=document.querySelector('.report-toolbar');
  if(toolbar&&reportPeriod()===month){
   toolbar.querySelector('[data-report-ready]')?.remove();toolbar.append(a);
  }else document.body.append(a);
  a.click();if(!toolbar?.contains(a))a.remove();
  setTimeout(()=>{a.remove();URL.revokeObjectURL(url)},120000);notify(label+' report PDF ready');
 }catch(e){console.error(e);notify('Could not create PDF. Please try again.')}
 finally{monthlyExportBusy=false;if(page==='Reports'){let b=document.querySelector('[data-export]');if(b){b.disabled=false;b.textContent=reportMode==='daily'?'Export daily PDF':'Export Monthly Report'}}}
}
function csv(){let rows=[['Work',isEmployee()?'Assigned to':'Member','Team','Assigned by','Work date','Deadline','Priority','Status','Special day','Extra work'],...(page==='Reports'?reportWorks():works().filter(t=>!t.studentOut)).map(t=>[t.title,person(t.emp)?.name,team(workTeam(t))?.name,t.by,assignmentDay(t),t.date,t.priority,t.status,t.special?'Yes':'No',t.extra?'Yes':'No'])];let s=rows.map(row=>row.map(v=>'"'+String(v??'').replace(/^[=+\-@]/,"'$&").replace(/"/g,'""')+'"').join(',')).join('\n');let u=URL.createObjectURL(new Blob([s],{type:'text/csv'}));let a=document.createElement('a');a.href=u;a.download='design-hub-'+(page==='Reports'?reportMode+'-'+reportPeriod():'works')+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
document.addEventListener('click',async e=>{let b=e.target.closest('button');if(!b){let card=e.target.closest('[data-gallery-card]');if(card&&!e.target.closest('a'))showSubmittedPreview(card.dataset.galleryCard);return}let d=b.dataset;
if(d.newGroup!==undefined)return newChatGroup();if(d.emojiOpen!==undefined)return openEmojiPicker(b);if(d.msg){
 const msg=chatMessages.find(x=>x.id===Number(d.msg));if(!msg)return;
 if(d.popup)showMessageMenu(b,msg,d.popup);else if(d.chatEmoji)await changeMessage(msg,'react',d.chatEmoji);
 return;
}
if(d.pinJump){
 const thread=chatThread;
 while(chatHasOlder&&!chatLoading&&thread===chatThread&&!$('#bubble-'+d.pinJump)){
  const first=chatMessages[0]?.id;await loadChatMessages(true,true);if(first===chatMessages[0]?.id)break;
 }
 if(thread===chatThread)$('#bubble-'+d.pinJump)?.scrollIntoView({block:'center'});
 return;
}
if(d.signOut!==undefined){
 const confirmBox=document.createElement('dialog');
 confirmBox.setAttribute('aria-labelledby','signOutQuestion');
 confirmBox.innerHTML='<h2 id="signOutQuestion">Are you sure you want to sign out?</h2><div class="actions"><button type="button" autofocus>No</button><a class="button-link primary" href="/signout-with-google?return_to='+(employeePortal?'%2Femployee%2F':'%2F')+'" target="_top">Yes</a></div>';
 confirmBox.querySelector('button').onclick=()=>confirmBox.close();
 confirmBox.onclose=()=>confirmBox.remove();
 document.body.append(confirmBox);confirmBox.showModal();return;
}
if(d.phoneMenu!==undefined){
 const drawer=document.createElement('dialog');
 drawer.className='phone-drawer';drawer.setAttribute('aria-label','Workspace menu');
 drawer.innerHTML='<header><strong>MEDIA HUB</strong><button aria-label="Close menu" autofocus>×</button></header>'+departmentSwitch()+'<nav aria-label="Workspace sections"><small>WORKSPACE</small>'+sidebarNavigation(isEmployee(),isAdmin(),page,unseenWorks().length,'drawer')+'</nav>'+app.querySelector('.live-account').outerHTML;
 drawer.querySelector('.live-account').append(app.querySelector('.sidebar-bottom [data-sign-out]').cloneNode(true));
 app.append(drawer);
 drawer.addEventListener('click',event=>{if(event.target.closest('button')||event.clientX>drawer.getBoundingClientRect().right)drawer.close()});
 drawer.onclose=()=>drawer.remove();
 drawer.showModal();updateCounts();return;
}
if(d.boardDay){boardDay='';boardDays=7;render()}
else if(d.boardAssign){
 const member=Number(d.boardAssign);
 if(isEmployee())return;
 if(!person(member))switchDepartment('all');
 const p=person(member);
 if(p&&personTeams(p).some(id=>isAdmin()||ownStudio(id)))openAssignment(undefined,member,null,d.workDay);
}else if(d.boardMore!==undefined){boardDays+=7;render()}
else if(d.phoneAlerts!==undefined)showNotifications();
else if(d.noticeChat){
 modal.close();
 if(page==='Chat')selectChatThread(d.noticeChat);
 else{chatScope=accountRole+':'+activeDepartment;chatThread=d.noticeChat;chatMessages=[];chatDirectory=null;chatReadVersion++;goto('Chat')}
}else if(d.targetRowAdd!==undefined){$('#teamTargetRows').insertAdjacentHTML('beforeend',teamTargetRow());$('#teamTargetRows .team-target-row:last-child input').focus()}else if(d.targetRowRemove!==undefined){const row=b.closest('.team-target-row');if(row.parentElement.children.length>1)row.remove();else row.querySelectorAll('input').forEach(i=>i.value='')}else if(d.teamTarget!==undefined){teamTargetDialog(d.teamTarget,d.studio)}else if((d.workPreview||d.detail)&&!task(d.workPreview||d.detail)&&allDb.tasks.some(t=>t.id===Number(d.workPreview||d.detail))){
 // The target and posting pages list both departments; the other one's work opens under All.
 borrowDepartment('all');
 if(d.workPreview)showSubmittedPreview(d.workPreview);else detail(d.detail);
}else if(d.loadMore!==undefined){showMore()}else if(d.startFresh!==undefined){startFreshDialog()}else if(d.freshBackup!==undefined){downloadBackup()}else if(d.removeUpload){removeUploadedFile(d.removeUpload,d.file)}else if(d.removeUploaded){deleteGallerySubmission(d.removeUploaded)}else if(d.postWork){postDialog(d.postWork)}else if(d.unpost){if(await apiAction('posting',{id:Number(d.unpost),step:'posted',done:false})){modal.close();notify('Marked as not posted')}}else if(d.videoThumbnail){videoThumbnailDialog(d.videoThumbnail)}else if(d.newThumbnail){assignThumbnail(d.newThumbnail)}else if(d.clearThumbnail){if(await apiAction('videoThumbnail',{id:Number(d.clearThumbnail),work:0})){modal.close();notify('Thumbnail removed')}}else if(d.postingView){postingVideo=d.postingView==='video';render()}else if(d.teamLinked!==undefined){teamLinkedDialog(d.teamLinked)}else if(d.teamTargetWorks){teamTargetWorksDialog(d.teamTargetWorks)}else if(d.teamTargetCopy){if(await apiAction('teamTargetCopy',{month:targetMonth,from:d.teamTargetCopy}))notify('Team targets copied')}else if(d.teamTargetDelete){const t=teamTargetItems().find(t=>t.id===Number(d.teamTargetDelete));if(t)confirmAction('Delete team target?','“'+t.name+'” will be removed from '+monthTitle(t.month)+'.',async()=>{if(await apiAction('teamTargetDelete',{id:t.id}))notify('Team target deleted')},{no:'Cancel',yes:'Delete'})}else if(d.teamSheet){openTeamSheet(d.teamSheet)}else if(d.targetPage){targetMonth=d.targetPage;goto('Monthly Targets')}else if(d.targetConfig){configureTargetDialog(d.targetConfig)}else if(d.targetEntries){targetEntriesDialog(d.targetEntries)}else if(d.galleryClearDate!==undefined)setGalleryDate('');else if(d.messageAssigner!==undefined)await messageAssigner(d.messageAssigner,b);else if(d.extraWork!==undefined)addExtraWork();else if(d.newWorks!==undefined)showNewWorks();else if(d.overviewFilter)showOverview(d.overviewFilter);else if(d.toggleWork){let overview=b.closest('[data-overview-view]')?.dataset.overviewView,where=d.statusOrigin;b.disabled=true;let ok=await updateStatus(d.toggleWork,d.nextStatus);if(ok&&where==='detail')detail(d.toggleWork);else if(ok&&overview)showOverview(overview);else if(!ok)b.disabled=previewMode}else if(d.resourceAdd!==undefined)editResource();else if(d.resourceEdit)editResource(d.resourceEdit);else if(d.resourceCopy)copyResource(d.resourceCopy);else if(d.resourceDelete&&isAdmin()&&!previewMode){let r=resources().find(a=>a.id===Number(d.resourceDelete));if(r)confirmAction('Remove element?',r.title+' will be removed from this library, not deleted from Google Drive.',async()=>{if(await apiAction('removeResource',{id:r.id}))notify('Element removed')})}else if(d.askOpen!==undefined){askOpen=true;drawAskWidget();$('#askInput')?.focus()}else if(d.askClose!==undefined){askOpen=false;drawAskWidget();$('[data-ask-open]')?.focus()}else if(d.askReset!==undefined){askGeneration++;askBusy=false;askMessages=[];drawAskHistory()}else if(d.directory){openDirectory(directoryMatches($('#askInput').value).find(c=>c.type+':'+c.id===d.directory))}else if(d.askQuery!==undefined)sendAsk(d.askQuery);else if(d.deleteMessage)await deleteSentMessage(Number(d.deleteMessage));else if(d.forwardMessage)forwardDialog(Number(d.forwardMessage));else if(d.pickFile!==undefined&&!chatVoice&&!chatSending){let input=$('#chatForm [name=attachment]');input.accept=d.pickFile;input.click()}else if(d.clearFile!==undefined&&!chatSending){const input=$('#chatForm [name=attachment]');input.value='';input.onchange()}else if(d.chatVoice!==undefined)startChatVoice();else if(d.voicePause!==undefined)toggleRecording();else if(d.voiceSend!==undefined&&chatVoice){chatVoice.sendNow=true;stopChatVoice()}else if(d.voiceStop!==undefined)stopChatVoice();else if(d.voiceCancel!==undefined)cancelChatVoice();else if(d.chatBack!==undefined)selectChatThread('');else if(d.chatThread)selectChatThread(d.chatThread);else if(d.chatOlder!==undefined)loadChatMessages(true,true);else if(d.chatRefresh!==undefined)loadChatMessages(false,true);else if(d.chatRetry!==undefined)loadChatDirectory();else if(d.department)switchDepartment(d.department);else if(d.toggleTheme!==undefined)toggleTheme();else if(d.refresh!==undefined)await refreshWorkspace(b);else if(d.copyEmployee!==undefined){try{await navigator.clipboard.writeText(location.origin+'/employee/');notify('Member portal link copied')}catch{notify(location.origin+'/employee/')}}else if(d.copyIncharge!==undefined){const url=location.origin+'/?portal=incharge';try{await navigator.clipboard.writeText(url);notify('Incharge link copied')}catch{notify(url)}}else if(d.copyLink!==undefined){try{await navigator.clipboard.writeText(location.origin);notify('Website link copied')}catch{notify(location.origin)}}else if(d.close!==undefined)modal.close();else if(d.fileRemove!==undefined)toggleFileRemoval(b,true);else if(d.fileNo!==undefined)toggleFileRemoval(b,false);else if(d.fileYes)await removeGalleryFile(b);else if(d.instagram)await postOnInstagram(d.instagram);else if(d.instagramShare!==undefined)await shareToInstagram();else if(d.galleryDownload)await downloadGalleryWork(d.galleryDownload,b);else if(d.galleryEdit)editGallerySubmission(d.galleryEdit);else if(d.galleryDelete)deleteGallerySubmission(d.galleryDelete);else if(d.headAdd!==undefined)editHead('');else if(d.headRemove)editHead(d.headRemove);else if(d.galleryType){galleryType=d.galleryType;document.querySelectorAll('[data-gallery-type]').forEach(b=>{const on=b.dataset.galleryType===galleryType;b.classList.toggle('primary',on);b.setAttribute('aria-pressed',on)});refreshGallery()}else if(d.galleryMode){galleryMode=d.galleryMode;galleryQuery='';galleryEmployee='All';galleryDate='';render();$('[data-gallery-mode="'+galleryMode+'"]')?.focus()}else if(d.slide){moveSlide(Number(d.slide))}else if(d.largeDownload){const t=task(d.largeDownload),reference=d.reference!==undefined,f=allowed(t)&&(reference?briefReferences(t):submissionFiles(t.submission)).find(f=>f.fileId===d.file);if(f)downloadLarge(reference?referenceUrl(t,f):submissionUrl(t,f),f.name||'work',f.size)}else if(d.studentOut!==undefined)studentOutDialog();else if(d.galleryUpload!==undefined)galleryUpload();else if(d.workPreview)showSubmittedPreview(d.workPreview);else if(d.subDownload)downloadSubmission(d.subDownload);else if(d.approve)approveSubmission(d.approve);else if(d.requestChanges)requestChanges(d.requestChanges);else if(d.reportMode){reportMode=d.reportMode==='monthly'?'monthly':'daily';render()}else if(d.page){if(d.page==='Today Work'){boardDay='';boardDays=7;}goto(d.page)}else if(d.team){page='Teams';teamId=Number(d.team);personId=null;render();window.scrollTo(0,0)}else if(d.person){page='Members';personId=Number(d.person);render();window.scrollTo(0,0)}else if(d.assign!==undefined)assign();else if(d.submissionView)showSubmission(d.submissionView);else if(d.detail)detail(d.detail);else if(d.edit)assign(d.edit);else if(d.delete)confirmWorkDelete(d.delete);else if(d.addPerson!==undefined)editPerson();else if(d.editPerson)editPerson(d.editPerson);else if(d.removePerson&&isAdmin()){let p=person(d.removePerson);if(db.tasks.some(t=>t.emp===p.id)){notify('Reassign or delete this member’s works before removing them.');return}confirmAction('Remove member?',p.name+' will lose workspace membership.',async()=>{if(await apiAction('removePerson',{id:p.id}))notify('Member removed')})}else if(d.reset!==undefined&&isAdmin())confirmAction('Clear sample data?','Sample works and unconfigured sample members in this workspace will be removed. Real assignments are kept.',async()=>{if(await apiAction('clearSamples',{department:activeDepartment}))notify('Sample records cleared')});else if(d.export!==undefined){if(page==='Reports')await exportMonthlyReport(b);else csv()}else if(d.download){let t=task(d.download);if(allowed(t)&&t.file)downloadFile(t.id,'reference')}});
document.addEventListener('input',e=>{if(e.target.id==='resourceSearch'){resourceQuery=e.target.value;$('#resourceResults').innerHTML=resourceResults()}else if(e.target.id==='gallerySearch'){galleryQuery=e.target.value;refreshGallery()}else if(e.target.id==='search'){query=e.target.value;$('#workResults').innerHTML=workResults()}});
document.addEventListener('paste',e=>{
 const box=e.target.closest?.('#teamTargetRows');if(!box||e.target.name!=='name')return;
 const text=e.clipboardData?.getData('text/plain')||'',items=parseTargetList(text);if(items.length<2&&!items[0]?.count)return;
 e.preventDefault();
 const row=e.target.closest('.team-target-row'),html=items.map(x=>teamTargetRow(x.name,x.count)).join('');
 row.insertAdjacentHTML('afterend',html);if(!e.target.value.trim())row.remove();
});
document.addEventListener('change',async e=>{let x=e.target,d=x.dataset;if(x.id==='forVideo'){const title=x.form.elements.title,video=allDb.tasks.find(t=>t.id===Number(x.value));if(title&&video&&!title.value.trim())title.value=video.title+' – Thumbnail';return}if(x.id==='postingTeam'){postingTeam=x.value;render();return}if(x.id==='boardDate'&&x.value&&x.validity.valid){boardDay=x.value;boardDays=7;render();return}if(x.id==='previewLead'&&previewMode){location.assign('/?incharge='+encodeURIComponent(x.value));return}if(x.id==='targetMonth'){targetMonth=x.value||relative(0).slice(0,7);render()}else if(x.classList.contains('target-link-select'))refreshTargetDraft();else if(x.id==='previewEmployee'&&previewMode){setPreview(x.value);goto('My Works')}else if(d.status)updateStatus(d.status,x.value);else if(d.modalStatus){await updateStatus(d.modalStatus,x.value);detail(d.modalStatus)}else if(x.id==='galleryUploadWork'){let input=x.form.querySelector('[name=output]'),t=task(x.value),own=x.form.querySelector('.own-check');own.hidden=!ownAllowed(t);own.querySelector('input').checked=!!t?.ownConcept;if(input&&t){input.multiple=multiSubmission(t);if(!input.multiple&&input.files.length>1)notify('This work accepts one file. Choose a single file.')}}else if(x.id==='galleryDate')setGalleryDate(x.value);else if(x.id==='galleryEmployee'){galleryEmployee=x.value;refreshGallery()}else if(x.id==='galleryTeam'){galleryTeam=x.value;let employees=galleryEmployeeChoices();if(galleryEmployee!=='All'&&!employees.some(p=>String(p.id)===galleryEmployee))galleryEmployee='All';$('#galleryEmployee').innerHTML=options([['All',galleryMode==='students'?'All mentors':'All Works'],...employees.map(p=>[p.id,personLabel(p)])],galleryEmployee);refreshGallery()}else if(x.id==='statusFilter'){statusFilter=x.value;$('#workResults').innerHTML=workResults()}else if(x.id==='workEmployeeFilter'){workEmployeeFilter=x.value;$('#workResults').innerHTML=workResults()}else if(x.id==='teamFilter'){teamFilter=x.value;let select=$('#workEmployeeFilter');if(select)select.innerHTML=workEmployeeOptions();$('#workResults').innerHTML=workResults()}else if(x.id==='reportDate'){reportDate=x.value||relative(0);render()}else if(x.id==='reportEmployee'){reportEmployeeId=x.value;render();$('#reportEmployee')?.focus()}else if(x.id==='reportMonth'){reportMonth=x.value||relative(0).slice(0,7);render()}else if(x.id==='assignEmployee'){let p=person(x.value);let select=modal.querySelector('#assignTeam'),valid=personTeams(p).filter(id=>Array.from(select.options).some(o=>Number(o.value)===id));if(!valid.includes(Number(select.value)))select.value=valid.length===1?String(valid[0]):'';updateCombinedWorkType(Number(select.value),true)}else if(x.id==='assignEditEmployee'){updateCombinedWorkType(workTeam(task(x.form.dataset.id)),false)}else if(x.id==='extraTeam'){updateCombinedWorkType(Number(x.value),true)}else if(x.id==='assignTeam'){let field=modal.querySelector('[name=emp]'),old=person(field.value),tid=Number(x.value);field.innerHTML=options([['','Select member'],...people().filter(p=>(!role.startsWith('lead:')||personTeams(p).some(ownStudio))&&(!tid||personTeams(p).includes(tid))).map(p=>[p.id,personLabel(p)])],old&&(!tid||personTeams(old).includes(tid))?old.id:'');updateCombinedWorkType(tid,true)}});
document.addEventListener('change',e=>{if(e.target.form?.id==='assignForm'&&['emp','team','workDate'].includes(e.target.name))updateWorkTarget()});
document.addEventListener('input',e=>{const form=e.target.form;if(form?.id==='startFreshForm')form.querySelector('[type=submit]').disabled=!form.dataset.backup||!form.checkValidity();if(form?.id==='postLinkForm')form.querySelector('[type=submit]').disabled=!form.checkValidity()});
document.addEventListener('input',e=>{if(e.target.id==='targetWorkSearch'){const q=e.target.value.trim().toLowerCase();for(const row of document.querySelectorAll('.target-work-row'))row.hidden=!row.textContent.toLowerCase().includes(q)}else if(e.target.id==='askInput')drawDirectory(directoryMatches(e.target.value))});
document.addEventListener('keydown',e=>{
 if(e.target.id!=='chatText'||e.key!=='Enter'||e.shiftKey||e.isComposing||e.keyCode===229||e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey)return;
 if(!window.matchMedia('(min-width:721px) and (hover:hover) and (pointer:fine)').matches)return;
 e.preventDefault();
 if(!e.repeat&&!chatSending&&!previewMode&&e.target.value.trim())e.target.form.requestSubmit();
});
document.addEventListener('submit',async e=>{e.preventDefault();let form=e.target,f=new FormData(form);
if(form.id==='startFreshForm'){await startFresh(form);return}
if(form.id==='postLinkForm'){const b=form.querySelector('[type=submit]');b.disabled=true;if(await apiAction('posting',{id:Number(form.dataset.id),step:'posted',done:true,link:String(f.get('link')).trim(),day:f.get('day')})){modal.close();notify('Marked as posted')}else b.disabled=false;return}
if(form.id==='videoThumbnailForm'){const b=form.querySelector('[type=submit]');b.disabled=true;if(await apiAction('videoThumbnail',{id:Number(form.dataset.id),work:Number(f.get('work'))})){modal.close();notify('Thumbnail selected')}else b.disabled=false;return}
if(form.id==='teamTargetWorksForm'){const b=form.querySelector('[type=submit]');b.disabled=true;if(await apiAction('teamTargetWorks',{id:Number(form.dataset.id),works:f.getAll('works').map(Number)})){modal.close();notify('Target works saved')}else b.disabled=false;return}
if(form.id==='teamTargetForm'&&!form.dataset.id){const counts=f.getAll('count'),items=f.getAll('name').map((name,i)=>({name:name.trim(),count:Number(counts[i])||1})).filter(x=>x.name);if(!items.length){notify('Type a target name.');return}const b=form.querySelector('[type=submit]');b.disabled=true;if(await apiAction('teamTarget',{month:targetMonth,teamId:Number(form.dataset.team),items})){modal.close();notify(items.length===1?'Target added':items.length+' targets added')}else b.disabled=false;return}
if(form.id==='teamTargetForm'){const b=form.querySelector('[type=submit]');b.disabled=true;if(await apiAction('teamTarget',{id:Number(form.dataset.id)||undefined,month:targetMonth,name:String(f.get('name')).trim(),teamId:Number(form.dataset.team),count:Number(f.get('count')),auto:f.get('auto')})){modal.close();notify('Team target saved')}else b.disabled=false;return}
if(form.id==='targetConfigForm'&&isAdmin()){let goals=monthlyTargetKinds.map(kind=>({kind,count:Number(f.get('target_'+kind)||0)})).filter(g=>g.count>0);if(!goals.length){notify('Enter at least one target.');return}if(await apiAction('configureTarget',{emp:Number(form.dataset.emp),month:form.dataset.month,goals,unit:f.get('unit'),repeat:f.has('repeat')})){modal.close();notify('Monthly target saved')}return}
if(form.id==='targetEntriesForm'&&isEmployee()&&!previewMode){let submit=e.submitter?.value==='submit';if(await apiAction(submit?'submitTarget':'saveTarget',{month:form.dataset.month,entries:collectTargetEntries(form)})){modal.close();notify(submit?'Monthly target submitted':'Target progress saved')}return}
if(form.id==='resourceForm' &&isAdmin()&&!previewMode){if(await apiAction('resource',{id:Number(form.dataset.id)||null,title:f.get('title'),url:f.get('url'),description:f.get('description')})){modal.close();notify('Element saved')}return}
if(form.id==='askForm'){await sendAsk(f.get('question'));return}
if(form.id==='chatForm'){await sendChat(form,f);return}
if(form.id==='galleryEditForm'){if(previewMode||!mayManageSubmission(task(form.dataset.id)))return;let b=form.querySelector('[type=submit]');b.disabled=true;b.textContent='Saving…';if(await apiAction('editSubmission',{id:Number(form.dataset.id),title:f.get('title'),link:f.get('link'),notes:f.get('notes'),...(form.querySelector('.own-check')?{ownConcept:f.has('ownConcept')}:{})},f.getAll('output'))){modal.close();notify('Submission updated')}else{b.disabled=false;b.textContent='Save changes'}return}
if(form.id==='studentOutForm'){await submitStudentOut(form,f);return}
if(form.id==='submissionForm'){await submitOutput(form,f);return}
if(form.id==='changesForm'){let id=Number(form.dataset.id),feedback=String(f.get('feedback')||'').trim();if(await apiAction('changes',{id,feedback})){showSubmission(id);notify('Feedback sent')}return}
if(form.id==='extraWorkForm'&&isEmployee()){if(previewMode)return;let title=String(f.get('title')||'').trim();if(!title){notify('Enter work name.');return}let b=form.querySelector('[type=submit]');b.disabled=true;b.textContent='Saving…';if(await apiAction('extraWork',{title,teamId:Number(f.get('teamId')),workDate:f.get('workDate'),workType:f.get('workType')||'',ownConcept:f.has('ownConcept'),desc:f.get('desc')})){modal.close();goto('My Works');notify('Extra work added. You can submit it from My Works.')}else{b.disabled=false;b.textContent='Add work'}return}
if(form.id==='assignForm'&&canAssign()){let p=person(f.get('emp')),id=Number(form.dataset.id)||null,tid=id?personTeams(p).find(tid=>teams().some(t=>t.id===tid)&&deptOf(team(tid))===deptOf(team(workTeam(task(id))))):Number(f.get('team'));if(!p||!personTeams(p).includes(tid)){notify(id?'Select a member.':'Select a member and their team.');return}let content=String(f.get('desc')||'').trim(),title=String(f.get('title')||'').trim();if(!title){notify('Enter work name.');return}if(f.get('date')&&f.get('date')<f.get('workDate')){notify('The deadline cannot be before the work date.');form.elements.date.focus();return}let b=form.querySelector('[type=submit]');b.disabled=true;b.textContent='Saving…';let data={id,title,workType:deptOf(team(tid))==='video'?'':f.get('workType')||undefined,emp:p.id,teamId:tid,desc:content,workDate:f.get('workDate'),date:f.get('date')||'',priority:id?undefined:'Medium',special:f.has('special'),ownConcept:f.has('ownConcept'),forVideo:f.has('forVideo')?Number(f.get('forVideo')):undefined,teamTarget:f.has('teamTarget')?Number(f.get('teamTarget')):undefined,ref:f.get('ref'),removeReferences:f.getAll('removeReferences')};if(await apiAction('assign',data,f.getAll('file'))){modal.close();goto('All Works');notify(id?'Work updated':'Work assigned to '+p.name)}else{b.disabled=false;b.textContent=id?'Save changes':'Assign work'}return}
if(form.id==='personForm'&&isAdmin()){if(await apiAction('person',{id:Number(form.dataset.id)||null,name:f.get('name'),teamIds:f.getAll('membership').filter(Boolean).map(Number),email:f.get('email'),photoLink:f.get('photoLink'),mentor:f.has('mentor')})){modal.close();notify('Member saved. Invite their login email to the Site.')}return}
if(form.id==='headForm'&&isAdmin()){
 const remove=form.elements.email.readOnly;
 if(await apiAction(remove?'removeHead':'addHead',{email:f.get('email')})){modal.close();notify(remove?'Team Head removed':'Team Head added')}
 return
}
if(form.id==='leadForm'&&isAdmin()){if(await apiAction('leads',{leads:studioTeams().map(t=>({id:t.id,name:f.get('lead'+t.id),email:f.get('email'+t.id)}))}))notify('Incharges saved')}
});
app.innerHTML='<div class="access-screen"><div class="panel"><span class="mark">M</span><h1>Media Hub</h1><p>Connecting to your shared workspace…</p></div></div>';
loadShared(true);setInterval(()=>loadShared(),15000);setInterval(()=>{pollCounts();refreshInbox().finally(()=>loadChatMessages())},15000);
window.addEventListener('storage',e=>{if(e.key?.startsWith('hub-')){updateCounts();if(page==='Chat')chatListDraw()}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){pollCounts();refreshInbox().finally(()=>loadChatMessages());markWorksSeen()}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)loadShared()});

window.addEventListener('pagehide',()=>cancelChatVoice());

// Video covers load, and long lists grow, only when they come near the screen.
const nearby=new IntersectionObserver(entries=>{for(const e of entries){if(!e.isIntersecting)continue;nearby.unobserve(e.target);if(e.target.dataset.src){e.target.preload='metadata';e.target.src=e.target.dataset.src}else if(e.target.isConnected)showMore()}},{rootMargin:'300px'});
let watching=false;
new MutationObserver(()=>{if(watching)return;watching=true;requestAnimationFrame(()=>{watching=false;app.querySelectorAll('video[data-src]:not([src]),[data-load-more]').forEach(x=>nearby.observe(x))})}).observe(app,{childList:true,subtree:true});

document.addEventListener('change',e=>{
 const input=e.target;if(input.type!=='file'||input.name!=='output'&&!input.closest('#assignForm'))return;const limit=input.name==='output'?maxUpload:maxReference;
 let note=input.parentElement.querySelector('.file-total');
 if(!note){note=document.createElement('small');note.className='file-total';note.setAttribute('role','status');input.after(note)}
 const files=[...input.files],big=files.find(f=>f.size>limit);
 note.classList.toggle('over',!!big);
 note.textContent=big?tooLarge(big,limit):files.length?files.length+(files.length===1?' file · ':' files · ')+fileSizeLabel(files.reduce((n,f)=>n+f.size,0)):'';
 // Each chosen file can be taken out again before saving.
 const label=input.closest('label')||input;let list=label.nextElementSibling;
 if(!list?.classList.contains('chosen-files')){list=document.createElement('div');list.className='chosen-files';label.after(list)}
 list.innerHTML=files.map((f,i)=>'<div><span>'+esc(f.name)+'</span><small>'+fileSizeLabel(f.size)+'</small><button type="button" data-remove-chosen="'+i+'" aria-label="Remove '+esc(f.name)+'">Remove</button></div>').join('');
});
document.addEventListener('click',e=>{
 const b=e.target.closest?.('[data-remove-chosen]');if(!b)return;
 const list=b.closest('.chosen-files'),label=list.previousElementSibling,input=label.matches('input')?label:label.querySelector('input[type=file]'),rest=new DataTransfer();
 [...input.files].forEach((f,i)=>{if(i!==Number(b.dataset.removeChosen))rest.items.add(f)});
 input.files=rest.files;input.dispatchEvent(new Event('change',{bubbles:true}));input.focus();
});

const slideList=()=>modal.open?modal.querySelector('.slides .submitted-file-list'):null;
const slideIndex=list=>Math.round(list.scrollLeft/list.clientWidth);
function moveSlide(step){const list=slideList();if(!list)return;list.scrollTo({left:(Math.round(list.scrollLeft/list.clientWidth)+step)*list.clientWidth,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}
document.addEventListener('scroll',e=>{
 const list=e.target;if(!list.matches?.('.slides .submitted-file-list'))return;
 const at=slideIndex(list),box=list.parentElement;
 box.querySelector('[data-slide="-1"]').disabled=at<=0;
 box.querySelector('[data-slide="1"]').disabled=at>=list.children.length-1;
 [...list.children].forEach((item,i)=>{if(i!==at)item.querySelector('video')?.pause()});
},true);
document.addEventListener('keydown',e=>{
 if(!['ArrowLeft','ArrowRight'].includes(e.key)||!slideList()||e.target.closest?.('input,textarea,select,video'))return;
 e.preventDefault();moveSlide(e.key==='ArrowRight'?1:-1);
});
