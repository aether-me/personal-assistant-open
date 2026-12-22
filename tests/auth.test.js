import test from 'node:test';
import assert from 'node:assert/strict';
import { inspectAuth, requireActor } from '../tgcloud/lib/access.js';
const now=1797946000, context=(id,date)=>({initData:{user:{id},auth_date:date}});
test('trusted context accepts canonical decimal representations',()=>{
 for(const id of [101,'101',4503599627370495,'4503599627370495']) for(const date of [now,String(now)]) assert.equal(requireActor(context(id,date),now),Number(id));
 assert.deepEqual(inspectAuth(context(101,String(now)),now).safe,{initDataType:'object',userType:'object',idType:'number',authDateType:'string',age:'fresh',legacy:'rejected_auth_date',decision:'accepted'});
 assert.equal(inspectAuth(context('101',now),now).safe.legacy,'rejected_id');
});
test('rejects missing, malformed, expired or future authentication without coercion',()=>{
 for(const id of [undefined,null,true,{},[],0,-1,'0','01',' 101','1e2','1.0','+1','9007199254740992',Infinity,1.25]) assert.throws(()=>requireActor(context(id,now),now));
 for(const date of [undefined,null,true,{},[],0,-1,' 1','1e9',now-86401,String(now-86401),now+61,String(now+61)]) assert.throws(()=>requireActor(context(101,date),now));
 assert.throws(()=>requireActor({user:{id:101},auth_date:now},now));
 assert.throws(()=>requireActor({initData:{auth_date:now}},now));
 assert.equal(requireActor(context(101,now-86400),now),101);
 assert.equal(requireActor(context(101,now+60),now),101);
});
test('diagnostic contains no raw identifier or auth timestamp',()=>{
 const s=inspectAuth(context('987654321',String(now)),now).safe;
 assert.ok(!JSON.stringify(s).includes('987654321'));
 assert.ok(!JSON.stringify(s).includes(String(now)));
});
