import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {createKnifeView} from '../engine/rendering/KnifeView';
import {ARSENAL_IDS} from '../config/arsenal';
import {KNIFE_SKIN_IDS} from '../config/weapons';
import {poseViewmodel,viewmodelVerticalFov} from '../engine/rendering/viewmodel';

// 13.09 model audit (M42, guard: no defect found). The viewmodel camera clips at 3 cm (RangeRenderer's weaponCamera),
// while the probe page draws from 1 cm, so a part that came that close would be cut open in play but not in probe
// renders. Every gun, its gloves and every knife skin were posed at the hip, in ADS, on a shot, through the reload, the
// draw and the action, and the knife through its draw and all slash and stab phases, at 16:9 and 4:3. No triangle
// crosses the near plane on screen; the nearest on-screen point was 270 mm away (the Judge and Guardian draws).
const NEAR=.03,MIN_DEPTH=.1,same=(g:T.BufferGeometry)=>g,mat=(m:T.Material)=>m;
const FRUSTA=[16/9,4/3].map(aspect=>{const y=Math.tan(viewmodelVerticalFov(aspect)*Math.PI/360);return{x:y*aspect,y};});
/** Nearest on-screen depth (m) and the number of triangles the near plane cuts on screen. */
function measure(root:T.Object3D){
 let nearest=Infinity,cuts=0;
 root.traverseVisible(o=>{if(!(o instanceof T.Mesh))return;const g=o.geometry,ix=g.index,n=ix?ix.count:g.attributes.position.count;
  const w=(k:number)=>o.getVertexPosition(ix?ix.getX(k):k,new T.Vector3()).applyMatrix4(o.matrixWorld);
  for(let t=0;t<n;t+=3){const a=[w(t),w(t+1),w(t+2)];
   for(const f of FRUSTA){for(const q of a)if(-q.z>0&&Math.abs(q.x)<-q.z*f.x&&Math.abs(q.y)<-q.z*f.y)nearest=Math.min(nearest,-q.z);
    const d=a.map(q=>-q.z-NEAR);if(d.every(x=>x>0)||d.every(x=>x<0))continue;
    for(let e=0;e<3;e++){const da=d[e],db=d[(e+1)%3];if((da>0)===(db>0))continue;
     const q=a[e].clone().lerp(a[(e+1)%3],da/(da-db));if(Math.abs(q.x)<f.x*NEAR&&Math.abs(q.y)<f.y*NEAR){cuts++;break;}}}}});
 return{nearest,cuts};
}
type Pose={ads:number;kick:number;equip:number;reload:number;action?:number};
const POSES:Pose[]=[{ads:0,kick:0,equip:1,reload:0},{ads:1,kick:0,equip:1,reload:0},{ads:0,kick:1,equip:1,reload:0},{ads:1,kick:1,equip:1,reload:0},
 ...[.25,.5,.75].map(reload=>({ads:0,kick:0,equip:1,reload})),...[0,.2,.4,.6].map(equip=>({ads:0,kick:0,equip,reload:0})),
 ...[.33,.66,1].map(action=>({ads:0,kick:0,equip:1,reload:0,action}))];
describe('M42 viewmodels stay clear of the 3 cm near plane (guard)',()=>{
 for(const id of ['rifleA','rifleB','operator','sheriff',...ARSENAL_IDS])it(id,()=>{
  const v=(['rifleA','rifleB','operator','sheriff'].includes(id)?createWeaponView:createArsenalView)(id as never,same,mat),camera=new T.Group();
  camera.add(v.root);
  for(const p of POSES){if(p.action!==undefined&&!v.animateAction&&!v.animateBolt)continue;
   poseViewmodel(id as never,p.ads,p.kick,p.equip,p.reload,0,0,0,0,v.root);v.animate?.(0,0,p.reload,p.kick,p.ads);
   if(p.action!==undefined){v.animateAction?.(p.action);v.animateBolt?.(p.action);}
   camera.updateMatrixWorld(true);const m=measure(v.root),k=`${id} ${JSON.stringify(p)}`;
   expect(m.cuts,k).toBe(0);expect(m.nearest,k).toBeGreaterThan(MIN_DEPTH);}
  v.dispose?.();
 },60000);
 it('knife skins through the draw and every attack',()=>{
  const k=createKnifeView(same,mat),camera=new T.Group();camera.add(k.root);
  for(const skin of KNIFE_SKIN_IDS){k.setSkin(skin);
   const poses:[string,{kind:'slash'|'stab';phase:number;combo:number}|null,number][]=[...[0,.3,.6,.9].map(d=>[`draw ${d}`,null,d] as [string,null,number])];
   for(const kind of ['slash','stab'] as const)for(const combo of [0,1,2])for(const phase of [.1,.3,.5,.7,.9])poses.push([`${kind} ${combo} ${phase}`,{kind,phase,combo},0]);
   for(const [name,attack,draw] of poses){poseViewmodel('knife',0,0,1,0,0,0,0,0,k.root);k.animate(0,0,attack,draw);camera.updateMatrixWorld(true);
    const m=measure(k.root);expect(m.cuts,`${skin} ${name}`).toBe(0);expect(m.nearest,`${skin} ${name}`).toBeGreaterThan(MIN_DEPTH);}}
 },120000);
});
