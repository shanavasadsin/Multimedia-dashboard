import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const src=fs.readFileSync('web/live/app.js','utf8');
const extract=(start,end)=>src.slice(src.indexOf(start),src.indexOf(end,src.indexOf(start)));
const ctx=vm.createContext({role:'admin',activeDepartment:'design',ts:[{id:1,special:true,priority:'High',status:'Pending'},{id:2,special:false,priority:'High',status:'Pending'},{id:3,special:true,priority:'High',status:'Completed'},{id:4,special:false,priority:'Low',status:'Pending'}]});
vm.runInContext(extract('const deptOf=', 'function setPreview('),ctx);
vm.runInContext(extract('const states=', '\nconst icons=')+extract('const stat=', '\nconst cls=')+extract('function stats(', 'function alertPanel('),ctx);
assert.equal(vm.runInContext('dashboardAlerts(ts).special.map(t=>t.id).join()',ctx),'1');
assert.equal(vm.runInContext('dashboardAlerts(ts).priority.map(t=>t.id).join()',ctx),'2');
assert.equal(vm.runInContext("dashboardAlerts([{special:true,status:'Completed'},{special:false,status:'Pending'}]).special.length",ctx),0);
const html=vm.runInContext('stats(ts)',ctx);
assert.equal((html.match(/class="card stat"/g)||[]).length,3);
assert.match(html,/Total works<\/span><b>4/);assert.match(html,/Pending<\/span><b>3/);assert.match(html,/Completed<\/span><b>1/);
assert(!html.includes('Review')&&!html.includes('In Progress'));
console.log('PASS: Three work overview counts and mutually exclusive priority/special-day panels.');

const iconsSource=extract('const icons=', '\nfunction relative(');
const sidebarSource=extract('function sidebarNavigation(', 'function render(){');
vm.runInContext(iconsSource+'\nconst esc=s=>s;\n'+sidebarSource,ctx);
const adminNav=vm.runInContext("sidebarNavigation(false,true,'Elements')",ctx);
const pageNames=html=>Array.from(html.matchAll(/data-page="([^"]+)"/g),m=>m[1]);
assert.deepEqual(pageNames(adminNav),['Dashboard','Teams','Today Work','Chat','Members','All Works','Posting','Work Gallery','Elements','Monthly Targets','Team Target','Reports','Settings']);
assert.equal((adminNav.match(/class="nav-group"/g)||[]).length,4);
assert.match(adminNav,/aria-label="Work Gallery and Elements"/);
assert.match(adminNav,/data-page="Elements" class="active" aria-current="page"/);
assert.deepEqual(pageNames(vm.runInContext("sidebarNavigation(true,false,'My Works')",ctx)),['Dashboard','My Works','Posting','Chat','Work Gallery','Elements','Monthly Targets','Team Target','Reports']);
assert(!vm.runInContext("sidebarNavigation(false,false,'Chat')",ctx).includes('Settings'));
console.log('PASS: Confirmed group ordering, active Elements navigation and role-based menu restrictions.');

assert.match(html,/data-overview-filter="Pending"/);assert.match(html,/data-overview-filter="Completed"/);assert.match(html,/data-overview-filter="All"/);
Object.assign(ctx,{previewMode:false,person:()=>({name:'Arun',team:1}),team:()=>({name:'Learners Studio'}),badge:s=>'<span>'+s+'</span>',canSubmit:()=>true});
vm.runInContext(extract('function statusButton(', 'function overviewWorks(')+extract('function deadlineBadge(', 'function pageHead('),ctx);
const workTable=vm.runInContext('table(ts)',ctx);
assert(!workTable.includes('<th>Due date</th>')&&!workTable.includes('<th>Priority</th>'));
assert.match(workTable,/data-label="Status"/);assert.match(workTable,/data-next-status="Pending"/);
ctx.previewMode=true;assert.match(vm.runInContext("statusButton({id:1,title:'Old',status:'Completed'})",ctx),/Mark pending/);
console.log('PASS: Two-state buttons, interactive overview counts, compact work table and read-only preview.');
Object.assign(ctx,{previewMode:false,page:'Dashboard',works:()=>ctx.ts,teamId:null,personId:null,modalHead:s=>'<h2>'+s+'</h2>',showModal:s=>{ctx.popup=s}});
vm.runInContext(extract('function overviewWorks(', 'function stats('),ctx);
// Helpers the works popup uses; later sections load the real ones.
for(const [name,value] of Object.entries({assignmentDay:t=>t.workDate||'',fmt:d=>d,submissionFiles:s=>s?.files||[],previewable:()=>false,workLabel:t=>t.title}))if(vm.runInContext('typeof '+name,ctx)==='undefined')ctx[name]=value;
vm.runInContext("showOverview('Pending')",ctx);assert.match(ctx.popup,/Pending works · 3/);assert.equal((ctx.popup.match(/class="overview-row"/g)||[]).length,3);assert(!ctx.popup.includes('data-next-status="Pending"'));
vm.runInContext("showOverview('Completed')",ctx);assert.match(ctx.popup,/Completed works · 1/);assert.equal((ctx.popup.match(/class="overview-row"/g)||[]).length,1);assert.match(ctx.popup,/data-next-status="Pending"/);
console.log('PASS: Pending and Completed popups show exactly the matching work rows.');
const sampleBrief={id:1,title:'Ad poster',by:'Team Leader',desc:'Poster content',ref:'https://example.com/reference',references:[{fileId:'ref/photo',name:'photo.png',type:'image/png',size:1024}]};
Object.assign(ctx,{task:()=>sampleBrief,allowed:()=>true,canAssign:()=>false,isEmployee:()=>true,safeLink:v=>v||'',fileSizeLabel:()=> '1 KB',submissionSection:()=>'<div>Submission form</div>'});
vm.runInContext(extract('const briefReferences=', 'function assign(id)')+extract('function workChatButton(', 'function chatHeader(')+extract('function detail(id)', 'function editPerson('),ctx);
vm.runInContext('detail(1)',ctx);
assert.match(ctx.popup,/Assigned By/);assert.match(ctx.popup,/data-message-assigner="1"/);assert.match(ctx.popup,/Message assigner/);assert.match(ctx.popup,/Content/);assert.match(ctx.popup,/Photos &amp; references/);assert.match(ctx.popup,/photo.png/);assert.match(ctx.popup,/preview=1/);assert(!ctx.popup.includes('Deadline')&&!ctx.popup.includes('Work history')&&!ctx.popup.includes('Submission form'));
vm.runInContext('showSubmission(1)',ctx);assert.match(ctx.popup,/Submission form/);
console.log('PASS: Minimal work content popup and independent submission dialog.');
Object.assign(ctx,{relative:()=> '2026-12-23',activeDepartment:'design',task:()=>undefined,canAssign:()=>true,people:()=>[{id:1,name:'Arun',team:1},{id:2,name:'Nisha',team:2}],teams:()=>[{id:1,name:'Learners Studio'},{id:2,name:'Brand Studio'}],options:(items)=>items.map(([id,name])=>'<option value="'+id+'">'+name+'</option>').join('')});
vm.runInContext(extract('function combinedTypeFields(', 'function detail(id)'),ctx);
vm.runInContext("globalThis.allDb??={teams:[],teamTargets:[],tasks:[],people:[]};globalThis.isEmployee??=()=>false",ctx);
vm.runInContext('assign()',ctx);
assert.match(ctx.popup,/Assign to<select/);assert.match(ctx.popup,/name="workDate" type="date" required value="2026-12-23"/);assert.match(ctx.popup,/Team<select/);
assert.match(ctx.popup,/Content<textarea/);assert.match(ctx.popup,/Reference URLs<textarea name="ref"/);
assert.match(ctx.popup,/Work name<input name="title" required maxlength="150"/);
assert.match(ctx.popup,/name="special".*Special Day Poster/);
for(const field of ['priority'])assert(!ctx.popup.includes('name="'+field+'"'));
assert.match(ctx.popup,/Deadline \(optional\)<input name="date" type="date" value=""/);
assert.match(ctx.popup, /name="file" type="file" multiple/);
assert(ctx.popup.includes('Arun')&&ctx.popup.includes('Nisha'));
console.log('PASS: New work form includes separate work name, employee, team, work date, content and reference URLs.');

