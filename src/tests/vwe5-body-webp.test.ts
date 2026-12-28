import {createHash} from 'node:crypto';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {bodyMapWebp} from '../engine/rendering/body/bodyMaps';

/**
 * VWE 5.2: every baked body map ships a lossless WebP copy that the browser loads first
 * (tools/body-textures/webp_body_maps.py writes them and checks the pixels match). This test
 * keeps the copies in step with the PNGs: after a rebake (BODY_BAKE=1) it fails until the tool runs again.
 */
const MODELS='public/models/',MANIFEST=`${MODELS}field-agent-body-webp.json`;
const sha=(path:string)=>createHash('sha256').update(readFileSync(path)).digest('hex');
type Manifest={lossless:boolean;maps:Record<string,{png:string;webp:string;size:[number,number]}>};
const manifest=JSON.parse(readFileSync(MANIFEST,'utf8')) as Manifest;
const pngs=readdirSync(MODELS).filter(name=>/^(field-agent|training-bot)-body-.*\.png$/.test(name)).sort();
const SHIPPED=pngs.length>0;

/** Width and height of a lossless (VP8L) WebP, or null if the file is not one. */
function losslessSize(data:Buffer):[number,number]|null{
  if(data.toString('ascii',0,4)!=='RIFF'||data.toString('ascii',8,12)!=='WEBP')return null;
  for(let at=12;at+8<=data.length;at+=8+data.readUInt32LE(at+4)+(data.readUInt32LE(at+4)&1)){
    if(data.toString('ascii',at,at+4)!=='VP8L')continue;
    if(data[at+8]!==0x2f)return null;
    const bits=data.readUInt32LE(at+9);
    return [(bits&0x3fff)+1,((bits>>>14)&0x3fff)+1];
  }
  return null;
}

describe('VWE 5.2 body maps as lossless WebP',()=>{
  it('names the copy next to the PNG',()=>{
    expect(bodyMapWebp('field-agent-body-0-agent.png')).toBe('field-agent-body-0-agent.webp');
    expect(bodyMapWebp('maps.jpg')).toBeNull();
  });
  it.skipIf(!SHIPPED)('covers every baked map, made from the PNG that ships now',()=>{
    expect(pngs.length).toBeGreaterThan(0);
    expect(manifest.lossless).toBe(true);
    expect(Object.keys(manifest.maps).sort()).toEqual(pngs);
    for(const name of pngs)expect(manifest.maps[name].png,`${name}: rerun tools/body-textures/webp_body_maps.py`).toBe(sha(MODELS+name));
  });
  it.skipIf(!SHIPPED)('ships each copy as a lossless WebP of the same size, smaller than its PNG',()=>{
    let png=0,webp=0;
    for(const name of pngs){
      const copy=MODELS+bodyMapWebp(name)!;
      expect(existsSync(copy),copy).toBe(true);
      expect(sha(copy)).toBe(manifest.maps[name].webp);
      const data=readFileSync(copy);
      expect(losslessSize(data),copy).toEqual(manifest.maps[name].size);
      png+=readFileSync(MODELS+name).length;webp+=data.length;
    }
    expect(webp).toBeLessThan(png*0.8);
  });
});
