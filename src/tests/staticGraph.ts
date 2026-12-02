import {existsSync,readFileSync,statSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';

/** Static (non-type, non-dynamic) imports reachable from an entry module. */
export function staticGraph(entry:string){
  const root=resolve('.'),seen=new Set<string>(),external=new Map<string,string>(),queue=[resolve(entry)];
  const find=(from:string,spec:string)=>{
    if(!spec.startsWith('.')&&!spec.startsWith('@valoprac/'))return null;
    const base=spec.startsWith('@valoprac/i18n/')?join(root,'src/i18n',spec.slice(15)):resolve(dirname(from),spec);
    for(const ext of ['','.ts','.tsx','.js','/index.ts'])if(existsSync(base+ext)&&statSync(base+ext).isFile())return base+ext;
    return null;
  };
  while(queue.length){
    const file=queue.shift()!;if(seen.has(file))continue;seen.add(file);
    const source=readFileSync(file,'utf8');
    for(const m of source.matchAll(/(?:^|[;\n])\s*(?:import|export)\s+(?!type\b)(?:[^'"()]*?\sfrom\s*)?['"]([^'"]+)['"]/g)){
      const target=find(file,m[1]);if(target)queue.push(target);else if(!m[1].startsWith('.'))external.set(m[1],file.slice(root.length+1));
    }
  }
  return {files:seen,external};
}

/** Three.js imports reachable through static imports from an entry module. */
export function threeImports(entry:string){
  return [...staticGraph(entry).external].filter(([name])=>name==='three'||name.startsWith('three/')).map(([n,f])=>`${f} imports ${n}`);
}
