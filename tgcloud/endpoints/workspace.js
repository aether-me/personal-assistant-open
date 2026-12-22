import { EndpointError } from 'sdk';
import { inspectAuth } from '../lib/access.js';
import { register,workspaceAction } from '../lib/workspaces.js';
export default async function(input={},ctx){
  const { actor, safe } = inspectAuth(ctx);
  if(safe.decision!=='accepted')throw new EndpointError('Unauthorized',{code:'PA_AUTH_'+safe.decision.toUpperCase()});
  const registered=await register({...ctx.initData.user,id:actor});
  return input.action?workspaceAction(actor,input):{...registered,...await workspaceAction(actor,{action:'list'})};
}
