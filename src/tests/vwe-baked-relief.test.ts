import {describe,it,expect} from 'vitest';
import {generateSurfacePixels} from '../engine/rendering/ProceduralSurfaces';

const spread=(base:Uint8Array)=>{let sum=0,sq=0,n=0;for(let i=0;i<base.length;i+=4){sum+=base[i];sq+=base[i]*base[i];n++;}const mean=sum/n;return Math.sqrt(sq/n-mean*mean);};

describe('VWE 8.2 baked relief',()=>{
  it('bakes relief into the colour only for weathered maps without a normal map',()=>{
    const plain=generateSurfacePixels('brick',128,{roughness:true,normal:false}).base;
    const plainWithNormal=generateSurfacePixels('brick',128,{roughness:true,normal:true}).base;
    // Unweathered maps (Minimum) are unchanged by the baked relief.
    expect(plain).toEqual(plainWithNormal);
    const baked=generateSurfacePixels('brick',128,{roughness:true,normal:false},undefined,true).base;
    const withNormal=generateSurfacePixels('brick',128,{roughness:true,normal:true},undefined,true).base;
    expect(baked).not.toEqual(withNormal);
    // The bricks read in relief: more light and shade across the map than the flat weathered colour.
    expect(spread(baked)).toBeGreaterThan(spread(withNormal)*1.15);
  });
  it('lights brick tops and shades their undersides (light from above, +v)',()=>{
    const size=128,base=generateSurfacePixels('brick',size,{roughness:true,normal:false},undefined,true).base;
    const flat=generateSurfacePixels('brick',size,{roughness:true,normal:true},undefined,true).base;
    // A weathered brick map spans 2x2 tiles of 6 courses: a course is size/12 rows. Row 0 is v = 0,
    // the bottom, so the rows just below a joint are the top edge of the brick under it (facing up)
    // and the rows just above are the underside of the brick over it.
    const course=size/12,row=(y:number,b:Uint8Array)=>{let s=0;for(let x=0;x<size;x++)s+=b[(y*size+x)*4];return s/size;};
    let top=0,bottom=0;
    for(let k=1;k<12;k++){const joint=Math.round(k*course);top+=row(joint-2,base)-row(joint-2,flat);bottom+=row(joint+2,base)-row(joint+2,flat);}
    expect(top).toBeGreaterThan(bottom+11*4);
  });
});
