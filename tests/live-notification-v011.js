import { all,one,write,seconds } from '../lib/storage.js';
import { contentAction } from '../lib/content.js';
const title='PA Open — тест уведомления Alpha 0.1.1';
export default async function(input){
 const users=await all("SELECT u.telegram_id,w.id AS workspace_id FROM users u JOIN workspaces w ON w.owner_id=u.telegram_id AND w.kind='personal' AND w.deleted_at IS NULL WHERE u.status='active' AND u.telegram_id>0 AND u.telegram_id<4503599627370496 LIMIT 2");
 if(users.length!==1){console.log('REAL_DELIVERY_NEEDS_EXPLICIT_ACCOUNT');return;}
 const actor=users[0].telegram_id,w=users[0].workspace_id,p={actor,w,title};
 let r=await one("SELECT id,version,status FROM reminders WHERE author_id=:actor AND workspace_id=:w AND visibility='personal' AND title=:title ORDER BY id DESC LIMIT 1",p);
 if(input?.action==='prepare'){
  if(!r){const result=await contentAction('reminders',actor,{action:'create',workspaceId:w,title,visibility:'personal',dueAt:seconds()+20});r=await one('SELECT id,version,status FROM reminders WHERE id=:id',{id:result.id});}
  console.log('REAL_REMINDER_PREPARED');return;
 }
 if(!r){console.log('REAL_REMINDER_MISSING');return;}
 const delivery=await one('SELECT status,message_id FROM notification_deliveries WHERE reminder_id=:id AND recipient_id=:actor AND version=:version',{id:r.id,actor,version:r.version});
 if(delivery?.status==='sent'&&Number.isSafeInteger(delivery.message_id)){
  const count=await one("SELECT COUNT(*) AS count FROM notification_deliveries WHERE reminder_id=:id AND recipient_id=:actor",{id:r.id,actor});
  if(count.count!==1)throw Error('Unexpected delivery count');
  console.log('REAL_TELEGRAM_DELIVERY_CONFIRMED');
  return;
 }
 console.log('REAL_DELIVERY_STATUS '+(['claimed','failed','unknown','cancelled'].includes(delivery?.status)?delivery.status:'waiting'));
}
