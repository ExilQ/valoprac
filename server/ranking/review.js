// Looks at hidden runs and reported names: RANKING_URL=… ADMIN_TOKEN=… npm run review [keep|hide run|name ID | file ID]
import {writeFileSync} from 'node:fs';

const [verb='list',...rest]=process.argv.slice(2),base=process.env.RANKING_URL,headers={Authorization:'Bearer '+(process.env.ADMIN_TOKEN??''),'Content-Type':'application/json'};
if(!base||!process.env.ADMIN_TOKEN)throw new Error('Set RANKING_URL and ADMIN_TOKEN.');
const ask=async(path,init={})=>{const r=await fetch(base+path,{headers,...init});if(!r.ok)throw new Error(`${r.status} ${await r.text()}`);return r;};
if(verb==='list'){const {runs,names}=await (await ask('/v1/review')).json();console.table(runs);console.table(names);}
else if(verb==='file'){const name=`${rest[0]}.replay.gz`;writeFileSync(name,Buffer.from(await (await ask('/v1/review/file?id='+encodeURIComponent(rest[0]))).arrayBuffer()));console.log(name);}
else if((verb==='keep'||verb==='hide')&&(rest[0]==='run'||rest[0]==='name')&&rest[1]){await ask('/v1/review',{method:'POST',body:JSON.stringify({kind:rest[0],id:rest[1],keep:verb==='keep'})});console.log('done');}
else throw new Error('list | keep run ID | hide run ID | keep name TAG | hide name TAG | file ID');
