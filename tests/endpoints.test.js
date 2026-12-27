import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import { SourceTextModule,SyntheticModule } from 'node:vm';
let sqlDb=new DatabaseSync(':memory:');
const column=(name,type)=>({name,type,mods:[],primaryKey(opts){this.mods.push('PRIMARY KEY'+(opts?.autoIncrement?' AUTOINCREMENT':''));return this;},notNull(){this.mods.push('NOT NULL');return this;},unique(){this.mods.push('UNIQUE');return this;},default(v){this.mods.push('DEFAULT '+(typeof v==='string'?"'"+v.replaceAll("'","''")+"'":typeof v==='object'?v.raw:v));return this;}});
const sql=(chunks,...vals)=>({raw:chunks.reduce((s,x,i)=>s+x+(i<vals.length?vals[i]?.name??vals[i]:''),'')});
const index=(name)=>({on:(...cols)=>({name,cols,unique:false})});
const unique=(name)=>({on:(...cols)=>({name,cols,unique:true})});
const table=(name,cols,extra)=>{sqlDb.exec('CREATE TABLE '+name+'('+Object.values(cols).map(c=>c.name+' '+c.type+' '+c.mods.join(' ')).join(',')+')');for(const i of Object.values(extra?.(cols)??{})){sqlDb.exec('CREATE '+(i.unique?'UNIQUE ':'')+'INDEX '+i.name+' ON '+name+'('+i.cols.map(c=>c.name).join(',')+')');}return cols;};
const db={async all(q,p){return sqlDb.prepare(q).all(p);},async get(q,p){return sqlDb.prepare(q).get(p);},async run(q,p){const st=sqlDb.prepare(q);if(/RETURNING/i.test(q)){const rows=st.all(p);return {rows,rowsAffected:rows.length};}const r=st.run(p);return {rows:[],rowsAffected:Number(r.changes)};}};
class EndpointError extends Error{constructor(message,parameters){super(message);this.parameters=parameters;}}
class BotApiError extends Error{constructor(code){super('test Bot API error');this.code=code;}}
let sendFailure=null;const callbacks=[];
const sent=[];const api={async getMe(){return {username:'test_bot'};},async sendMessage(p){if(sendFailure)throw sendFailure;sent.push(p);return {message_id:sent.length};},async answerCallbackQuery(p){callbacks.push(p);}};
const memory=new Map();const kv={async set(k,v){memory.set(k,v);},async get(k){return memory.get(k)??null;}};const cache={async incr(k,d){const v=(memory.get(k)||0)+d;memory.set(k,v);return v;}};
const sdk=new SyntheticModule(['db','EndpointError','BotApiError','api','kv','cache'],function(){this.setExport('db',db);this.setExport('EndpointError',EndpointError);this.setExport('BotApiError',BotApiError);this.setExport('api',api);this.setExport('kv',kv);this.setExport('cache',cache);},{identifier:'sdk'});
const exportsDb={table,integer:n=>column(n,'INTEGER'),text:n=>column(n,'TEXT'),unique,index,uniqueIndex:unique,sql};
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

