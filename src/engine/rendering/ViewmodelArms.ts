import * as T from 'three';
import type {WeaponId} from '../types';
import {SurfaceMaterialLibrary,writeWorldScaleUV} from './SurfaceMaterials';
import {VISUAL_MATERIALS} from '../../config/materials';

/** How one hand holds one part of the weapon (weapon-root metres, -z = muzzle).
 * Fingers wrap around `axis` starting on the palm `side` and turning toward
 * `toward`; the thumb turns the other way. See docs/VIEWMODEL_12.46.md. */
export interface GripSpec {
 center:[number,number,number];
 /** Along the held part, from the index finger toward the little finger. */
 axis:[number,number,number];
 /** From the part's centre line toward the palm. */
 side:[number,number,number];
 /** Direction the fingers curl toward (a quarter turn after the palm side). */
 toward:[number,number,number];
 /** Half thickness of the held part (metres). */
 radius:number;
 /** Finger wrap angles (degrees) from knuckle to tip; the knuckle sits past the palm. */
 wrap:[number,number];
 wrist:[number,number,number];
 elbow:[number,number,number];
 /** Index fingertip on this trigger point instead of wrapping. */
 trigger?:[number,number,number];
 /** Thumb: position along axis (metres, negative = above the index) and turn (degrees). */
 thumb:{along:number;turn:[number,number]};
}

/** Shared first-person palette (gun hands and the knife hand). */
// 12.63: warm-grey tactical gloves. The old tan leather read as bare skin
// under the brighter viewmodel key light; a desaturated warm grey separates
// from the blue-grey gun by hue and from the teal sleeve by value.
export const GLOVE_TINT=0x4d463f,SLEEVE_TINT=0x3c5661;
/** Ring resolution of arms and fingers, and authored-ring subdivision (12.63). */
export const ARM_RADIAL_SEGMENTS=18,FINGER_RADIAL_SEGMENTS=12,ARM_RING_SUBDIVISION=3;
const v=(a:[number,number,number])=>new T.Vector3(...a);
// Rifles: firing hand on the pistol grip, index on the trigger, thumb over the
// receiver's left side; support palm under the fore-end, fingers curling up its
// right side, thumb along its left side (a C-hold seen in most modern shooters).
const GRIPS:Partial<Record<Exclude<WeaponId,'knife'>,[GripSpec,GripSpec]>>={
 rifleA:[
  {center:[0,-.1,.104],axis:[0,-.963,.268],side:[.72,.18,.67],toward:[0,0,-1],radius:.027,wrap:[58,232],wrist:[.044,-.15,.172],elbow:[.11,-.36,.42],trigger:[.009,-.066,.024],thumb:{along:-.05,
    turn:[-35,-150]}},
  {center:[0,.003,-.262],axis:[0,0,1],side:[-.36,-.93,0],toward:[1,0,0],radius:.031,wrap:[52,205],wrist:[-.03,-.072,-.19],elbow:[-.34,-.3,.14],thumb:{along:-.03,turn:[-28,-118]}},
 ],
 rifleB:[
  {center:[0,-.1,.108],axis:[0,-.958,.287],side:[.72,.18,.67],toward:[0,0,-1],radius:.027,wrap:[58,232],wrist:[.044,-.15,.178],elbow:[.11,-.36,.42],trigger:[.009,-.066,.029],thumb:{along:-.05,
    turn:[-35,-150]}},
  {center:[0,.002,-.285],axis:[0,0,1],side:[-.36,-.93,0],toward:[1,0,0],radius:.032,wrap:[52,205],wrist:[-.03,-.074,-.212],elbow:[-.34,-.3,.12],thumb:{along:-.03,turn:[-28,-118]}},
 ],
 // Two-handed revolver hold: the support hand cups the firing fingers from the
 // left, its thumb pointing forward along the frame below the cylinder.
 sheriff:[
  {center:[0,-.1,.082],axis:[0,-.982,.19],side:[.7,.12,.7],toward:[0,0,-1],radius:.03,wrap:[58,228],wrist:[.04,-.155,.15],elbow:[.08,-.38,.42],trigger:[.009,-.062,-.026],thumb:{along:-.052,turn:[-35,
    -150]}},
  {center:[0,-.118,.074],axis:[0,-.982,.19],side:[-.82,0,-.4],toward:[.3,0,-1],radius:.05,wrap:[40,175],wrist:[-.05,-.168,.112],elbow:[-.24,-.36,.4],thumb:{along:-.058,turn:[-60,-118]}},
 ],
 operator:[
  {center:[0,-.09,.1],axis:[0,-.955,.297],side:[.72,.18,.67],toward:[0,0,-1],radius:.025,wrap:[58,232],wrist:[.044,-.14,.17],elbow:[.11,-.36,.43],trigger:[.009,-.064,.006],thumb:{along:-.048,
    turn:[-35,-150]}},
  {center:[0,0,-.33],axis:[0,0,1],side:[-.36,-.93,0],toward:[1,0,0],radius:.03,wrap:[52,205],wrist:[-.03,-.072,-.258],elbow:[-.36,-.3,.08],thumb:{along:-.03,turn:[-28,-118]}},
 ],
};

