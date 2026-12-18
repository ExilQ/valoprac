// Lite release: deletes the heavy model files listed in scripts/lite/heavy-assets.json from a copy of
// the source (never run it in your own checkout), then checks the files the lite build still needs.
// Usage: node scripts/lite/strip-heavy-assets.mjs <copy of the repository>
// The release workflow (.github/workflows/release.yml) runs it on an extracted source archive.
import {existsSync,readFileSync,readdirSync,rmSync,statSync} from 'node:fs';
import {basename,dirname,join,resolve} from 'node:path';

const root=process.argv[2];
if(!root){console.error('lite: pass the directory of a source copy');process.exit(2);}
if(resolve(root)===resolve('.')&&existsSync('.git')){console.error('lite: refusing to strip a git checkout');process.exit(2);}
const {remove,keep}=JSON.parse(readFileSync(join(root,'scripts/lite/heavy-assets.json'),'utf8'));
const glob=pattern=>{
  const full=join(root,pattern);
  if(!pattern.includes('*'))return existsSync(full)?[full]:[];
  const dir=dirname(full),re=new RegExp('^'+basename(full).split('*').map(s=>s.replace(/[.+?^${}()|[\]\\]/g,'\\$&')).join('.*')+'$');
  return existsSync(dir)?readdirSync(dir).filter(n=>re.test(n)).map(n=>join(dir,n)):[];
};
const size=p=>statSync(p).isDirectory()?readdirSync(p).reduce((n,e)=>n+size(join(p,e)),0):statSync(p).size;
const found=remove.flatMap(glob);
const bytes=found.reduce((n,p)=>n+size(p),0);
for(const p of found)rmSync(p,{recursive:true,force:true});
console.log(`lite: removed ${found.length} heavy path(s), ${(bytes/1e6).toFixed(1)} MB`);
const missing=keep.filter(p=>glob(p).length===0);
for(const p of missing)console.error(`lite: missing a file the lite build needs: ${p}`);
if(missing.length)process.exit(1);
