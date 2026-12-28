import {describe,expect,it} from 'vitest';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {basename,dirname,join} from 'node:path';
import {shipped} from './liteAssets';

/**
 * Lite release (docs/lite/README.md): every release also ships a source copy without the heavy model
 * files. The body maps Medium and Low draw must stay, and in that copy the heavy files must be gone.
 */
const config=JSON.parse(readFileSync('scripts/lite/heavy-assets.json','utf8')) as {remove:string[];keep:string[];budgetBytes:number};
const glob=(pattern:string)=>{
  if(!pattern.includes('*'))return existsSync(pattern)?[pattern]:[];
  const dir=dirname(pattern),re=new RegExp('^'+basename(pattern).split('*').map(s=>s.replace(/[.+?^${}()|[\]\\]/g,'\\$&')).join('.*')+'$');
  return existsSync(dir)?readdirSync(dir).filter(n=>re.test(n)).map(n=>join(dir,n)):[];
};
const LITE=!shipped('public/models/arsenal-hd/manifest.json');

describe('lite release assets',()=>{
  it('keeps the body and the maps Medium and Low draw',()=>{
    for(const pattern of config.keep)expect(glob(pattern).length,pattern).toBeGreaterThan(0);
    // 13.58: each look has its own body (field agent, training bot).
    for(const [prefix,albedo] of [['field-agent-body','agent'],['training-bot-body','bot']])for(const level of [1,2,3])for(const kind of [albedo,'normal','orm'])
      expect(existsSync(`public/models/${prefix}-${level}-${kind}.webp`),`${prefix} ${level} ${kind}`).toBe(true);
  });
  it('never lists a kept file as removed',()=>{
    for(const pattern of config.keep)expect(config.remove,pattern).not.toContain(pattern);
  });
  it.skipIf(!LITE)('leaves every heavy model file out of the lite copy',()=>{
    for(const pattern of config.remove)expect(glob(pattern),pattern).toEqual([]);
  });
});
