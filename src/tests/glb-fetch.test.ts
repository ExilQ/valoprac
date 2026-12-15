import {describe,expect,it,vi} from 'vitest';
import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gunzipSync,gzipSync} from 'node:zlib';
import {fetchGlb} from '../engine/rendering/glbFetch';

// VWE 2 §4.5: models are fetched from their gzip copy and unpacked in the browser.
const glb=(()=>{const b=Buffer.alloc(64);b.writeUInt32LE(0x46546c67,0);b.writeUInt32LE(2,4);b.writeUInt32LE(64,8);
  for(let i=12;i<64;i++)b[i]=i*7&255;return b;})();
const bytes=(data:ArrayBuffer)=>Buffer.from(new Uint8Array(data));
const host=(files:Record<string,Buffer|string>)=>{
  const seen:string[]=[];
  const fetcher=(async(input:RequestInfo|URL)=>{const url=String(input);seen.push(url);const body=files[url];
    return body===undefined?new Response('missing',{status:404}):new Response(typeof body==='string'?body:new Uint8Array(body));}) as typeof fetch;
  return {fetcher,seen};
};

describe('VWE 2 gzip model delivery',()=>{
  it('unpacks the gzip copy to the same bytes and never asks for the plain file',async()=>{
    const {fetcher,seen}=host({'/m/a.glb.gz':gzipSync(glb),'/m/a.glb':glb});
    expect(bytes(await fetchGlb('/m/a.glb',fetcher)).equals(glb)).toBe(true);
    expect(seen).toEqual(['/m/a.glb.gz']);
  });
  it('accepts a copy that the host already decoded',async()=>{
    const {fetcher}=host({'/m/a.glb.gz':glb});
    expect(bytes(await fetchGlb('/m/a.glb',fetcher)).equals(glb)).toBe(true);
  });
  it('falls back to the plain file when the copy is missing or is not gzip',async()=>{
    for(const copy of [undefined,'<!doctype html><title>404</title>',Buffer.from([0x1f,0x8b,1,2,3])]){
      const {fetcher,seen}=host(copy===undefined?{'/m/a.glb':glb}:{'/m/a.glb.gz':copy,'/m/a.glb':glb});
      expect(bytes(await fetchGlb('/m/a.glb',fetcher)).equals(glb)).toBe(true);
      expect(seen).toEqual(['/m/a.glb.gz','/m/a.glb']);
    }
  });
  it('falls back when a gzip copy unpacks to something that is not a model',async()=>{
    const {fetcher}=host({'/m/a.glb.gz':gzipSync(Buffer.from('not a model')),'/m/a.glb':glb});
    expect(bytes(await fetchGlb('/m/a.glb',fetcher)).equals(glb)).toBe(true);
  });
  it('fetches the plain file directly in a browser without DecompressionStream',async()=>{
    vi.stubGlobal('DecompressionStream',undefined);
    try{
      const {fetcher,seen}=host({'/m/a.glb.gz':gzipSync(glb),'/m/a.glb':glb});
      expect(bytes(await fetchGlb('/m/a.glb',fetcher)).equals(glb)).toBe(true);
      expect(seen).toEqual(['/m/a.glb']);
    }finally{vi.unstubAllGlobals();}
  });
  it('fails like fetch when neither copy loads',async()=>{
    await expect(fetchGlb('/m/a.glb',host({}).fetcher)).rejects.toThrow('404');
  });
  it('the build step writes a gzip copy of every model that unpacks to the original',()=>{
    const root=mkdtempSync(join(tmpdir(),'models-'));mkdirSync(join(root,'models','x'),{recursive:true});
    writeFileSync(join(root,'models','a.glb'),glb);writeFileSync(join(root,'models','x','b.glb'),glb.subarray(0,32));
    writeFileSync(join(root,'models','x','manifest.json'),'{}');
    execFileSync(process.execPath,['scripts/compress-models.mjs',root]);
    expect(gunzipSync(readFileSync(join(root,'models','a.glb.gz'))).equals(glb)).toBe(true);
    expect(gunzipSync(readFileSync(join(root,'models','x','b.glb.gz'))).equals(glb.subarray(0,32))).toBe(true);
    expect(()=>readFileSync(join(root,'models','x','manifest.json.gz'))).toThrow();
  });
});
