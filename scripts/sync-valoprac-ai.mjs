// Copies valoprac-ai (github.com/ExilQ/ai-, private) into packages/valoprac-ai.
// The repository is private, so the build cannot fetch it; the source is vendored the
// same way as VWE-physics and SOURCE.json pins the commit and a hash of every file.
// src/tests/valoprac-ai-vendor.test.ts fails if a vendored file is edited by hand:
// change valoprac-ai, then run
//   node scripts/sync-valoprac-ai.mjs /path/to/ai-
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {cpSync,mkdirSync,readdirSync,readFileSync,rmSync,statSync,writeFileSync} from 'node:fs';
import {join,relative} from 'node:path';

const from=process.argv[2];
if(!from)throw Error('usage: node scripts/sync-valoprac-ai.mjs <ai- checkout>');
const git=(...args)=>execFileSync('git',['-C',from,...args],{encoding:'utf8'}).trim();
if(git('status','--porcelain','--','src'))throw Error('valoprac-ai checkout has uncommitted changes in src');
const name=JSON.parse(readFileSync(join(from,'package.json'),'utf8')).name;
if(name!=='valoprac-ai')throw Error(`expected the valoprac-ai package, found ${name}`);
const out='packages/valoprac-ai';
rmSync(out,{recursive:true,force:true});mkdirSync(out,{recursive:true});
cpSync(join(from,'src'),join(out,'src'),{recursive:true});
const files={};
const walk=dir=>{for(const entry of readdirSync(dir).sort()){const p=join(dir,entry);
  if(statSync(p).isDirectory())walk(p);else files[relative(out,p).split('\\').join('/')]=createHash('sha256').update(readFileSync(p)).digest('hex');}};
walk(out);
const source={repository:'ExilQ/ai-',package:'valoprac-ai',commit:git('rev-parse','HEAD'),files};
writeFileSync(join(out,'SOURCE.json'),JSON.stringify(source,null,1)+'\n');
console.log(`vendored valoprac-ai ${source.commit.slice(0,7)} (${Object.keys(files).length} files)`);
