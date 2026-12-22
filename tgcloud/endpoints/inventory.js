import { requireActor } from '../lib/access.js';
import { fail } from '../lib/storage.js';
import { stockAction } from '../lib/stockService.js';
export default async function(input,ctx){let actor;try{actor=requireActor(ctx);}catch{fail('Unauthorized');}return stockAction(actor,input||{});}
