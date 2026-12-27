import { db, EndpointError } from 'sdk';
export const seconds=()=>Math.floor(Date.now()/1000);
const codes={'Unauthorized':'UNAUTHORIZED','Access denied':'ACCESS_DENIED','Not available or changed; refresh':'STALE_VERSION','Invalid identifier':'INVALID_ID','Invalid text':'INVALID_TEXT','Invalid text length':'INVALID_TEXT','Invalid number':'INVALID_NUMBER','Invalid visibility':'INVALID_VISIBILITY','Invalid unit':'INVALID_UNIT','Insufficient stock or access denied':'INSUFFICIENT_STOCK','Operation ID reused with different payload':'OPERATION_CONFLICT','Operation ID reused with different payload or stock changed':'OPERATION_CONFLICT','Invitation expired, used or membership already exists':'INVITATION_UNAVAILABLE','Invitation no longer available; request a new link':'INVITATION_UNAVAILABLE','Invalid invitation':'INVITATION_UNAVAILABLE','Too many invitation attempts':'INVITATION_LIMIT','Shared content requires shared workspace':'INVALID_VISIBILITY'};
export function fail(message,code=codes[message]||'ACTION_FAILED'){throw new EndpointError(message,{code});}
function params(query,values){const out={};for(const match of query.matchAll(/:([a-zA-Z_]\w*)/g)){const key=match[1];if(!(key in values))throw new Error('Missing SQL parameter');out[':'+key]=values[key];}return out;}
export async function all(q,p={}){return db.all(q,params(q,p));}
export async function one(q,p={}){return db.get(q,params(q,p));}
export async function write(q,p={}){return db.run(q,params(q,p));}
export function id(v){if(!Number.isSafeInteger(v)||v<=0)fail('Invalid identifier');return v;}
export function str(v,max=100,optional=false){if(typeof v!=='string')fail('Invalid text');const s=v.trim();if((!optional&&!s)||s.length>max)fail('Invalid text length');return s;}
export function int(v,min=0,max=1000000000){if(!Number.isSafeInteger(v)||v<min||v>max)fail('Invalid number');return v;}
export function visibility(v){if(!['personal','shared'].includes(v))fail('Invalid visibility');return v;}
export function changed(r){if(r.rowsAffected!==1)fail('Not available or changed; refresh');return r;}
export function profile(user){const actor=id(user?.id);return {actor,name:String(user.first_name||'User').slice(0,100),first:String(user.first_name||'').slice(0,100),last:String(user.last_name||'').slice(0,100),username:String(user.username||'').slice(0,100)};}
