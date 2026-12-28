import {describe,expect,it} from 'vitest';
import {Bone,Matrix4,MeshStandardMaterial,ShaderLib,Vector3} from 'three';
import {bodyBurst,FLASH_MAX,ImpactField,muzzleBurst,PUFF_MAX,SURFACE_BURST,surfaceBurst,type SurfaceDust} from '../engine/rendering/ImpactField';
import {bulletHoleGeometry,bulletHoleMaterial,HOLE_CORE,HOLE_HALF,HOLE_KIND} from '../engine/rendering/BulletHoles';
import {muzzleOf,type HeldMuzzle} from '../engine/rendering/heldMuzzle';
import {casingGeometry,casingKind} from '../engine/rendering/ShellCasings';
import {defenderMuzzle,defenderWeaponGeometry} from '../engine/rendering/DefenderWeaponGeometry';
import {bodyFade,FADE_FROM,useBodyFade,writeBodyFade} from '../engine/rendering/body/bodyFade';
import {useBotVisor} from '../engine/rendering/body/botVisor';
import {useDualQuaternionSkinning} from '../engine/rendering/body/bodySkinning';
import {DEATH_VISUAL_SECONDS} from '../engine/rendering/deathPose';
import {WEAPON_ORDER} from '../config/weapons';

const at={x:0,y:1,z:0},n={x:0,y:0,z:1};
const values=(f:ImpactField,name:string)=>f.mesh.geometry.getAttribute(name).array as Float32Array;
const kinds=(f:ImpactField)=>{const life=values(f,'aLife'),look=values(f,'aLook'),out:number[]=[];
  for(let i=0;i<f.capacity;i++)if(life[i*4]>=0)out.push(look[i*4+3]);return out;};

describe('13.53 dust, sparks and flashes',()=>{
 it('draws everything in one mesh that is on screen only while something is in the air',()=>{
  const f=new ImpactField();expect(f.mesh.visible).toBe(false);
  surfaceBurst(f,'masonry-dust',at,n,3,10,1);expect(f.mesh.visible).toBe(true);
  expect(f.update(10.1,800,600)).toBe(true);expect(f.update(10.6,800,600)).toBe(false);expect(f.mesh.visible).toBe(false);
  bodyBurst(f,at,n,true,1,11,1);f.clear();expect(f.mesh.visible).toBe(false);expect(kinds(f)).toEqual([]);f.dispose();
 });
 it('throws dust from masonry and sparks from metal, the same for the same shot',()=>{
  const burst=(dust:SurfaceDust)=>{const f=new ImpactField();surfaceBurst(f,dust,at,n,5,1,1);return f;};
  expect(kinds(burst('masonry-dust'))).toEqual([0,0,0]);
  expect(kinds(burst('metal-sparks')).filter(k=>k===1)).toHaveLength(SURFACE_BURST['metal-sparks'].sparks);
  expect([...values(burst('metal-sparks'),'aVelocity')]).toEqual([...values(burst('metal-sparks'),'aVelocity')]);
 });
 it('never grows large enough to hide a head, and is gone within half a second',()=>{
  const f=new ImpactField();
  for(const dust of Object.keys(SURFACE_BURST) as SurfaceDust[])surfaceBurst(f,dust,at,n,2,1,1.3);
  bodyBurst(f,at,n,true,4,1,1.3);muzzleBurst(f,at,false,6,1);
  f.add({kind:'puff',at,velocity:n,size:9,life:.1,color:0,seed:0},1);
  const life=values(f,'aLife'),look=values(f,'aLook');
  for(let i=0;i<f.capacity;i++)if(life[i*4]>=0){expect(life[i*4+1]).toBeLessThanOrEqual(.5);
   if(look[i*4+3]!==1)expect(life[i*4+2]).toBeLessThanOrEqual(Math.fround(Math.max(PUFF_MAX,FLASH_MAX)));}
 });
 it('reuses its pool instead of growing',()=>{const f=new ImpactField(16);for(let i=0;i<100;i++)muzzleBurst(f,at,false,i,i);expect(kinds(f)).toHaveLength(16);});
});

