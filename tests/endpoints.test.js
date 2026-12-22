import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import { SourceTextModule,SyntheticModule } from 'node:vm';
const sqlDb=new DatabaseSync(':memory:');
const column=(name,type)=>({name,type,mods:[],primaryKey(opts){this.mods.push('PRIMARY KEY'+(opts?.autoIncrement?' AUTOINCREMENT':''));return this;},notNull(){this.mods.push('NOT NULL');return this;},unique(){this.mods.push('UNIQUE');return this;},default(v){this.mods.push('DEFAULT '+(typeof v==='string'?"'"+v.replaceAll("'","''")+"'":typeof v==='object'?v.raw:v));return this;}});
const sql=(chunks,...vals)=>({raw:chunks.reduce((s,x,i)=>s+x+(i<vals.length?vals[i]?.name??vals[i]:''),'')});
const index=(name)=>({on:(...cols)=>({name,cols,unique:false})});
const unique=(name)=>({on:(...cols)=>({name,cols,unique:true})});
const table=(name,cols,extra)=>{sqlDb.exec('CREATE TABLE '+name+'('+Object.values(cols).map(c=>c.name+' '+c.type+' '+c.mods.join(' ')).join(',')+')');for(const i of Object.values(extra?.(cols)??{})){sqlDb.exec('CREATE '+(i.unique?'UNIQUE ':'')+'INDEX '+i.name+' ON '+name+'('+i.cols.map(c=>c.name).join(',')+')');}return cols;};
const db={async all(q,p){return sqlDb.prepare(q).all(p);},async get(q,p){return sqlDb.prepare(q).get(p);},async run(q,p){const st=sqlDb.prepare(q);if(/RETURNING/i.test(q)){const rows=st.all(p);return {rows,rowsAffected:rows.length};}const r=st.run(p);return {rows:[],rowsAffected:Number(r.changes)};}};
class EndpointError extends Error{}
const sent=[];const api={async getMe(){return {username:'test_bot'};},async sendMessage(p){sent.push(p);return {message_id:sent.length};}};
const memory=new Map();const kv={async set(k,v){memory.set(k,v);},async get(k){return memory.get(k)??null;}};const cache={async incr(k,d){const v=(memory.get(k)||0)+d;memory.set(k,v);return v;}};
const sdk=new SyntheticModule(['db','EndpointError','api','kv','cache'],function(){this.setExport('db',db);this.setExport('EndpointError',EndpointError);this.setExport('api',api);this.setExport('kv',kv);this.setExport('cache',cache);},{identifier:'sdk'});
const exportsDb={table,integer:n=>column(n,'INTEGER'),text:n=>column(n,'TEXT'),unique,index,sql};
const sdkDb=new SyntheticModule(Object.keys(exportsDb),function(){for(const [k,v] of Object.entries(exportsDb))this.setExport(k,v);},{identifier:'sdk/db'});
const modules=new Map();
async function moduleFor(url){if(!modules.has(url))modules.set(url,new SourceTextModule(await readFile(new URL(url),'utf8'),{identifier:url}));return modules.get(url);}
const link=async(spec,parent)=>spec==='sdk'?sdk:spec==='sdk/db'?sdkDb:moduleFor(new URL(spec,parent.identifier).href);
async function load(path){const m=await moduleFor(new URL(path,import.meta.url).href);if(m.status==='unlinked')await m.link(link);if(m.status==='linked')await m.evaluate();return m.namespace.default;}
await load('../tgcloud/schema.js');
const workspace=await load('../tgcloud/endpoints/workspace.js'),inventory=await load('../tgcloud/endpoints/inventory.js'),notes=await load('../tgcloud/endpoints/notes.js'),reminders=await load('../tgcloud/endpoints/reminders.js'),task=await load('../tgcloud/tasks/dueReminders.js');
const ctx=(id,date=Math.floor(Date.now()/1000))=>({initData:{user:{id,first_name:'Test '+id},auth_date:date}});
const call=(fn,actor,input)=>fn(input,ctx(actor));
test('three users, shared invite, permissions, inventory ledger, notes, reminders and isolation',async()=>{
 const A=101,B=202,C=303;const a=await workspace({},ctx(A)),b=await workspace({},ctx(B)),c=await workspace({},ctx(C));assert.notEqual(a.workspaceId,b.workspaceId);assert.notEqual(b.workspaceId,c.workspaceId);
 assert.equal((await workspace({},ctx(A))).workspaceId,a.workspaceId);
 await assert.rejects(workspace({},ctx(A,1)),EndpointError);
 const w=(await call(workspace,A,{action:'create',name:'Shared'})).id;
 const invite=await call(workspace,A,{action:'invite',workspaceId:w});const token=invite.url.split('i_')[1];
 await call(workspace,B,{action:'accept',token});await assert.rejects(call(workspace,C,{action:'accept',token}),EndpointError);
 await assert.rejects(call(workspace,B,{action:'role',workspaceId:w,userId:A,role:'admin'}),EndpointError);
 await assert.rejects(call(workspace,B,{action:'delete',workspaceId:w}),EndpointError);
 const stock={name:'Rice',category:'Food',unit:'g',quantity:100,minimum:10,comment:'',dailyUse:5};
 const s=await call(inventory,B,{action:'create',workspaceId:w,stock,operationId:'create-1'});
 assert.equal((await call(inventory,B,{action:'create',workspaceId:w,stock,operationId:'create-1'})).id,s.id);
 const add={action:'move',workspaceId:w,id:s.id,kind:'add',amount:40,operationId:'add-1'};
 await Promise.all([call(inventory,A,add),call(inventory,A,add)]);
 await call(inventory,B,{action:'move',workspaceId:w,id:s.id,kind:'consume',amount:20,operationId:'consume-1'});
 assert.equal((await call(inventory,A,{action:'list',workspaceId:w})).stocks[0].quantity,120);
 await assert.rejects(call(inventory,A,{...add,amount:50}),EndpointError);
 await assert.rejects(call(inventory,A,{...add,kind:'consume',amount:121,operationId:'negative'}),EndpointError);
 assert.equal((await call(inventory,A,{action:'history',workspaceId:w,id:s.id})).transactions.length,3);
 await assert.rejects(call(inventory,C,{action:'list',workspaceId:w}),EndpointError);
 await assert.rejects(call(inventory,C,{...add,workspaceId:w}),EndpointError);
 assert.deepEqual((await call(inventory,C,{action:'list',workspaceId:c.workspaceId})).stocks,[]);
 await call(notes,B,{action:'create',workspaceId:w,title:'Shared',body:'Shared body',visibility:'shared'});
 await call(notes,B,{action:'create',workspaceId:w,title:'Private',body:'Private body',visibility:'personal'});
 const n=(await call(notes,A,{action:'list',workspaceId:w})).items;assert.equal(n.length,1);assert.equal(n[0].title,'Shared');
 await assert.rejects(call(notes,C,{action:'list',workspaceId:w}),EndpointError);
 const reminder=await call(reminders,B,{action:'create',workspaceId:w,title:'Test reminder',visibility:'shared',dueAt:Math.floor(Date.now()/1000)+60});
 sqlDb.prepare('UPDATE reminders SET due_at=1 WHERE id=?').run(reminder.id);
 await task();await task();assert.equal(sent.length,2);assert.deepEqual(sent.map(x=>x.chat_id).sort(),[A,B]);
 const expired=await call(workspace,A,{action:'invite',workspaceId:w});sqlDb.prepare('UPDATE workspace_invitations SET expires_at=1 WHERE id=?').run(expired.id);
 await assert.rejects(call(workspace,C,{action:'accept',token:expired.url.split('i_')[1]}),EndpointError);
 await call(workspace,A,{action:'remove',workspaceId:w,userId:B});await assert.rejects(call(notes,B,{action:'list',workspaceId:w}),EndpointError);
});

