import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const code=fs.readFileSync('web/live/app.js','utf8');
const voiceCode=code.slice(code.indexOf('function voiceTime('),code.indexOf('async function loadChatDirectory('));
let stopped=0, messages=[], mic={}, panel={}, attach={files:[]}, send={}, audioUrls=new Set(), clock={}, recorder;
const stream={getTracks:()=>[{stop:()=>stopped++}]};
class FakeRecorder {
 static isTypeSupported(t){return t.startsWith('audio/webm')}
 constructor(s,options){this.state='inactive';this.mimeType=options.mimeType;recorder=this}
 pause(){this.state='paused'} resume(){this.state='recording'} start(){this.state='recording'}
 stop(){this.state='inactive';this.ondataavailable({data:new Blob(['recorded'])});this.onstop()}
}
const form={querySelector:s=>s==='[type=submit]'?send:attach};
const context=vm.createContext({console,Date,Blob,File,MediaRecorder:FakeRecorder,navigator:{mediaDevices:{getUserMedia:async()=>stream}},chatVoice:null,chatSending:false,chatThread:'group:test',activeDepartment:'design',currentChat:()=>({}),previewMode:false,page:'Chat',chatAudioTypes:['audio/webm','audio/mp4'],setInterval:()=>123,clearInterval:()=>{},URL:{createObjectURL:()=>{audioUrls.add('blob:test');return 'blob:test'},revokeObjectURL:u=>audioUrls.delete(u)},esc:s=>s,notify:s=>messages.push(s),$:s=>({'#chatVoicePanel':panel,'[data-chat-voice]':mic,'#chatForm':form,'#voiceClock':clock})[s]});
vm.runInContext(voiceCode,context);
await vm.runInContext('startChatVoice()',context);
assert.equal(context.chatVoice.state,'recording');assert.equal(send.disabled,true);assert.equal(mic.disabled,true);assert.match(panel.innerHTML,/Recording/);
vm.runInContext('toggleRecording()',context);assert.equal(recorder.state,'paused');vm.runInContext('toggleRecording()',context);assert.equal(recorder.state,'recording');vm.runInContext('stopChatVoice()',context);
assert.equal(context.chatVoice.state,'ready');assert.equal(context.chatVoice.file.type,'audio/webm');assert.equal(context.chatVoice.file.size,8);assert.equal(send.disabled,false);assert.match(panel.innerHTML,/Preview recording/);assert(stopped>0);
vm.runInContext('cancelChatVoice()',context);assert.equal(context.chatVoice,null);assert.equal(audioUrls.size,0);assert.equal(mic.disabled,false);assert.equal(panel.hidden,true);
await vm.runInContext('startChatVoice()',context);vm.runInContext('cancelChatVoice()',context);assert.equal(context.chatVoice,null);assert.equal(recorder.state,'inactive');assert.equal(audioUrls.size,0);
context.navigator.mediaDevices.getUserMedia=async()=>{throw new Error('denied')};await vm.runInContext('startChatVoice()',context);assert.equal(context.chatVoice,null);assert.match(messages.at(-1),/Microphone unavailable/);
console.log('PASS: Recording state, preview, stop, cancel, microphone release and permission failure (mock recorder).');
