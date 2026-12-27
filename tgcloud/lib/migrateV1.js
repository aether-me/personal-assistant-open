import {all,one,write,seconds} from './storage.js';
// Invoke only in a separately authorized operator task, after additive schema migration.
// No transaction API is assumed. Unique keys and conditional writes permit interrupted runs to resume.
export async function backfillV1(limit=50){
 if(!Number.isSafeInteger(limit)||limit<1||limit>100)throw Error('Invalid batch size');
 const rows=await all('SELECT s.id,s.workspace_id,s.category,s.created_by,w.owner_id FROM stocks s JOIN workspaces w ON w.id=s.workspace_id WHERE s.category_id IS NULL AND s.category<>\'\' ORDER BY s.id LIMIT :limit',{limit});
 for(const r of rows){
  const name=r.category.trim().replace(/\s+/gu,' '),p={id:r.id,w:r.workspace_id,old:r.category,name,normalized:name.toLowerCase(),creator:r.created_by??r.owner_id};
  if(name){
   await write("INSERT INTO categories(workspace_id,kind,name,normalized_name,created_by) VALUES(:w,'stock',:name,:normalized,:creator) ON CONFLICT(workspace_id,kind,normalized_name) DO NOTHING",p);
   await write("UPDATE stocks SET category_id=(SELECT id FROM categories WHERE workspace_id=:w AND kind='stock' AND normalized_name=:normalized),category=(SELECT name FROM categories WHERE workspace_id=:w AND kind='stock' AND normalized_name=:normalized) WHERE id=:id AND workspace_id=:w AND category_id IS NULL AND category=:old",p);
  }else await write("UPDATE stocks SET category='' WHERE id=:id AND workspace_id=:w AND category_id IS NULL AND category=:old",p);
 }
 await write('UPDATE user_settings SET onboarded_at=:now WHERE onboarded_at=-1',{now:seconds()});
 const pending=await one("SELECT COUNT(*) AS count FROM stocks WHERE category_id IS NULL AND category<>''");
 return {processed:rows.length,pending:pending.count};
}