/** Original gloved first-person arms, skinned to elbow, wrist, palm and two
 * joints per digit. Rolled sleeve cuff, padded glove cuff, knuckle ridge and
 * three-segment fingers that wrap the weapon part they hold. */
export function createArms(parent:T.Group,kind:Exclude<WeaponId,'knife'>,geometry:(g:T.BufferGeometry)=>T.BufferGeometry,material:(m:T.Material)=>T.Material,surfaces:SurfaceMaterialLibrary,
  grips?:[GripSpec,GripSpec]){
 const sheriff=kind==='sheriff';
 const rigs:{root:T.Bone;wrist:T.Bone;finger:T.Bone[];rest:T.Vector3;wristRest:T.Vector3}[]=[],skeletons:T.Skeleton[]=[];
 let boltPhase=0;
 // Tan synthetic-leather gloves read against dark steel and polymer; the
 // dark teal sleeve separates the arm from the hands (value contrast, not hue only).
 const sleeve=material(surfaces.material('fabric',{tint:SLEEVE_TINT})),glove=material(surfaces.material('rubber',{tint:GLOVE_TINT,roughness:.82}));
 (grips??GRIPS[kind]??GRIPS.rifleA!).forEach((spec,hand)=>{
  const support=hand===1;
  const axis=v(spec.axis).normalize(),center=v(spec.center);
  const side=v(spec.side).addScaledVector(axis,-v(spec.side).dot(axis)).normalize();
  const toward=v(spec.toward);toward.addScaledVector(side,-toward.dot(side)).addScaledVector(axis,-toward.dot(axis)).normalize();
  const around=(along:number,degrees:number,distance:number)=>{const a=T.MathUtils.degToRad(degrees);
    return center.clone().addScaledVector(axis,along).addScaledVector(side,Math.cos(a)*distance).addScaledVector(toward,Math.sin(a)*distance);};
  const elbow=v(spec.elbow),wristAt=v(spec.wrist),palmAt=center.clone().addScaledVector(side,spec.radius+.014);
  const bones:T.Bone[]=[],addBone=(at:T.Vector3,p:T.Bone|null)=>{const b=new T.Bone();
    b.position.copy(at);
    if(p){const absolute=new T.Vector3();
    p.getWorldPosition(absolute);
    b.position.sub(absolute);
    p.add(b);}
    bones.push(b);
    if(!p)parent.add(b);
    parent.updateMatrixWorld(true);
    return b;};
  const root=addBone(elbow,null),wrist=addBone(wristAt,root),palm=addBone(palmAt,wrist);
  const positions:number[]=[],normals:number[]=[],skinIndices:number[]=[],skinWeights:number[]=[],indices:number[]=[],groups:{start:number;count:number;materialIndex:number}[]=[];
  // Elliptical rings; `flat` orients the thin axis (palms, finger pads).
  const loft=(authored:T.Vector3[],authoredRadii:[number,number][],authoredBones:number[],materialIndex:number,flat?:T.Vector3,n=ARM_RADIAL_SEGMENTS)=>{
   // 12.63: rings between the authored ones follow a Catmull-Rom curve, with
   // radii eased and skin weights split between the neighbouring bones, so the
   // forearm, palm and fingers bend smoothly instead of as 4–6 faceted tubes.
   const points:T.Vector3[]=[],radii:[number,number][]=[],bonePairs:[number,number,number][]=[];
   const curve=authored.length>2?new T.CatmullRomCurve3(authored,false,'centripetal'):null;
   for(let r=0;r<authored.length;r++){
    const steps=r<authored.length-1?ARM_RING_SUBDIVISION:1;
    for(let s=0;s<steps;s++){const t=s/steps,ease=t*t*(3-2*t),next=Math.min(r+1,authored.length-1);
     points.push(curve&&s>0?curve.getPoint((r+t)/(authored.length-1)):authored[r].clone().lerp(authored[next],t));
     radii.push([authoredRadii[r][0]+(authoredRadii[next][0]-authoredRadii[r][0])*ease,authoredRadii[r][1]+(authoredRadii[next][1]-authoredRadii[r][1])*ease]);
     bonePairs.push([authoredBones[r],authoredBones[next],t]);}
   }
   const start=positions.length/3,indexStart=indices.length;
   for(let r=0;r<points.length;r++){
    const tangent=points[Math.min(r+1,points.length-1)].clone().sub(points[Math.max(0,r-1)]).normalize();
    const reference=flat?flat.clone():new T.Vector3(0,1,0);if(Math.abs(tangent.dot(reference.clone().normalize()))>.95)reference.set(1,0,0);
    const u=reference.addScaledVector(tangent,-reference.dot(tangent)).normalize(),w=new T.Vector3().crossVectors(tangent,u).normalize();
    for(let j=0;j<n;j++){const a=j/n*Math.PI*2,d=w.clone().multiplyScalar(Math.cos(a)*radii[r][0]).addScaledVector(u,Math.sin(a)*radii[r][1]);
      positions.push(...points[r].clone().add(d).toArray());
      normals.push(...d.normalize().toArray());
      const [b0,b1,t]=bonePairs[r];
      if(b0===b1)skinIndices.push(b0,0,0,0),skinWeights.push(1,0,0,0);else skinIndices.push(b0,b1,0,0),skinWeights.push(1-t,t,0,0);}
   }
   for(let r=0;r<points.length-1;r++)for(let j=0;j<n;j++){const a=start+r*n+j,b=start+r*n+(j+1)%n,c=a+n,d=b+n;indices.push(a,b,c,b,d,c);}
   for(let j=1;j<n-1;j++){indices.push(start,start+j+1,start+j);const last=start+(points.length-1)*n;indices.push(last,last+j,last+j+1);}
   const previous=groups[groups.length-1],count=indices.length-indexStart;
   if(previous&&previous.materialIndex===materialIndex&&previous.start+previous.count===indexStart)previous.count+=count;
   else groups.push({start:indexStart,count,materialIndex});
  };
  const fore=wristAt.clone().sub(elbow),at=(t:number)=>elbow.clone().addScaledVector(fore,t);
  // Sleeve with a rolled cuff, then the glove's padded gauntlet over it.
  loft([at(-.25),at(.3),at(.6),at(.7),at(.75),at(.84)],[[.04,.044],[.034,.038],[.029,.032],[.031,.034],[.03,.033],[.022,.025]],[0,0,0,0,0,0],0);
  // Flared glove cuff over the sleeve end (no sleeve cap shows), then the wrist strap.
  // 12.63: the cuff tapers into the back of the hand so its end cap sits inside
  // the palm (it ended at the wrist and showed as a dark elliptical lid).
  loft([at(.76),at(.8),at(.88),at(.93),wristAt,wristAt.clone().lerp(palmAt,.35)],[[.034,.037],[.035,.038],[.031,.034],[.024,.027],[.021,.022],[.012,.011]],[0,0,1,1,1,1],1);
  // Palm: wrist to the knuckle line, flattened across the palm normal.
  const knuckles=[0,1,2,3].map(f=>around((f-1.5)*.0198,spec.wrap[0],spec.radius+.013));
  const knuckleMid=knuckles[1].clone().add(knuckles[2]).multiplyScalar(.5);
  // 12.63: the palm starts inside the glove cuff (and narrower than it). It used
  // to start exactly where the cuff ended, with a differently oriented ellipse,
  // so its end cap showed as a dark lid on the back of the wrist.
  loft([at(.9),wristAt,wristAt.clone().lerp(palmAt,.55),palmAt,knuckleMid],[[.016,.015],[.022,.018],[.035,.02],[.042,.021],[.041,.017]],[1,1,1,2,2],1,side);
  // Knuckle ridge: a low padded bar across the back of the hand.
  loft([knuckles[0].clone().addScaledVector(axis,-.006),knuckles[3].clone().addScaledVector(axis,.006)],[[.0105,.0105],[.0105,.0105]],[2,2],1);
  const fingers:T.Bone[]=[];
  const lengths=[1,1.08,1.02,.86];
  for(let f=0;f<5;f++){
   const thumb=f===4;let points:T.Vector3[];let radii:[number,number][];
   if(thumb){
    const along=spec.thumb.along,[t0,t1]=spec.thumb.turn,d=spec.radius+.012;
    const base=palmAt.clone().addScaledVector(axis,along*.55).addScaledVector(side,.004);
    points=[base,around(along,t0,d),around(along*.92,(t0+t1)/2,d),around(along*.86,t1,d)];radii=[[.0128,.0118],[.0113,.0106],[.0101,.0095],[.0085,.008]];
   }else if(f===0&&spec.trigger){
    // Index finger on the trigger: straight first joint, curled pad on the blade.
    const tip=v(spec.trigger),knuckle=knuckles[0];
    const middle=knuckle.clone().lerp(tip,.55).addScaledVector(side,.012);
    points=[knuckle,middle,tip.clone().addScaledVector(side,.006),tip.clone().add(new T.Vector3(-.004,-.006,.004))];radii=[[.0106,.0102],[.01,.0095],[.0091,.0086],[.0079,.0075]];
   }else{
    const along=(f-1.5)*.0198,d=spec.radius+.0102,[a0,a1]=spec.wrap,span=(a1-a0)*lengths[f];
    points=[knuckles[f],around(along,a0+span*.38,d),around(along,a0+span*.72,d),around(along,a0+span,d*.97)];radii=[[.0108,.0104],[.0104,.0099],[.0097,.0092],[.0084,.0079]];
   }
   const finger=addBone(points[0],palm),joint=addBone(points[2],finger);fingers.push(finger);
   const bi=bones.indexOf(finger),ji=bones.indexOf(joint);loft(points,radii,[bi,bi,ji,ji],1,undefined,FINGER_RADIAL_SEGMENTS);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  g.setAttribute('skinIndex',new T.Uint16BufferAttribute(skinIndices,4));
  g.setAttribute('skinWeight',new T.Float32BufferAttribute(skinWeights,4));
  g.setIndex(indices);
  for(const a of groups)g.addGroup(a.start,a.count,a.materialIndex);
  g.computeVertexNormals();
  writeWorldScaleUV(g,VISUAL_MATERIALS.fabric.metersPerTile);
  const body=new T.SkinnedMesh(geometry(g),[sleeve,glove]);
  body.name=support?'support arm · articulated glove':'dominant arm · articulated glove';
  body.frustumCulled=false;
  parent.add(body);
  parent.updateMatrixWorld(true);
  const skeleton=new T.Skeleton(bones);
  skeletons.push(skeleton);
  body.bind(skeleton);
  rigs.push({root,wrist,finger:fingers,rest:root.position.clone(),wristRest:wrist.position.clone()});
 });
 const smooth=(a:number,b:number,p:number)=>{const t=T.MathUtils.clamp((p-a)/(b-a),0,1);return t*t*(3-2*t);};
 return {dispose(){for(const skeleton of skeletons)skeleton.dispose();},animateBolt(phase:number){boltPhase=T.MathUtils.clamp(phase,0,1);},animate(time:number,speed:number,reload:number,kick:number,
   ads:number){for(let i=0;i<rigs.length;i++){const r=rigs[i];
   r.root.position.copy(r.rest);
   r.wrist.position.copy(r.wristRest);
   r.wrist.rotation.set(0,0,0);
   if(i===1){r.root.position.y+=reload*(sheriff?.055:-.065);
   r.root.position.z+=reload*(sheriff?-.045:.12);
   r.root.position.x-=reload*(sheriff?.04:0);
   r.wrist.rotation.x=reload*(sheriff?-.15:.32);}else{
   // The dominant hand leaves the pistol grip, follows the mechanical handle
   // rearward, then returns before the next round is available. Shoulder/elbow
   // roots stay fixed; the modest wrist excursion remains within arm reach.
   const grip=smooth(.015,.17,boltPhase)*(1-smooth(.85,1,boltPhase))*(1-reload),pull=smooth(.17,.42,boltPhase)*(1-smooth(.58,.85,boltPhase));
   r.wrist.position.x+=.046*grip;r.wrist.position.y+=.055*grip;r.wrist.position.z+=(-.01+.075*pull)*grip;r.wrist.rotation.x=-kick*.035-.17*grip;r.wrist.rotation.z=-.24*grip;
  }for(let j=0;j<r.finger.length;j++)r.finger[j].rotation.z=Math.sin(time*1.9+j*.3)*.006*(1-ads)*Math.min(1,speed+.2);}}};
}