test('bot start registers actor, opens app; settings, role transfer, note and reminder lifecycle',async()=>{
 const A=401,B=402;
 const handler=await load('../tgcloud/handlers/message.js');
 const before=sent.length;await handler({chat:{id:A,type:'private'},from:{id:A,first_name:'Test'},text:'/start'});
 assert.equal(sent.length,before+1);assert.equal(sent.at(-1).reply_markup.inline_keyboard[0][0].web_app.url,'https://app9224565110.tgcloud.ai/');
 await workspace({},ctx(B));const w=(await call(workspace,A,{action:'create',name:'Shared2'})).id;
 const inv=await call(workspace,A,{action:'invite',workspaceId:w});await call(workspace,B,{action:'accept',token:inv.url.split('i_')[1]});
 await call(workspace,A,{action:'role',workspaceId:w,userId:B,role:'admin'});await call(workspace,B,{action:'rename',workspaceId:w,name:'New name'});
 await call(workspace,A,{action:'transfer',workspaceId:w,userId:B});
 await assert.rejects(call(workspace,A,{action:'delete',workspaceId:w}),EndpointError);
 await call(workspace,A,{action:'settings',timezone:'Europe/Moscow'});assert.equal((await call(workspace,A,{action:'list'})).settings.timezone,'Europe/Moscow');
 const n=await call(notes,A,{action:'create',workspaceId:w,visibility:'personal',title:'Private',body:'Body'});
 const row=(await call(notes,A,{action:'list',workspaceId:w})).items.find(x=>x.id===n.id);
 await assert.rejects(call(notes,B,{action:'delete',workspaceId:w,id:row.id,version:row.version}),EndpointError);
 await call(notes,A,{action:'update',workspaceId:w,id:row.id,version:row.version,title:'Edited',body:'Changed'});
 const r=await call(reminders,A,{action:'create',workspaceId:w,visibility:'personal',title:'Future',dueAt:Math.floor(Date.now()/1000)+3600});
 const rr=(await call(reminders,A,{action:'list',workspaceId:w})).items.find(x=>x.id===r.id);
 await call(reminders,A,{action:'update',workspaceId:w,id:rr.id,version:rr.version,title:'Moved',dueAt:Math.floor(Date.now()/1000)+7200});
 const moved=(await call(reminders,A,{action:'list',workspaceId:w})).items.find(x=>x.id===r.id);assert.equal(moved.version,2);
 await call(reminders,A,{action:'complete',workspaceId:w,id:moved.id,version:moved.version});
 await task({}, {task:{schedule:{name:'due-reminders',time:12345}}});assert.equal((await kv.get('pa:reminders:heartbeat')).scheduledAt,12345);
});

