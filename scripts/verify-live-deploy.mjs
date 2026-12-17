// After a deploy, waits until the live site serves this build: the home page
// must load the same entry bundle as dist-client/index.html and release.json
// must report the same version. Exits 1 if the site still serves another build.
import {readFileSync} from 'node:fs';
const SITE=(process.env.SITE_URL||'https://valoprac.trade').replace(/\/$/,'');
const ATTEMPTS=Number(process.env.VERIFY_ATTEMPTS||12),WAIT_MS=10000;
const entryOf=html=>(html.match(/\/assets\/index-[\w-]+\.js/)||[])[0];
const wantEntry=entryOf(readFileSync('dist-client/index.html','utf8'));
const wantVersion=JSON.parse(readFileSync('dist-client/release.json','utf8')).version;
if(!wantEntry)throw new Error('dist-client/index.html has no /assets/index-*.js entry');
const get=async path=>{
  const r=await fetch(`${SITE}${path}?deploy=${Date.now()}`,{headers:{'cache-control':'no-cache'}});
  if(!r.ok)throw new Error(`${path} answered ${r.status}`);
  return r.text();
};
let seen='';
for(let attempt=1;attempt<=ATTEMPTS;attempt++){
  try{
    const entry=entryOf(await get('/')),version=JSON.parse(await get('/release.json')).version;
    seen=`entry ${entry}, version ${version}`;
    if(entry===wantEntry&&version===wantVersion){console.log(`${SITE} serves this build: ${seen}`);process.exit(0);}
  }catch(error){seen=String(error.message||error);}
  console.log(`Attempt ${attempt}/${ATTEMPTS}: ${seen}; want entry ${wantEntry}, version ${wantVersion}`);
  if(attempt<ATTEMPTS)await new Promise(done=>setTimeout(done,WAIT_MS));
}
console.error(`${SITE} does not serve this build yet (${seen})`);
process.exit(1);
