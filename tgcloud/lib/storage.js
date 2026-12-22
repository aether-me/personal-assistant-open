import { db, EndpointError } from 'sdk';
export const seconds=()=>Math.floor(Date.now()/1000);
export function fail(message){throw new EndpointError(message);}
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
