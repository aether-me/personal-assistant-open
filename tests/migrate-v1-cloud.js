// Operator-only temporary CLI task. Do not copy into tgcloud/tasks or run on Production without authorization.
import {backfillV1} from '../lib/migrateV1.js';
export default async function(){const r=await backfillV1();console.log('V1_BACKFILL processed='+r.processed+' pending='+r.pending);}
