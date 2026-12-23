import fs from 'node:fs';
let assets={};for(const area of ['live','trial'])for(const file of ['index.html','app.js','style.css'])assets[area+'/'+file]=fs.readFileSync('web/'+area+'/'+file,'utf8');
fs.rmSync('dist',{recursive:true,force:true});fs.mkdirSync('dist/server',{recursive:true});fs.writeFileSync('dist/server/index.js','const ASSETS = '+JSON.stringify(assets)+';\n'+fs.readFileSync('worker/index.js','utf8'));
