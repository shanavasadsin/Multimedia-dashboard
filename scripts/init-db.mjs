import fs from 'node:fs';
import {createD1} from '../portable/storage.js';
const config=process.env;
for(const key of ['CF_ACCOUNT_ID','CF_D1_DATABASE_ID','CF_D1_API_TOKEN'])if(!config[key])throw Error('Missing '+key);
const db=createD1(config);
for(const file of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort()){
 for(const sql of fs.readFileSync('drizzle/'+file,'utf8').replace(/--> statement-breakpoint/g,'').split(';').filter(x=>x.trim()))await db.prepare(sql.trim()).run();
 console.log('Applied '+file);
}
