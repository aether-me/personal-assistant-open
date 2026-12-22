import { EndpointError, kv } from 'sdk';
import { inspectAuth } from '../lib/access.js';
import { register,workspaceAction } from '../lib/workspaces.js';
export default async function(input={},ctx){
  const { actor, safe } = inspectAuth(ctx);
  // Only type names and bounded status enums; never user IDs, timestamps from initData,
  // raw initData, signatures, or profile fields. Temporary rolling sample, expires after an hour.
  if (!input.action || safe.decision !== 'accepted') {
    try { await kv.set('pa:auth:diagnostic-v1',safe,{ttl:3600}); } catch {}
    console.log('PA_AUTH_SHAPE '+JSON.stringify(safe));
  }
  if(safe.decision!=='accepted')throw new EndpointError('Unauthorized',{code:'PA_AUTH_'+safe.decision.toUpperCase()});
  const registered=await register({...ctx.initData.user,id:actor});
  return input.action?workspaceAction(actor,input):{...registered,...await workspaceAction(actor,{action:'list'})};
}
