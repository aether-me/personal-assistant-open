import { requireActor } from '../lib/access.js';
import { register,workspaceAction } from '../lib/workspaces.js';
import { fail } from '../lib/storage.js';
export default async function(input={},ctx){let actor;try{actor=requireActor(ctx);}catch{fail('Unauthorized');}const registered=await register(ctx.initData.user);return input.action?workspaceAction(actor,input):{...registered,...await workspaceAction(actor,{action:'list'})};}
