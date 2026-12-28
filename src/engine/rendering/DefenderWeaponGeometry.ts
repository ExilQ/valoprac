import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type {WeaponId} from '../types';
/** 13.52: where a held gun's barrel ends, in the gun's own frame. */
const MUZZLES:Partial<Record<WeaponId,readonly [number,number]>>={sheriff:[.012,.27],operator:[.008,.95],rifleB:[.008,.69]};
export const defenderMuzzle=(id:WeaponId,out:T.Vector3)=>{const [y,z]=MUZZLES[id]??[.008,.67];return out.set(0,y,z);};
/** Shared original third-person silhouettes, forward +Z in the defender's rig.
 * One colored geometry per weapon keeps an entire defender class to one draw. */
export function defenderWeaponGeometry(id:WeaponId){
 const parts:T.BufferGeometry[]=[];
 const add=(source:T.BufferGeometry,color:number,x=0,y=0,z=0,rx=0)=>{source.rotateX(rx);
   source.translate(x,y,z);
   const g=source.index?source.toNonIndexed():source;
   const c=new T.Color(color),colors=new Float32Array(g.getAttribute('position').count*3);
   for(let i=0;i<colors.length;i+=3){colors[i]=c.r;
   colors[i+1]=c.g;
   colors[i+2]=c.b;}
   g.setAttribute('color',new T.BufferAttribute(colors,3));
   parts.push(g);
   if(g!==source)source.dispose();};
 const profile=(points:[number,number][],width:number,color:number)=>{const shape=new T.Shape();
   points.forEach(([z,y],i)=>i?shape.lineTo(z,y):shape.moveTo(z,y));
   shape.closePath();
   const geo=new T.ExtrudeGeometry(shape,{depth:width-.003,bevelEnabled:true,bevelSize:.0015,bevelThickness:.0015,bevelSegments:1,steps:1,curveSegments:1});
   geo.translate(0,0,-(width-.003)/2);
   geo.rotateY(-Math.PI/2);
   add(geo,color);};
 const tube=(r:number,length:number,y:number,z:number,color:number)=>add(new T.CylinderGeometry(r,r,length,10),color,0,y,z,Math.PI/2);
 // 12.46: three values (steel, polymer, near-black) so the receiver, stock and
 // magazine separate at range instead of one grey stick; the pistol grip stays
 // where the defender's hand already closes.
 const steel=0x5d6c73,polymer=0x2b3b42,dark=0x161e22,edge=0xa9b4b6;
 if(id==='sheriff'){
  profile([[-.035,.025],[.11,.025],[.13,.002],[.08,-.035],[-.03,-.03]],.036,steel);
  profile([[-.032,-.02],[.006,-.025],[.021,-.107],[-.025,-.12],[-.052,-.08]],.032,dark);tube(.012,.15,.012,.19,steel);tube(.03,.062,-.004,.045,edge);
  // The front post stands on the barrel and the rear sight on the frame (13.09 M40: both floated 6-12 mm over them).
  add(new T.BoxGeometry(.006,.025,.012),dark,0,.0355,.255);add(new T.BoxGeometry(.014,.018,.01),dark,0,.034,-.02);
 }else{
  const operator=id==='operator';
  // Upper receiver with a chamfered nose, lower receiver and fore-end.
  profile([[-.12,.04],[.19,.04],[.215,.016],[.2,-.03],[-.1,-.036]],.05,steel);
  profile([[.18,.028],[operator?.44:.38,.025],[operator?.45:.39,-.022],[.19,-.032]],.046,polymer);
  // Pistol grip (unchanged position) and a swept magazine ahead of it.
  profile([[-.04,-.032],[.003,-.037],[-.013,-.125],[-.055,-.119]],.032,polymer);
  if(operator)profile([[.065,-.032],[.12,-.032],[.12,-.1],[.065,-.1]],.036,dark);
  else profile([[.062,-.032],[.118,-.032],[.142,-.11],[.132,-.165],[.088,-.168],[.074,-.1]],.034,dark);
  // Skeletal stock: top strut, butt plate and a lower strut back to the grip.
  profile([[-.11,.03],[-.33,.022],[-.335,-.005],[-.12,0]],.036,polymer);
  profile([[-.31,.02],[-.345,.02],[-.352,-.09],[-.318,-.092]],.04,dark);
  profile([[-.3,-.045],[-.32,-.07],[-.08,-.04],[-.06,-.02]],.026,polymer);
  // Rail and sights read as a broken top line.
  add(new T.BoxGeometry(.024,.009,operator?.2:.3),edge,0,.045,.04);
  // The front post reaches down to the fore-end (M40: it floated 18 mm over it).
  if(!operator){add(new T.BoxGeometry(.006,.048,.01),dark,0,.049,.37);add(new T.BoxGeometry(.018,.018,.012),dark,0,.055,-.09);}
  tube(.011,operator?.48:.24,.008,operator?.67:.5,steel);tube(.015,.04,.008,operator?.92:.64,edge);
  if(id==='rifleB')tube(.022,.17,.008,.6,dark);
  if(operator){tube(.022,.24,.1,.06,steel);
    tube(.03,.07,.1,.21,dark);
    tube(.024,.04,.1,-.08,dark);
    add(new T.BoxGeometry(.026,.045,.11),polymer,0,.058,.065);
    // Bolt handle: a rod out of the receiver's side and a round knob (M40: it stood 6.5 mm off the side).
    add(new T.CylinderGeometry(.0045,.0045,.03,8).rotateZ(Math.PI/2),dark,.038,0,-.03);add(new T.SphereGeometry(.009,8,6),dark,.054,0,-.03);}
 }
 const merged=mergeGeometries(parts,false);
 for(const p of parts)p.dispose();
 if(!merged)throw Error('Defender silhouette attributes must merge');
 merged.computeBoundingBox();
 merged.computeBoundingSphere();
 return merged;
}
