import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {arenaBackdrop,backdropKind,BACKDROP_GAP,BACKDROP_REACH,type BackdropKind} from '../engine/rendering/ArenaBackdrop';
import {createWindowGlass,patchWindowGlassShader,WINDOW_ROOMS,WINDOW_STRIDE,windowRoom,writeWindowUV} from '../engine/rendering/WindowGlass';
import {tacticalArchitecture} from '../engine/rendering/TacticalArchitecture';
import {tacticalSurfaceStyle} from '../engine/rendering/TacticalSurface';
import {surfaceForObstacle,SURFACES} from '../config/surfaces';
import {VISUAL_MATERIALS} from '../config/materials';
import {TACTICAL_COURSES} from '../config/mapCourses';
import {levelFor} from '../engine/tactical/levels';
import {arenaLight} from '../config/arenaAppearance';

const KINDS:BackdropKind[]=['city','old-town','desert','alpine','jungle','coast','industrial'];
const options={bounds:[-30,-40,60,70],seed:9,horizon:0xd2e5ee,sunColor:0xfff0d8,sun:{x:-8,y:14,z:24}};
const luminance=(r:number,g:number,b:number)=>.2126*r+.7152*g+.0722*b;

describe('13.50 distant scenery',()=>{
  it.each(KINDS)('keeps %s outside the map, inside the camera range and small',kind=>{
    const g=arenaBackdrop(kind,options),p=g.getAttribute('position'),edge=Math.hypot(60,70)/2;let near=Infinity,far=0;
    for(let i=0;i<p.count;i++){const r=Math.hypot(p.getX(i),p.getZ(i)+5);if(p.getY(i)>0)near=Math.min(near,r);far=Math.max(far,r);}
    expect(near).toBeGreaterThan(edge+BACKDROP_GAP/2);
    expect(far+edge).toBeLessThan(420);expect(far).toBeLessThan(edge+BACKDROP_REACH+10);
    expect(p.count/3).toBeGreaterThan(400);expect(p.count/3).toBeLessThan(20_000);
    g.dispose();
  });
  it('stays pale, so a player in front of it reads by value',()=>{
    for(const kind of KINDS){const g=arenaBackdrop(kind,options),c=g.getAttribute('color');
      for(let i=0;i<c.count;i++)expect(luminance(c.getX(i),c.getY(i),c.getZ(i))).toBeGreaterThan(.18);
      g.dispose();}
  });
  it('turns the ground up toward the camera, so back-face culling keeps it',()=>{
    for(const kind of KINDS){const g=arenaBackdrop(kind,options),p=g.getAttribute('position'),v=[0,1,2].map(()=>new T.Vector3());let ground=0;
      for(let i=0;i<p.count;i+=3){v.forEach((q,k)=>q.fromBufferAttribute(p,i+k));if(v.some(q=>q.y!==-1.5))continue;
        ground++;expect(v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).y).toBeGreaterThan(0);}
      expect(ground).toBe(240);g.dispose();}
  });
  it('is the same every time for a map',()=>{
    const a=arenaBackdrop('city',options),b=arenaBackdrop('city',options);
    expect(a.getAttribute('position').array).toEqual(b.getAttribute('position').array);
    expect(backdropKind('unknown-map')).toBe('city');a.dispose();b.dispose();
  });
});

describe('13.50 window glass',()=>{
  it('writes metres on the pane, left to right from outside, on every side of a building',()=>{
    for(const [w,d,nx,nz] of [[2,.02,0,1],[2,.02,0,-1],[.02,2,1,0],[.02,2,-1,0]]){
      const g=new T.BoxGeometry(w,1.5,d);writeWindowUV(g,4,5,6);
      const p=g.getAttribute('position'),n=g.getAttribute('normal'),uv=g.getAttribute('uv'),room=windowRoom(4,5,6);
      for(let i=0;i<p.count;i++){if(n.getX(i)*nx+n.getZ(i)*nz<.9)continue;
        const right=new T.Vector3(0,1,0).cross(new T.Vector3(nx,0,nz)).dot(new T.Vector3().fromBufferAttribute(p,i));
        expect(uv.getX(i)-room*WINDOW_STRIDE).toBeCloseTo(right,4);expect(uv.getY(i)).toBeCloseTo(p.getY(i)+.75,4);}
      g.dispose();
    }
  });
  it('gives neighbouring windows different rooms within range',()=>{
    const rooms=new Set<number>();for(let i=0;i<40;i++){const r=windowRoom(i*4.6,4.3,-12);expect(r).toBeGreaterThanOrEqual(0);expect(r).toBeLessThan(WINDOW_ROOMS);rooms.add(r);}
    expect(rooms.size).toBeGreaterThan(15);
  });
  it('finds its places in the standard shader',()=>{
    const shader={vertexShader:T.ShaderLib.standard.vertexShader,fragmentShader:T.ShaderLib.standard.fragmentShader};
    expect(patchWindowGlassShader(shader)).toBe(true);
    expect(shader.fragmentShader).toContain('totalEmissiveRadiance = mix(');expect(shader.vertexShader).toContain('vGlassWorld =');
  });
  it('keeps the windows of a course in opaque batches that use the glass itself',()=>{
    const {material}=createWindowGlass(),level=levelFor('ascent')!;
    const root=tacticalArchitecture('ascent',level.obstacles,g=>g,m=>m,t=>t,undefined,undefined,material);
    const panes=root.children.filter(o=>(o as T.Mesh).material===material) as T.Mesh[];
    expect(panes.length).toBeGreaterThan(0);expect(material.transparent).toBe(false);
    for(const o of panes){const uv=o.geometry.getAttribute('uv');
      for(let i=0;i<uv.count;i++)expect(Math.abs(uv.getX(i)-WINDOW_STRIDE*Math.floor(uv.getX(i)/WINDOW_STRIDE+.5))).toBeLessThan(3);}
    root.userData.disposeSurfaceMaterials?.();
  });
});

describe('13.50 steel cover in the shade',()=>{
  it('draws no kit cover as bare metal, and leaves its physical surface alone',()=>{
    let steel=0;
    for(const course of TACTICAL_COURSES)for(const o of levelFor(course.id)!.obstacles){
      if(o.art?.type!=='cover'&&o.art?.type!=='prop')continue;
      expect(VISUAL_MATERIALS[tacticalSurfaceStyle(o,course.id).family].metalness).toBeLessThan(.5);
      if(surfaceForObstacle(o)==='thickMetal'){steel++;expect(SURFACES.thickMetal.penetrationResistance).toBe(7);}
    }
    expect(steel).toBeGreaterThan(0);expect(arenaLight('split').horizon).toBeGreaterThan(0);
  });
});
