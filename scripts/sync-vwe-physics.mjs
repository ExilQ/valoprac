// Copies VWE-physics (github.com/ExilQ/VWE-physics, private) into packages/vwe-physics.
// The repository is private, so the build cannot fetch it; the source is vendored and
// SOURCE.json pins the commit and a hash of every file. src/tests/vwe-vendor.test.ts
// fails if a vendored file is edited by hand: change VWE-physics, then run
//   node scripts/sync-vwe-physics.mjs /path/to/vwe-physics
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {cpSync,mkdirSync,readdirSync,readFileSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {join,relative} from 'node:path';

const from=process.argv[2];
if(!from)throw Error('usage: node scripts/sync-vwe-physics.mjs <vwe-physics checkout>');
const git=(...args)=>execFileSync('git',['-C',from,...args],{encoding:'utf8'}).trim();
if(git('status','--porcelain','--','src','THIRD_PARTY_NOTICES.md'))throw Error('VWE-physics checkout has uncommitted changes in src or THIRD_PARTY_NOTICES.md');
const out='packages/vwe-physics';
rmSync(out,{recursive:true,force:true});mkdirSync(out,{recursive:true});
cpSync(join(from,'src'),join(out,'src'),{recursive:true});
cpSync(join(from,'THIRD_PARTY_NOTICES.md'),join(out,'THIRD_PARTY_NOTICES.md'));
const files={};
const walk=dir=>{for(const name of readdirSync(dir).sort()){const p=join(dir,name);
  if(statSync(p).isDirectory())walk(p);else files[relative(out,p).split('\\').join('/')]=createHash('sha256').update(readFileSync(p)).digest('hex');}};
walk(out);
const source={repository:'ExilQ/VWE-physics',commit:git('rev-parse','HEAD'),files};
writeFileSync(join(out,'SOURCE.json'),JSON.stringify(source,null,1)+'\n');
console.log(`vendored VWE-physics ${source.commit.slice(0,7)} (${Object.keys(files).length} files)`);
