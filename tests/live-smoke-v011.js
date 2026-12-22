// Copied temporarily to tgcloud/tasks/alphaSmoke.js on the release runner only.
import { register,workspaceAction } from '../lib/workspaces.js';
import { stockAction } from '../lib/stockService.js';
import { contentAction } from '../lib/content.js';
import { write,one,seconds } from '../lib/storage.js';
import { requireActor } from '../lib/access.js';
const check=(condition,label)=>{if(!condition)throw Error('Live check failed: '+label);};
async function deny(fn,label){try{await fn();}catch{return;}throw Error('Expected denial: '+label);}
export default async function(){
 // These synthetic IDs exceed the documented 52-bit Telegram user ID range, but are safe JS integers.
 const A=4503599627372001,B=4503599627372002,C=4503599627372003,ids={A,B,C};
 try{
  const fresh=await one('SELECT COUNT(*) AS count FROM users WHERE telegram_id IN (:A,:B,:C)',ids);check(fresh.count===0,'synthetic IDs unused');
  const a=await register({id:A,first_name:'Alpha test A'}),b=await register({id:B,first_name:'Alpha test B'}),c=await register({id:C,first_name:'Alpha test C'});
  check(new Set([a.workspaceId,b.workspaceId,c.workspaceId]).size===3,'personal spaces');
  check((await register({id:A,first_name:'Alpha test A'})).workspaceId===a.workspaceId,'registration idempotent');
  const w=(await workspaceAction(A,{action:'create',name:'Alpha synthetic shared'})).id;
  const inv=await workspaceAction(A,{action:'invite',workspaceId:w});
  const token=inv.url.split('i_')[1];await workspaceAction(B,{action:'accept',token});
  await deny(()=>workspaceAction(C,{action:'accept',token}),'invite replay');
  await deny(()=>workspaceAction(B,{action:'delete',workspaceId:w}),'owner-only');
  const s=await stockAction(B,{action:'create',workspaceId:w,stock:{name:'Synthetic stock',category:'Test',unit:'g',quantity:100,minimum:10,dailyUse:1,comment:''},operationId:'create'});
  const move={action:'move',workspaceId:w,id:s.id,kind:'add',amount:20,operationId:'same-op'};
  await Promise.all([stockAction(A,move),stockAction(A,move)]);
  const consume={action:'move',workspaceId:w,id:s.id,kind:'consume',amount:80,operationId:'consume'};
  const competing=await Promise.allSettled([stockAction(A,consume),stockAction(B,consume)]);
  check(competing.filter(x=>x.status==='fulfilled').length===1,'concurrent nonnegative balance');
  const list=await stockAction(A,{action:'list',workspaceId:w});check(list.stocks[0].quantity===40,'balance and idempotency');
  check((await stockAction(A,{action:'history',workspaceId:w,id:s.id})).transactions.length===3,'history');
  await deny(()=>stockAction(C,{action:'list',workspaceId:w}),'cross-space read');
  await deny(()=>stockAction(C,move),'cross-space write');
  await contentAction('notes',B,{action:'create',workspaceId:w,title:'Synthetic shared',body:'Test',visibility:'shared'});
  await contentAction('notes',B,{action:'create',workspaceId:w,title:'Synthetic private',body:'Test',visibility:'personal'});
  check((await contentAction('notes',A,{action:'list',workspaceId:w})).items.length===1,'private note isolation');
  const reminder=await contentAction('reminders',B,{action:'create',workspaceId:w,title:'Synthetic future reminder',visibility:'personal',dueAt:seconds()+86400});
  const r=(await contentAction('reminders',B,{action:'list',workspaceId:w})).items[0];
  check(r.id===reminder.id,'reminder persisted');check((await contentAction('reminders',A,{action:'list',workspaceId:w})).items.length===0,'private reminder isolation');
  await contentAction('reminders',B,{action:'complete',workspaceId:w,id:r.id,version:r.version});
  await workspaceAction(A,{action:'role',workspaceId:w,userId:B,role:'admin'});
  await deny(()=>workspaceAction(B,{action:'role',workspaceId:w,userId:A,role:'admin'}),'admin cannot change owner');
  await workspaceAction(A,{action:'remove',workspaceId:w,userId:B});
  await deny(()=>contentAction('notes',B,{action:'list',workspaceId:w}),'revoked membership');
  const again=await workspaceAction(A,{action:'invite',workspaceId:w});await workspaceAction(B,{action:'accept',token:again.url.split('i_')[1]});check((await workspaceAction(B,{action:'list'})).spaces.find(x=>x.id===w).role==='member','safe rejoin');await deny(()=>workspaceAction(C,{action:'accept',token}),'legacy invite replay');
  const stock=(await stockAction(A,{action:'list',workspaceId:w})).stocks[0];await stockAction(A,{action:'delete',workspaceId:w,id:stock.id,version:stock.version});check((await stockAction(A,{action:'list',workspaceId:w,archived:true})).stocks.length===1,'archive visibility');check((await stockAction(A,{action:'history',workspaceId:w,id:stock.id})).transactions.length===3,'archive ledger preserved');
  try{requireActor({initData:{user:{id:A},auth_date:1}},seconds());throw Error('Accepted stale initData');}catch(e){if(e.message==='Accepted stale initData')throw e;}
  console.log('LIVE_ALPHA_SMOKE_PASS: 3 synthetic users; workspace, roles, invite, ledger concurrency, notes, reminders, isolation');
 }finally{
  // Preserve evidence; disable only reserved synthetic accounts/spaces, never delete data.
  await write('UPDATE workspaces SET deleted_at=:now WHERE owner_id IN (:A,:B,:C)',{...ids,now:seconds()});
  await write("UPDATE users SET status='test_disabled' WHERE telegram_id IN (:A,:B,:C)",ids);
 }
}