assert.match(ctx.popup,/Work type/);
assert.equal((ctx.popup.match(/type="radio" name="workType"/g)||[]).length,3);assert.match(ctx.popup,/value="Thumbnail" required/);
assert.match(ctx.popup,/value="Poster" required/);assert.match(ctx.popup,/value="Carousel" required/);
assert(ctx.popup.indexOf('Work type')<ctx.popup.indexOf('Content<textarea'));
ctx.activeDepartment='video';vm.runInContext('assign()',ctx);assert(!ctx.popup.includes('name="workType"'));
ctx.activeDepartment='design';sampleBrief.workType='Carousel';ctx.task=()=>sampleBrief;vm.runInContext('detail(1)',ctx);assert.match(ctx.popup,/Work type:<\/strong> Carousel/);
console.log('PASS: Mutually exclusive Poster/Carousel radio group above content in Poster only, with saved type in work details.');

const dates=[
 {id:11,title:'Today earlier',emp:1,status:'Pending',created:'2026-12-22T09:00:00'},
 {id:12,title:'Today latest',emp:1,status:'Completed',created:'2026-12-22T10:00:00'},
 {id:13,title:'Yesterday',emp:1,status:'Pending',created:'2026-12-21T10:00:00'},
 {id:14,title:'Older',emp:1,status:'Completed',created:'2026-12-18T10:00:00'},
 {id:15,title:'Legacy date',emp:1,status:'Pending',history:[{at:'2026-12-17T09:00:00'}]},
 {id:16,title:'Undated',emp:1,status:'Pending'}
];
Object.assign(ctx,{dates,relative:n=>n===0?'2026-12-22':'2026-12-21',fmt:s=>s,previewMode:false,canSubmit:()=>true});
vm.runInContext(extract('function localDate(', 'function reportPeriod('),ctx);
assert.equal(vm.runInContext("groupMyWorks(dates).map(g=>g.works.map(t=>t.id).join(',')).join('|')",ctx),'12,11|13|14|15|16');
let grouped=vm.runInContext('groupedMyWorks(dates)',ctx);
assert.match(grouped,/Today's Works · 2/);assert.match(grouped,/Yesterday's Works · 1/);assert.match(grouped,/2026-12-18 · 1/);assert.match(grouped,/Date not recorded · 1/);
assert.equal((grouped.match(/>Submit work<\/button>/g)||[]).length,dates.length);assert.doesNotMatch(src,/Mark completed/);
assert(!vm.runInContext('table(dates,{allowSubmit:false})',ctx).includes('Submit work'));
ctx.dates[0].submission={state:'Approved'};
ctx.canSubmit=t=>!t.submission||t.submission.state==='Changes requested';
assert.match(vm.runInContext('groupedMyWorks(dates)',ctx),/data-work-preview="11">View submission/);
ctx.dates[0].submission.state='Changes requested';
assert.match(vm.runInContext('groupedMyWorks(dates)',ctx),/data-submission-view="11">Submit work/);
ctx.dates[0].submission.state='Approved';
assert.match(vm.runInContext('table(dates,{allowSubmit:false})',ctx),/View submission/);
ctx.allDb??={};ctx.reportEmployeeId??='All';
Object.assign(ctx,{works:()=>dates,reportMode:'daily',reportDate:'2026-12-22',reportMonth:'2026-12',isEmployee:()=>true,canAssign:()=>false,options:()=>''});
vm.runInContext(extract('function pageHead(', 'function localDate(')+extract('function reportPeriod(', "let galleryQuery="),ctx);
let report=vm.runInContext('renderReports()',ctx);
assert.match(report,/Assigned works · 2/);assert.match(report,/Daily/);assert.match(report,/Monthly/);
assert(!report.includes('Work activity')&&!report.includes('Submit work'));
ctx.reportMode='monthly';report=vm.runInContext('renderReports()',ctx);assert.match(report,/Assigned works · 5/);
console.log('PASS: My Works groups original assignment dates, newest first; reports retain daily/monthly data without activity or new submission buttons.');

const employeeMenu=vm.runInContext("sidebarNavigation(true,false,'My Works')",ctx);assert.match(employeeMenu,/aria-label="My Works and Posting and Chat"/);console.log('PASS: Employee My Works and Chat grouped together in the requested order.');

assert(!src.includes("alertPanel('Priority Works'"));assert(src.includes("'Special Day Videos':'Special Day Posters'",));console.log('PASS: Priority Works dashboard panel removed; Special Day panel remains.');

assert(src.includes('.slice(0,5),{allowSubmit:!isEmployee(),showDate:true})'));assert(src.includes('data-gallery-upload'));console.log('PASS: Employee My Works offers submission; dashboard and gallery remain unchanged.');

assert(src.includes("(isEmployee()||!alerts.special.length?'':'<div class=\"alerts\">'+alertPanel("));console.log('PASS: Special Day panel is hidden for employees and their previews, retained for management.');

assert(src.includes('<header class="employee-hero"><h1>'));assert(!src.includes('<header class="employee-hero"><span class="avatar">'));console.log('PASS: Employee dashboard header displays name only.');

const unreadMenu=vm.runInContext("sidebarNavigation(true,false,'My Works',2)",ctx);
assert.match(unreadMenu,/aria-label="2 unseen works">2/);
assert(!vm.runInContext("sidebarNavigation(true,false,'My Works',0)",ctx).includes('unread-count'));
assert(!vm.runInContext("sidebarNavigation(false,true,'Dashboard',2)",ctx).includes('unread-count'));
assert.match(vm.runInContext("newWorkNotice(2)",ctx),/2 new works assigned/);
assert.equal(vm.runInContext("newWorkNotice(0)",ctx),'');
let seenCalls=[];Object.assign(ctx,{isEmployee:()=>true,previewMode:false,apiAction:(k,d)=>seenCalls.push([k,d.id]),task:()=>({...sampleBrief,unseen:true}),canAssign:()=>false});
vm.runInContext('detail(1)',ctx);assert.deepEqual(seenCalls,[['seen',1]]);
ctx.previewMode=true;vm.runInContext('detail(1)',ctx);assert.equal(seenCalls.length,1);assert.match(ctx.popup,/data-message-assigner="1" disabled/);assert.equal(vm.runInContext('workChatButton({extra:true})',ctx),'');
console.log('PASS: New work counts, dashboard notification, and read-only preview do not mark works seen.');

