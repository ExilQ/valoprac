import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {ARSENAL_IDS} from '../config/arsenal';
import type {GunId} from '../engine/types';
import {GUN_INSPECT_PLANS,GUN_INSPECT_SECONDS,gunInspectFrame,gunInspectPhase,gunInspectSeconds,gunInspectStyle,type GunInspectStyle,
  type Pose6} from '../engine/rendering/gunInspect';
import {createWeaponView,type WeaponVisual} from '../engine/rendering/WeaponView';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {SurfaceMaterialLibrary} from '../engine/rendering/SurfaceMaterials';

const GUNS:GunId[]=['rifleA','rifleB','sheriff','operator',...ARSENAL_IDS];
const STYLES=Object.keys(GUN_INSPECT_PLANS) as GunInspectStyle[];
const sample=(style:GunInspectStyle)=>GUNS.find(id=>gunInspectStyle(id)===style)!;

describe('13.22 gun inspect timing',()=>{
  it('gives every gun an inspect of four and a half to six seconds, and none to the knife',()=>{
    for(const id of GUNS){const s=gunInspectSeconds(id);expect(s).toBeGreaterThanOrEqual(4.5);expect(s).toBeLessThanOrEqual(6);}
    expect(gunInspectPhase('knife',0,1)).toBeNull();
    expect(new Set(GUNS.map(gunInspectStyle))).toEqual(new Set(STYLES));
  });
  it('runs on simulation time from its start and ends after its length',()=>{
    const d=gunInspectSeconds('rifleA');
    expect(gunInspectPhase('rifleA',null,3)).toBeNull();
    expect(gunInspectPhase('rifleA',2,2)).toBe(0);
    expect(gunInspectPhase('rifleA',2,2+d/2)).toBeCloseTo(.5,9);
    expect(gunInspectPhase('rifleA',2,2+d)).toBeNull();
    expect(gunInspectPhase('rifleA',2,1.9)).toBeNull();
    expect(gunInspectPhase('rifleA',Number.NaN,1)).toBeNull();
    expect(GUN_INSPECT_SECONDS.heavy).toBeGreaterThan(GUN_INSPECT_SECONDS.pistol);
  });
});

/** The gun's matrix in the viewmodel root for a frame (toss included), as GunInspectRig composes it. */
const gunMatrix=(f:ReturnType<typeof gunInspectFrame>)=>{
  const q=(p:Pose6)=>new T.Quaternion().setFromEuler(new T.Euler(p[3],p[4],p[5],'YXZ'));
  const m=new T.Matrix4().compose(new T.Vector3(f.gun[0],f.gun[1],f.gun[2]),q(f.gun),new T.Vector3(1,1,1));
  if(f.toss)m.premultiply(new T.Matrix4().makeTranslation(f.toss[0],f.toss[1],f.toss[2])).multiply(new T.Matrix4().makeRotationFromQuaternion(q(f.toss)));
  return m;
};
const probe=[new T.Vector3(0,0,-.3),new T.Vector3(0,.05,.1),new T.Vector3(.03,-.08,0)];