test('decimal-string platform context registers, reopens and authorizes every protected business endpoint',async()=>{
 const A=501,B=502, aCtx=ctx(String(A),String(Math.floor(Date.now()/1000)));
 const a=await workspace({},aCtx);assert.equal(a.user.telegram_id,A);
 assert.equal((await workspace({},ctx(A))).workspaceId,a.workspaceId);
 const shared=(await workspace({action:'create',name:'Auth shared'},aCtx)).id;
 await workspace({action:'switch',workspaceId:shared},aCtx);
 assert.equal((await workspace({action:'list'},aCtx)).settings.active_workspace,shared);
 assert.deepEqual((await inventory({action:'list',workspaceId:shared},aCtx)).stocks,[]);
 await notes({action:'create',workspaceId:shared,title:'Auth note',body:'Body',visibility:'personal'},aCtx);
 await reminders({action:'create',workspaceId:shared,title:'Auth reminder',visibility:'personal',dueAt:Math.floor(Date.now()/1000)+3600},aCtx);
 assert.equal((await notes({action:'list',workspaceId:shared},aCtx)).items.length,1);
 assert.equal((await reminders({action:'list',workspaceId:shared},aCtx)).items.length,1);
 for(const fn of [workspace,inventory,notes,reminders]) {
  await assert.rejects(fn({workspaceId:shared,telegramId:A},{}),EndpointError);
  await assert.rejects(fn({workspaceId:shared},ctx(A,1)),EndpointError);
 }
 await workspace({},ctx(B));await assert.rejects(inventory({action:'list',workspaceId:shared},ctx(B)),EndpointError);
 const health=await load('../tgcloud/endpoints/health.js');
 assert.equal((await health({},aCtx)).telegramId,A);
 await assert.rejects(health({},{}),EndpointError);
});
