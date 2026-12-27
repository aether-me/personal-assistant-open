import { api,cache } from 'sdk';
import { invitationDigest } from './invitationDigest.js';
import { all,one,write,fail,changed,id,str,profile,seconds } from './storage.js';
export async function register(user){
 const p=profile(user);
 await write('INSERT INTO users(telegram_id,name,first_name,last_name,username) VALUES(:actor,:name,:first,:last,:username) ON CONFLICT(telegram_id) DO UPDATE SET name=excluded.name,first_name=excluded.first_name,last_name=excluded.last_name,username=excluded.username',p);
 const u=await one('SELECT telegram_id,name,first_name,last_name,username,status,created_at FROM users WHERE telegram_id=:actor',p);
 if(u?.status!=='active')fail('Account unavailable');
 await write("INSERT INTO workspaces(owner_id,kind,personal_key,name) VALUES(:actor,'personal',:key,'Личное') ON CONFLICT(personal_key) DO NOTHING",{...p,key:'user:'+p.actor});
 const w=await one("SELECT id,name FROM workspaces WHERE personal_key=:key AND owner_id=:actor AND deleted_at IS NULL",{...p,key:'user:'+p.actor});
 if(!w)fail('Personal workspace unavailable');
 await write("INSERT INTO members(workspace_id,user_id,role) VALUES(:w,:actor,'owner') ON CONFLICT(workspace_id,user_id) DO NOTHING",{w:w.id,actor:p.actor});
 await write('INSERT INTO user_settings(user_id,active_workspace,onboarded_at) VALUES(:actor,:w,NULL) ON CONFLICT(user_id) DO NOTHING',{actor:p.actor,w:w.id});
 return {user:u,workspaceId:w.id,name:w.name};
}
export function access(mode='read',space=':w',actor=':actor'){
 const member=mode==='owner'?'0':mode==='manage'?"m.role='admin'":mode==='write'?"(m.role='admin' OR (m.role IN ('member','owner') AND m.can_read=1 AND m.can_write=1))":"(m.role='admin' OR (m.role IN ('member','owner') AND m.can_read=1))";
 return `EXISTS(SELECT 1 FROM workspaces w JOIN users au ON au.telegram_id=${actor} AND au.status='active' LEFT JOIN members m ON m.workspace_id=w.id AND m.user_id=${actor} AND m.revoked_at IS NULL WHERE w.id=${space} AND w.deleted_at IS NULL AND (w.owner_id=${actor} OR (w.kind='shared' AND ${member})))`;
}
export async function scope(actor,w,mode='read'){id(w);if(!await one('SELECT id FROM workspaces WHERE id=:w AND '+access(mode),{actor,w}))fail('Access denied');}
export async function spaces(actor){return all("SELECT w.id,w.name,w.kind,CASE WHEN w.owner_id=:actor THEN 'owner' WHEN m.role='owner' THEN 'member' ELSE m.role END AS role FROM workspaces w LEFT JOIN members m ON m.workspace_id=w.id AND m.user_id=:actor AND m.revoked_at IS NULL WHERE w.deleted_at IS NULL AND (w.owner_id=:actor OR (w.kind='shared' AND m.id IS NOT NULL AND m.can_read=1)) ORDER BY w.kind,w.id",{actor});}
const inviteAvailable="i.revoked_at IS NULL AND i.expires_at>:now AND "+access('manage','i.workspace_id','i.created_by')+" AND NOT EXISTS(SELECT 1 FROM members used WHERE used.invite_token=i.token) AND w.kind='shared' AND w.deleted_at IS NULL AND w.owner_id<>:actor AND EXISTS(SELECT 1 FROM users WHERE telegram_id=:actor AND status='active') AND NOT EXISTS(SELECT 1 FROM members m WHERE m.workspace_id=w.id AND m.user_id=:actor AND m.revoked_at IS NULL)";
async function invitation(actor,token){
 if(typeof token!=='string'||!/^[a-f0-9]{48}$/.test(token))fail('Invalid invitation');
 if(await cache.incr('invite-attempt:'+actor,1,{ttl:60})>20)fail('Too many invitation attempts');
 const p={actor,token:invitationDigest(token),now:seconds()};
 const row=await one("SELECT i.id,i.workspace_id,w.name,i.expires_at,(SELECT name FROM users WHERE telegram_id=i.created_by) AS inviter_name FROM workspace_invitations i JOIN workspaces w ON w.id=i.workspace_id WHERE i.token=:token AND "+inviteAvailable,p);
 if(!row)fail('Invitation expired, used or membership already exists');
 return {row,p};
}
export async function preview(actor,token){const {row}=await invitation(actor,token);return {name:row.name,expiresAt:row.expires_at,inviterName:row.inviter_name,role:'member'};}
export async function accept(actor,token){
 const {row,p}=await invitation(actor,token);p.w=row.workspace_id;
 // Permanently retire a legacy consumed token before replacing a revoked membership.
 await write("UPDATE workspace_invitations SET revoked_at=COALESCE(revoked_at,:now) WHERE token IN (SELECT invite_token FROM members WHERE workspace_id=:w AND user_id=:actor AND revoked_at IS NOT NULL)",p);
 // Claim the invite exactly once. A crash after claim burns the invite (fail closed).
 const claim=await write("UPDATE workspace_invitations SET revoked_at=:now WHERE id IN (SELECT i.id FROM workspace_invitations i JOIN workspaces w ON w.id=i.workspace_id WHERE i.token=:token AND "+inviteAvailable+")",p);
 if(claim.rowsAffected!==1)fail('Invitation expired, used or membership already exists');
 const r=await write("INSERT INTO members(workspace_id,user_id,role,invite_token) SELECT i.workspace_id,:actor,'member',i.token FROM workspace_invitations i JOIN workspaces w ON w.id=i.workspace_id WHERE i.token=:token AND i.revoked_at=:now AND i.expires_at>:now AND w.kind='shared' AND w.deleted_at IS NULL AND w.owner_id<>:actor AND EXISTS(SELECT 1 FROM users WHERE telegram_id=:actor AND status='active') AND "+access('manage','i.workspace_id','i.created_by')+" ON CONFLICT(workspace_id,user_id) DO UPDATE SET role='member',can_read=1,can_write=1,revoked_at=NULL,invite_token=excluded.invite_token WHERE members.revoked_at IS NOT NULL",p);
 if(r.rowsAffected!==1)fail('Invitation no longer available; request a new link');
 let switched=false;try{switched=(await write('UPDATE user_settings SET active_workspace=:w WHERE user_id=:actor AND '+access(),p)).rowsAffected===1;}catch{/* Membership is already committed; never claim it failed. */}
 return {ok:true,workspaceId:p.w,switched};
}
const modules=['inventory','notes','reminders'];
function preferences(row){if(!row)return row;let enabled;try{enabled=JSON.parse(row.enabled_modules);}catch{}return {...row,enabled_modules:Array.isArray(enabled)&&enabled.length&&enabled.every(x=>modules.includes(x))?[...new Set(enabled)]:modules};}
export async function workspaceAction(actor,input){
 const a=input.action||'list';if(a==='list'){const list=await spaces(actor),settings=preferences(await one('SELECT timezone,active_workspace,enabled_modules,onboarded_at FROM user_settings WHERE user_id=:actor',{actor}));if(settings&&!list.some(x=>x.id===settings.active_workspace)){const personal=list.find(x=>x.kind==='personal');if(personal){await write("UPDATE user_settings SET active_workspace=:w WHERE user_id=:actor AND NOT "+access('read','user_settings.active_workspace'),{actor,w:personal.id});settings.active_workspace=personal.id;}}return {spaces:list,settings};}
 if(a==='preferences'){
  const enabled=input.enabledModules;if(!Array.isArray(enabled)||enabled.length<1||enabled.length>3||new Set(enabled).size!==enabled.length||enabled.some(x=>!modules.includes(x)))fail('Invalid modules','INVALID_MODULES');
  await write('UPDATE user_settings SET enabled_modules=:enabled,onboarded_at=CASE WHEN :done=1 THEN COALESCE(onboarded_at,:now) ELSE onboarded_at END WHERE user_id=:actor',{actor,enabled:JSON.stringify(modules.filter(x=>enabled.includes(x))),done:input.onboarded===true?1:0,now:seconds()});
  return {ok:true,settings:preferences(await one('SELECT timezone,active_workspace,enabled_modules,onboarded_at FROM user_settings WHERE user_id=:actor',{actor}))};
 }
 if(a==='preview')return preview(actor,input.token);
 if(a==='accept')return accept(actor,input.token);
 if(a==='create'){
 const name=str(input.name);const r=await write("INSERT INTO workspaces(owner_id,kind,name) VALUES(:actor,'shared',:name) RETURNING id",{actor,name});
 const w=r.rows[0].id;await write("INSERT INTO members(workspace_id,user_id,role) VALUES(:w,:actor,'owner') ON CONFLICT(workspace_id,user_id) DO NOTHING",{actor,w});return {id:w};
 }
 if(a==='settings'){const timezone=str(input.timezone,80);try{new Intl.DateTimeFormat('en',{timeZone:timezone});}catch{fail('Invalid timezone');}await write('UPDATE user_settings SET timezone=:timezone WHERE user_id=:actor',{actor,timezone});return {ok:true};}
 const w=id(input.workspaceId),p={actor,w};await scope(actor,w);
 if(a==='switch'){changed(await write('UPDATE user_settings SET active_workspace=:w WHERE user_id=:actor AND '+access(),p));return {ok:true};}
 if(a==='members')return {members:await all("SELECT u.telegram_id AS id,u.name,CASE WHEN w.owner_id=u.telegram_id THEN 'owner' WHEN m.role='owner' THEN 'member' ELSE m.role END AS role FROM workspaces w JOIN users u ON u.telegram_id=w.owner_id OR EXISTS(SELECT 1 FROM members mm WHERE mm.workspace_id=w.id AND mm.user_id=u.telegram_id AND mm.revoked_at IS NULL) LEFT JOIN members m ON m.workspace_id=w.id AND m.user_id=u.telegram_id WHERE w.id=:w AND "+access(),p)};
 if(a==='rename'){changed(await write('UPDATE workspaces SET name=:name WHERE id=:w AND '+access('manage'),{...p,name:str(input.name)}));return {ok:true};}
 if(a==='delete'){changed(await write("UPDATE workspaces SET deleted_at=:now WHERE id=:w AND kind='shared' AND "+access('owner'),{...p,now:seconds()}));return {ok:true};}
 if(a==='leave'){changed(await write('UPDATE members SET revoked_at=:now WHERE workspace_id=:w AND user_id=:actor AND revoked_at IS NULL AND EXISTS(SELECT 1 FROM workspaces WHERE id=:w AND owner_id<>:actor AND kind=\'shared\')',{...p,now:seconds()}));return {ok:true};}
 if(a==='invite'){
 await scope(actor,w,'manage');const bearer=(await one('SELECT lower(hex(randomblob(24))) AS token')).token;const r=await write("INSERT INTO workspace_invitations(token,workspace_id,created_by,expires_at) SELECT :digest,:w,:actor,:expires WHERE "+access('manage')+" AND EXISTS(SELECT 1 FROM workspaces WHERE id=:w AND kind='shared') RETURNING id,expires_at",{...p,digest:invitationDigest(bearer),expires:seconds()+86400});if(!r.rows.length)fail('Access denied');
 const bot=await api.getMe();return {id:r.rows[0].id,url:'https://t.me/'+bot.username+'?start=i_'+bearer,expiresAt:r.rows[0].expires_at};
 }
 if(a==='invites'){await scope(actor,w,'manage');return {invites:await all('SELECT id,expires_at,revoked_at FROM workspace_invitations WHERE workspace_id=:w AND NOT EXISTS(SELECT 1 FROM members m WHERE m.invite_token=workspace_invitations.token) AND '+access('manage'),p)};}
 if(a==='revoke'){changed(await write('UPDATE workspace_invitations SET revoked_at=:now WHERE id=:target AND workspace_id=:w AND '+access('manage'),{...p,target:id(input.id),now:seconds()}));return {ok:true};}
 if(a==='transfer'){
 const target=id(input.userId);if(target===actor)fail('Already owner');
 changed(await write("UPDATE workspaces SET owner_id=:target WHERE id=:w AND kind='shared' AND "+access('owner')+" AND EXISTS(SELECT 1 FROM members WHERE workspace_id=:w AND user_id=:target AND revoked_at IS NULL AND can_read=1 AND EXISTS(SELECT 1 FROM users WHERE telegram_id=:target AND status='active'))",{...p,target}));return {ok:true};
 }
 if(a==='role'||a==='remove'){
 const target=id(input.userId);if(target===actor)fail('Cannot change own role');
 const safeguard=" AND EXISTS(SELECT 1 FROM workspaces WHERE id=:w AND owner_id<>:target AND kind='shared') AND ("+access('owner')+" OR ("+access('manage')+" AND role IN ('member','owner')))";
 if(a==='remove')changed(await write('UPDATE members SET revoked_at=:now WHERE workspace_id=:w AND user_id=:target AND revoked_at IS NULL'+safeguard,{...p,target,now:seconds()}));
 else{if(!['admin','member'].includes(input.role))fail('Invalid role');await scope(actor,w,'owner');changed(await write('UPDATE members SET role=:role WHERE workspace_id=:w AND user_id=:target AND revoked_at IS NULL AND '+access('owner')+safeguard,{...p,target,role:input.role}));}return {ok:true};
 }
 fail('Invalid action');
}