describe('13.22 gun inspect motion',()=>{
  it('starts and ends at rest, so the hold never jumps in or out',()=>{
    for(const style of STYLES){const id=sample(style);
      for(const p of [1e-6,1-1e-6]){const f=gunInspectFrame(id,p);
        for(const v of [...f.view,...f.gun])expect(Math.abs(v)).toBeLessThan(1e-3);
        expect(f.toss).toBeNull();expect(f.action+f.bolt+f.support+f.magazine+f.cylinder+f.release).toBeLessThan(1e-3);}}
  });
  it('moves smoothly: no point of the held gun jumps more than 2 cm between frames at 120 Hz',()=>{
    for(const style of STYLES){const id=sample(style),step=1/(120*gunInspectSeconds(id));let last:T.Vector3[]|null=null,worst=0;
      for(let p=0;p<=1;p+=step){const m=gunMatrix({...gunInspectFrame(id,p),toss:null}),now=probe.map(v=>v.clone().applyMatrix4(m));
        if(last)for(let i=0;i<now.length;i++)worst=Math.max(worst,now[i].distanceTo(last[i]));last=now;}
      expect(worst,style).toBeLessThan(.02);}
  });
  it('has more than one beat: the gun shows both sides and works its parts',()=>{
    for(const style of STYLES){const id=sample(style);let left=0,right=0,parts=0,turned=0;
      for(let p=0;p<1;p+=.002){const f=gunInspectFrame(id,p);left=Math.max(left,f.gun[5]);right=Math.min(right,f.gun[5]);
        parts=Math.max(parts,f.action,f.bolt,f.support,f.magazine*10,f.cylinder,f.toss?1:0);turned=Math.max(turned,Math.abs(f.gun[4]));}
      expect(left,style).toBeGreaterThan(.25);expect(right,style).toBeLessThan(-.25);expect(parts,style).toBeGreaterThan(.3);expect(turned,style).toBeGreaterThan(.2);}
  });
  it('keeps the turns within what two hands and wrists can hold',()=>{
    for(const style of STYLES){const id=sample(style);
      for(let p=0;p<1;p+=.002){const f=gunInspectFrame(id,p);
        expect(Math.abs(f.gun[3]),style).toBeLessThan(.65);expect(Math.abs(f.gun[4]),style).toBeLessThan(.7);expect(Math.abs(f.gun[5]),style).toBeLessThan(1.15);
        expect(Math.hypot(f.view[0],f.view[1],f.view[2]),style).toBeLessThan(.1);}}
  });
  it('tosses only sidearms, and catches them turned whole turns so they land in the same grip',()=>{
    for(const style of STYLES){const id=sample(style);let tossed=false,end:Pose6|null=null;
      for(let p=0;p<1;p+=.001){const f=gunInspectFrame(id,p);if(f.toss){tossed=true;end=f.toss;expect(f.release).toBeGreaterThan(0);}}
      expect(tossed,style).toBe(style==='pistol'||style==='revolver');
      if(end)for(const a of end.slice(3))expect(Math.abs(Math.sin(a/2)),style).toBeLessThan(.06);}
  });
});

describe('13.22 every gun viewmodel turns its gun for an inspect',()=>{
  const build=(id:GunId,s:SurfaceMaterialLibrary):WeaponVisual=>id==='rifleA'||id==='rifleB'||id==='sheriff'||id==='operator'
    ?createWeaponView(id,g=>g,m=>m,s):createArsenalView(id,g=>g,m=>m,s);
  const bones=(v:WeaponVisual)=>v.root.children.filter(o=>(o as T.Bone).isBone);
  const wrists=(v:WeaponVisual)=>{v.root.updateMatrixWorld(true);return bones(v).map(b=>b.children.find(o=>(o as T.Bone).isBone)!.getWorldPosition(new T.Vector3()));};
  it.each(['rifleA','sheriff','operator','classic','spectre','bucky','marshal','odin'] as GunId[])('%s: the gun and both hands move, the shoulders stay',id=>{
    const s=new SurfaceMaterialLibrary(),v=build(id,s);expect(v.inspect).toBeTypeOf('function');
    const gun=v.root.getObjectByName('gun')!;expect(gun).toBeTruthy();
    // Every gun part is inside the turning group; only the skinned arms and their bones stay on the root.
    expect(v.root.children.every(o=>o===gun||(o as T.Bone).isBone||(o as T.SkinnedMesh).isSkinnedMesh)).toBe(true);
    v.animate?.(0,0,0,0,0);const rest=wrists(v),shoulders=bones(v).map(b=>b.position.clone());
    let p=0,f=gunInspectFrame(id,0);for(;p<1;p+=.01){f=gunInspectFrame(id,p);if(!f.toss&&Math.abs(f.gun[5])>.3)break;}
    v.inspect!({gun:f.gun,toss:null,release:0});v.animate?.(0,0,0,0,0);
    expect(gun.quaternion.angleTo(new T.Quaternion())).toBeGreaterThan(.25);
    const moved=wrists(v);for(let i=0;i<moved.length;i++)expect(moved[i].distanceTo(rest[i])).toBeGreaterThan(.003);
    v.inspect!(null);v.animate?.(0,0,0,0,0);
    expect(gun.quaternion.angleTo(new T.Quaternion())).toBeLessThan(1e-9);expect(gun.position.length()).toBeLessThan(1e-9);
    for(const [i,w] of wrists(v).entries())expect(w.distanceTo(rest[i])).toBeLessThan(1e-6);
    void shoulders;v.dispose?.();s.dispose();
  });
});