describe('13.53 bullet holes',()=>{
 it('keeps the dark middle the size of the old dot, with a look of its own for each material',()=>{
  expect(HOLE_HALF*HOLE_CORE).toBeCloseTo(.025,2);expect(new Set(Object.values(HOLE_KIND)).size).toBe(4);
  const {geometry,look}=bulletHoleGeometry(96);expect(look.count).toBe(96);geometry.dispose();
  const shader={vertexShader:ShaderLib.basic.vertexShader,fragmentShader:ShaderLib.basic.fragmentShader,uniforms:{}};
  bulletHoleMaterial({}).onBeforeCompile(shader as never,null as never);
  expect(shader.vertexShader).toContain('vHole=aHole');expect(shader.fragmentShader).toContain('bulletHole(diffuseColor.rgb)');
 });
});

describe('13.53 casings',()=>{
 it('matches the casing to the round',()=>{
  expect([casingKind('sheriff'),casingKind('rifleA'),casingKind('bucky'),casingKind('ghost')]).toEqual(['pistol','rifle','shotgun','pistol']);
  for(const kind of ['pistol','rifle','shotgun'] as const){const g=casingGeometry(kind);expect(g.groups).toHaveLength(2);
   expect([...g.getAttribute('position').array].every(Number.isFinite)).toBe(true);g.dispose();}
 });
});

describe('13.53 bots',()=>{
 it('fires from the gun of the bot that shot, also when a neighbour\'s muzzle is nearer to its eye',()=>{
  const held=(x:number,z:number,mx:number,mz:number):HeldMuzzle=>({at:new Vector3(mx,1.3,mz),holder:new Vector3(x,0,z),matrix:new Matrix4(),weapon:'rifleA',time:5});
  // Bot 1 stands behind bot 0; its muzzle ends beside bot 0's head.
  const guns=new Map([[0,held(0,0,0,.75)],[1,held(.2,-.7,.2,.05)]]),origin={x:0,y:1.6,z:0};
  expect(muzzleOf(guns,{bot:0,origin},5)).toBe(guns.get(0));expect(muzzleOf(guns,{bot:1,origin:{x:.2,y:1.6,z:-.7}},5)).toBe(guns.get(1));
  expect(muzzleOf(guns,{origin},5)).toBe(guns.get(0));expect(muzzleOf(guns,{bot:7,origin},5)).toBeNull();expect(muzzleOf(guns,{bot:0,origin},9)).toBeNull();
 });
 it('puts the flash and the tracer at the end of the gun they hold',()=>{
  for(const id of WEAPON_ORDER){const g=defenderWeaponGeometry(id);g.computeBoundingBox();const muzzle=defenderMuzzle(id,new Vector3());
   expect(Math.abs(muzzle.z-g.boundingBox!.max.z),id).toBeLessThan(.02);g.dispose();}
 });
 it('stays whole until it lies still and is gone when it stops being drawn',()=>{
  expect(bodyFade(0)).toBe(0);expect(bodyFade(FADE_FROM)).toBe(0);expect(bodyFade(DEATH_VISUAL_SECONDS)).toBe(1);
  const bone=new Bone();writeBodyFade(bone,.4);expect(bone.matrixWorld.elements[0]).toBe(.4);
 });
 it('patches the head shader once, on skinned bodies only',()=>{
  const material=new MeshStandardMaterial();useDualQuaternionSkinning(material);useBodyFade(material,16);useBotVisor(material);useBodyFade(material,16);useBotVisor(material);
  const shader={vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader,uniforms:{}};
  material.onBeforeCompile(shader as never,null as never);
  for(const text of ['varying float vBodyFade;','varying float vVisorOn;']){expect(shader.vertexShader.split(text)).toHaveLength(2);expect(shader.fragmentShader.split(text)).toHaveLength(2);}
  expect(shader.vertexShader).toMatch(/vVisorOn=0\.0;\n#ifdef USE_SKINNING/);
  // The band replaces the face before the outline is added over it.
  expect(shader.fragmentShader).toContain('totalEmissiveRadiance+=vec3(1.0,0.86,0.5)*visorLine');
 });
});
