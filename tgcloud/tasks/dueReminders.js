import { api,kv,BotApiError } from 'sdk';
import { all,one,write,seconds } from '../lib/storage.js';
import { access } from '../lib/workspaces.js';
import {openAppMarkup} from '../lib/appConfig.js';
// Claim before calling Telegram. Never retry an ambiguous delivery automatically.
export default async function(_input,ctx){
 const now=seconds();
 const due=await all("SELECT r.id,r.workspace_id,r.version,r.title,u.telegram_id AS recipient FROM reminders r JOIN workspaces w ON w.id=r.workspace_id AND w.deleted_at IS NULL JOIN users u ON u.status='active' AND (u.telegram_id=r.author_id OR (r.visibility='shared' AND (u.telegram_id=w.owner_id OR EXISTS(SELECT 1 FROM members m WHERE m.workspace_id=w.id AND m.user_id=u.telegram_id AND m.revoked_at IS NULL AND m.can_read=1)))) WHERE r.status='pending' AND r.deleted_at IS NULL AND r.due_at<=:now AND "+access('read','r.workspace_id','u.telegram_id')+" AND NOT EXISTS(SELECT 1 FROM notification_deliveries d WHERE d.reminder_id=r.id AND d.recipient_id=u.telegram_id AND d.version=r.version) ORDER BY r.due_at LIMIT 25",{now});
 for(const row of due){
 const p={id:row.id,w:row.workspace_id,actor:row.recipient,version:row.version,now};
 const claim=await write("INSERT INTO notification_deliveries(reminder_id,recipient_id,version,status) SELECT r.id,:actor,r.version,'claimed' FROM reminders r WHERE r.id=:id AND r.workspace_id=:w AND r.version=:version AND r.status='pending' AND r.deleted_at IS NULL AND r.due_at<=:now AND (r.visibility='shared' OR r.author_id=:actor) AND "+access()+" ON CONFLICT(reminder_id,recipient_id,version) DO NOTHING",p);
 if(claim.rowsAffected!==1)continue;
 const current=await one("SELECT title,(SELECT name FROM workspaces WHERE id=:w) AS workspace_name FROM reminders WHERE id=:id AND workspace_id=:w AND version=:version AND status='pending' AND deleted_at IS NULL AND (visibility='shared' OR author_id=:actor) AND "+access(),p);
 if(!current){await write("UPDATE notification_deliveries SET status='cancelled' WHERE reminder_id=:id AND recipient_id=:actor AND version=:version",p);continue;}
 try{const msg=await api.sendMessage({chat_id:row.recipient,text:'Напоминание: '+current.title+'\nПространство: '+current.workspace_name,reply_markup:openAppMarkup});await write("UPDATE notification_deliveries SET status='sent',message_id=:message WHERE reminder_id=:id AND recipient_id=:actor AND version=:version",{...p,message:msg.message_id});}
 catch(e){const status=e instanceof BotApiError&&[400,401,403,404,429].includes(e.code)?'failed':'unknown';await write("UPDATE notification_deliveries SET status=:delivery WHERE reminder_id=:id AND recipient_id=:actor AND version=:version",{...p,delivery:status});}
 }
 if(ctx?.task?.schedule?.name==='due-reminders')await kv.set('pa:reminders:heartbeat',{scheduledAt:ctx.task.schedule.time,completedAt:seconds(),candidates:due.length});
}
