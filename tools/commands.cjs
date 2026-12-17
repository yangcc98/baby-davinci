const fs=require('node:fs'),C=require('../ui/core.js');
const {doc,media,ops,name}=JSON.parse(fs.readFileSync(0,'utf8'));
try{
 const p=doc??C.fresh(name);
 let last;
   const lib=Object.fromEntries(media.map(x=>[x.id,x]));
   for(const a of (ops||[]))last=C.op(p,lib,a,last)?.id||last;
 process.stdout.write(JSON.stringify({doc:p,last}))
}catch(e){process.stderr.write(e.message);process.exitCode=2}
