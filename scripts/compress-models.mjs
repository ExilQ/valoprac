// VWE 2 §4.5: writes a gzip copy (<file>.glb.gz) beside every model in the build output.
// The game fetches the copy and unpacks it with the browser's DecompressionStream
// (src/engine/rendering/glbFetch.ts); the plain .glb stays for browsers without it.
// Each copy is unpacked again here and compared byte for byte before the build goes on.
import {readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {gunzipSync,gzip} from 'node:zlib';
import {promisify} from 'node:util';

const root=process.argv[2]??'dist-client',models=join(root,'models'),pack=promisify(gzip);
const files=[];
const walk=dir=>{for(const item of readdirSync(dir,{withFileTypes:true})){const path=join(dir,item.name);if(item.isDirectory())walk(path);else if(item.name.endsWith('.glb'))files.push(path);}};
walk(models);
let raw=0,packed=0;
await Promise.all(files.map(async file=>{
  const glb=readFileSync(file),gz=await pack(glb,{level:9});
  if(!gunzipSync(gz).equals(glb))throw new Error(`${file}: gzip copy does not unpack to the same bytes`);
  writeFileSync(`${file}.gz`,gz);raw+=glb.length;packed+=gz.length;
}));
console.log(`compress-models: ${files.length} models, ${(raw/1048576).toFixed(1)} MiB -> ${(packed/1048576).toFixed(1)} MiB gzip`);
