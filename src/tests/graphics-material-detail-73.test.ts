import {describe,expect,it} from 'vitest';
import {createHash} from 'node:crypto';
import * as T from 'three';
import {generateSurfacePixels,weathers} from '../engine/rendering/ProceduralSurfaces';
import {SurfaceMaterialLibrary} from '../engine/rendering/SurfaceMaterials';
import {SURFACE_DETAIL_SIZE} from '../config/surfaceQuality';
import {readFileSync} from 'node:fs';

const digest=(id:Parameters<typeof generateSurfacePixels>[0],size:number,pattern?:'industrial-grid'|'squares')=>{
  const px=generateSurfacePixels(id,size,{roughness:true,normal:true},pattern),h=createHash('sha256');
  h.update(px.base);h.update(px.roughness!);h.update(px.normal!);return h.digest('hex').slice(0,16);
};
const mean=(base:Uint8Array,size:number,x0:number,y0:number,w:number)=>{
  let n=0,sum=0;for(let y=y0;y<y0+w;y++)for(let x=x0;x<x0+w;x++){sum+=base[(y*size+x)*4]!;n++;}return sum/n;
};

describe('VWE 7.3 material detail',()=>{
  it('keeps the plain maps byte for byte (Minimum and High fallback are unchanged)',()=>{
    // Digests of the 13.16 generator before weathering existed.
    expect(digest('painted-concrete',32,'industrial-grid')).toBe('d480e557c2405bc2');
    expect(digest('plaster',64)).toBe('737235bd93b1d523');
    expect(digest('raw-concrete',256,'squares')).toBe('f79453871a704867');
  });
  it('weathers only stone-like, painted and wooden families',()=>{
    for(const id of ['painted-concrete','raw-concrete','plaster','stone','brick','painted-metal','wood'] as const)expect(weathers(id)).toBe(true);
    for(const id of ['steel','aluminum','brushed-metal','rubber','glass','plastic','fabric','composite'] as const)expect(weathers(id)).toBe(false);
  });
  it('adds visible, deterministic wear that differs per tile of the 2x2 map',()=>{
    const a=generateSurfacePixels('raw-concrete',128,{roughness:false,normal:false},'industrial-grid',true);
    const b=generateSurfacePixels('raw-concrete',128,{roughness:false,normal:false},'industrial-grid',true);
    const plain=generateSurfacePixels('raw-concrete',128,{roughness:false,normal:false},'industrial-grid');
    expect(Buffer.from(a.base).equals(Buffer.from(b.base))).toBe(true);
    let changed=0;for(let i=0;i<a.base.length;i+=4)if(Math.abs(a.base[i]!-plain.base[i]!)>4)changed++;
    expect(changed/(128*128)).toBeGreaterThan(.2);
    const tiles=[[8,8],[72,8],[8,72],[72,72]].map(([x,y])=>mean(a.base,128,x!,y!,48));
    expect(Math.max(...tiles)-Math.min(...tiles)).toBeGreaterThan(2);
  });
  it('wraps cleanly at the map edge',()=>{
    const size=128,a=generateSurfacePixels('plaster',size,{roughness:false,normal:false},undefined,true);
    let edge=0,inner=0;
    for(let y=0;y<size;y++){edge+=Math.abs(a.base[(y*size)*4]!-a.base[(y*size+size-1)*4]!);inner+=Math.abs(a.base[(y*size+63)*4]!-a.base[(y*size+64)*4]!);}
    expect(edge/size).toBeLessThan(inner/size+3);
  });
  it('uses larger half-scale maps above Minimum and the old maps on Minimum',()=>{
    expect(SURFACE_DETAIL_SIZE).toEqual({low:128,medium:256});
    const lib=new SurfaceMaterialLibrary({quality:'low',detail:true});
    const wall=lib.material('plaster'),mat=lib.material('rubber');
    const size=(m:T.MeshStandardMaterial)=>(m.map!.image as {width:number}).width;
    expect(size(wall)).toBe(128);expect(wall.map!.repeat.x).toBe(.5);expect(wall.map!.name).toContain('weathered');
    expect(size(mat)).toBe(32);expect(mat.map!.repeat.x).toBe(1);
    lib.setDetail(false);expect(size(wall)).toBe(32);expect(wall.map!.repeat.x).toBe(1);
    lib.setQuality('medium');lib.setDetail(true);expect(size(wall)).toBe(256);expect(wall.roughnessMap!.repeat.x).toBe(.5);
    expect(lib.stats().detail).toBe(true);lib.dispose();
  });
  it('turns detail off only for the Minimum preset',()=>{
    const src=readFileSync(new URL('../engine/rendering/RangeRenderer.ts',import.meta.url),'utf8');
    expect(src).toContain("detail:settings.graphicsPreset!=='minimum'");
    expect(src).toContain("this.materialLibrary.setDetail(settings.graphicsPreset!=='minimum');this.materialLibrary.setQuality(");
  });
});
