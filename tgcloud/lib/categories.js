import {all,one,write,fail,changed,id,str,seconds} from './storage.js';
import {access,scope} from './workspaces.js';

export function categoryName(value){const name=str(value,40).replace(/\s+/gu,' ');if(/[\x00-\x1f\x7f]/u.test(name))fail('Invalid category','INVALID_CATEGORY');return {name,normalized:name.toLowerCase()};}
function kindOf(value){if(value!=='stock'&&value!=='note')fail('Invalid category','INVALID_CATEGORY');return value;}
const dto=r=>({id:r.id,name:r.name,kind:r.kind,archived:r.archived_at!==null});
export async function resolveCategory(actor,w,kind,input,legacy=false){
 const p={actor,w,kind};
 if(Object.hasOwn(input,'categoryId')){
  if(input.categoryId===null)return {categoryId:null,category:''};
  const c=await one('SELECT id,name FROM categories WHERE id=:target AND workspace_id=:w AND kind=:kind AND archived_at IS NULL AND '+access('write'),{...p,target:id(input.categoryId)});
  if(!c)fail('Invalid category','INVALID_CATEGORY');return {categoryId:c.id,category:c.name};
 }
 if(!legacy||!String(input.category??'').trim())return {categoryId:null,category:''};
 const {name,normalized}=categoryName(input.category);
 await write('INSERT INTO categories(workspace_id,kind,name,normalized_name,created_by) SELECT :w,:kind,:name,:normalized,:actor WHERE '+access('write')+' ON CONFLICT(workspace_id,kind,normalized_name) DO NOTHING',{...p,name,normalized});
 const c=await one('SELECT id,name FROM categories WHERE workspace_id=:w AND kind=:kind AND normalized_name=:normalized AND archived_at IS NULL AND '+access('write'),{...p,normalized});
 if(!c)fail('Invalid category','INVALID_CATEGORY');return {categoryId:c.id,category:c.name};
}
// Recheck at write time: a category could have been archived since the preceding read.
export const categoryGuard=kind=>`(:categoryId IS NULL OR EXISTS(SELECT 1 FROM categories c WHERE c.id=:categoryId AND c.workspace_id=:w AND c.kind='${kind}' AND c.archived_at IS NULL))`;
export const categoryProjection=(kind,alias)=>`,(SELECT name FROM categories c WHERE c.id=${alias}.category_id AND c.workspace_id=${alias}.workspace_id AND c.kind='${kind}') AS category_name,(SELECT archived_at FROM categories c WHERE c.id=${alias}.category_id AND c.workspace_id=${alias}.workspace_id AND c.kind='${kind}') AS category_archived_at`;
export async function categoryAction(actor,input){
 const w=id(input.workspaceId),kind=kindOf(input.kind),a=input.action,p={actor,w,kind};await scope(actor,w,a==='list'?'read':'write');
 if(a==='list'){
  const count=kind==='stock'?'(SELECT COUNT(*) FROM stocks s WHERE s.workspace_id=:w AND s.category_id=c.id AND s.deleted_at IS NULL)':'(SELECT COUNT(*) FROM notes n WHERE n.workspace_id=:w AND n.category_id=c.id AND n.deleted_at IS NULL AND (n.visibility=\'shared\' OR n.author_id=:actor))';
  const rows=await all('SELECT c.*,'+count+' AS count FROM categories c WHERE c.workspace_id=:w AND c.kind=:kind AND '+access()+(input.includeArchived===true?'':' AND c.archived_at IS NULL')+' ORDER BY c.id LIMIT 500',p);
  return {categories:rows.map(r=>({...dto(r),count:r.count})).sort((a,b)=>a.name.localeCompare(b.name,'ru'))};
 }
 if(a==='create'){
  const d=categoryName(input.name);const r=await write('INSERT INTO categories(workspace_id,kind,name,normalized_name,created_by) SELECT :w,:kind,:name,:normalized,:actor WHERE '+access('write')+' ON CONFLICT(workspace_id,kind,normalized_name) DO NOTHING RETURNING *',{...p,...d});
  if(!r.rows.length)fail('Category exists','CATEGORY_EXISTS');return {category:dto(r.rows[0])};
 }
 const target=id(input.id);Object.assign(p,{target});const where=' WHERE id=:target AND workspace_id=:w AND kind=:kind AND '+access('write');
 if(a==='rename'){
  const d=categoryName(input.name);const r=await write('UPDATE categories SET name=:name,normalized_name=:normalized'+where+' AND NOT EXISTS(SELECT 1 FROM categories other WHERE other.workspace_id=:w AND other.kind=:kind AND other.normalized_name=:normalized AND other.id<>:target)',{...p,...d});
  if(r.rowsAffected!==1)fail('Category unavailable or duplicate','CATEGORY_EXISTS');
  // Authoritative name is the category row; legacy projection is repairable by rerunning rename/backfill.
  if(kind==='stock')await write('UPDATE stocks SET category=(SELECT name FROM categories WHERE id=:target AND workspace_id=:w) WHERE workspace_id=:w AND category_id=:target AND '+access('write'),p);
 }else if(a==='archive'||a==='restore')changed(await write('UPDATE categories SET archived_at=:archive'+where,{...p,archive:a==='archive'?seconds():null}));
 else fail('Invalid action');
 return {ok:true};
}
