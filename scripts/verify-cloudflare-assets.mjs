// Checks dist-client against Cloudflare Workers static asset limits before a
// deploy tries to upload it: at most 25 MiB per file and 20,000 files.
import {readdirSync,statSync} from 'node:fs';
import {join,relative} from 'node:path';
const ROOT='dist-client',MAX_FILE=25*1024*1024,MAX_FILES=20000;
const files=[];
const walk=dir=>{for(const e of readdirSync(dir,{withFileTypes:true})){const p=join(dir,e.name);if(e.isDirectory())walk(p);else files.push({path:relative(ROOT,p),size:statSync(p).size});}};
walk(ROOT);
const tooLarge=files.filter(f=>f.size>MAX_FILE);
const total=files.reduce((n,f)=>n+f.size,0),largest=files.reduce((a,b)=>b.size>a.size?b:a,{path:'',size:0});
console.log(`dist-client: ${files.length} files, ${(total/1048576).toFixed(1)} MiB, largest ${largest.path} ${(largest.size/1048576).toFixed(1)} MiB`);
for(const f of tooLarge)console.error(`Over Cloudflare's 25 MiB asset limit: ${f.path} (${(f.size/1048576).toFixed(1)} MiB)`);
if(files.length>MAX_FILES)console.error(`Over Cloudflare's ${MAX_FILES} asset file limit: ${files.length}`);
if(tooLarge.length||files.length>MAX_FILES)process.exit(1);
