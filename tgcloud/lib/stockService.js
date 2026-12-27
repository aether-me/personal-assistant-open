import { all,one,write,fail,changed,id,str,int,seconds } from './storage.js';
import { access,scope } from './workspaces.js';
import { resolveCategory,categoryGuard,categoryProjection } from './categories.js';
const balance='(s.quantity+COALESCE((SELECT SUM(t.delta) FROM inventory_transactions t WHERE t.stock_id=s.id AND t.workspace_id=s.workspace_id),0))';
const consumed='COALESCE((SELECT SUM(-t.delta) FROM inventory_transactions t WHERE t.stock_id=s.id AND t.workspace_id=s.workspace_id AND t.kind=\'consume\' AND t.created_at>=:since),0)';
const units=['pcs','g','kg','ml','l','pack'];
const key=(actor,w,stock,raw)=>[actor,w,stock,str(raw,80)].join(':');
function metadata(o){if(!o||!units.includes(o.unit))fail('Invalid unit');return {name:str(o.name),unit:o.unit,minimum:int(o.minimum??0),comment:str(o.comment??'',500,true),daily:int(o.dailyUse??0)};}
function normalize(row){const duration=Math.max(1,Math.min(30,(seconds()-(row.created_at||0))/86400));const avg=row.consumed30/duration;return {...row,category:row.category_name??row.category,quantity:row.balance,averageDaily:avg,daysLeft:row.daily_use>0?Math.floor(row.balance/row.daily_use):null,low:row.balance<=row.minimum};}
export async function stockAction(actor,input){
 const a=input.action,w=id(input.workspaceId),p={actor,w,since:seconds()-30*86400};await scope(actor,w,a==='list'||a==='history'?'read':'write');
 if(a==='list')return {stocks:(await all('SELECT s.*,'+balance+' AS balance,'+consumed+' AS consumed30'+categoryProjection('stock','s')+' FROM stocks s WHERE s.workspace_id=:w AND '+(input.archived===true?'s.deleted_at IS NOT NULL':'s.deleted_at IS NULL')+' AND '+access()+' ORDER BY s.name,s.id LIMIT 500',p)).map(normalize)};
 if(a==='create'){
 const d=metadata(input.stock),quantity=int(input.stock.quantity),op=key(actor,w,0,input.operationId);Object.assign(d,await resolveCategory(actor,w,'stock',input.stock,true));
 await write('INSERT INTO stocks(workspace_id,name,category,category_id,quantity,daily_use,unit,minimum,comment,created_at,creation_key,created_by) SELECT :w,:name,:category,:categoryId,:quantity,:daily,:unit,:minimum,:comment,:now,:op,:actor WHERE '+access('write')+' AND '+categoryGuard('stock')+' ON CONFLICT(creation_key) DO NOTHING',{...p,...d,quantity,op,now:seconds()});
 const row=await one('SELECT id,name,category_id,quantity,daily_use,unit,minimum,comment FROM stocks WHERE workspace_id=:w AND creation_key=:op AND '+access(),{...p,op});if(!row)fail('Access denied');if(row.name!==d.name||row.category_id!==d.categoryId||row.quantity!==quantity||row.daily_use!==d.daily||row.unit!==d.unit||row.minimum!==d.minimum||row.comment!==d.comment)fail('Operation ID reused with different payload or stock changed');return {id:row.id};
 }
 const stock=id(input.id);p.stock=stock;
 if(a==='history')return {transactions:await all('SELECT t.id,t.kind,t.delta,t.created_at,t.comment,u.name AS actor FROM inventory_transactions t JOIN stocks s ON s.id=t.stock_id AND s.workspace_id=t.workspace_id LEFT JOIN users u ON u.telegram_id=t.actor_id WHERE t.workspace_id=:w AND t.stock_id=:stock AND '+access()+' UNION ALL SELECT 0,\'initial\',s.quantity,s.created_at,\'\',u.name FROM stocks s LEFT JOIN users u ON u.telegram_id=s.created_by WHERE s.id=:stock AND s.workspace_id=:w AND '+access()+' ORDER BY 1 DESC LIMIT 200',p)};
 if(a==='update'){
 const d=metadata(input.stock);const setCategory=Object.hasOwn(input.stock,'categoryId')||Object.hasOwn(input.stock,'category');if(setCategory)Object.assign(d,await resolveCategory(actor,w,'stock',input.stock,true));changed(await write('UPDATE stocks SET name=:name,'+(setCategory?'category=:category,category_id=:categoryId,':'')+'minimum=:minimum,comment=:comment,daily_use=:daily,version=version+1 WHERE id=:stock AND workspace_id=:w AND deleted_at IS NULL AND unit=:unit AND version=:version AND '+access('write')+(setCategory?' AND '+categoryGuard('stock'):''),{...p,...d,version:id(input.version)}));return {ok:true};
 }
 if(a==='delete'){changed(await write('UPDATE stocks SET deleted_at=:now,version=version+1 WHERE id=:stock AND workspace_id=:w AND deleted_at IS NULL AND version=:version AND '+access('write'),{...p,now:seconds(),version:id(input.version)}));return {ok:true};}
 if(a==='move'){
 const kind=input.kind;if(!['add','consume','adjust'].includes(kind))fail('Invalid movement type');const amount=int(input.amount,kind==='adjust'?0:1);const op=key(actor,w,stock,input.operationId);const comment=str(input.comment??'',500,true);
 const previous=await one('SELECT id,kind,requested,comment FROM inventory_transactions WHERE operation_key=:op AND workspace_id=:w AND stock_id=:stock AND actor_id=:actor AND '+access('write'),{...p,op});
 if(previous){if(previous.kind!==kind||previous.requested!==amount||previous.comment!==comment)fail('Operation ID reused with different payload');return {id:previous.id,repeated:true};}
 const delta=kind==='add'?':amount':kind==='consume'?'-:amount':'(:amount-'+balance+')';
 await write('INSERT INTO inventory_transactions(workspace_id,stock_id,actor_id,delta,kind,comment,operation_key,requested) SELECT :w,:stock,:actor,'+delta+',:kind,:comment,:op,:amount FROM stocks s WHERE s.id=:stock AND s.workspace_id=:w AND s.deleted_at IS NULL AND '+access('write')+' AND ('+balance+'+'+delta+') BETWEEN 0 AND 1000000000 ON CONFLICT(operation_key) DO NOTHING',{...p,kind,amount,op,comment});
 const result=await one('SELECT id,kind,requested,comment FROM inventory_transactions WHERE operation_key=:op AND workspace_id=:w AND stock_id=:stock AND actor_id=:actor AND '+access('write'),{...p,op});
 if(!result)fail('Insufficient stock or access denied');if(result.kind!==kind||result.requested!==amount||result.comment!==comment)fail('Operation ID reused with different payload');return {id:result.id};
 }
 fail('Invalid action');
}
