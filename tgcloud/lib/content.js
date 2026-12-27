import { all,one,write,fail,changed,id,str,int,seconds,visibility } from './storage.js';
import { access,scope } from './workspaces.js';
import {resolveCategory,categoryGuard,categoryProjection} from './categories.js';
const visible="(visibility='shared' OR author_id=:actor)";
const editable="(author_id=:actor OR (visibility='shared' AND "+access('manage')+"))";
export async function contentAction(type,actor,input){
 const table=type==='notes'?'notes':'reminders',note=type==='notes',a=input.action,w=id(input.workspaceId),p={actor,w};await scope(actor,w,a==='list'?'read':'write');
 if(a==='list'){const delivery=note?categoryProjection('note','notes'):",COALESCE((SELECT CASE WHEN d.status='claimed' AND d.created_at<:stale THEN 'unknown' ELSE d.status END FROM notification_deliveries d WHERE d.reminder_id=reminders.id AND d.recipient_id=:actor AND d.version=reminders.version),'waiting') AS delivery_status";return {items:await all('SELECT *'+delivery+' FROM '+table+' WHERE workspace_id=:w AND deleted_at IS NULL AND '+visible+' AND '+access()+' ORDER BY '+(note?'updated_at DESC,id DESC':'due_at ASC,id ASC')+' LIMIT 500',{...p,stale:seconds()-300})};}
 if(a==='create'){
 const title=str(input.title,120),vis=visibility(input.visibility),body=note?str(input.body??'',10000,true):'',due=note?0:int(input.dueAt,seconds()+1,4102444800);
 if(vis==='shared'&&!await one("SELECT id FROM workspaces WHERE id=:w AND kind='shared'",p))fail('Shared content requires shared workspace');
 const category=note?await resolveCategory(actor,w,'note',input):{};
 const operation=input.operationId===undefined?null:[actor,w,str(input.operationId,80)].join(':');
 const r=await write('INSERT INTO '+table+'(workspace_id,author_id,visibility,title,creation_key,'+(note?'body,category_id':'due_at')+') SELECT :w,:actor,:vis,:title,:operation,'+(note?':body,:categoryId':':due')+' WHERE '+access('write')+(note?' AND '+categoryGuard('note'):'')+' ON CONFLICT(creation_key) DO NOTHING RETURNING id',{...p,title,vis,body,due,operation,...category});
 if(r.rows.length)return {id:r.rows[0].id};
 const previous=operation&&await one('SELECT * FROM '+table+' WHERE creation_key=:operation AND author_id=:actor AND workspace_id=:w AND '+access('write'),{...p,operation});
 if(!previous)fail('Access denied');if(previous.deleted_at!==null||previous.version!==1||previous.title!==title||previous.visibility!==vis||(note?previous.body!==body||previous.category_id!==category.categoryId:previous.due_at!==due))fail('Operation ID reused with different payload');return {id:previous.id,repeated:true};
 }
 const target=id(input.id),version=id(input.version),where=' WHERE id=:target AND workspace_id=:w AND deleted_at IS NULL AND version=:version AND '+editable+' AND '+access('write');Object.assign(p,{target,version});
 if(a==='delete'){changed(await write('UPDATE '+table+' SET deleted_at=:now,version=version+1'+where,{...p,now:seconds()}));return {ok:true};}
 if(!note&&a==='complete'){changed(await write("UPDATE reminders SET status='completed',version=version+1"+where,p));return {ok:true};}
 if(a==='update'){
 const title=str(input.title,120);
 if(note){const change=Object.hasOwn(input,'categoryId'),category=change?await resolveCategory(actor,w,'note',input):{};changed(await write('UPDATE notes SET title=:title,body=:body,'+(change?'category_id=:categoryId,':'')+'updated_at=:now,version=version+1'+where+(change?' AND '+categoryGuard('note'):''),{...p,title,body:str(input.body??'',10000,true),now:seconds(),...category}));}
 else changed(await write("UPDATE reminders SET title=:title,due_at=:due,status='pending',version=version+1"+where+" AND status='pending'",{...p,title,due:int(input.dueAt,seconds()+1,4102444800)}));
 return {ok:true};
 }
 fail('Invalid action');
}