Object.assign(ctx,{previewMode:false,canAssign:()=>true,task:()=>({...sampleBrief,emp:1,date:'2026-12-24',priority:'High'}),people:()=>[{id:1,name:'Arun',team:1},{id:3,name:'Anjali',team:2}],personId:null,activeDepartment:'design',options:items=>items.map(([id,name])=>'<option value="'+id+'">'+name+'</option>').join('')});
vm.runInContext('editAssignment(1)',ctx);
assert.match(ctx.popup,/Edit work/);
for(const field of ['team','priority'])assert(!ctx.popup.includes('name="'+field+'"'));
for(const field of ['title','emp','special','desc','ref','workType','workDate','date'])assert(ctx.popup.includes('name="'+field+'"'));
assert(ctx.popup.includes('Arun')&&ctx.popup.includes('Anjali'));
console.log('PASS: Edit work hides team and priority while preserving all other controls and employee choices.');

Object.assign(ctx,{task:()=>({id:1,title:'Submitted poster',submission:{fileId:'submission/photo',name:'poster.png',type:'image/png'}}),allowed:()=>true,safeLink:v=>v||''});
ctx.mayManageSubmission=()=>true;ctx.previewMode??=false;
vm.runInContext(extract('function previewable(', 'function filePreview(')+extract('function submittedPreviewKind(', 'function submissionSection(')+extract('function showSubmittedPreview(', 'function showSubmission('),ctx);
assert.match(vm.runInContext('submissionActions(task(1))',ctx),/data-work-preview="1">Preview work/);
vm.runInContext('showSubmittedPreview(1)',ctx);
assert.match(ctx.popup,/<img src="\/api\/file\?id=1(?:&amp;|&)kind=submission(?:&amp;|&)preview=1/);
assert.match(ctx.popup,/Download work/);
ctx.task=()=>({id:1,title:'Submitted video',submission:{fileId:'submission/video',name:'clip.mp4',type:'video/mp4'}});
vm.runInContext('showSubmittedPreview(1)',ctx);assert.match(ctx.popup,/<video controls playsinline/);
ctx.task=()=>({id:1,title:'Source file',submission:{fileId:'submission/source',name:'poster.psd',type:'application/octet-stream'}});
assert(!vm.runInContext('submissionActions(task(1))',ctx).includes('Preview work'));
assert.match(fs.readFileSync('web/live/style.css','utf8'),/\.work-row-actions\{display:grid;grid-template-columns:10\.5rem 10\.5rem/);
console.log('PASS: Full image and video preview, downloads for other files, and fixed-width action columns.');

let chosen=[{id:99,title:'Backdated',emp:1,status:'Pending',created:'2026-12-22T10:00:00',workDate:'2026-12-21'}];
Object.assign(ctx,{chosen,works:()=>chosen,reportMode:'daily',reportDate:'2026-12-21',fmt:d=>d,canSubmit:()=>true});
assert.equal(vm.runInContext('assignmentDay(chosen[0])',ctx),'2026-12-21');
assert.equal(vm.runInContext('reportWorks().length',ctx),1);
assert.match(vm.runInContext('table(chosen,{showDate:true})',ctx),/<th>Work date<\/th>/);
assert.match(vm.runInContext('table(chosen,{showDate:true})',ctx),/<time datetime="2026-12-21">2026-12-21<\/time>/);
assert.match(vm.runInContext('groupedMyWorks(chosen)',ctx),/Yesterday's Works · 1/);
console.log('PASS: Work date appears in All Works and determines the employee date group and report period.');

assert(src.includes("title=String(f.get('title')||'').trim()"));console.log('PASS: Explicit work name is independent of the content.');

Object.assign(ctx,{colorWorks:[{id:101,title:'Poster sample',emp:1,workType:'Poster',status:'Pending'},{id:102,title:'Carousel sample',emp:1,workType:'Carousel',status:'Pending'}]});
const colorTable=vm.runInContext('table(colorWorks)',ctx);
assert.match(colorTable,/class="badge work-type-badge">Poster/);
assert.match(colorTable,/class="badge work-type-badge carousel-badge">Carousel/);
const colorCss=fs.readFileSync('web/live/style.css','utf8');
assert.match(colorCss,/carousel-badge\{background:#cbe5f7/);
assert.match(colorCss,/carousel-badge\{background:#34546d/);
console.log('PASS: Carousel has a distinct blue badge in light and dark modes; Poster retains lavender.');

const yesButton={};let deleteCalls=[];
Object.assign(ctx,{previewMode:false,canAssign:()=>true,task:()=>({id:101,title:'Poster sample'}),allowed:()=>true,$:()=>yesButton,modal:{close:()=>{}},apiAction:async(k,d)=>{deleteCalls.push([k,d.id]);return true},notify:()=>{}});
vm.runInContext(extract('function confirmAction(', 'function csv('),ctx);
assert.match(vm.runInContext('table(colorWorks,{showDelete:true})',ctx),/data-delete="101"/);
assert(!vm.runInContext('table(colorWorks)',ctx).includes('data-delete'));
vm.runInContext('confirmWorkDelete(101)',ctx);
assert.match(ctx.popup,/>No<\/button>/);assert.match(ctx.popup,/>Yes<\/button>/);assert.match(ctx.popup,/permanently removes/);
assert.equal(deleteCalls.length,0);
yesButton.onclick();assert.deepEqual(deleteCalls,[['delete',101]]);
ctx.previewMode=true;assert(!vm.runInContext('table(colorWorks,{showDelete:true})',ctx).includes('data-delete'));
ctx.previewMode=false;ctx.canAssign=()=>false;assert(!vm.runInContext('table(colorWorks,{showDelete:true})',ctx).includes('data-delete'));
console.log('PASS: Management-only Delete action, Yes/No confirmation, and no deletion before affirmative click.');

let navigated=[],focused=[],scrolled=[],highlighted=[];
const jumpRow={classList:{add:s=>highlighted.push(s)},querySelector:s=>({focus:o=>focused.push([s,o.preventScroll])}),scrollIntoView:o=>scrolled.push(o.block)};
Object.assign(ctx,{isEmployee:()=>true,unseenWorks:()=>[{id:102},{id:101}],goto:p=>navigated.push(p),$:s=>{assert.equal(s,'#workResults [data-work-id="102"]');return jumpRow}});
vm.runInContext('showNewWorks()',ctx);
assert.deepEqual(navigated,['My Works']);assert.deepEqual(highlighted,['new-work-target']);assert.deepEqual(focused,[['[data-detail]',true]]);assert.deepEqual(scrolled,['center']);
assert.match(vm.runInContext('table(colorWorks)',ctx),/data-work-id="102"/);
ctx.unseenWorks=()=>[];vm.runInContext('showNewWorks()',ctx);assert.equal(navigated.length,2);assert.equal(scrolled.length,1);
console.log('PASS: New work notification navigates to My Works, scrolls to the newest unread row and does not clear unseen status.');

let widget=null,askInput=null,requests=[];
Object.assign(ctx,{previewMode:true,previewId:1,ready:true,sessionEmail:'owner@example.test',accountRole:'admin',isEmployee:()=>true,
 $:s=>s==='#askWidget'?widget:s==='#askInput'?askInput:null,
 document:{createElement:()=>({id:'',innerHTML:'',remove(){widget=null}}),body:{appendChild(el){widget=el}}},
 fetch:async url=>{requests.push(url);return {ok:true,json:async()=>({text:'My tasks',items:[]})}}});
vm.runInContext(extract('let askOpen=', 'function sidebarNavigation('),ctx);
vm.runInContext('syncAskWidget()',ctx);assert.match(widget.innerHTML,/Ask Media Hub/);
await vm.runInContext("sendAsk('My pending works')",ctx);assert.match(requests[0],/previewEmployee=1/);
ctx.previewId=2;vm.runInContext('syncAskWidget()',ctx);
assert.equal(vm.runInContext('askMessages.length',ctx),0);
assert.match(widget.innerHTML,/Ask Media Hub/);
ctx.previewMode=false;ctx.accountRole='emp:2';vm.runInContext('syncAskWidget()',ctx);
await vm.runInContext("sendAsk('Elements')",ctx);assert(!requests[1].includes('previewEmployee'));
console.log('PASS: Ask button visible for employee preview and employee portal; conversation reset on employee change.');

Object.assign(ctx,{extraList:[{id:111,title:'Extra creative',extra:true,emp:1,status:'Pending'},{id:112,title:'Regular assignment',emp:1,status:'Completed'}],isEmployee:()=>true,activeDepartment:'design',previewMode:true,relative:()=> '2026-12-23'});
const extraPanel=vm.runInContext('extraWorkSection()',ctx);
assert.match(extraPanel,/Add extra work/);assert(!extraPanel.includes('self-added')&&!extraPanel.includes('class="panel')&&!extraPanel.includes('<h2>'));assert.match(extraPanel,/data-extra-work/);
vm.runInContext('addExtraWork()',ctx);
assert.match(ctx.popup,/name="title"/);assert.match(ctx.popup,/name="workDate"/);assert.match(ctx.popup,/name="workType"/);assert.match(ctx.popup,/Preview only/);assert(!ctx.popup.includes('name="emp"'));
ctx.previewMode=false;ctx.activeDepartment='video';vm.runInContext('addExtraWork()',ctx);assert(!ctx.popup.includes('name="workType"'));assert.match(ctx.popup,/>Add work<\/button>/);
assert.match(vm.runInContext('table(extraList)',ctx),/extra-work-badge">Extra work/);
assert(src.includes('newWorkNotice(unseenWorks().length)+extraWorkSection()'));
assert(src.includes("+(isEmployee()?extraWorkSection():'')"));
console.log('PASS: Compact Extra Work button at top of employee dashboard and My Works, self-only add form in both departments and labelled work rows.');
const pdfCtx=vm.createContext({TextEncoder,Blob,Uint8Array,reportStudentOuts:()=>[],reportEmployeeId:'All',isEmployee:()=>false,people:()=>[{id:1,name:'Employee One',team:1},{id:2,name:'Employee Two',team:1}],team:()=>({name:'Studio'}),reportWorks:()=>[{id:1,emp:1,title:'Poster',workDate:'2026-12-22',status:'Completed',workType:'Poster'}],assignmentDay:t=>t.workDate,stat:(ts,s)=>ts.filter(t=>t.status===s).length,fmt:d=>d,submittedPreviewKind:()=>'',document:{createElement:()=>({getContext:()=>({fillRect(){},fillText(){},measureText:s=>({width:s.length*14})}),toBlob:cb=>cb(new Blob([new Uint8Array([255,216,255,217])],{type:'image/jpeg'}))})}});
pdfCtx.allDb={targetMonths:[{emp:1,month:'2026-12',progress:{goal:11,done:2}}]};vm.runInContext(extract('function targetPersonPlan(', 'function targetMeter('),pdfCtx);pdfCtx.activeDepartment='design';vm.runInContext(extract('const deptOf=', 'function setPreview('),pdfCtx);
vm.runInContext(extract('function submissionFiles(', 'function filePreview(')+extract('function batchLabel(', 'function galleryItems(')+extract('function workCategory(', 'function typeCards(')+extract('function monthlyReportGroups(', 'function csv('),pdfCtx);
pdfCtx.person=id=>pdfCtx.people().find(p=>p.id===id);
assert.equal(vm.runInContext('monthlyReportGroups().length',pdfCtx),2);
pdfCtx.reportEmployeeId='1';assert.equal(vm.runInContext('monthlyReportGroups()[0].items.length',pdfCtx),1);
pdfCtx.isEmployee=()=>true;pdfCtx.people=()=>[{id:2,name:'Employee Two',team:1}];assert.equal(vm.runInContext('monthlyReportGroups()[0].name',pdfCtx),'Employee Two');
pdfCtx.isEmployee=()=>false;pdfCtx.people=()=>[{id:1,name:'Employee One',team:1},{id:2,name:'Employee Two',team:1}];pdfCtx.reportEmployeeId='All';
const dailyPdf=await vm.runInContext("makeMonthlyReport(monthlyReportGroups(true),'2026-12-22')",pdfCtx);
assert.equal(dailyPdf.type,'application/pdf');
const pdf=await vm.runInContext("makeMonthlyReport(monthlyReportGroups(),'2026-12')",pdfCtx);
const pdfBytes=Buffer.from(await pdf.arrayBuffer()),pdfText=pdfBytes.toString('latin1');
assert.match(pdfText,/^%PDF-1.4/);assert.match(pdfText,/\/Count 3\b/);
const xrefAt=Number(pdfText.match(/startxref\n(\d+)/)[1]);assert.equal(pdfText.slice(xrefAt,xrefAt+4),'xref');
const entries=pdfText.slice(xrefAt).split('\n').slice(3,14);entries.forEach((entry,i)=>assert.equal(pdfText.slice(Number(entry.slice(0,10)),Number(entry.slice(0,10))+String(i+1).length+6),(i+1)+' 0 obj'));
assert.match(src,/Export Monthly Report/);assert.match(src,/id="reportEmployee"/);assert.match(src,/Preparing PDF/);
{
 const list=[[1,'Poster','Completed'],[2,'','Pending'],[3,'Carousel','Completed'],[4,'Poster','Completed'],[5,'Thumbnail','Pending'],[6,'Carousel','Completed',true]].map(([id,workType,status,ownConcept])=>({id,emp:1,workType,status,ownConcept,title:'W',workDate:'2026-12-10'}));
 const saved=pdfCtx.allDb;Object.assign(pdfCtx,{list,allDb:{targetMonths:[{emp:1,month:'2026-12',ownWorks:[4]}]}});
 const groups=JSON.parse(vm.runInContext('JSON.stringify(typeGroups(list,people()).map(([type,l])=>[type,l.map(t=>t.id)]))',pdfCtx));
 assert.deepEqual(groups,[['Poster',[1,2]],['Own Concept Poster',[4,6]],['Carousel',[3]],['Thumbnail',[5]]]);
 assert.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(typeGroups([],people()).map(x=>x[0]))',pdfCtx)),['Poster','Carousel'],'Thumbnail shows only when there is one');
 pdfCtx.allDb=saved;
 console.log('PASS: Report types are separate and add up to the total.');
}
console.log('PASS: Monthly PDF employee scoping, summary and gallery page generation, PDF structure and byte offsets.');
const employeeDetail=extract("}else if(page==='Members')", "}else if(page==='All Works'");
assert.match(employeeDetail,/stats\(pt\)\+typeCards\(pt,\[p\]/);assert.match(employeeDetail,/table\(pt,\{allowSubmit:true,showDate:true,showDelete:true\}\)/);
assert.match(vm.runInContext('table([{id:42,emp:1,title:"New design",status:"Pending"}],{allowSubmit:true})',ctx),/Submit work/);
console.log('PASS: Individual employee Assigned works enables direct work submission.');
pdfCtx.reportWorks=()=>[{id:1,emp:1,title:'Completed design',workDate:'2026-12-22',status:'Completed'}, {id:2,emp:1,title:'Pending design',workDate:'2026-12-22',status:'Pending'}];
pdfCtx.reportEmployeeId='1';
assert.equal(vm.runInContext('monthlyReportGroups()[0].items.length',pdfCtx),1);assert.equal(vm.runInContext('monthlyReportGroups(true)[0].items.length',pdfCtx),2);
const renderedPages=[];
pdfCtx.document={createElement:()=>{const labels=[];renderedPages.push(labels);return {getContext:()=>({fillRect(){},fillText(s){labels.push(s)},measureText:s=>({width:s.length*14})}),toBlob:cb=>cb(new Blob([new Uint8Array([255,216,255,217])],{type:'image/jpeg'}))}}};
await vm.runInContext("makeMonthlyReport(monthlyReportGroups(),'2026-12')",pdfCtx);
assert.equal(renderedPages.length,2);assert(renderedPages[0].includes('Employee One'));assert(['Total works','Own concept','Poster','Carousel'].every(x=>renderedPages[0].includes(x)));assert(!renderedPages.flat().some(s=>s.includes('Pending')||s==='Extra work'));assert(renderedPages[1].includes('Work gallery'));
assert(!renderedPages[1].some(s=>['MEDIA HUB','MONTHLY WORK REPORT','Employee One','December 2026'].some(h=>s.includes(h))));
assert(renderedPages[0].some(s=>s.includes('Completed design')));
console.log('PASS: Monthly PDF lists completed works only and renders the employee report header only on the first page.');
ctx.task=()=>({id:1,title:'Carousel set',submission:{files:[{fileId:'submission/a',name:'one.png',type:'image/png'},{fileId:'submission/b',name:'two.png',type:'image/png'}]}});
assert.match(vm.runInContext('submissionActions(task(1))',ctx),/View all 2 files/);
vm.runInContext('showSubmittedPreview(1)',ctx);assert.match(ctx.popup,/one.png/);assert.match(ctx.popup,/two.png/);assert.equal((ctx.popup.match(/<img /g)||[]).length,2);assert.match(ctx.popup,/data-slide="1" aria-label="Next"/);
pdfCtx.reportWorks=()=>[{id:1,emp:1,title:'Carousel campaign',workDate:'2026-12-23',status:'Completed',workType:'Carousel',submission:{files:[{fileId:'a',name:'one.png'},{fileId:'b',name:'two.png'},{fileId:'c',name:'three.png'}]}}];
renderedPages.length=0;await vm.runInContext("makeMonthlyReport(monthlyReportGroups(),'2026-12')",pdfCtx);
assert.equal(vm.runInContext('monthlyReportGroups()[0].items.length',pdfCtx),1);
let galleryLabels=renderedPages.slice(1).flat();for(let n of ['one.png','two.png','three.png'])assert(galleryLabels.some(s=>s.includes(n)));
assert(galleryLabels.some(s=>s.includes('3 submitted files')));
console.log('PASS: Multi-file preview and monthly report grouping retain every file under one work.');
{
 const out={id:9,emp:1,studentOut:true,title:'38',workDate:'2026-12-24',status:'Completed',submission:{notes:'Anu, Biju',files:[{fileId:'x',name:'s1.png'},{fileId:'y',name:'s2.png'}]}};
 pdfCtx.reportStudentOuts=()=>[out];
 renderedPages.length=0;await vm.runInContext("makeMonthlyReport(monthlyReportGroups(),'2026-12')",pdfCtx);
 const first=renderedPages[0],all=renderedPages.flat();
 assert.equal(first[first.indexOf('Students out')+1],'2');assert(all.includes('Students out list')&&all.includes('Students out gallery'));
 assert(all.some(s=>s==='1. Batch 38')&&all.includes('2 out')&&all.some(s=>s.includes('s2.png')));
 assert.equal(vm.runInContext('monthlyReportGroups()[0].items.length',pdfCtx),1,'students out stay outside the work count');
 assert.equal(vm.runInContext('monthlyReportGroups(true)[0].students.length',pdfCtx),0);
 pdfCtx.targetPersonPlan=()=>({unit:'works',goals:[]});pdfCtx.out=out;assert.equal(vm.runInContext('studentOutCount(out)',pdfCtx),1);
 pdfCtx.reportStudentOuts=()=>[];
 console.log('PASS: Monthly PDF reports students out separately, with the same count as the target.');
}
vm.runInContext(extract('function filePreview(', 'function clearPreviews('),ctx);
let mosaic=vm.runInContext('filePreview(task(1))',ctx);assert.match(mosaic,/multi-cover cover-2/);assert.match(mosaic,/data-work-preview="1"/);assert.match(mosaic,/2 files/);assert.equal((mosaic.match(/<img /g)||[]).length,2);
assert(ctx.popup.indexOf('<img')<ctx.popup.indexOf('Submission form'));
const galleryMarkup=extract('function galleryResults(', 'function galleryUpload(');
assert.match(galleryMarkup,/data-gallery-edit/);assert.match(galleryMarkup,/data-gallery-delete/);assert(!galleryMarkup.includes('submissionActions(t)')&&!galleryMarkup.includes('data-submission-view'));
console.log('PASS: Clickable multi-image gallery mosaic, no redundant preview buttons, direct submitted-file preview above details.');

Object.assign(ctx,{role:'emp:1',canAssign:()=>false,allowed:()=>true});
vm.runInContext(extract('function mayManageSubmission(', 'function galleryResults('),ctx);
assert.equal(vm.runInContext("mayManageSubmission({emp:1,submission:{}})",ctx),true);
assert.equal(vm.runInContext("mayManageSubmission({emp:2,submission:{}})",ctx),false);
assert.match(galleryMarkup,/data-gallery-download/);assert.match(galleryMarkup,/mayManageSubmission\(t\)/);
const downloaded=[];
const downloadCtx=vm.createContext({setTimeout:f=>f(),task:()=>({id:1,submission:{files:[{fileId:'one',name:'slide 1.png'},{fileId:'two',name:'slide 2.jpg'}]}}),allowed:()=>true,submissionFiles:s=>s.files,submissionUrl:(t,f)=>'/api/file?subId='+f.fileId,notify:()=>{},document:{body:{appendChild(){}},createElement:()=>({click(){downloaded.push([this.href,this.download])},remove(){}})}});
vm.runInContext(extract('async function downloadGalleryWork(', 'async function approveSubmission('),downloadCtx);
await vm.runInContext('downloadGalleryWork(1)',downloadCtx);
assert.deepEqual(downloaded,[['/api/file?subId=one','slide 1.png'],['/api/file?subId=two','slide 2.jpg']]);
assert.match(galleryMarkup,/Download all files/);assert(!galleryMarkup.includes('Download ZIP'));
console.log('PASS: Own-work gallery controls and separate original file downloads for multi-file submissions.');
{
 // Instagram: phones hand the files over, computers download them and open Instagram.
 const run=async(userAgent,active)=>{
  const log=[],status={textContent:''},button={disabled:true},files=[{fileId:'a',name:'1.png',type:'image/png',size:3},{fileId:'b',name:'notes.pdf',type:'application/pdf',size:3},{fileId:'c',name:'2.jpg',type:'image/jpeg',size:3}];
  const c=vm.createContext({File,task:()=>({id:1,submission:{files}}),allowed:()=>true,submissionFiles:s=>s.files,submissionUrl:(t,f)=>f.fileId,modalHead:x=>x,showModal:()=>{c.modal.open=true},modal:{open:false,close(){this.open=false}},$:q=>q==='#instagramStatus'?status:button,notify:x=>log.push(x),canPost:()=>true,postLinkForm:()=>'',postDialog:id=>log.push(['link',id]),fetch:async()=>new Response('abc'),downloadGalleryWork:async(id,list)=>log.push(['download',...list.map(f=>f.name)]),window:{open:u=>log.push(['open',u])},navigator:{userAgent,maxTouchPoints:0,userActivation:{isActive:active},canShare:()=>true,share:async d=>log.push(['share',...d.files.map(f=>f.name+' '+f.type)])}});
  vm.runInContext(extract('let instagramReady=','function downloadFile('),c);await vm.runInContext('postOnInstagram(1)',c);return {log,button,c};
 };
 assert.deepEqual((await run('Macintosh',true)).log,[['open','https://www.instagram.com/'],['download','1.png','2.jpg']]);
 const shared=['share','1.png image/png','2.jpg image/jpeg'];
 assert.deepEqual((await run('iPhone',true)).log,[shared,['link',1]],'the post link is asked for after sharing');
 const late=await run('Android',false);assert.deepEqual([late.log,late.button.disabled],[[],false]);await vm.runInContext('shareToInstagram()',late.c);assert.deepEqual(late.log,[shared,['link',1]]);
 assert.equal(vm.runInContext("instagramFiles({...task(1),studentOut:true}).length",late.c),0,'student outs have no Instagram button');
 console.log('PASS: Instagram posting shares files on phones and downloads them on computers.');
}
let editThumbs=vm.runInContext('galleryEditFiles(task(1))',ctx);
assert.equal((editThumbs.match(/<img /g)||[]).length,2);assert.equal((editThumbs.match(/data-file-remove/g)||[]).length,2);assert.equal((editThumbs.match(/data-file-yes=/g)||[]).length,2);assert.equal((editThumbs.match(/data-file-no/g)||[]).length,2);assert(!editThumbs.includes('checkbox'));assert.match(editThumbs,/file-remove-confirm" hidden/);
assert.match(extract('async function removeGalleryFile(', 'function editGallerySubmission('),/apiAction\('removeSubmissionFile'/);
console.log('PASS: Edit submission uses image thumbnails and explicit Yes/No confirmation for each individual file.');
const galleryFilterCtx=vm.createContext({galleryMode:'work',galleryType:'All',galleryEmployee:'All',galleryTeam:'All',galleryQuery:'',galleryDate:'',assignmentDay:t=>t.workDate||t.submission?.at,people:()=>[{id:1,name:'Sainul Abid',team:1},{id:2,name:'Dijil Das',team:2}],person:id=>({team:id}),works:()=>[{id:1,emp:1,status:'Completed',title:'Poster',submission:{at:'2026-12-23'}},{id:2,emp:2,status:'Pending',title:'Carousel',submission:{at:'2026-12-22'}},{id:3,emp:1,title:'Unsubmitted'}]});
galleryFilterCtx.activeDepartment='design';vm.runInContext(extract('const deptOf=', 'function setPreview('),galleryFilterCtx);
vm.runInContext(extract('function galleryEmployeeChoices(', 'function mayManageSubmission('),galleryFilterCtx);
assert.equal(vm.runInContext('galleryItems().length',galleryFilterCtx),2);
galleryFilterCtx.galleryEmployee='1';assert.equal(vm.runInContext('galleryItems().map(t=>t.id).join()',galleryFilterCtx),'1');
galleryFilterCtx.galleryEmployee='2';assert.equal(vm.runInContext('galleryItems().map(t=>t.id).join()',galleryFilterCtx),'2');
galleryFilterCtx.galleryEmployee='All';galleryFilterCtx.galleryTeam='2';assert.equal(vm.runInContext('galleryEmployeeChoices().map(p=>p.name).join()',galleryFilterCtx),'Dijil Das');assert.equal(vm.runInContext('galleryItems().map(t=>t.id).join()',galleryFilterCtx),'2');
assert.match(src,/id="galleryEmployee" aria-label="Filter by member"/);
galleryFilterCtx.galleryTeam='All';galleryFilterCtx.galleryDate='2026-12-23';assert.equal(vm.runInContext('galleryItems().map(t=>t.id).join()',galleryFilterCtx),'1');
galleryFilterCtx.galleryEmployee='2';assert.equal(vm.runInContext('galleryItems().length',galleryFilterCtx),0);
galleryFilterCtx.galleryDate='';assert.equal(vm.runInContext('galleryItems().map(t=>t.id).join()',galleryFilterCtx),'2');
Object.assign(galleryFilterCtx,{isEmployee:()=>true,esc:s=>s,options:items=>items.map(i=>i[1]).join(','),teams:()=>[{id:1,name:'Studio'}]});
vm.runInContext(extract('function galleryFilters(', 'function renderGallery('),galleryFilterCtx);
let employeeGalleryFilters=vm.runInContext('galleryFilters()',galleryFilterCtx);assert(!employeeGalleryFilters.includes('id="galleryEmployee"')&&!employeeGalleryFilters.includes('id="galleryTeam"'));assert.match(employeeGalleryFilters,/id="galleryDate"/);assert.match(employeeGalleryFilters,/id="gallerySearch"/);
galleryFilterCtx.isEmployee=()=>false;let leaderGalleryFilters=vm.runInContext('galleryFilters()',galleryFilterCtx);assert.match(leaderGalleryFilters,/id="galleryEmployee"/);assert.match(leaderGalleryFilters,/id="galleryTeam"/);assert.match(leaderGalleryFilters,/id="galleryDate"/);
{
 const all=galleryFilterCtx.works;Object.assign(galleryFilterCtx,{galleryEmployee:'All',works:()=>[...all(),{id:7,emp:1,studentOut:true,title:'38',submission:{at:'2026-12-24'}}]});
 const ids=()=>vm.runInContext('galleryItems().map(t=>t.id).join()',galleryFilterCtx);
 assert.equal(ids(),'1,2');galleryFilterCtx.galleryMode='students';assert.equal(ids(),'7');
 assert.equal(vm.runInContext('galleryEmployeeChoices().map(p=>p.id).join()',galleryFilterCtx),'1');
 assert.match(vm.runInContext('galleryFilters()',galleryFilterCtx),/All mentors/);
 Object.assign(galleryFilterCtx,{galleryMode:'work',works:all});
 const typed=[{id:1,workType:'Poster',teamId:1},{id:2,workType:'Carousel',teamId:1},{id:3,workType:'',teamId:1},{id:5,workType:'Thumbnail',teamId:1},{id:4,workType:'',teamId:9}].map(t=>({...t,emp:1,title:'W',submission:{at:'2026-12-2'+(9-t.id)}}));
 const baseTeam=galleryFilterCtx.team;Object.assign(galleryFilterCtx,{works:()=>typed,team:id=>({id,department:id===9?'video':'design'})});
 for(const [type,expected] of [['All','1,2,3,4,5'],['Poster','1,3'],['Carousel','2'],['Thumbnail','5']]){galleryFilterCtx.galleryType=type;assert.equal(ids(),expected)}
 Object.assign(galleryFilterCtx,{galleryType:'All',works:all,team:baseTeam});
 console.log('PASS: Gallery switches between works and students out, and filters posters and carousels.');
}
console.log('PASS: Employee gallery only search and date, management retains employee/team selectors, date combines with filters.');
assert(!src.includes('All submissions'));
assert(!/galleryUploadWork'\)\{[^}]*input\.value=''/.test(src),'choosing a work keeps the selected files');
console.log('PASS: Gallery dropdown defaults to All Works and switches by employee, with team scope and submitted works only.');
const workPeople=[{id:1,name:'Sainul Abid',team:1},{id:2,name:'Dijil Das',team:2}];
const workFilterCtx=vm.createContext({workEmployeeFilter:'All',teamFilter:'All',statusFilter:'All',query:'',people:()=>workPeople,person:id=>workPeople.find(p=>p.id===id),team:id=>({name:'Studio '+id}),works:()=>[{id:1,emp:1,title:'Poster',status:'Completed'},{id:2,emp:2,title:'Carousel',status:'Pending'},{id:3,emp:1,title:'Brochure',status:'Pending'}],options:items=>items.map(i=>i[1]).join(',')});
workFilterCtx.activeDepartment='design';vm.runInContext(extract('const deptOf=', 'function setPreview('),workFilterCtx);
vm.runInContext(extract('function workEmployeeChoices(', 'function showModal('),workFilterCtx);
assert.equal(vm.runInContext('filtered().length',workFilterCtx),3);
workFilterCtx.workEmployeeFilter='1';assert.equal(vm.runInContext('filtered().map(t=>t.id).join()',workFilterCtx),'1,3');
workFilterCtx.statusFilter='Pending';assert.equal(vm.runInContext('filtered().map(t=>t.id).join()',workFilterCtx),'3');
workFilterCtx.teamFilter='2';assert.equal(vm.runInContext('workEmployeeOptions()',workFilterCtx),'All members,Dijil Das');assert.equal(workFilterCtx.workEmployeeFilter,'All');assert.equal(vm.runInContext('filtered().map(t=>t.id).join()',workFilterCtx),'2');
assert.match(src,/id="workEmployeeFilter" aria-label="Filter by member"/);
assert.match(src,/table\(g\.works,\{allowSubmit:true,showDate:true\}\)/);
assert.match(src,/table\(tworks,\{showDate:true\}\)/);
assert.match(vm.runInContext('table([{id:42,emp:1,title:"New design",status:"Pending",workDate:"2026-12-23"}],{allowSubmit:true,showDate:true})',ctx),/Work date/);
console.log('PASS: All Works employee dropdown combines with existing filters; work dates shown on employee, team and grouped work tables.');

assert.equal(vm.runInContext('workChatDraft("Regarding work: Ad poster (#1)","Can you clarify?")',ctx),'Regarding work: Ad poster (#1)\n\nCan you clarify?');
assert.equal(vm.runInContext('workChatDraft("Regarding work: Ad poster (#1)","Regarding work: Ad poster (#1)")',ctx),'Regarding work: Ad poster (#1)');
assert.match(src,/chatWorkIntent=\{thread:contact.thread,mention\}/);
assert.match(src,/await selectChatThread\(contact.thread\)/);
console.log('PASS: Assigned work has personal chat shortcut, read-only preview and editable prefilled work reference.');

const mixTeams=[{id:1,name:'Studio',department:'design'},{id:4,name:'Studio',department:'video'}];
const combinedSource={teams:mixTeams,people:[{id:1,name:'Designer',team:1},{id:2,name:'Editor',team:4}],tasks:[{id:1,emp:1,status:'Pending'},{id:2,emp:2,status:'Completed'}]};
Object.assign(ctx,{activeDepartment:'all',isAdmin:()=>true,previewMode:false,team:id=>mixTeams.find(t=>t.id===Number(id)),combinedSource});
vm.runInContext(extract('const dualView=', 'function acceptState('),ctx);
assert.match(vm.runInContext('departmentSwitch()',ctx),/data-department="all" aria-pressed="true"/);
assert.equal(vm.runInContext("scopeDb(combinedSource,'all').tasks.length",ctx),2);
assert.equal(vm.runInContext("scopeDb(combinedSource,'design').tasks[0].id",ctx),1);
assert.equal(vm.runInContext("scopeDb(combinedSource,'video').tasks[0].id",ctx),2);
assert.equal(vm.runInContext('teamLabel(combinedSource.teams[1])',ctx),'Studio · Video');
assert.match(vm.runInContext("combinedTypeFields(1,'Poster',true)",ctx),/name="workType"/);
assert(!vm.runInContext("combinedTypeFields(4,'',true)",ctx).includes('name="workType"'));
ctx.isAdmin=()=>false;ctx.allDb={teams:[]};assert(!vm.runInContext('departmentSwitch()',ctx).includes('data-department'));
console.log('PASS: Combined workspace includes both departments, distinguishes identical teams, preserves separate tabs and correct work type fields, and is management-only.');
const logicalTeams=['Learners Studio','Brand Studio','Ad Studio'].flatMap((name,i)=>[{id:i+1,name,department:'design',lead:'Lead '+i},{id:i+4,name,department:'video',lead:'Lead '+i}]);
const logicalPeople=[{id:1,team:1,name:'Designer'},{id:2,team:4,name:'Editor'},{id:3,team:2,name:'Brand designer'}];
const logicalWorks=[{id:1,emp:1,status:'Completed'},{id:2,emp:2,status:'Pending'},{id:3,emp:3,status:'Pending'}];
Object.assign(ctx,{activeDepartment:'all',teams:()=>logicalTeams,people:()=>logicalPeople,person:id=>logicalPeople.find(p=>p.id===Number(id)),works:()=>logicalWorks,page:'Teams',teamId:1,team:id=>logicalTeams.find(t=>t.id===Number(id)),logicalTeams});
vm.runInContext(extract('function teamCard(', 'function personCard('),ctx);
assert.equal(vm.runInContext('groupedTeams(logicalTeams).length',ctx),3);
assert.equal(vm.runInContext('groupedTeams(logicalTeams)[0].groupIds.join()',ctx),'1,4');
assert.match(vm.runInContext('teamCard(groupedTeams(logicalTeams)[0])',ctx),/2 members/);
assert.match(vm.runInContext('teamCard(groupedTeams(logicalTeams)[0])',ctx),/1 \/ 2 completed/);
assert.match(vm.runInContext('teamCard(groupedTeams(logicalTeams)[0])',ctx),/<h3>Learners Studio<\/h3>/);
assert.equal(vm.runInContext('overviewWorks().length',ctx),2);
assert.equal(vm.runInContext("teamMatches('1',4)",ctx),true);
assert.equal(vm.runInContext("teamMatches('1',2)",ctx),false);
ctx.activeDepartment='design';assert.equal(vm.runInContext("teamMatches('1',4)",ctx),false);
assert.equal(vm.runInContext('groupedTeams(logicalTeams.filter(t=>t.department==="design")).length',ctx),3);
assert.match(src,/let group=ps\.filter\(p=>personTeams\(p\)\.some/);
console.log('PASS: Combined Teams displays three studios, totals include Poster and Video employees, team detail and filters include both, individual department views remain scoped.');

// One employee belongs to both department teams, but each assignment retains its own team.
const shared={teams:mixTeams,people:[{id:7,name:'Hybrid',team:1,teamIds:[1,4]}],tasks:[{id:71,emp:7,teamId:1,status:'Pending'},{id:72,emp:7,teamId:4,status:'Completed'}]};
ctx.shared=shared;ctx.activeDepartment='all';ctx.teams=()=>shared.teams;ctx.people=()=>shared.people;ctx.works=()=>shared.tasks;ctx.person=id=>shared.people.find(p=>p.id===id);ctx.team=id=>shared.teams.find(t=>t.id===id);
assert.equal(vm.runInContext("scopeDb(shared,'all').people.length",ctx),1);
assert.equal(vm.runInContext("scopeDb(shared,'design').tasks.map(t=>t.id).join()",ctx),'71');
assert.equal(vm.runInContext("scopeDb(shared,'video').tasks.map(t=>t.id).join()",ctx),'72');
assert.equal(vm.runInContext("scopeDb(shared,'video').people[0].id",ctx),7);
assert.match(vm.runInContext('teamCard(groupedTeams(shared.teams)[0])',ctx),/1 member/);
assert.match(vm.runInContext('teamCard(groupedTeams(shared.teams)[0])',ctx),/1 \/ 2 completed/);
ctx.allDb=shared;ctx.isEmployee=()=>true;assert.match(vm.runInContext('departmentSwitch()',ctx),/data-department="all"/);
console.log('PASS: Dual employee appears once in All, in both individual department views, with work attributed to the correct team.');
Object.assign(ctx,{allDb:{...shared,targetDefaults:[{emp:7,from:'2026-12',unit:'files',goals:[{kind:'Poster',count:45},{kind:'Own Concept Poster',count:5}]}],targetMonths:[]},isEmployee:()=>true,isAdmin:()=>false,activeDepartment:'all'});
assert.match(vm.runInContext('departmentBadges(shared.people[0])',ctx),/department-badge design">Poster/);
assert.match(vm.runInContext('departmentBadges(shared.people[0])',ctx),/department-badge video">Video/);
assert.match(vm.runInContext("targetSummary(shared.people[0],'2026-12',true)",ctx),/0 \/ 45/);
assert.match(vm.runInContext("targetSummary(shared.people[0],'2026-12',true)",ctx),/0 \/ 5/);
assert.match(vm.runInContext("targetSummary(shared.people[0],'2026-12',true)",ctx),/View monthly targets/);
assert.match(vm.runInContext("targetSummary(shared.people[0],'2026-12')",ctx),/Add submitted works/);
ctx.isEmployee=()=>false;ctx.isAdmin=()=>true;
assert.match(vm.runInContext("targetSummary(shared.people[0],'2026-12')",ctx),/Edit target/);
console.log('PASS: Poster and Video membership badges, monthly employee dashboard counts and management target controls.');

const leadScope=vm.createContext({role:'lead:1',previewMode:false,db:{teams:logicalTeams,people:logicalPeople,tasks:logicalWorks},esc:String});
vm.runInContext(extract('const person=id=>','const unseenWorks=')+extract('const deptOf=', 'function setPreview(')+extract('function statusButton(', 'function overviewWorks('),leadScope);
assert.equal(vm.runInContext('teams().length',leadScope),6);
assert.equal(vm.runInContext('works().length',leadScope),3);
assert.match(vm.runInContext("statusButton({...task(1),status:'Completed'})",leadScope),/data-toggle-work/);assert.equal(vm.runInContext("statusButton({...task(1),status:'Pending'})+statusButton({...task(1),status:'Completed',submission:{}})",leadScope),'');
assert.match(vm.runInContext('statusButton(task(3))',leadScope),/View only/);
assert.equal(vm.runInContext('canAssign({emp:1,teamId:4})',leadScope),true);
console.log('PASS: Team leads see all teams but have editing controls only for their own team.');
assert(!/\b(?:employees?|members?)\b/i.test(employeeMenu));
assert(src.includes('Preview member portal</a><button type="button" class="primary" data-copy-incharge>Copy incharge link</button><a class="button-link" href="/?incharge='));
assert(src.includes('Preview incharge portal</a>'));
assert(src.includes("employeePortal?'My workspace'"));
assert(src.includes("isEmployee()?'Search my works':'Search work or member'"));
console.log('PASS: Management member labels, both preview links and personal navigation.');

assert(src.includes("location.origin+'/?portal=incharge'"));

{
 const scope=vm.createContext({ready:true,previewMode:false,isEmployee:()=>false,deptOf:t=>t.department,deptName:d=>d,personTeams:p=>[p.team],allDb:{people:[{id:1,name:'MUHSIN P',team:1}],teams:[{id:1,name:'Brand Studio',department:'design'},{id:2,name:'Brand Studio',department:'video'}]}});
 vm.runInContext(extract('function directoryMatches(', 'function drawDirectory('),scope);
 assert.equal(scope.directoryMatches(' muhsin ')[0].id,1);
 assert.equal(scope.directoryMatches('brand studio').length,2);
 assert.equal(scope.directoryMatches('pending works').length,0);
 scope.isEmployee=()=>true;
 assert.equal(scope.directoryMatches('Muhsin').length,0);
 let listener,sent=0,desktop=true;
 vm.runInNewContext(extract("document.addEventListener('keydown',e=>","document.addEventListener('submit',async e=>"),{document:{addEventListener:(_,fn)=>listener=fn},window:{matchMedia:()=>({matches:desktop})},previewMode:false,chatSending:false});
 const evt={key:'Enter',target:{id:'chatText',value:'hello',form:{requestSubmit:()=>sent++}},preventDefault(){}};
 listener(evt);listener({...evt,shiftKey:true});listener({...evt,isComposing:true});desktop=false;listener(evt);
 assert.equal(sent,1);
 console.log('PASS: Member and team lookup, mobile, composition and chat Enter');
}
