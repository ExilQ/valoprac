import {describe,expect,it} from 'vitest';
import {arenaSky,skySeed} from '../engine/rendering/ArenaAtmosphere';
import {arenaLight} from '../config/arenaAppearance';

type Img={data:Uint8Array;width:number;height:number};
/** Pixel for a world direction, using three's equirectUv convention. */
function at(img:Img,x:number,y:number,z:number){
  const l=Math.hypot(x,y,z),u=Math.atan2(z/l,x/l)/(2*Math.PI)+.5,v=Math.asin(y/l)/Math.PI+.5;
  const col=Math.min(img.width-1,Math.floor(u*img.width)),row=Math.min(img.height-1,Math.floor(v*img.height)),i=(row*img.width+col)*4;
  return [img.data[i],img.data[i+1],img.data[i+2]];
}
const lum=(p:number[])=>.2126*p[0]+.7152*p[1]+.0722*p[2];

describe('12.63 painted sky',()=>{
  const light=arenaLight('ascent'),sun={x:-35,y:65,z:38};
  const sky=arenaSky(light.zenith,light.horizon,{sun,sunColor:light.sun,clouds:0,seed:skySeed('ascent')});
  const img=sky.image as Img;
  it('puts the sun disc in the sun direction and nowhere else',()=>{
    const disc=lum(at(img,sun.x,sun.y,sun.z)),opposite=lum(at(img,-sun.x,sun.y,-sun.z));
    expect(disc).toBeGreaterThan(245);expect(opposite).toBeLessThan(disc-40);
  });
  it('is brighter at the horizon than at the zenith, darker below the horizon',()=>{
    const zenith=lum(at(img,.01,1,0)),horizon=lum(at(img,1,.02,0)),below=lum(at(img,1,-.3,0));
    expect(horizon).toBeGreaterThan(zenith+15);expect(below).toBeLessThan(horizon);
  });
  it('is deterministic per map seed and changes with cloud cover',()=>{
    const a=arenaSky(light.zenith,light.horizon,{sun,clouds:.4,seed:7,width:256}),b=arenaSky(light.zenith,light.horizon,{sun,clouds:.4,seed:7,width:256});
    const c=arenaSky(light.zenith,light.horizon,{sun,clouds:0,seed:7,width:256});
    expect((a.image as Img).data).toEqual((b.image as Img).data);
    expect((a.image as Img).data).not.toEqual((c.image as Img).data);
    for(const t of [a,b,c])t.dispose();
  });
  it('keeps clouds off the horizon band (no sub-texel noise there)',()=>{
    const cloudy=arenaSky(light.zenith,light.horizon,{clouds:1,seed:3,width:512}),clear=arenaSky(light.zenith,light.horizon,{clouds:0,seed:3,width:512});
    const ci=cloudy.image as Img,cl=clear.image as Img;
    for(let k=0;k<32;k++){const a=k/32*Math.PI*2,x=Math.cos(a),z=Math.sin(a);
      expect(at(ci,x,.01,z)).toEqual(at(cl,x,.01,z));}
    cloudy.dispose();clear.dispose();
  });
});

describe('12.64 sky pixel cache',()=>{
  it('reuses pixels for the same map and gives each caller its own texture',()=>{
    const light=arenaLight('haven'),options={sun:{x:-1,y:2,z:1},clouds:.3,seed:skySeed('haven'),width:256};
    const a=arenaSky(light.zenith,light.horizon,options),b=arenaSky(light.zenith,light.horizon,options);
    expect(a).not.toBe(b);expect((a.image as Img).data).toBe((b.image as Img).data);
    a.dispose();expect((b.image as Img).data.length).toBe(256*128*4);
    const other=arenaSky(light.zenith,light.horizon,{...options,seed:options.seed+1});
    expect((other.image as Img).data).not.toBe((b.image as Img).data);
    b.dispose();other.dispose();
  });
});
