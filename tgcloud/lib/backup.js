// Explicit schema allowlist. One SELECT creates one SQLite read snapshot, not per-table snapshots.
// KV is in the same Telegram account; this is logical protection, not disaster recovery.
import { kv } from 'sdk';
import { one,seconds } from './storage.js';
export const columns={
 users:'id telegram_id name created_at username first_name last_name status',
 user_settings:'user_id timezone active_workspace enabled_modules onboarded_at',probes:'telegram_id visits',
 categories:'id workspace_id kind name normalized_name created_by created_at archived_at',
 workspaces:'id owner_id kind personal_key name created_at deleted_at',
 members:'id workspace_id user_id role can_read can_write revoked_at invite_token',
 workspace_invitations:'id token workspace_id created_by expires_at revoked_at',
 stocks:'id workspace_id category category_id name quantity daily_use cycle version deleted_at unit minimum comment created_at creation_key created_by',
 inventory_transactions:'id workspace_id stock_id actor_id delta requested kind comment operation_key created_at',
 notes:'id workspace_id author_id visibility title body category_id creation_key version created_at updated_at deleted_at',
 reminders:'id workspace_id author_id visibility title due_at status creation_key version created_at deleted_at',
 notification_deliveries:'id reminder_id recipient_id version status created_at message_id'
};
export function checksum(s){let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return (h>>>0).toString(16).padStart(8,'0');}
export function validate(data){if(!data||Object.keys(data).length!==Object.keys(columns).length)throw Error('Backup tables mismatch');for(const [table,cols] of Object.entries(columns)){const keys=cols.split(' ');if(!Array.isArray(data[table])||data[table].some(r=>!r||Object.keys(r).length!==keys.length||keys.some(k=>!Object.prototype.hasOwnProperty.call(r,k))))throw Error('Backup columns mismatch');}return data;}
export async function snapshot(){
 const sql='SELECT json_object('+Object.entries(columns).map(([table,cols])=>"'"+table+"',json((SELECT json_group_array(json_object("+cols.split(' ').map(k=>"'"+k+"',"+k).join(',')+")) FROM "+table+"))").join(',')+') AS payload';
 const {payload}=await one(sql);validate(JSON.parse(payload));
 if(payload.length>240000)throw Error('Logical snapshot exceeds alpha size limit');
 return payload;
}
export async function saveSnapshot(){
 const payload=await snapshot(), stamp=(await one('SELECT lower(hex(randomblob(12))) AS id')).id;
 const parts=[];for(let pos=0;pos<payload.length;){let end=Math.min(pos+10000,payload.length);if(end<payload.length&&/^[\uD800-\uDBFF]$/.test(payload[end-1]))end--;parts.push(payload.slice(pos,end));pos=end;}
 const ttl=7*86400;
 for(const [i,part] of parts.entries())await kv.set('pa:backup:'+stamp+':'+i,part,{ttl});
 const read=[];for(let i=0;i<parts.length;i++)read.push(await kv.get('pa:backup:'+stamp+':'+i,{consistent:true}));
 if(read.some(x=>typeof x!=='string')||read.join('')!==payload)throw Error('Backup readback mismatch');
 const manifest={format:2,stamp,parts:parts.length,checksum:checksum(payload),createdAt:seconds(),tables:Object.keys(columns).length};
 await kv.set('pa:backup:'+stamp+':manifest',manifest,{ttl});await kv.set('pa:backup:latest',manifest,{ttl});
 return manifest;
}
