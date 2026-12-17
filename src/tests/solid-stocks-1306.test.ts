import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createArsenalView} from '../engine/rendering/ArsenalView';

// 13.13 audit M81: six of the eleven long guns (the pump shotgun, the carbine, the battle rifle, the double rifle and
// both machine guns) carried one solid stock: the same outline, inlay and pad behind the receiver, only shifted with
// the receiver's top. The shotgun now has a sporting stock, the double rifle the same with a cheek piece and a steel
// butt plate, and the two machine guns a square butt, one with a spur under the toe and one with a recoil buffer.
/** Receiver back (z) and top (y) per long gun, as ArsenalView's layout table gives them. */
const RECEIVER={stinger:[.1,.038],spectre:[.11,.04],bucky:[.12,.036],judge:[.12,.046],bulldog:[.12,.042],guardian:[.13,.04],warden:[.12,.044],
 marshal:[.12,.032],outlaw:[.13,.045],ares:[.14,.05],odin:[.15,.056]} as const;
type Long=keyof typeof RECEIVER;
const CELL=.002;
/** Side outline (cells of CELL metres in z and y, from the receiver's back and top) of every mesh lying wholly behind
 * the receiver: the stock, its inlays, pad, spur or buffer. */
function outline(id:Long){
 const [rb,rt]=RECEIVER[id],v=createArsenalView(id as never,g=>g,m=>m);v.root.position.set(0,0,0);v.root.rotation.set(0,0,0);v.root.updateMatrixWorld(true);
 const cells=new Set<string>();
 v.root.traverse(o=>{if(!(o instanceof T.Mesh)||o instanceof T.SkinnedMesh)return;
  const geo=o.geometry.index?o.geometry.toNonIndexed():o.geometry,pos=geo.attributes.position,p:T.Vector3[]=[];
  for(let i=0;i<pos.count;i++)p.push(new T.Vector3().fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld));
  if(!p.length||Math.min(...p.map(q=>q.z))<rb-.003)return;
  for(let i=0;i+2<p.length;i+=3){const [a,b,c]=[p[i],p[i+1],p[i+2]];
   const z0=Math.floor((Math.min(a.z,b.z,c.z)-rb)/CELL),z1=Math.ceil((Math.max(a.z,b.z,c.z)-rb)/CELL);
   const y0=Math.floor((Math.min(a.y,b.y,c.y)-rt)/CELL),y1=Math.ceil((Math.max(a.y,b.y,c.y)-rt)/CELL);
   for(let z=z0;z<=z1;z++)for(let y=y0;y<=y1;y++){const pz=rb+(z+.5)*CELL,py=rt+(y+.5)*CELL;
    const s=(u:T.Vector3,w:T.Vector3)=>(w.z-u.z)*(py-u.y)-(w.y-u.y)*(pz-u.z),d1=s(a,b),d2=s(b,c),d3=s(c,a);
    if(!((d1<0||d2<0||d3<0)&&(d1>0||d2>0||d3>0)))cells.add(z+','+y);}}});
 return cells;
}
const iou=(a:Set<string>,b:Set<string>)=>{let both=0;for(const c of a)if(b.has(c))both++;return both/(a.size+b.size-both);};
describe('13.13 audit M81: the long guns do not share one stock',()=>{
 const ids=Object.keys(RECEIVER) as Long[],shapes=Object.fromEntries(ids.map(id=>[id,outline(id)])) as Record<Long,Set<string>>;
 it('gives the shotgun, the double rifle and the machine guns stocks of their own',()=>{
  const close:string[]=[];
  for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){const k=iou(shapes[ids[i]],shapes[ids[j]]);if(k>.85)close.push(`${ids[i]}~${ids[j]}`);}
  // Before M81 eight pairs matched outright (the solid stock on bucky, bulldog, warden and outlaw, plus the three below).
  // These three still share one stock form each (skeleton, thumbhole, panelled); see the audit's open list.
  expect(close).toEqual(['spectre~guardian','judge~marshal','bulldog~warden']);
 });
 it('keeps the four new stocks behind the grip and under the panelled stock\'s comb',()=>{
  for(const id of ['bucky','outlaw','ares','odin'] as const){const top=Math.max(...[...shapes[id]].map(c=>+c.split(',')[1]));
   // The panelled stock's comb starts 6 mm under the receiver's top; nothing behind the receiver stands higher.
   expect(top*CELL).toBeLessThanOrEqual(-.006+CELL);}
 });
});
