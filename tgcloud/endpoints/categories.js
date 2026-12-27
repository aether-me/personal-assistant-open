import {requireActor} from '../lib/access.js';
import {fail} from '../lib/storage.js';
import {categoryAction} from '../lib/categories.js';
export default async function(input,ctx){let actor;try{actor=requireActor(ctx);}catch{fail('Unauthorized');}return categoryAction(actor,input||{});}
