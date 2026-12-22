// CLI-only: copied into tgcloud/tasks on a protected runner, never deployed.
// Every actor is outside the documented 52-bit Telegram ID range. Never call sendMessage.
import { EndpointError,kv } from 'sdk';
import { register,workspaceAction } from '../lib/workspaces.js';
import { stockAction } from '../lib/stockService.js';
import { contentAction } from '../lib/content.js';
import { one,all,write,seconds,qaSqlMetrics } from '../lib/storage.js';
const sizes=[10,50,100], start=4503599627370496;
const assert=(x,label)=>{if(!x)throw Error('QA assertion failed: '+label);};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function scope(input){
 const run=input.run,cohort=input.cohort;
 assert(Number.isSafeInteger(run)&&run>0&&sizes.includes(cohort),'valid run/cohort');
 const offset=cohort===10?0:cohort===50?100:300;
 const lo=start+run*1000+offset,hi=lo+cohort-1;
 assert(Number.isSafeInteger(hi)&&lo>start,'reserved IDs');
 return {lo,hi,cohort,prefix:'PAQA-'+run+'-'+cohort+'-',key:'pa:qa:v012:'+run+':'+cohort};
}
const count=async(q,p)=>Number((await one(q,p)).n);
const userWhere='telegram_id BETWEEN :lo AND :hi';
const wsWhere='owner_id BETWEEN :lo AND :hi';
const owned='workspace_id IN (SELECT id FROM workspaces WHERE '+wsWhere+')';
const checks={
 users:'SELECT COUNT(*) AS n FROM users WHERE '+userWhere,
 spaces:'SELECT COUNT(*) AS n FROM workspaces WHERE '+wsWhere,
 personal:"SELECT COUNT(*) AS n FROM workspaces WHERE "+wsWhere+" AND kind='personal'",
 shared:"SELECT COUNT(*) AS n FROM workspaces WHERE "+wsWhere+" AND kind='shared'",
 settings:'SELECT COUNT(*) AS n FROM user_settings WHERE user_id BETWEEN :lo AND :hi',
 stocks:'SELECT COUNT(*) AS n FROM stocks WHERE '+owned,
 notes:'SELECT COUNT(*) AS n FROM notes WHERE '+owned,
 reminders:'SELECT COUNT(*) AS n FROM reminders WHERE '+owned,
 ledger:'SELECT COUNT(*) AS n FROM inventory_transactions WHERE '+owned,
 members:'SELECT COUNT(*) AS n FROM members WHERE '+owned,
 invitations:'SELECT COUNT(*) AS n FROM workspace_invitations WHERE '+owned
};
async function totals(p){const out={};for(const [k,q] of Object.entries(checks))out[k]=await count(q,p);return out;}
async function guard(p){
 const users=await all('SELECT telegram_id,name FROM users WHERE '+userWhere,p);
 assert(users.every(u=>u.name===p.prefix+String(u.telegram_id-p.lo)),'only tagged synthetic users');
 const spaces=await all('SELECT id,owner_id,kind,name,personal_key FROM workspaces WHERE '+wsWhere,p);
 assert(spaces.every(w=>w.kind==='personal'?w.personal_key==='user:'+w.owner_id:w.kind==='shared'&&w.name.startsWith(p.prefix)),'only tagged synthetic workspaces');
 for(const [table,col] of [['members','user_id'],['stocks','created_by'],['inventory_transactions','actor_id'],['notes','author_id'],['reminders','author_id'],['workspace_invitations','created_by']]){
  assert(await count('SELECT COUNT(*) AS n FROM '+table+' WHERE '+owned+' AND ('+col+' IS NULL OR '+col+' NOT BETWEEN :lo AND :hi)',p)===0,'no external references '+table);
 }
 assert(await count('SELECT COUNT(*) AS n FROM members WHERE user_id BETWEEN :lo AND :hi AND NOT ('+owned+')',p)===0,'no memberships outside scope');
 assert(await count('SELECT COUNT(*) AS n FROM user_settings WHERE user_id NOT BETWEEN :lo AND :hi AND active_workspace IN (SELECT id FROM workspaces WHERE '+wsWhere+')',p)===0,'no external active setting');
 assert(await count('SELECT COUNT(*) AS n FROM notification_deliveries WHERE reminder_id IN (SELECT id FROM reminders WHERE '+owned+') AND recipient_id NOT BETWEEN :lo AND :hi',p)===0,'no external delivery');
}
const stockSpec={name:'QA stock',category:'QA',unit:'g',quantity:100,minimum:10,dailyUse:1,comment:'fixture'};
export default async function(input){
 const p=scope(input),action=input.action;
 if(action==='prepare'){
  const t=await totals(p);assert(Object.values(t).every(v=>v===0),'fresh reserved cohort');
  assert(await kv.add(p.key,{ready:true},{ttl:3600}),'exclusive cohort lock');
  console.log('QA_PREPARED '+JSON.stringify({cohort:p.cohort}));return;
 }
 assert((await kv.get(p.key))?.ready===true,'protected cohort prepared');
 if(action==='cleanup'){
  await guard(p);
  const before=await totals(p);
  // First quarantine these fixtures; no real user, foreign workspace, or real chat can be touched.
  await write("UPDATE users SET status='test_disabled' WHERE "+userWhere,p);
  await write('UPDATE workspaces SET deleted_at=:now WHERE '+wsWhere,{...p,now:seconds()});
  // Physical cleanup is limited to the exact run-owned fixtures, never schema or pre-existing rows.
  await write('DELETE FROM notification_deliveries WHERE reminder_id IN (SELECT id FROM reminders WHERE '+owned+')',p);
  for(const name of ['inventory_transactions','stocks','notes','reminders','workspace_invitations','members'])await write('DELETE FROM '+name+' WHERE '+owned,p);
  await write('DELETE FROM user_settings WHERE user_id BETWEEN :lo AND :hi',p);
  await write('DELETE FROM workspaces WHERE '+wsWhere,p);
  await write('DELETE FROM users WHERE '+userWhere,p);
  const after=await totals(p);assert(Object.values(after).every(v=>v===0),'all fixtures removed');
  await kv.delete(p.key);
  console.log('QA_CLEANUP '+JSON.stringify({cohort:p.cohort,before,after}));return;
 }
 if(action==='summary'||action==='population-summary'){
  await guard(p);const t=await totals(p);
  assert(t.users===p.cohort&&t.personal===p.cohort&&t.settings===p.cohort&&t.shared===(action==='population-summary'?p.cohort/10:p.cohort/5),'population and spaces');
  const first=(await one("SELECT id FROM workspaces WHERE owner_id=:lo AND kind='personal'",p)).id,last=p.hi;
  const before=await one('SELECT COUNT(*) AS n FROM stocks WHERE workspace_id=:w',{w:first});
  let denied=false;try{await stockAction(last,{action:'list',workspaceId:first});}catch(e){if(!(e instanceof EndpointError))throw e;denied=true;}
  assert(denied&&same(before,await one('SELECT COUNT(*) AS n FROM stocks WHERE workspace_id=:w',{w:first})),'cross-group isolation');
  const due=await count("SELECT COUNT(*) AS n FROM reminders WHERE "+owned+" AND deleted_at IS NULL AND status='pending' AND due_at<=:now",{...p,now:seconds()});
  const deliveries=await count('SELECT COUNT(*) AS n FROM notification_deliveries WHERE reminder_id IN (SELECT id FROM reminders WHERE '+owned+')',p);
  assert(due===0&&deliveries===0,'no fake notification delivery');
  console.log('QA_COHORT '+JSON.stringify({cohort:p.cohort,...t,crossGroupDenials:1,due,deliveries}));return;
 }
 assert(['personal','shared','shared-setup','shared-work','populate','population-shared'].includes(action)&&Number.isInteger(input.offset)&&input.offset>=0&&input.offset%5===0&&input.offset+5<=p.cohort,'bounded 5-user batch');
 const ids=Array.from({length:5},(_,i)=>p.lo+input.offset+i);
 const times=[],by={},started=Date.now();let ok=0,denied=0,concurrent=0,integrity=0;
 const record=(name,ms)=>{times.push(ms);by[name]=(by[name]||0)+1;};
 const call=async(name,fn)=>{const t=Date.now();try{const result=await fn();ok++;return result;}finally{record(name,Date.now()-t);}};
 const W=(a,i)=>call('workspaces',()=>workspaceAction(a,i)),S=(a,i)=>call('inventory',()=>stockAction(a,i)),N=(a,i)=>call('notes',()=>contentAction('notes',a,i)),R=(a,i)=>call('reminders',()=>contentAction('reminders',a,i));
 async function deny(name,fn,evidence){const before=await evidence(),t=Date.now();let rejected=false;try{await fn();}catch(e){if(!(e instanceof EndpointError))throw e;rejected=true;}finally{record(name,Date.now()-t);}assert(rejected,'expected endpoint denial '+name);denied++;assert(same(before,await evidence()),'denial did not mutate '+name);integrity++;}
 const balance=(w,id)=>one('SELECT s.quantity+COALESCE((SELECT SUM(delta) FROM inventory_transactions WHERE stock_id=s.id AND workspace_id=s.workspace_id),0) AS balance,s.version,s.deleted_at,(SELECT COUNT(*) FROM inventory_transactions WHERE stock_id=s.id AND workspace_id=s.workspace_id) AS moves FROM stocks s WHERE s.id=:id AND s.workspace_id=:w',{id,w});
 const row=(table,id)=>one('SELECT * FROM '+table+' WHERE id=:id',{id});
 const profile=async a=>{
  const label=p.prefix+String(a-p.lo),u=await call('register',()=>register({id:a,first_name:label})),w=u.workspaceId;
  assert((await call('register',()=>register({id:a,first_name:label}))).workspaceId===w,'repeat registration');
  await W(a,{action:'settings',timezone:'Europe/Moscow'});assert((await W(a,{action:'list'})).settings.timezone==='Europe/Moscow','settings');
  const s=(await S(a,{action:'create',workspaceId:w,stock:stockSpec,operationId:'create'})).id;
  await S(a,{action:'move',workspaceId:w,id:s,kind:'add',amount:20,operationId:'add'});
  await S(a,{action:'move',workspaceId:w,id:s,kind:'consume',amount:10,operationId:'consume'});
  await S(a,{action:'update',workspaceId:w,id:s,version:1,stock:{...stockSpec,name:'QA edited'}});
  assert((await balance(w,s)).balance===110,'personal stock balance');integrity++;
  const archived=(await S(a,{action:'create',workspaceId:w,stock:stockSpec,operationId:'archive'})).id;
  await S(a,{action:'delete',workspaceId:w,id:archived,version:1});
  assert((await S(a,{action:'list',workspaceId:w,archived:true})).stocks.some(x=>x.id===archived),'archive list');
  assert((await S(a,{action:'history',workspaceId:w,id:s})).transactions.length===3,'personal history');
  const n=(await N(a,{action:'create',workspaceId:w,title:'QA personal',body:'initial',visibility:'personal'})).id;
  await N(a,{action:'update',workspaceId:w,id:n,version:1,title:'QA search',body:'edited'});
  const extra=(await N(a,{action:'create',workspaceId:w,title:'QA remove',body:'',visibility:'personal'})).id;
  await N(a,{action:'delete',workspaceId:w,id:extra,version:1});
  assert((await N(a,{action:'list',workspaceId:w})).items.filter(x=>x.title.includes('search')).length===1,'note list/client search');
  const r=(await R(a,{action:'create',workspaceId:w,title:'QA reminder',visibility:'personal',dueAt:seconds()+604800})).id;
  await R(a,{action:'update',workspaceId:w,id:r,version:1,title:'QA moved',dueAt:seconds()+691200});
  const completed=(await R(a,{action:'create',workspaceId:w,title:'QA complete',visibility:'personal',dueAt:seconds()+604800})).id;await R(a,{action:'complete',workspaceId:w,id:completed,version:1});
  const removed=(await R(a,{action:'create',workspaceId:w,title:'QA delete',visibility:'personal',dueAt:seconds()+604800})).id;await R(a,{action:'delete',workspaceId:w,id:removed,version:1});
  assert((await R(a,{action:'list',workspaceId:w})).items.length===2,'reminder lifecycle');integrity++;
  return {a,w,s,n,r};
 };
 function report(){times.sort((a,b)=>a-b);const percentile=q=>times[Math.min(times.length-1,Math.ceil(q*times.length)-1)];console.log('QA_BATCH '+JSON.stringify({cohort:p.cohort,offset:input.offset,phase:action,users:['personal','populate'].includes(action)?5:0,shared:['shared','shared-setup','population-shared'].includes(action)?1:0,ok,denied,operations:times.length,concurrent,integrity,by,totalMs:Date.now()-started,p50:percentile(.5),p95:percentile(.95),max:times.at(-1),samples:times,sql:qaSqlMetrics()}));}
 if(action==='populate'){
  async function minimal(a){const label=p.prefix+String(a-p.lo),u=await call('register',()=>register({id:a,first_name:label})),w=u.workspaceId;
   await W(a,{action:'settings',timezone:'Europe/Moscow'});
   const s=(await S(a,{action:'create',workspaceId:w,stock:stockSpec,operationId:'create'})).id;
   await S(a,{action:'move',workspaceId:w,id:s,kind:'add',amount:5,operationId:'add'});
   await N(a,{action:'create',workspaceId:w,title:'QA personal',body:'synthetic',visibility:'personal'});
   await R(a,{action:'create',workspaceId:w,title:'QA future',visibility:'personal',dueAt:seconds()+604800});
   assert((await balance(w,s)).balance===105,'population stock balance');integrity++;
  }
  for(let i=0;i<ids.length;i+=2)await Promise.all(ids.slice(i,i+2).map(minimal));
  report();return;
 }
 if(action==='population-shared'){
  assert(input.offset%10===0,'population sample group');
  const [A,B,C]=ids,w=(await W(A,{action:'create',name:p.prefix+'shared-'+input.offset})).id;
  const inv=await W(A,{action:'invite',workspaceId:w});await W(B,{action:'accept',token:inv.url.split('i_')[1]});
  const s=(await S(A,{action:'create',workspaceId:w,stock:stockSpec,operationId:'shared-create'})).id;
  const move=a=>S(a,{action:'move',workspaceId:w,id:s,kind:'add',amount:10,operationId:'shared-add'});
  await Promise.all([move(A),move(B)]);concurrent+=2;
  assert((await balance(w,s)).balance===120&&(await balance(w,s)).moves===2,'population shared no lost updates');integrity++;
  await deny('isolation',()=>stockAction(C,{action:'list',workspaceId:w}),()=>balance(w,s));
  await N(B,{action:'create',workspaceId:w,title:'QA shared',body:'synthetic',visibility:'shared'});
  await R(A,{action:'create',workspaceId:w,title:'QA shared future',visibility:'shared',dueAt:seconds()+604800});
  report();return;
 }
 if(action==='personal'){
  // Two independent actor workflows at a time, never more than two on this phase.
  for(let i=0;i<ids.length;i+=2)await Promise.all(ids.slice(i,i+2).map(profile));
  report();return;
 }
 const [A,B,C,D,E]=ids;
 async function existing(a){const w=(await one("SELECT id FROM workspaces WHERE owner_id=:a AND kind='personal'",{a})).id;
 const s=(await one('SELECT id FROM stocks WHERE workspace_id=:w AND deleted_at IS NULL',{w})).id;
 const n=(await one('SELECT id FROM notes WHERE workspace_id=:w AND deleted_at IS NULL',{w})).id;
 const r=(await one("SELECT id FROM reminders WHERE workspace_id=:w AND status='pending' AND deleted_at IS NULL",{w})).id;return {a,w,s,n,r};}
 const pa=await existing(A),pb=await existing(B);
 let w,winner;const memberState=()=>all('SELECT user_id,role,revoked_at FROM members WHERE workspace_id=:w ORDER BY user_id',{w});
 if(action==='shared'||action==='shared-setup'){
 await deny('isolation',()=>stockAction(B,{action:'list',workspaceId:pa.w}),()=>balance(pa.w,pa.s));
 await deny('isolation',()=>contentAction('notes',B,{action:'update',workspaceId:pa.w,id:pa.n,version:2,title:'bad',body:''}),()=>row('notes',pa.n));
 await deny('isolation',()=>contentAction('reminders',B,{action:'delete',workspaceId:pa.w,id:pa.r,version:2}),()=>row('reminders',pa.r));
 await deny('isolation',()=>workspaceAction(B,{action:'members',workspaceId:pa.w}),()=>row('workspaces',pa.w));
 await deny('isolation',()=>workspaceAction(B,{action:'switch',workspaceId:pa.w}),()=>one('SELECT * FROM user_settings WHERE user_id=:a',{a:B}));
 await deny('isolation',()=>stockAction(B,{action:'move',workspaceId:pb.w,id:pa.s,kind:'add',amount:1,operationId:'spoof'}),()=>balance(pa.w,pa.s));
 w=(await W(A,{action:'create',name:p.prefix+'shared-'+input.offset})).id;
 const invite=async a=>{const i=await W(a,{action:'invite',workspaceId:w});return {id:i.id,token:i.url.split('i_')[1]};};
 const accept=async(a,i)=>W(a,{action:'accept',token:i.token});
 await accept(B,await invite(A));await W(A,{action:'role',workspaceId:w,userId:B,role:'admin'});
 await accept(C,await invite(B));
 const i=await invite(A),race=await Promise.allSettled([accept(D,i),accept(E,i)]);concurrent+=2;
 assert(race.filter(x=>x.status==='fulfilled').length===1&&race.filter(x=>x.status==='rejected'&&x.reason instanceof EndpointError).length===1,'single invite winner');denied++;integrity++;
 winner=race[0].status==='fulfilled'?D:E;const outsider=winner===D?E:D;
 await deny('roles',()=>workspaceAction(B,{action:'transfer',workspaceId:w,userId:C}),()=>row('workspaces',w));
 await deny('roles',()=>workspaceAction(C,{action:'role',workspaceId:w,userId:B,role:'member'}),memberState);
 await deny('roles',()=>workspaceAction(C,{action:'invite',workspaceId:w}),()=>all('SELECT id,expires_at,revoked_at FROM workspace_invitations WHERE workspace_id=:w ORDER BY id',{w}));
 const revoked=await invite(A);await W(A,{action:'revoke',workspaceId:w,id:revoked.id});
 await deny('invitation',()=>workspaceAction(outsider,{action:'accept',token:revoked.token}),memberState);
 await deny('invitation',()=>workspaceAction(outsider,{action:'accept',token:i.token}),memberState);
 if(action==='shared-setup'){report();return;}
 }else{
 w=(await one("SELECT id FROM workspaces WHERE owner_id=:a AND kind='shared' AND name=:name",{a:A,name:p.prefix+'shared-'+input.offset})).id;
 winner=(await one('SELECT user_id FROM members WHERE workspace_id=:w AND user_id IN (:D,:E) AND revoked_at IS NULL',{w,D,E})).user_id;
 }
 const s=(await S(A,{action:'create',workspaceId:w,stock:stockSpec,operationId:'shared-create'})).id;
 const add=a=>S(a,{action:'move',workspaceId:w,id:s,kind:'add',amount:10,operationId:'shared-add'});
 await Promise.all([add(A),add(B),add(C)]);concurrent+=3;
 await Promise.all([add(A),add(A)]);concurrent+=2;
 assert((await balance(w,s)).balance===130&&(await balance(w,s)).moves===3,'parallel adds and retry');integrity++;
 const consume=a=>S(a,{action:'move',workspaceId:w,id:s,kind:'consume',amount:80,operationId:'shared-consume'});
 const consumeRace=await Promise.allSettled([consume(A),consume(B)]);concurrent+=2;
 assert(consumeRace.filter(x=>x.status==='fulfilled').length===1&&consumeRace.filter(x=>x.status==='rejected'&&x.reason instanceof EndpointError).length===1,'negative balance race');denied++;
 assert((await balance(w,s)).balance===50&&(await balance(w,s)).moves===4,'parallel consume state');integrity++;
 const privateNote=(await N(C,{action:'create',workspaceId:w,title:'QA private',body:'hidden',visibility:'personal'})).id;
 await N(B,{action:'create',workspaceId:w,title:'QA shared',body:'visible',visibility:'shared'});
 assert((await N(A,{action:'list',workspaceId:w})).items.length===1,'shared visibility');
 await deny('isolation',()=>contentAction('notes',B,{action:'update',workspaceId:w,id:privateNote,version:1,title:'bad',body:''}),()=>row('notes',privateNote));
 await Promise.all([R(A,{action:'create',workspaceId:w,title:'QA shared future',visibility:'shared',dueAt:seconds()+604800}),R(B,{action:'create',workspaceId:w,title:'QA personal future',visibility:'personal',dueAt:seconds()+604800})]);concurrent+=2;
 assert((await R(C,{action:'list',workspaceId:w})).items.length===1,'private reminder hidden');integrity++;
 await Promise.all([W(B,{action:'switch',workspaceId:w}),S(B,{action:'list',workspaceId:pb.w})]);concurrent+=2;
 assert((await W(B,{action:'list'})).settings.active_workspace===w,'switch during independent explicit-space request');
 await W(A,{action:'remove',workspaceId:w,userId:C});
 await deny('isolation',()=>stockAction(C,{action:'move',workspaceId:w,id:s,kind:'add',amount:1,operationId:'revoked'}),()=>balance(w,s));
 await W(winner,{action:'leave',workspaceId:w});
 await deny('isolation',()=>contentAction('notes',winner,{action:'list',workspaceId:w}),memberState);
 assert((await balance(w,s)).balance===50,'final balance');integrity++;
 report();
}
