import fs from 'node:fs';
import {createHash} from 'node:crypto';
let assets={};for(const area of ['live','trial'])for(const file of ['index.html','app.js','style.css'])assets[area+'/'+file]=fs.readFileSync('web/'+area+'/'+file,'utf8');
// A new version name on every change: browsers keep the files, yet always load the latest ones.
assets.version=createHash('sha256').update(assets['live/app.js']+assets['live/style.css']).digest('hex').slice(0,12);
assets['live/index.html']=assets['live/index.html'].replace('"style.css"','"style.css?v='+assets.version+'"').replace('"app.js"','"app.js?v='+assets.version+'"');
fs.rmSync('dist',{recursive:true,force:true});fs.mkdirSync('dist/server',{recursive:true});fs.writeFileSync('dist/server/index.js','const ASSETS = '+JSON.stringify(assets)+';\n'+fs.readFileSync('worker/index.js','utf8'));
