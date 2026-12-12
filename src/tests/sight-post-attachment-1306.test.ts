import {describe,expect,it} from 'vitest';
import {Box3,Mesh,Raycaster,Vector3,type Object3D,type BufferGeometry,type Material} from 'three';
import {createWeaponView} from '../engine/rendering/WeaponView';

// 13.06 (M29): the open sight blades on rifleA / rifleB floated 21 mm above their legs and
// crossbar, and the leg frames hung beside the handguard. Every sight part must connect,
// through touching parts, to a part that rests on the gun body.
// Static parts are batched per material, so a batch is split back into its parts: triangles
// that share a vertex position belong to the same part.
function parts(mesh:Mesh){
 const position=mesh.geometry.getAttribute('position'),index=mesh.geometry.getIndex();
 const count=index?index.count:position.count,vertex=(i:number)=>index?index.getX(i):i;
 const key=(v:number)=>[position.getX(v),position.getY(v),position.getZ(v)].map(n=>n.toFixed(5)).join();
 const parent=new Map<string,string>(),find=(k:string):string=>{const p=parent.get(k)??k;if(p===k)return k;const r=find(p);parent.set(k,r);return r;};
 for(let t=0;t<count;t+=3){const a=find(key(vertex(t)));for(let j=1;j<3;j++){const b=find(key(vertex(t+j)));if(a!==b)parent.set(b,a);}}
 const boxes=new Map<string,Box3>(),point=new Vector3();
 for(let v=0;v<position.count;v++){
  const root=find(key(v));point.fromBufferAttribute(position,v).applyMatrix4(mesh.matrixWorld);
  (boxes.get(root)??boxes.set(root,new Box3()).get(root)!).expandByPoint(point);
 }
 return [...boxes.values()];
}
describe('Open sight posts are attached to the gun',()=>{
 for(const id of ['rifleA','rifleB'] as const)it(`${id}: every sight part rests on the body through touching parts`,()=>{
  const geometries:BufferGeometry[]=[],materials:Material[]=[];
  const v=createWeaponView(id,g=>{geometries.push(g);return g;},m=>{materials.push(m);return m;});
  try{
   v.root.updateMatrixWorld(true);
   const isSight=(o:Object3D)=>{for(let p:Object3D|null=o;p;p=p.parent)if(p===v.sights)return true;return false;};
   const boxes:Box3[]=[];
   v.sights.traverse(o=>{if(o instanceof Mesh)boxes.push(...parts(o));});
   expect(boxes.length).toBeGreaterThanOrEqual(8);
   const touch=(a:Box3,b:Box3)=>a.clone().expandByScalar(.0005).intersectsBox(b);
   // A part is grounded when the gun body surface lies within its bottom 4 mm (a clamp may sink in)
   // or at most 1.5 mm below it; the rest must touch a grounded part.
   const body:Mesh[]=[];
   v.root.traverse(o=>{if(o instanceof Mesh&&o.visible&&!o.name.includes('glove')&&o!==v.muzzle&&!isSight(o))body.push(o);});
   const ray=new Raycaster();ray.far=.004+.0015;
   const grounded=boxes.map(b=>[[.25,.25],[.25,.75],[.75,.25],[.75,.75],[.5,.5]].some(([u,w])=>{
    ray.set(new Vector3(b.min.x+(b.max.x-b.min.x)*u,b.min.y+.004,b.min.z+(b.max.z-b.min.z)*w),new Vector3(0,-1,0));
    return ray.intersectObjects(body,false).length>0;
   }));
   for(let changed=true;changed;){
    changed=false;
    boxes.forEach((b,i)=>{if(!grounded[i]&&boxes.some((c,j)=>grounded[j]&&touch(b,c))){grounded[i]=true;changed=true;}});
   }
   const floating=boxes.filter((_,i)=>!grounded[i]).map(b=>`y ${(b.min.y*1000).toFixed(1)}-${(b.max.y*1000).toFixed(1)} mm`);
   expect(floating,'floating sight parts').toEqual([]);
  }finally{v.dispose?.();geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());}
 });
});
