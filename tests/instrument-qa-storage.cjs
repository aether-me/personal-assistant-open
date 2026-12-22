const fs=require('node:fs');const path='tgcloud/lib/storage.js';let s=fs.readFileSync(path,'utf8');
for(const [needle,replacement] of [['return db.all(q,params(q,p));','qaCalls.all++;return db.all(q,params(q,p));'],['return db.get(q,params(q,p));','qaCalls.get++;return db.get(q,params(q,p));'],['return db.run(q,params(q,p));','qaCalls.run++;return db.run(q,params(q,p));']]){if(!s.includes(needle))throw Error('Storage baseline mismatch');s=s.replace(needle,replacement);}
s+='\nconst qaCalls={all:0,get:0,run:0};\nexport function qaSqlMetrics(){return {...qaCalls};}\n';fs.writeFileSync(path,s);
