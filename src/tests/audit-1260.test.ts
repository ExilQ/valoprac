import {afterEach,describe,expect,it,vi} from 'vitest';
import {readdirSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {saveDrill,DRILL_STORAGE_ERROR} from '../training/scenarios/library';
import {createScenario} from '../training/scenarios/templates';

afterEach(()=>vi.unstubAllGlobals());

describe('12.60 audit pass 3',()=>{
  it('explains a refused drill save in plain words instead of the browser error',()=>{
    const store=new Map<string,string>();
    vi.stubGlobal('localStorage',{getItem:(k:string)=>store.get(k)??null,setItem:()=>{throw new DOMException('Failed to execute setItem: exceeded the quota','QuotaExceededError');},removeItem:(k:string)=>store.delete(k)});
    expect(()=>saveDrill(createScenario('ramp-approach'))).toThrow(DRILL_STORAGE_ERROR);
  });
  it('keeps documentation screenshots inside a size budget (response worker headroom)',()=>{
    const total=(dir:string):number=>readdirSync(dir).reduce((sum,name)=>{const p=join(dir,name),s=statSync(p);return sum+(s.isDirectory()?total(p):s.size);},0);
    // 12.60 re-encoded these at WebP q74: 3.7 MB → 1.5 MB.
    expect(total('public/interface-comparison')+total('public/physics-comparison')).toBeLessThan(2_000_000);
  });
});
