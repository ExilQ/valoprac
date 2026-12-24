import {existsSync,readFileSync,statSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createKnifeView,KNIFE_GRIPS} from '../engine/rendering/KnifeView';
import {KNIFE_DESIGNS} from '../engine/rendering/KnifeDesigns';
import {VIEWMODEL_HFOV,poseViewmodel} from '../engine/rendering/viewmodel';
import {KNIFE_SKINS,KNIFE_SKIN_IDS} from '../config/weapons';
import {equipKnifeSkin,loadKnifeSkin} from '../config/weaponFinishes';

// Thirteen knives and swords modelled part by part (docs/KNIFE_DESIGNS.md); the six before them were extruded outlines.
const knife=createKnifeView(g=>g,m=>m);
const design=(id:typeof KNIFE_SKIN_IDS[number])=>{knife.setSkin(id);return knife.root.getObjectByName(`knife skin ${id}`)!;};
const meshes=(o:T.Object3D)=>{const out:T.Mesh[]=[];o.traverse(m=>{if(m instanceof T.Mesh)out.push(m);});return out;};

describe('knife and sword designs',()=>{
 it('offers realistic, fantasy and science-fiction designs, each with a model, a grip and a picture',()=>{
  for(const style of ['real','fantasy','scifi'])expect(KNIFE_SKINS.filter(k=>k.style===style).length,style).toBeGreaterThanOrEqual(4);
  expect(Object.keys(KNIFE_DESIGNS).sort()).toEqual([...KNIFE_SKIN_IDS].sort());
  for(const id of KNIFE_SKIN_IDS){expect(KNIFE_GRIPS[id],id).toBeTruthy();
   const file=`public/knives/${id}.webp`;expect(existsSync(file),file).toBe(true);expect(statSync(file).size,file).toBeLessThan(20000);
   expect(readFileSync(file).toString('latin1',8,12),file).toBe('WEBP');}
 });
 it('keeps every design detailed but cheap to draw',()=>{
  for(const id of KNIFE_SKIN_IDS){const parts=meshes(design(id)),triangles=parts.reduce((n,m)=>n+m.geometry.attributes.position.count/3,0);
   expect(triangles,`${id} triangles`).toBeGreaterThan(5000);expect(triangles,`${id} triangles`).toBeLessThan(25000);
   // One mesh per finish, however many pins, scales and turns of cord there are.
   expect(parts.length,`${id} draw calls`).toBeLessThanOrEqual(12);expect(new Set(parts.map(m=>m.material)).size,id).toBe(parts.length);}
 });
 it('puts the attack point on the blade itself',()=>{
  for(const id of KNIFE_SKIN_IDS){const [z,y]=KNIFE_DESIGNS[id].tip,v=new T.Vector3();let near=1;
   for(const m of meshes(design(id))){const p=m.geometry.attributes.position as T.BufferAttribute;for(let i=0;i<p.count;i++)near=Math.min(near,Math.hypot((v.fromBufferAttribute(p,i)).x,v.y-y,v.z-z));}
   expect(near*1000,id).toBeLessThan(1.5);}
 });
 it('faces every surface outward',()=>{
  // A closed part has a positive volume when its triangles face out.
  for(const id of KNIFE_SKIN_IDS)for(const m of meshes(design(id))){const p=m.geometry.attributes.position as T.BufferAttribute,n=m.geometry.attributes.normal as T.BufferAttribute;let bad=0;
   const [a,b,c,q]=[0,1,2,3].map(()=>new T.Vector3());
   for(let i=0;i<p.count;i+=3){a.fromBufferAttribute(p,i);b.fromBufferAttribute(p,i+1).sub(a);c.fromBufferAttribute(p,i+2).sub(a);if(b.cross(c).dot(q.fromBufferAttribute(n,i))<=0)bad++;}
   expect(bad/(p.count/3),`${id} ${m.material}`).toBeLessThan(.005);}
 });
 it('holds long blades clear of the aim and out of the upper half',()=>{
  const cam=new T.PerspectiveCamera(2*Math.atan(Math.tan(VIEWMODEL_HFOV*Math.PI/360)/(16/9))*180/Math.PI,16/9,.03,4);
  for(const id of KNIFE_SKIN_IDS.filter(s=>!['great','iai'].includes(KNIFE_GRIPS[s]))){knife.setSkin(id);poseViewmodel('knife',0,0,0,0,1,0,0,0,knife.root);knife.animate(1,0,null);
   const tip=knife.tip(new T.Vector3()).project(cam);expect(tip.x,id).toBeGreaterThan(.02);expect(Math.hypot(tip.x,tip.y/(16/9)),id).toBeGreaterThan(.2);expect(tip.y,id).toBeLessThan(.35);}
 });
 it('builds a design when it is first shown, not all thirteen at the start',()=>{
  const fresh=createKnifeView(g=>g,m=>m,undefined,'tanto');
  expect(KNIFE_SKIN_IDS.filter(id=>fresh.root.getObjectByName(`knife skin ${id}`))).toEqual(['tanto']);
  fresh.setSkin('volt');fresh.setSkin('volt');expect(KNIFE_SKIN_IDS.filter(id=>fresh.root.getObjectByName(`knife skin ${id}`))).toEqual(['tanto','volt']);
  expect(fresh.root.getObjectByName('knife skin tanto')!.visible).toBe(false);
 });
 it('fits the hand the same whether the design is chosen at rest or in the middle of a swing',()=>{
  const palm=(v:typeof knife)=>{const p=(v.root.getObjectByName('knife hand frost')!.getObjectByName('knife palm') as T.Mesh);
    return [...p.position.toArray(),...Array.from(p.geometry.attributes.position.array.slice(0,60))];};
  const calm=createKnifeView(g=>g,m=>m,undefined,'frost'),busy=createKnifeView(g=>g,m=>m,undefined,'field');
  poseViewmodel('knife',0,0,0,0,1,0,0,0,busy.root);busy.animate(3,5,{kind:'slash',phase:.3,combo:1});busy.setSkin('frost');
  palm(calm).forEach((x,i)=>expect(palm(busy)[i]).toBeCloseTo(x,6));
 });
 it('remembers every design as the equipped one',()=>{
  const kept=new Map<string,string>();const before=globalThis.localStorage;
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>kept.get(k)??null,setItem:(k:string,v:string)=>{kept.set(k,v);}}});
  try{for(const id of KNIFE_SKIN_IDS){equipKnifeSkin(id);expect(loadKnifeSkin()).toBe(id);}}
  finally{Object.defineProperty(globalThis,'localStorage',{configurable:true,value:before});}
 });
});
