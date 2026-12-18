// Lite release: after `pnpm run build:cloudflare`, prints the size of dist-client and fails when a
// heavy model file is in it or the build is over the budget in scripts/lite/heavy-assets.json.
import {readdirSync,readFileSync} from 'node:fs';
import {join,relative} from 'node:path';
import {statSync} from 'node:fs';

const ROOT=process.argv[2]??'dist-client';
const {remove,budgetBytes}=JSON.parse(readFileSync('scripts/lite/heavy-assets.json','utf8'));
const files=[];
const walk=dir=>{for(const e of readdirSync(dir,{withFileTypes:true})){const p=join(dir,e.name);
  if(e.isDirectory())walk(p);else files.push({path:relative(ROOT,p).split('\\').join('/'),size:statSync(p).size});}};
walk(ROOT);
const total=files.reduce((n,f)=>n+f.size,0);
const patterns=remove.map(p=>new RegExp('^'+p.replace(/^public\//,'').split('*').map(s=>s.replace(/[.+?^${}()|[\]\\]/g,'\\$&')).join('[^/]*')+'(/|$)'));
const heavy=files.filter(f=>patterns.some(re=>re.test(f.path)));
const mb=n=>(n/1e6).toFixed(2);
console.log(`lite: ${ROOT} ${files.length} files, ${mb(total)} MB (${(total/1048576).toFixed(2)} MiB), budget ${mb(budgetBytes)} MB`);
const models=files.filter(f=>f.path.startsWith('models/')).reduce((n,f)=>n+f.size,0),code=files.filter(f=>f.path.startsWith('assets/')).reduce((n,f)=>n+f.size,0);
console.log(`lite: code ${mb(code)} MB, models ${mb(models)} MB, pages and data ${mb(total-code-models)} MB`);
for(const f of heavy)console.error(`lite: heavy asset in the build: ${f.path}`);
if(total>budgetBytes)console.error(`lite: over the budget by ${mb(total-budgetBytes)} MB`);
if(heavy.length||total>budgetBytes)process.exit(1);
