import { api,kv } from 'sdk';
import { all,one } from '../lib/storage.js';
// Read-only diagnostics; direct CLI invocation only, never scheduled.
export default async function(){
 const bot=await api.getMe();
 const tables=await all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
 const counts={};
 for(const name of ['users','workspaces','stocks','notes','reminders'])if(tables.some(t=>t.name===name)){const row=await one('SELECT COUNT(*) AS count FROM '+name);counts[name]=row.count;}
 console.log(JSON.stringify({username:bot.username,botId:bot.id,tables:tables.map(t=>t.name),counts,heartbeat:await kv.get('pa:reminders:heartbeat')}));
}
