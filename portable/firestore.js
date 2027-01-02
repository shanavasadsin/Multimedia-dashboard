import {Firestore} from '@google-cloud/firestore';
let client;
export function firebaseEnv(config) {
  if (!client) {
    const account=JSON.parse(Buffer.from(config.FIREBASE_SERVICE_ACCOUNT_B64,'base64').toString());
    if(account.project_id!=='multimedia-hub-518609') throw new Error('Incorrect Firestore project');
    client=new Firestore({projectId:account.project_id,preferRest:true,
      credentials:{client_email:account.client_email,private_key:account.private_key}});
  }
  return {...config,storageDb:client,DB:workspaceStore(client)};
}

// The first document holds the revision and first chunk. A transaction guards
// simultaneous edits and prevents mixing chunks from different revisions.
export function workspaceStore(db) {
  const root=db.doc('workspaces/main');
  const part=i=>root.collection('parts').doc(String(i));
  const messages=thread=>root.collection('threads').doc(Buffer.from(thread).toString('base64url')).collection('messages');
  async function read(){
    const head=await root.get();
    if(!head.exists)return null;
    if(head.get('count')===1)return {revision:head.get('revision'),data:head.get('bytes').toString()};
    return db.runTransaction(async tx=>{
      const first=await tx.get(root);
      const pieces=[first.get('bytes')];
      for(let i=1;i<first.get('count');i++)pieces.push((await tx.get(part(i))).get('bytes'));
      return {revision:first.get('revision'),data:Buffer.concat(pieces).toString()};
    });
  }
  async function write(data,expected){
    const bytes=Buffer.from(data),size=700000,count=Math.ceil(bytes.length/size);
    if(count>12)throw Error('Workspace exceeds transaction size');
    return db.runTransaction(async tx=>{
      const old=await tx.get(root);
      if(expected===undefined?old.exists:!old.exists||old.get('revision')!==expected)return {meta:{changes:0}};
      tx.set(root,{revision:expected===undefined?0:expected+1,count,bytes:bytes.subarray(0,size)});
      for(let i=1;i<count;i++)tx.set(part(i),{bytes:bytes.subarray(i*size,(i+1)*size)});
      for(let i=count;i<(old.get('count')||0);i++)tx.delete(part(i));
      return {meta:{changes:1}};
    });
  }
  // Limit compatibility to the worker's fixed operations. No client SQL runs.
  const inbox=root.collection('counters').doc('inbox');
  const chatGroups=root.collection('chatGroups');
  return {
  async groupsFor(key){
    const rows=await chatGroups.where('members','array-contains',key).get();
    return rows.docs.map(doc=>({id:doc.id,...doc.data()}));
  },
  async createGroup(name,members){
    const ref=chatGroups.doc();
    await ref.create({name,members,created:new Date().toISOString()});
    return ref.id;
  },
  // Read position per person, so opening a chat on one device clears it on all of them.
  async chatRead(thread,actor,count){
    return db.runTransaction(async tx=>{
      const last=(await tx.get(inbox)).data()?.[thread];
      const value=Math.min(count,(last?.total||0)-(last?.sent?.[actor]||0));
      if(!last||value<=(last.read?.[actor]||0))return;
      tx.set(inbox,{[thread]:{read:{[actor]:value}}},{merge:true});
    });
  },
  async chatMessage(thread,id){
    return (await messages(thread).doc(String(id)).get()).data();
  },async chatAction(thread,id,actor,action,value){
    const ref=messages(thread).doc(String(id));
    return db.runTransaction(async tx=>{
      const row=(await tx.get(ref)).data();
      if(!row||row.thread!==thread)return null;
      if(action==='star'){
        const stars=new Set(row.stars||[]);
        if(value)stars.add(actor);else stars.delete(actor);
        row.stars=[...stars];tx.update(ref,{stars:row.stars});
      }else{
        const last=(await tx.get(inbox)).data()?.[thread];
        const update={revision:(last?.revision||0)+1};
        if(action==='pin'){
          if(value)update.pin={id,text:(row.body||JSON.parse(row.file||'null')?.name||'Attachment').slice(0,120)};
          else if(last?.pin?.id===id)update.pin=null;
        }else{
          const reactions={...row.reactions};
          if(value)reactions[actor]=value;else delete reactions[actor];
          row.reactions=reactions;tx.update(ref,{reactions});
        }
        tx.set(inbox,{[thread]:update},{merge:true});
      }
      return row;
    });
  },async deleteChatMessage(thread,id,sender){
    const ref=messages(thread).doc(String(id));
    return db.runTransaction(async tx=>{
      const row=(await tx.get(ref)).data();
      if(!row||row.thread!==thread||row.sender_key!==sender)return false;
      const last=(await tx.get(inbox)).data()?.[thread];
      tx.delete(ref);
      if(last)tx.set(inbox,{[thread]:{revision:(last.revision||0)+1,...(last.pin?.id===id?{pin:null}:{}),...(last.id===id?{text:'Message deleted'}:{})}},{merge:true});
      return true;
    });
  },async inbox(){return (await inbox.get()).data()||{}},async since(thread,id){
    const result=await messages(thread).orderBy('id').startAfter(id).limit(60).get();
    return result.docs.map(d=>d.data());
  },prepare(sql){
    function statement(...args){
      return {bind:statement, async first(){
        if(sql.startsWith('SELECT revision, data FROM workspace_state'))return read();
        if(sql.startsWith('SELECT * FROM chat_messages WHERE id'))return null;
        throw Error('Unknown read');
      },async run(){
        if(sql.startsWith('INSERT OR IGNORE INTO workspace_state'))return write(args[0]);
        if(sql.startsWith('UPDATE workspace_state'))return write(args[0],args[1]);
        if(!sql.startsWith('INSERT INTO chat_messages'))throw Error('Unknown write');
        const [thread,sender_key,sender_name,body,file,created,reply=null]=args;
        const seq=root.collection('counters').doc('messages');
        return db.runTransaction(async tx=>{
          const id=((await tx.get(seq)).get('last')||0)+1;
          const prior=(await tx.get(inbox)).data()?.[thread];
          const sent={...prior?.sent,[sender_key]:(prior?.sent?.[sender_key]||0)+1};
          tx.set(inbox,{[thread]:{id,created,sender:sender_key,text:body?.slice(0,100)||'Attachment',total:(prior?.total||0)+1,sent}},{merge:true});
          tx.set(seq,{last:id});
          tx.create(messages(thread).doc(String(id)),{id,thread,sender_key,sender_name,body,file,created,reply});
          return {meta:{last_row_id:id,changes:1}};
        });
      },async all(){
        if(!sql.startsWith('SELECT * FROM chat_messages WHERE thread'))throw Error('Unknown list');
        const [thread,before]=args;
        let q=messages(thread).orderBy('id','desc');
        if(before)q=q.startAfter(before);
        return {results:(await q.limit(61).get()).docs.map(d=>d.data())};
      }};
    }
    return statement();
  }};
}