test('invitation preview, confirmation, revocation, rejoining and legacy token retirement',async()=>{
 const A=601,B=602,C=603;for(const a of [A,B,C])await workspace({},ctx(a));
 const w=(await call(workspace,A,{action:'create',name:'Rejoin'})).id;
 const make=()=>call(workspace,A,{action:'invite',workspaceId:w});
 const i=await make(),token=i.url.split('i_')[1];
 const handler=await load('../tgcloud/handlers/message.js'),callback=await load('../tgcloud/handlers/callback_query.js');
 await handler({chat:{id:B,type:'private'},from:{id:B,first_name:'B'},text:'/start i_'+token});
 assert.match(sent.at(-1).text,/Rejoin/);
 await assert.rejects(call(inventory,B,{action:'list',workspaceId:w}),EndpointError);
 await callback({id:'cb',from:{id:B,first_name:'B'},message:{chat:{id:B,type:'private'}},data:'i_'+token});
 assert.match(callbacks.at(-1).text,/вступили/);
 await call(workspace,A,{action:'role',workspaceId:w,userId:B,role:'admin'});
 await assert.rejects(call(workspace,B,{action:'transfer',workspaceId:w,userId:C}),EndpointError);
 await call(workspace,B,{action:'switch',workspaceId:w});
 await call(workspace,A,{action:'remove',workspaceId:w,userId:B});
 assert.notEqual((await call(workspace,B,{action:'list'})).settings.active_workspace,w);
 await assert.rejects(call(workspace,B,{action:'accept',token}),EndpointError);
 // Simulate legacy consumed invite whose revoked_at had not previously been set.
 sqlDb.prepare('UPDATE workspace_invitations SET revoked_at=NULL WHERE id=?').run(i.id);
 const j=await make(),newToken=j.url.split('i_')[1];
 await call(workspace,B,{action:'accept',token:newToken});
 assert.equal((await call(workspace,B,{action:'list'})).spaces.find(x=>x.id===w).role,'member');
 await assert.rejects(call(workspace,C,{action:'accept',token}),EndpointError);
 await assert.rejects(call(workspace,B,{action:'invite',workspaceId:w}),EndpointError);
 const revoked=await make();await call(workspace,A,{action:'revoke',workspaceId:w,id:revoked.id});
 await assert.rejects(call(workspace,C,{action:'accept',token:revoked.url.split('i_')[1]}),EndpointError);
 const unused=await make();await call(workspace,A,{action:'delete',workspaceId:w});
 await assert.rejects(call(workspace,C,{action:'accept',token:unused.url.split('i_')[1]}),EndpointError);
});
test('stock creation conflict, zero, adjustment, archival and preserved history',async()=>{
 const A=701,a=await workspace({},ctx(A)),w=a.workspaceId;
 const stock={name:'Oil',category:'Food',unit:'l',quantity:0,minimum:0,dailyUse:0,comment:''};
 const create={action:'create',workspaceId:w,stock,operationId:'create'};
 const {id}=await call(inventory,A,create);await assert.rejects(call(inventory,A,{...create,stock:{...stock,quantity:1}}),EndpointError);
 const move={action:'move',workspaceId:w,id,operationId:'adj',kind:'adjust',amount:1200};
 await Promise.all([call(inventory,A,move),call(inventory,A,move)]);
 assert.equal((await call(inventory,A,{action:'list',workspaceId:w})).stocks[0].quantity,1200);
 await call(inventory,A,{action:'update',workspaceId:w,id,version:1,stock:{...stock,name:'Olive'}});
 await call(inventory,A,{action:'delete',workspaceId:w,id,version:2});
 assert.equal((await call(inventory,A,{action:'list',workspaceId:w})).stocks.length,0);
 assert.equal((await call(inventory,A,{action:'list',workspaceId:w,archived:true})).stocks[0].name,'Olive');
 assert.equal((await call(inventory,A,{action:'history',workspaceId:w,id})).transactions.length,2);
 await assert.rejects(call(inventory,A,{...move,operationId:'after-delete'}),EndpointError);
});
test('definite Bot API failure and ambiguous outcome never automatically resend',async()=>{
 const A=801,a=await workspace({},ctx(A)),w=a.workspaceId;
 for(const [failure,status] of [[new BotApiError(403),'failed'],[new Error('timeout'),'unknown']]){
  const {id}=await call(reminders,A,{action:'create',workspaceId:w,title:'Test '+status,visibility:'personal',dueAt:Math.floor(Date.now()/1000)+60});
  sqlDb.prepare('UPDATE reminders SET due_at=1 WHERE id=?').run(id);
  sendFailure=failure;try{await task();}finally{sendFailure=null;}
  const before=sent.length;await task();assert.equal(sent.length,before);
  assert.equal((await call(reminders,A,{action:'list',workspaceId:w})).items.find(x=>x.id===id).delivery_status,status);
 }
});
test('logical snapshot round trip into independent SQLite copy with schema and integrity verification',async()=>{
 const url=new URL('../tgcloud/lib/backup.js',import.meta.url).href;const m=await moduleFor(url);await m.link(link);await m.evaluate();
 const {snapshot,saveSnapshot,validate,columns,checksum}=m.namespace;
 const data=validate(JSON.parse(await snapshot()));const manifest=await saveSnapshot();
 const raw=Array.from({length:manifest.parts},(_,i)=>memory.get('pa:backup:'+manifest.stamp+':'+i)).join('');
 assert.equal(checksum(raw),manifest.checksum);assert.deepEqual(JSON.parse(raw),data);
 const copy=new DatabaseSync(':memory:');
 try{
  for(const row of sqlDb.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all())copy.exec(row.sql);
  for(const row of sqlDb.prepare("SELECT sql FROM sqlite_master WHERE type='index' AND sql IS NOT NULL").all())copy.exec(row.sql);
  for(const [name,cols] of Object.entries(columns)){const keys=cols.split(' '),q=copy.prepare('INSERT INTO '+name+'('+keys.join(',')+') VALUES('+keys.map(()=>'?').join(',')+')');for(const r of data[name])q.run(...keys.map(k=>r[k]));assert.deepEqual(copy.prepare('SELECT '+keys.join(',')+' FROM '+name+' ORDER BY '+keys[0]).all().map(r=>({...r})),data[name].slice().sort((a,b)=>a[keys[0]]-b[keys[0]]));}
  assert.equal(copy.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
 }finally{copy.close();}
});

test('preferences preserve hidden data and onboarding timestamp; invitation switches active space',async()=>{
 const A=901,B=902,a=await workspace({},ctx(A));await workspace({},ctx(B));assert.equal(a.settings.onboarded_at,null);
 for(const enabledModules of [[],['inventory','inventory'],['unknown'],null])await assert.rejects(call(workspace,A,{action:'preferences',enabledModules}),e=>e.parameters.code==='INVALID_MODULES');
 const first=await call(workspace,A,{action:'preferences',enabledModules:['notes'],onboarded:true});assert.deepEqual(first.settings.enabled_modules,['notes']);assert.ok(first.settings.onboarded_at>0);
 await call(workspace,A,{action:'preferences',enabledModules:['inventory','notes']});assert.equal((await workspace({},ctx(A))).settings.onboarded_at,first.settings.onboarded_at);
 const w=(await call(workspace,A,{action:'create',name:'Shared'})).id,inv=await call(workspace,A,{action:'invite',workspaceId:w});await call(workspace,B,{action:'accept',token:inv.url.split('i_')[1]});assert.equal((await workspace({},ctx(B))).settings.active_workspace,w);
});

test('category lifecycle: scope, kind, normalization, archived references and private counts',async()=>{
 const categories=await load('../tgcloud/endpoints/categories.js');const A=911,B=912,C=913;const a=await workspace({},ctx(A)),b=await workspace({},ctx(B));await workspace({},ctx(C));const w=(await call(workspace,A,{action:'create',name:'Shared'})).id;
 const inv=await call(workspace,A,{action:'invite',workspaceId:w});await call(workspace,B,{action:'accept',token:inv.url.split('i_')[1]});
 const category=(await call(categories,B,{action:'create',workspaceId:w,kind:'stock',name:'  Кофе  '})).category;
 await assert.rejects(call(categories,A,{action:'create',workspaceId:w,kind:'stock',name:'КОФЕ'}),e=>e.parameters.code==='CATEGORY_EXISTS');
 const noteCategory=(await call(categories,B,{action:'create',workspaceId:w,kind:'note',name:'Кофе'})).category;
 const stock={name:'Beans',categoryId:category.id,unit:'g',quantity:100,minimum:0,dailyUse:10,comment:''};
 for(const [actor,workspaceId,categoryId] of [[A,a.workspaceId,category.id],[B,w,noteCategory.id],[C,w,category.id]])await assert.rejects(call(inventory,actor,{action:'create',workspaceId,stock:{...stock,categoryId},operationId:'bad'}),EndpointError);
 const {id}=await call(inventory,B,{action:'create',workspaceId:w,stock,operationId:'good'});assert.equal((await call(inventory,A,{action:'list',workspaceId:w})).stocks[0].daysLeft,10);
 await call(categories,A,{action:'rename',workspaceId:w,kind:'stock',id:category.id,name:'Зёрна'});assert.equal((await call(inventory,A,{action:'list',workspaceId:w})).stocks[0].category,'Зёрна');assert.equal(sqlDb.prepare('SELECT category FROM stocks WHERE id=?').get(id).category,'Зёрна');
 await call(categories,A,{action:'archive',workspaceId:w,kind:'stock',id:category.id});await assert.rejects(call(inventory,B,{action:'create',workspaceId:w,stock,operationId:'archived'}),EndpointError);
 assert.ok((await call(inventory,A,{action:'list',workspaceId:w})).stocks[0].category_archived_at);await call(categories,A,{action:'restore',workspaceId:w,kind:'stock',id:category.id});
 await call(notes,B,{action:'create',workspaceId:w,title:'Private',body:'One\nTwo',visibility:'personal',categoryId:noteCategory.id});
 assert.equal((await call(categories,A,{action:'list',workspaceId:w,kind:'note'})).categories[0].count,0);assert.equal((await call(categories,B,{action:'list',workspaceId:w,kind:'note'})).categories[0].count,1);
 await assert.rejects(call(categories,C,{action:'list',workspaceId:w,kind:'note'}),EndpointError);await assert.rejects(call(categories,B,{action:'rename',workspaceId:b.workspaceId,kind:'stock',id:category.id,name:'bad'}),EndpointError);
 await call(workspace,A,{action:'remove',workspaceId:w,userId:B});await assert.rejects(call(categories,B,{action:'list',workspaceId:w,kind:'stock'}),EndpointError);
});

test('legacy backfill is resumable and idempotent and preserves inventory ledger',async()=>{
 const A=921,B=922,a=await workspace({},ctx(A)),b=await workspace({},ctx(B));
 sqlDb.prepare('UPDATE user_settings SET onboarded_at=-1 WHERE user_id=?').run(A);
 const insert=sqlDb.prepare('INSERT INTO stocks(workspace_id,category,name,quantity) VALUES(?,?,?,?)');for(const [w,c] of [[a.workspaceId,'Кофе'],[a.workspaceId,' кофе '],[a.workspaceId,'   '],[b.workspaceId,'Кофе']])insert.run(w,c,'Legacy',100);
 const url=new URL('../tgcloud/lib/migrateV1.js',import.meta.url).href,m=await moduleFor(url);await m.link(link);await m.evaluate();const {backfillV1}=m.namespace;
 let result;do{result=await backfillV1(2);}while(result.pending);const before=sqlDb.prepare('SELECT id,category_id,category,quantity FROM stocks WHERE workspace_id IN (?,?) ORDER BY id').all(a.workspaceId,b.workspaceId);
 assert.equal(before[0].category_id,before[1].category_id);assert.equal(before[2].category_id,null);assert.notEqual(before[0].category_id,before[3].category_id);assert.equal(before[0].quantity,100);
 assert.equal((await backfillV1()).processed,0);assert.deepEqual(sqlDb.prepare('SELECT id,category_id,category,quantity FROM stocks WHERE workspace_id IN (?,?) ORDER BY id').all(a.workspaceId,b.workspaceId),before);
 assert.ok((await workspace({},ctx(A))).settings.onboarded_at>0);assert.equal((await workspace({},ctx(B))).settings.onboarded_at,null);
});

test('lost-response retries for notes and reminders do not duplicate; stale concurrent edits fail',async()=>{
 const A=931,a=await workspace({},ctx(A)),w=a.workspaceId;
 for(const api of [notes,reminders]){
  const input={action:'create',workspaceId:w,title:'Retry safely',visibility:'personal',operationId:'same-op',body:'First\nSecond',dueAt:Math.floor(Date.now()/1000)+3600};
  const [x,y]=await Promise.all([call(api,A,input),call(api,A,input)]);assert.equal(x.id,y.id);
  assert.equal((await call(api,A,{action:'list',workspaceId:w})).items.filter(i=>i.id===x.id).length,1);
  await assert.rejects(call(api,A,{...input,title:'Changed'}),e=>e.parameters.code==='OPERATION_CONFLICT');
  const edit={...input,action:'update',id:x.id,version:1};const edits=await Promise.allSettled([call(api,A,{...edit,title:'Edit A'}),call(api,A,{...edit,title:'Edit B'})]);
  assert.equal(edits.filter(x=>x.status==='fulfilled').length,1);assert.equal(edits.filter(x=>x.status==='rejected').length,1);
  const item=(await call(api,A,{action:'list',workspaceId:w})).items.find(i=>i.id===x.id);assert.equal(item.version,2);assert.ok(['Edit A','Edit B'].includes(item.title));
  if(api===reminders){await call(api,A,{action:'complete',workspaceId:w,id:x.id,version:2});await assert.rejects(call(api,A,{...edit,version:3}),EndpointError);}
 }
});

test('upgrade an actual v0.1.1 schema copy with additive DDL, preserve legacy records and reopen',async()=>{
 const next=sqlDb,old=new DatabaseSync(':memory:');const tables=['user_settings','stocks','notes','reminders','categories'];
 const finalColumns=Object.fromEntries(tables.map(t=>[t,next.prepare('PRAGMA table_info('+t+')').all().map(c=>c.name).sort()]));
 const categoryDDL=next.prepare("SELECT sql FROM sqlite_master WHERE tbl_name='categories' AND sql IS NOT NULL ORDER BY type DESC").all().map(r=>r.sql);
 sqlDb=old;
 try{
  await load('./fixtures/schema-v011.js');
  old.exec("INSERT INTO users(telegram_id,name) VALUES(941,'Legacy'); INSERT INTO workspaces(id,owner_id,kind,personal_key,name) VALUES(1,941,'personal','user:941','Legacy'); INSERT INTO members(workspace_id,user_id,role) VALUES(1,941,'owner'); INSERT INTO user_settings(user_id,active_workspace) VALUES(941,1); INSERT INTO stocks(id,workspace_id,category,name,quantity,unit) VALUES(1,1,'Кофе','Beans',100,'g'); INSERT INTO inventory_transactions(workspace_id,stock_id,actor_id,delta,requested,kind,operation_key) VALUES(1,1,941,20,20,'add','legacy-operation'); INSERT INTO notes(workspace_id,author_id,visibility,title,body) VALUES(1,941,'personal','Legacy note','Line 1\nLine 2'); INSERT INTO reminders(workspace_id,author_id,visibility,title,due_at) VALUES(1,941,'personal','Legacy reminder',4102444700)");
  // Expected additive migration; CLI cloud dry-run is a separate pre-deploy gate.
  old.exec("ALTER TABLE user_settings ADD COLUMN enabled_modules TEXT NOT NULL DEFAULT '[\"inventory\",\"notes\",\"reminders\"]'; ALTER TABLE user_settings ADD COLUMN onboarded_at INTEGER DEFAULT -1; ALTER TABLE stocks ADD COLUMN category_id INTEGER; ALTER TABLE notes ADD COLUMN category_id INTEGER; ALTER TABLE notes ADD COLUMN creation_key TEXT; ALTER TABLE reminders ADD COLUMN creation_key TEXT; CREATE INDEX idx_stocks_category ON stocks(workspace_id,category_id); CREATE INDEX idx_notes_category ON notes(workspace_id,category_id); CREATE UNIQUE INDEX uq_notes_creation ON notes(creation_key); CREATE UNIQUE INDEX uq_reminders_creation ON reminders(creation_key)");
  for(const sql of categoryDDL)old.exec(sql);
  for(const t of tables)assert.deepEqual(old.prepare('PRAGMA table_info('+t+')').all().map(c=>c.name).sort(),finalColumns[t]);
  const m=await moduleFor(new URL('../tgcloud/lib/migrateV1.js',import.meta.url).href);assert.equal((await m.namespace.backfillV1()).pending,0);
  const a=await workspace({},ctx(941));assert.ok(a.settings.onboarded_at>0);assert.equal(a.settings.active_workspace,1);
  const s=(await call(inventory,941,{action:'list',workspaceId:1})).stocks[0];assert.equal(s.quantity,120);assert.equal(s.category,'Кофе');assert.equal((await call(inventory,941,{action:'history',workspaceId:1,id:1})).transactions.length,2);
  assert.equal((await call(notes,941,{action:'list',workspaceId:1})).items[0].body,'Line 1\nLine 2');assert.equal((await call(reminders,941,{action:'list',workspaceId:1})).items[0].title,'Legacy reminder');assert.equal(old.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
 }finally{sqlDb=next;old.close();}
});
