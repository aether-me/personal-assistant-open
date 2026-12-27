// Operator-only temporary task, never deploy this file as an endpoint or scheduled task.
import {kv} from 'sdk';
import {snapshot,checksum,saveSnapshot} from '../lib/backup.js';
import {one,seconds} from '../lib/storage.js';

export default async function(){
 const baseline=await kv.get('pa:backup:latest',{consistent:true});
 if(baseline?.format!==1||baseline.tables!==11||!Number.isInteger(baseline.parts)||baseline.parts<1||baseline.parts>30||!baseline.stamp||seconds()-baseline.createdAt>900)throw Error('Fresh v0.1.1 backup required');
 const chunks=[];
 for(let i=0;i<baseline.parts;i++)chunks.push(await kv.get('pa:backup:'+baseline.stamp+':'+i,{consistent:true}));
 if(chunks.some(x=>typeof x!=='string')||checksum(chunks.join(''))!==baseline.checksum)throw Error('Backup checksum mismatch');
 const old=JSON.parse(chunks.join('')),current=JSON.parse(await snapshot());
 if(Object.keys(old).length!==11||Object.keys(current).length!==12)throw Error('Unexpected snapshot schema');
 for(const [table,rows] of Object.entries(old)){
  const key=table==='user_settings'?'user_id':table==='probes'?'telegram_id':'id';
  if(!Array.isArray(rows)||!Array.isArray(current[table]))throw Error('Missing table');
  const present=new Map(current[table].map(row=>[row[key],row]));
  for(const row of rows){
   const next=present.get(row[key]);if(!next)throw Error('Pre-existing row missing: '+table);
   if(table==='inventory_transactions'&&Object.keys(row).some(k=>row[k]!==next[k]))throw Error('Immutable inventory ledger changed');
  }
 }
 const indexes=await one("SELECT COUNT(*) AS count FROM sqlite_master WHERE type='index' AND name IN ('uq_notes_creation','uq_reminders_creation') AND sql LIKE 'CREATE UNIQUE INDEX%'");
 if(indexes.count!==2)throw Error('Required unique indexes missing');
 const pending=await one("SELECT COUNT(*) AS count FROM stocks WHERE category_id IS NULL AND category<>''");
 const dangling=await one("SELECT COUNT(*) AS count FROM stocks s LEFT JOIN categories c ON c.id=s.category_id AND c.workspace_id=s.workspace_id AND c.kind='stock' WHERE s.category_id IS NOT NULL AND c.id IS NULL");
 if(pending.count!==0||dangling.count!==0)throw Error('Category backfill inconsistent');
 await kv.set('pa:backup:pre-v1',baseline,{ttl:7*86400});
 const after=await saveSnapshot();
 console.log('V1_DATA_VERIFIED old_tables=11 new_tables='+after.tables+' ledger_unchanged=true unique_indexes=2 pending=0');
}
