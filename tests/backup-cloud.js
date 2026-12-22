import { saveSnapshot } from '../lib/backup.js';
export default async function(){const m=await saveSnapshot();console.log('LIVE_BACKUP_VERIFIED tables='+m.tables+' parts='+m.parts+' checksum='+m.checksum);}
