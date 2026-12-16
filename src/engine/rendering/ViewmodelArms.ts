import * as T from 'three';
import type {WeaponId} from '../types';
import {SurfaceMaterialLibrary,writeWorldScaleUV} from './SurfaceMaterials';
import {VISUAL_MATERIALS} from '../../config/materials';

/** 13.06: a support thumb that lies along the fore-end. It turns from turn[0] to `to` (degrees)
 * while moving `forward` metres toward the muzzle, then runs straight along the part. `front` (along the
 * grip axis) is where the part ends, so the tip stays off a muzzle device as thick as the fore-end. */
export interface ThumbLie {to:number;forward:number;front?:number}
export const SUPPORT_THUMB_LIE:ThumbLie={to:-62,forward:.06};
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
 /** 13.06: how far (metres) the whole hand sits further down `axis`, wrist and elbow with it. Under a
  * deep receiver or a high stock the web of the hand otherwise met the receiver's corner and the stock. */
 drop?:number;
 /** Finger wrap angles (degrees): the knuckle angle, past the palm, and the tip angle the
  * curl was authored for on a round part of `radius`. Since 13.06 fingers curl a fixed
  * length along the measured surface from the knuckle angle, and stop at the tip angle (M27). */
 wrap:[number,number];
 wrist:[number,number,number];
 elbow:[number,number,number];
 /** Index fingertip on this trigger point instead of wrapping. */
 trigger?:[number,number,number];
 /** Thumb: position along axis (metres, negative = above the index) and turn (degrees). */
 thumb:{along:number;turn:[number,number];lie?:ThumbLie};
}

/** Shared first-person palette (gun hands and the knife hand). */
// 12.63: warm-grey tactical gloves. The old tan leather read as bare skin
// under the brighter viewmodel key light; a desaturated warm grey separates
// from the blue-grey gun by hue and from the teal sleeve by value.
export const GLOVE_TINT=0x4d463f,SLEEVE_TINT=0x3c5661;
/** Ring resolution of arms and fingers, and authored-ring subdivision (12.63). */
export const ARM_RADIAL_SEGMENTS=18,FINGER_RADIAL_SEGMENTS=12,ARM_RING_SUBDIVISION=3;
const v=(a:[number,number,number])=>new T.Vector3(...a);
/** Knuckle-to-tip curl length of the longest gloved finger (metres), the distance
 * of a finger's centre line from the surface it rests on, and the curl's walk step.
 * The thumb keeps its authored sweep up to THUMB_CURL_LENGTH. */
/** Ring frames along a lofted tube: the tangent and the ring's `u` axis. Flat
 * parts (palms) orient `u` across `flat`; round parts carry the previous ring's
 * frame along the curve (parallel transport, 13.06). Picking each ring's frame from
 * world up flipped it by 90° where a finger ran vertical, twisting the tube into
 * star-shaped pinches at the joints. */
export function ringFrames(points:T.Vector3[],flat?:T.Vector3){
 const out:{tangent:T.Vector3;u:T.Vector3}[]=[];let carried:T.Vector3|null=null;
 for(let r=0;r<points.length;r++){
  const tangent=points[Math.min(r+1,points.length-1)].clone().sub(points[Math.max(0,r-1)]).normalize();
  const reference:T.Vector3=flat?flat.clone():carried??new T.Vector3(0,1,0);if(!carried&&Math.abs(tangent.dot(reference.clone().normalize()))>.95)reference.set(1,0,0);
  const u:T.Vector3=reference.addScaledVector(tangent,-reference.dot(tangent)).normalize();
  if(!flat)carried=u.clone();
  out.push({tangent,u});
 }
 return out;
}
/** Ring angles of the rounded fingertip pad (radians from the last finger ring). */
export const FINGERTIP_DOME=[.4,.8,1.15,1.45];
const FINGER_CURL_LENGTH=.11,THUMB_CURL_LENGTH=.072,FINGER_CLEARANCE=.0096,CURL_STEP=4;
/** Palm footprint around its centre (metres): along the held part, across it, and its half thickness. */
const PALM_HALF_LENGTH=.045,PALM_HALF_WIDTH=.042,PALM_HALF_THICKNESS=.021;
/** Palm footprint samples (metres from the grip centre): along the held part, and
 * across it toward the fingers (negative = toward the wrist), and the palm's gap. */
const PALM_SEAT_ALONG=[-.036,-.018,0,.018,.036],PALM_SEAT_ACROSS=[-.012,0,.012],PALM_CLEARANCE=.0015;
/** Steps (metres toward the muzzle) tried for an index pad that is inside the trigger. */
const TRIGGER_PAD_STEPS=[.001,.002,.003,.004,.005,.006,.007,.008,.009,.01,.012];
/** How far a seated (or cupping) palm ends above the knuckle line, so its edge clears the part too. */
const PALM_END_LIFT=.007;
/** 13.11 (M55): how far (metres) the firing and support palms' turn toward the knuckles is lifted off the grip at its
 * middle, so the turned rings' edges stay out of the grip's side panels and the handguard. */
export const PALM_TURN_LIFT=[.004,.0025] as const;
/** 13.13 (M60): weights of the neighbouring ring tangents a palm ring faces (centred on the ring). */
export const PALM_RING_SMOOTH=[1,2,3,2,1];
/** 13.06: how far (metres, down the grip) the trigger finger's middle joint may drop to clear the receiver. */
const INDEX_DROP_STEPS=[.001,.002,.003,.004,.005,.006,.008,.01];
/** 13.10 (M47): trigger travel (metres) at the index pad on a shot; the blade turns on its top pin. */
export const TRIGGER_TRAVEL=.004;
/** 13.12 (M57): smallest radius (metres) of the trigger finger's turn into its pad; the pad tube is 7.9-9.1 mm thick. */
export const INDEX_PAD_FILLET=.012;
/** M57: shares of INDEX_PAD_FILLET tried in turn until the rounded joint is clear of the gun (the last is kept). */
const INDEX_FILLET_STEPS=[1,.85,.7,.55,.4,.25];
/** M57: the trigger finger's path (knuckle, middle joint, pad joint, pad end) with the pad joint's corner replaced
 * by an arc: where it leaves the middle segment, its middle, and where it meets the pad segment. The arc's tangent
 * reach is at most the pad segment and 40% of the middle one, so a short pad keeps a tighter arc; an arc that
 * ends within 30% of the pad segment's end ends on the pad end itself (no ring crowding past it). */
function filletPadJoint(points:T.Vector3[],radii:[number,number][],fillet=INDEX_PAD_FILLET){
 const [knuckle,middle,joint,end]=points,into=joint.clone().sub(middle),out=end.clone().sub(joint);
 const a=into.length(),b=out.length(),turn=into.angleTo(out);
 if(turn<1e-3)return {points,radii,tip:out.normalize()};
 const half=Math.tan(turn/2),wanted=Math.min(fillet*half,.4*a),reach=wanted>.7*b?b:wanted,radius=reach/half;
 into.normalize();out.normalize();
 const from=joint.clone().addScaledVector(into,-reach),to=joint.clone().addScaledVector(out,reach);
 const apex=joint.clone().addScaledVector(out.clone().sub(into).normalize(),radius/Math.cos(turn/2)-radius);
 const mix=(r:[number,number],q:[number,number],t:number):[number,number]=>[r[0]+(q[0]-r[0])*t,r[1]+(q[1]-r[1])*t];
 const arc:[number,number][]=[radii[0],radii[1],mix(radii[1],radii[2],1-reach/a),radii[2]];
 return reach===b?{points:[knuckle,middle,from,apex,end],radii:[...arc,radii[3]],tip:out}
  :{points:[knuckle,middle,from,apex,to,end],radii:[...arc,mix(radii[2],radii[3],reach/b),radii[3]],tip:out};
}
/** Share of the grip's downward axis in the direction the pressing finger's middle joint gives way. */
const INDEX_BEND_DOWN=.6;
/** Thumb base segments longer than this get a middle ring (metres). */
const THUMB_BASE_SPLIT=.066;
/** 13.11 (M56): closest a firing finger's curl comes to its own thumb's centre line (metres, two tip radii and a gap).
 * Wrapping the grip itself, the middle fingertip reached the thumb tip and ran up to 4.6 mm into it. */
const FINGER_THUMB_CLEAR=.028;
/** Most a finger's clearance is stretched on a slanted face (1 / this). */
const MIN_SURFACE_COS=.7;
/** 13.06 (M27): a part that a ray meets first but that stands clear of the held part by an empty gap a
 * finger fits through (the scope over the marshal's fore-end) is skipped: the finger stood up to the scope.
 * Only hits past this many radii of the held part count. */
const FLOATING_PART_GAP=2*FINGER_CLEARANCE,FLOATING_PART_RADII=1.3;
/** 13.06 (M28): outward surface step (metres, per curl step) that ends a finger's curl. Fingertips still step up
 * onto rail edges (up to 8.5 mm); a cupping hand still rides over the firing fingers. */
const FINGER_WALL_STEP=.0095;
/** Share of the authored thumb height tried, in turn, when the thumb's path is inside a part. */
/** How far ahead of a lying thumb's path the part must still be there (its tip and a margin). */
const THUMB_TIP_REACH=.014;
const THUMB_LOWER_STEPS=[.8,.6,.4,.2,0];
/** Ray directions for the inside test (not axis-aligned, so ray hits do not fall on box edges). */
const PARITY_DIRECTIONS=[new T.Vector3(.31,.88,.36),new T.Vector3(-.8,.1,.55),new T.Vector3(.2,-.4,-.9)].map(d=>d.normalize());
// Rifles: firing hand on the pistol grip, index on the trigger, thumb over the
// receiver's left side; support palm under the fore-end, fingers curling up its
// right side, thumb along its left side (a C-hold seen in most modern shooters).
export const GRIPS:Partial<Record<Exclude<WeaponId,'knife'>,[GripSpec,GripSpec]>>={
 rifleA:[
  {center:[0,-.1,.104],axis:[0,-.963,.268],side:[.72,.18,.67],toward:[0,0,-1],radius:.027,drop:.005,wrap:[58,232],wrist:[.044,-.15,.172],elbow:[.11,-.36,.42],trigger:[.009,-.066,.024],
   thumb:{along:-.05,
    turn:[-35,-150]}},
  {center:[0,.003,-.262],axis:[0,0,1],side:[-.36,-.93,0],toward:[1,0,0],radius:.031,wrap:[52,205],wrist:[-.03,-.072,-.19],elbow:[-.34,-.3,.14],thumb:{along:-.03,turn:[-28,-118],lie:SUPPORT_THUMB_LIE}},
 ],
 rifleB:[
  {center:[0,-.1,.108],axis:[0,-.958,.287],side:[.72,.18,.67],toward:[0,0,-1],radius:.027,wrap:[58,232],wrist:[.044,-.15,.178],elbow:[.11,-.36,.42],trigger:[.009,-.066,.029],thumb:{along:-.05,
    turn:[-35,-150]}},
  {center:[0,.002,-.285],axis:[0,0,1],side:[-.36,-.93,0],toward:[1,0,0],radius:.032,wrap:[52,205],wrist:[-.03,-.074,-.212],elbow:[-.34,-.3,.12],thumb:{along:-.03,turn:[-28,-118],lie:SUPPORT_THUMB_LIE}},
 ],
 // Two-handed revolver hold: the support hand cups the firing fingers from the
 // left, its thumb pointing forward along the frame below the cylinder.
 sheriff:[
  {center:[0,-.1,.082],axis:[0,-.982,.19],side:[.7,.12,.7],toward:[0,0,-1],radius:.03,wrap:[58,228],wrist:[.04,-.155,.15],elbow:[.08,-.38,.42],trigger:[.009,-.062,-.026],thumb:{along:-.052,turn:[-35,
    -150]}},
  {center:[0,-.118,.074],axis:[0,-.982,.19],side:[-.82,0,-.4],toward:[.3,0,-1],radius:.05,wrap:[40,175],wrist:[-.05,-.168,.112],elbow:[-.24,-.36,.4],thumb:{along:-.058,turn:[-60,-118]}},
 ],
 // 13.06: the firing hand sits 6 mm lower on the grip so the middle finger
 // clears the long trigger guard's bottom bar instead of passing through it.
 // The trigger point sits on the rear face of the swept-back blade, not inside it.
 operator:[
  {center:[0,-.096,.102],axis:[0,-.955,.297],side:[.72,.18,.67],toward:[0,0,-1],radius:.025,wrap:[58,232],wrist:[.044,-.14,.17],elbow:[.11,-.36,.43],trigger:[.009,-.064,.014],thumb:{along:-.048,
    turn:[-35,-150]}},
  {center:[0,0,-.33],axis:[0,0,1],side:[-.36,-.93,0],toward:[1,0,0],radius:.03,wrap:[52,205],wrist:[-.03,-.072,-.258],elbow:[-.36,-.3,.08],thumb:{along:-.03,turn:[-28,-118],lie:SUPPORT_THUMB_LIE}},
 ],
};

/** Original gloved first-person arms, skinned to elbow, wrist, palm and two
 * joints per digit. Rolled sleeve cuff, padded glove cuff, knuckle ridge and
 * three-segment fingers that wrap the weapon part they hold. */
/** 13.06: a hand that works the weapon's moving action. `travel` is the part's
 * full stroke (weapon-root metres). Without `at` the hand rides the part (a pump
 * under the support hand); with `at` (the bolt knob's rest point) the firing hand
 * leaves the grip, closes around the knob and follows it. */
export interface HandAction {hand:0|1;travel:[number,number,number];at?:[number,number,number];clear?:[number,number,number]}
/** Share of the stroke over which a firing hand moves from the grip to the knob. */
const KNOB_REACH=.35;
/** 13.11 (M56): power of the fingers' opening off the grip on the way to the knob (0.5 before). The firing fingers
 * now wrap the grip itself (they rode 21 mm off it on their own palm), so they must leave it sooner as the hand rises. */
const KNOB_FINGER_EASE=.2;
/** Outward swing (metres) at the middle of the move to the knob. */
const KNOB_SWING=.08;
/** 13.07: when a hand action moves the wrist (bolt grip, knob reach) the forearm swings toward it about a
 * pivot this far (metres) behind the elbow, keeping its length; the hand keeps its own turn. The elbow
 * stayed put, so the forearm stretched up to 21 % and bent up to 20 degrees at the glove cuff, which
 * sheared off the sleeve end. */
const FOREARM_PIVOT=.3;
/** Finger opening (radians) at the middle of that move. */
const FINGER_OPEN=-.9;
/** Trigger finger turn (radians) that lays it along the receiver while the fist holds the knob. */
const INDEX_CLOSE=-.9;
/** 13.06 reload: how fast the support fingers open off the fore-end (full
 * opening at reload pose 1 / this). Curled round the fore-end, they cut 12-32
 * mm into the receiver as the hand slid back toward the magazine well. */
const RELOAD_FINGER_OPEN=2.5;
/** 13.06: a pistol's support hand drops straight off the grip during a reload
 * (metres at mid-reload); the rifle slide back put it into the pistol grip. */
const SIDEARM_RELOAD_DROP=.09;
export function createArms(parent:T.Group,kind:Exclude<WeaponId,'knife'>,geometry:(g:T.BufferGeometry)=>T.BufferGeometry,material:(m:T.Material)=>T.Material,surfaces:SurfaceMaterialLibrary,
  grips?:[GripSpec,GripSpec],action?:HandAction,sidearm=false){
 const sheriff=kind==='sheriff';
 let actionAmount=0;
 const rigs:{root:T.Bone;wrist:T.Bone;finger:T.Bone[];rest:T.Vector3;wristRest:T.Vector3;grip:T.Vector3;curl:T.Vector3}[]=[],skeletons:T.Skeleton[]=[];
 let boltPhase=0;
 // 13.10 (M47): the trigger blade turns back on its top pin when a shot breaks, and the index pad follows it:
 // the finger bends at its middle joint (two-link reach, both links keep their length) instead of staying still.
 let triggerAmount=0,press:{base:T.Bone;joint:T.Bone;turn:T.Quaternion;rest:T.Vector3;pressed:T.Vector3;pad:T.Quaternion}|undefined;
 const blade=parent.children.find(o=>o.name==='curved trigger'||o.name==='trigger') as T.Mesh|undefined;
 let bladePin:T.Vector3|undefined,bladeTurn=0;
 const noTurn=new T.Quaternion(),pressTurn=new T.Quaternion(),pinTurn=new T.Quaternion(),xAxis=new T.Vector3(1,0,0);
 if(blade){blade.geometry.computeBoundingBox();const box=blade.geometry.boundingBox!.clone().applyMatrix4(blade.matrix);
  bladePin=new T.Vector3((box.min.x+box.max.x)/2,box.max.y-.002,(box.min.z+box.max.z)/2);}
 // Tan synthetic-leather gloves read against dark steel and polymer; the
 // dark teal sleeve separates the arm from the hands (value contrast, not hue only).
 const sleeve=material(surfaces.material('fabric',{tint:SLEEVE_TINT})),glove=material(surfaces.material('rubber',{tint:GLOVE_TINT,roughness:.82}));
 // Fingers rest on surfaces found by casting rays (see `surface`). Some extruded
 // profiles face inward, so both faces count while the hands are built.
 const handSpheres:{center:T.Vector3;radius:number;palm?:number}[]=[],castMaterials=new Set<T.Material>();
 parent.updateMatrixWorld(true);parent.traverse(o=>{if((o as T.Mesh).isMesh)for(const m of ([] as T.Material[]).concat((o as T.Mesh).material))castMaterials.add(m);});
 const castSides=[...castMaterials].map(m=>[m,m.side] as const);for(const m of castMaterials)m.side=T.DoubleSide;
 /** 13.11 (M56): two-handed pistol hold; the support hand cups the firing fingers and rests on them. */
 const cupHold=sidearm||kind==='sheriff';
 (grips??GRIPS[kind]??GRIPS.rifleA!).forEach((spec,hand)=>{
  const support=hand===1;
  const axis=v(spec.axis).normalize(),center=v(spec.center).addScaledVector(axis,spec.drop??0);
  const side=v(spec.side).addScaledVector(axis,-v(spec.side).dot(axis)).normalize();
  const toward=v(spec.toward);toward.addScaledVector(side,-toward.dot(side)).addScaledVector(axis,-toward.dot(axis)).normalize();
  const around=(along:number,degrees:number,distance:number)=>{const a=T.MathUtils.degToRad(degrees);
    return center.clone().addScaledVector(axis,along).addScaledVector(side,Math.cos(a)*distance).addScaledVector(toward,Math.sin(a)*distance);};
  // 13.06: fingers close on the real surface of what they hold. A circle of
  // `radius` cut through the corners of flat grips and fore-ends (fingertips
  // sank up to 15 mm into the part) and floated off their flat sides, so each
  // finger ring is placed by casting from outside toward the held axis and
  // resting on the first surface met: the grip, a trigger guard, or the firing
  // hand cupped by a two-handed pistol hold.
  const grip=parent.localToWorld(center.clone()),reachFrom=spec.radius*2.6,reachRay=new T.Raycaster(),bound=new T.Sphere();
  // Only parts near this hand can stop a finger (bounding-sphere filter keeps the cast cheap).
  const blockers:T.Mesh[]=[];parent.traverseVisible(o=>{const m=o as T.Mesh;if(!m.isMesh||o instanceof T.SkinnedMesh)return;if(!m.geometry.boundingSphere)m.geometry.computeBoundingSphere();
   bound.copy(m.geometry.boundingSphere!).applyMatrix4(m.matrixWorld);if(bound.center.distanceTo(grip)<bound.radius+reachFrom+.03)blockers.push(m);});
  // Each sample keeps the surface's distance from the axis and how slanted the
  // surface is to the ray (1 / cos of the angle to its normal).
  const sample=new Map<string,[number,number,boolean]>(),offset=new T.Vector3(),normal=new T.Vector3();
  const surfaceHit=(along:number,degrees:number):[number,number,boolean]=>{
   const key=`${along.toFixed(4)} ${degrees.toFixed(2)}`,known=sample.get(key);if(known!==undefined)return known;
   const a=T.MathUtils.degToRad(degrees),dir=side.clone().multiplyScalar(Math.cos(a)).addScaledVector(toward,Math.sin(a));
   const local=center.clone().addScaledVector(axis,along).addScaledVector(dir,reachFrom);
   reachRay.set(parent.localToWorld(local.clone()),dir.clone().transformDirection(parent.matrixWorld).negate());reachRay.far=reachFrom;
   const hits=reachRay.intersectObjects(blockers,false);let first=0;
   for(let i=0;i<hits.length-1;i++)if(hits[i+1].distance-hits[i].distance>=FLOATING_PART_GAP&&reachFrom-hits[i].distance>spec.radius*FLOATING_PART_RADII
    &&!insidePart(local.clone().addScaledVector(dir,-(hits[i].distance+hits[i+1].distance)/2)))first=i+1;
   const hit=hits[first];
   let nearest=hit?.distance??Infinity,cos=1;
   if(hit?.face)cos=Math.abs(normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld).dot(reachRay.ray.direction));
   // The firing hand's fingers (spheres along each finger) for the cupping hand.
   // 13.11 (M56): a palm's spheres never stop its own fingers. The firing fingers met them at the knuckles: each
   // curl started 21 mm off the grip and bent 93-110 degrees back down onto it, folding the finger bases inside out.
   // A two-handed pistol keeps that path: the cupping hand covers it and rests on it (see cupHold).
   for(const s of handSpheres){if(s.palm===hand)continue;offset.subVectors(local,s.center);const b=offset.dot(dir),c=offset.lengthSq()-s.radius*s.radius,disc=b*b-c;
    if(disc>=0){const d=b-Math.sqrt(disc);if(d>=0&&d<nearest){nearest=d;cos=Math.abs(offset.addScaledVector(dir,-d).normalize().dot(dir));}}}
   const result:[number,number,boolean]=nearest<reachFrom?[Math.max(reachFrom-nearest,spec.radius*.45),1/Math.max(cos,MIN_SURFACE_COS),true]:[spec.radius,1,false];
   sample.set(key,result);return result;
  };
  // The finger is round, so it must clear the surface over its own width, not only
  // straight below its centre: take the highest surface within a finger's width.
  // 13.06: the clearance is kept along the surface's normal. Measured along the
  // ray it shrank by the cosine on faces the ray meets at a slant (the sides of a
  // fore-end), and those faces cut diamond-shaped holes through the fingers.
  const onSurface=(along:number,degrees:number,clearance:number)=>{
   const spread=T.MathUtils.radToDeg(Math.asin(Math.min(.9,clearance/(spec.radius+clearance)))),width=clearance*.8;
   const clear=([lift]:readonly [number,...unknown[]])=>lift+clearance,[centre,slant]=surfaceHit(along,degrees);
   // Half-width steps catch thin parts (a trigger guard, handguard ribs) between samples.
   let out=centre+clearance*slant;
   for(const k of [-1,-.5,.5,1])out=Math.max(out,clear(surfaceHit(along+width*k,degrees)));
   for(const k of [-1,-.5,.5,1])out=Math.max(out,clear(surfaceHit(along,degrees+spread*k)));
   return around(along,degrees,out);
  };
  // Each finger curls a fixed length along that surface (a hand does not grow
  // with the part): the old fixed sweep angle stretched support fingers over
  // the top of wide fore-ends. Returns the two joints and the tip.
  // 13.06 (M27): `until` stops the walk at that angle. Round a narrow fore-end a full-length finger
  // went over the top and down the thumb's side; the finger then ends at `until`, its joints closer together.
  // 13.06 (M28): `wall` (metres) also stops it where the surface steps out by more than that in one step: a part
  // that stands just off the held one (rifleA's front sight frame, 7 mm over the fore-end) is a wall the
  // fingertip meets, not a surface to climb (the ring finger stood up onto the frame).
  type CurlOptions={marks?:number[];turn?:number;alongEnd?:number;clearance?:number;until?:number;wall?:number;meets?:(p:T.Vector3)=>boolean};
  const radial=(p:T.Vector3)=>offset.subVectors(p,center).projectOnPlane(axis).length();
  const curl=(along:number,from:number,length:number,{marks=[.38,.72,1],turn=1,alongEnd=along,clearance=FINGER_CLEARANCE,until,wall=Infinity,meets}:CurlOptions={})=>{
   const stop=until??from+300*turn;
   const walk=(length:number)=>{
    const out:T.Vector3[]=[],at=(degrees:number,walked:number)=>onSurface(along+(alongEnd-along)*Math.min(1,walked/length),degrees,clearance);
    let previous=at(from,0),walked=0;
    for(let degrees=from+CURL_STEP*turn;out.length<marks.length&&(stop-degrees)*turn>0;degrees+=CURL_STEP*turn){
     const next=at(degrees,walked),step=next.distanceTo(previous);if(radial(next)-radial(previous)>wall||meets?.(next))break;
     while(out.length<marks.length&&walked+step>=marks[out.length]*length)out.push(previous.clone().lerp(next,(marks[out.length]*length-walked)/step));
     walked+=step;previous=next;
    }
    return {out,walked,previous};
   };
   const first=walk(length);if(first.out.length===marks.length)return first.out;
   const short=walk(first.walked*(1-1e-6)),out=short.out;
   while(out.length<marks.length)out.push(short.previous.clone());
   return out;
  };
  // 13.06: the support thumb's path along the fore-end (see ThumbLie). The authored turn swept it
  // round the part, so it stood straight up the side of the fore-end like a raised finger.
  // Where the part ends (a tip's length ahead the ray meets nothing, or a muzzle device or a
  // step much nearer or farther than here) it stops moving forward and only finishes its turn.
  // With less than half its forward run there it returns nothing and the authored turn is used.
  const lieAlong=(along:number,from:number,lie:ThumbLie,length:number,marks:number[],clearance:number)=>{
   const onPart=(at:number,deg:number)=>{const [lift,,hit]=surfaceHit(at-THUMB_TIP_REACH,deg),here=surfaceHit(along,deg)[0];
    return hit&&lift>here*.7&&lift<here*1.4;};
   const walk=(length:number)=>{const out:T.Vector3[]=[];let previous=onSurface(along,from,clearance),walked=0,a=along;
    for(let u=0,k=0;out.length<marks.length&&k<400;k++){
     const nextU=u+.02,tryA=along-lie.forward*nextU,deg=from+(lie.to-from)*Math.min(1,nextU);
     if(onPart(tryA,deg)&&tryA-THUMB_TIP_REACH>=(lie.front??-Infinity))a=tryA;
     const next=onSurface(a,deg,clearance);
     u=nextU;const step=next.distanceTo(previous);if(step<1e-6&&u>1)break;
     while(out.length<marks.length&&walked+step>=marks[out.length]*length)out.push(previous.clone().lerp(next,(marks[out.length]*length-walked)/step));
     walked+=step;previous=next;
    }
    return {out,walked,a,previous};};
   // 13.13 (M59): a path that ends before the thumb's length (a short fore-end: the run stops at its front and the
   // turn is done) spaces the joints over the length it has, as a finger does (fingerPath's walk). The last joint
   // repeated the end point, so the tip was a stub the ring spline curled round (Spectre: 43 degrees, 75 mm2 folded).
   let first=walk(length);if(first.out.length<marks.length)first=walk(first.walked*(1-1e-6));
   const {out,a,previous}=first;
   while(out.length<marks.length)out.push(previous.clone());
   return along-a<lie.forward*.5?undefined:out;
  };
  // A thumb is blocked when a point on its tube (centre, or a radius toward any
  // side) lies inside a part: odd hit counts for two of three rays.
  const parity=new T.Raycaster(),probe=new T.Vector3(),hits=new Map<T.Object3D,number>();
  const insidePart=(local:T.Vector3)=>{const odd=new Map<T.Object3D,number>();parent.localToWorld(probe.copy(local));
   for(const d of PARITY_DIRECTIONS){parity.set(probe,d);hits.clear();for(const h of parity.intersectObjects(blockers,false))hits.set(h.object,(hits.get(h.object)??0)+1);
    for(const [o,n] of hits)if(n%2===1)odd.set(o,(odd.get(o)??0)+1);}
   for(const n of odd.values())if(n>=2)return true;return false;};
  const thumbBlocked=(points:T.Vector3[],radii:[number,number][])=>{
   for(let i=0;i<points.length;i++)for(const s of i<points.length-1?[0,.5]:[0]){const c=points[i].clone().lerp(points[Math.min(i+1,points.length-1)],s),r=radii[i][0];
    for(const o of [[0,0,0],[r,0,0],[-r,0,0],[0,r,0],[0,-r,0],[0,0,r],[0,0,-r]])if(insidePart(c.clone().add(new T.Vector3(...o))))return true;}
   return false;};
  // The trigger pad: rings round the last segment and the dome past it, at 8 turns each.
  const padBlocked=(from:T.Vector3,to:T.Vector3,r:number)=>{const dir=to.clone().sub(from).normalize(),u=new T.Vector3().crossVectors(dir,Math.abs(dir.y)<.9?new T.Vector3(0,1,0):new T.Vector3(1,0,0)).normalize(),w=new T.Vector3().crossVectors(dir,u);
   for(const [c,rr] of [[from.clone().lerp(to,.5),r],[to,r],[to.clone().addScaledVector(dir,r*.6),r*.8]] as [T.Vector3,number][]){if(insidePart(c))return true;
    for(let k=0;k<8;k++){const a=k/8*Math.PI*2;if(insidePart(c.clone().addScaledVector(u,Math.cos(a)*rr*.95).addScaledVector(w,Math.sin(a)*rr*.95)))return true;}}
   return false;};
  // M57: the rounded pad joint, from where it leaves the middle segment up to the pad end (not included: the pad end
  // rests on the blade), with points between the rings, at six offsets of 90% of the tube radius.
  const arcBlocked=(points:T.Vector3[],radii:[number,number][])=>{
   for(let i=2;i<points.length-1;i++)for(const s of [0,.5]){const c=points[i].clone().lerp(points[i+1],s),r=radii[i][0]*.9;
    for(const o of [[r,0,0],[-r,0,0],[0,r,0],[0,-r,0],[0,0,r],[0,0,-r]])if(insidePart(c.clone().add(new T.Vector3(...o))))return true;}
   return false;};
  // The top of the index finger's first two segments (up the grip from the tube
  // centre): knuckle-middle and the first half of middle-pad. The pad's own contact
  // with the blade is padBlocked's job.
  const indexBlocked=(knuckle:T.Vector3,middle:T.Vector3,pad:T.Vector3,r:number)=>{
   for(const [from,to,ts] of [[knuckle,middle,[.25,.5,.75,1]],[middle,pad,[.25,.5]]] as [T.Vector3,T.Vector3,number[]][])
    for(const t of ts)if(insidePart(from.clone().lerp(to,t).addScaledVector(axis,-r*.95)))return true;
   return false;};
  // 13.06: a cupping palm rests on the firing hand's fingertips instead of
  // sitting at a fixed distance from the grip (they poked 10 mm into it).
  let palmLift=spec.radius+.014;
  for(const s of handSpheres){const o=s.center.clone().sub(center),out=o.dot(side);
   if(out>0&&Math.abs(o.dot(axis))<PALM_HALF_LENGTH+s.radius&&Math.abs(o.dot(toward))<PALM_HALF_WIDTH+s.radius)palmLift=Math.max(palmLift,out+s.radius+PALM_HALF_THICKNESS);}
  const cupping=palmLift>spec.radius+.014;
  // 13.06: the firing palm rests on the grip's real surface over its footprint.
  // Set at a fixed distance from the grip axis, the palm slab (turned between the
  // side and the back strap) let the side panels of flat grips come 7-11 mm through
  // the back of the hand. Rays from outside the palm, along -side, find the highest
  // front face under it. (The support palm keeps its own placement.)
  // A hand that closes on a bolt knob keeps the old palm: the fist is aligned on the grip centre.
  const seatRay=new T.Raycaster(),seatFrom=spec.radius+3*PALM_HALF_THICKNESS,seatDir=side.clone().transformDirection(parent.matrixWorld).negate();
  let seat=-Infinity;
  if(!cupping)for(const a of PALM_SEAT_ALONG)for(const t of PALM_SEAT_ACROSS){
   seatRay.set(parent.localToWorld(center.clone().addScaledVector(axis,a).addScaledVector(toward,t).addScaledVector(side,seatFrom)),seatDir);seatRay.far=seatFrom;
   const hit=seatRay.intersectObjects(blockers,false).find(h=>!h.face||normal.copy(h.face.normal).transformDirection(h.object.matrixWorld).dot(seatDir)<0);
   if(hit)seat=Math.max(seat,seatFrom-hit.distance);}
  const seated=seat+PALM_HALF_THICKNESS+PALM_CLEARANCE>palmLift;
  if(seated)palmLift=seat+PALM_HALF_THICKNESS+PALM_CLEARANCE;
  const elbow=v(spec.elbow).addScaledVector(axis,spec.drop??0),wristAt=v(spec.wrist).addScaledVector(axis,spec.drop??0),palmAt=center.clone().addScaledVector(side,palmLift);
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
  const loft=(authored:T.Vector3[],authoredRadii:[number,number][],authoredBones:number[],materialIndex:number,flat?:T.Vector3,n=ARM_RADIAL_SEGMENTS,dome=false,
   tipDirection?:T.Vector3)=>{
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
   // 13.06: fingertips end in a rounded pad. A flat cap at full radius read as a
   // cut tube, and its shared rim normals lit as a white crescent on every tip.
   if(dome){const last=points.length-1,tip=tipDirection?.clone()??points[last].clone().sub(points[last-1]).normalize(),[a,b]=radii[last],reach=Math.max(a,b)*.9;
    for(const phi of FINGERTIP_DOME){const c=Math.cos(phi);points.push(points[last].clone().addScaledVector(tip,Math.sin(phi)*reach));radii.push([a*c,b*c]);bonePairs.push(bonePairs[last]);}}
   const start=positions.length/3,indexStart=indices.length;
   const frames=ringFrames(points,flat);
   // 13.13 (M60): the palm's curve slows into the knuckle line, so its last sideways turn fell between two rings 6 mm
   // apart; the 84 mm wide ring's inner edge stepped behind the ring before it (10-40 mm2 folded inside out on 14 support
   // palms and the Odin's firing palm). Palm rings face a weighted mean of their neighbours' tangents (PALM_RING_SMOOTH),
   // which spreads the turn over five rings.
   if(flat){const raw=frames.map(f=>f.tangent.clone()),half=(PALM_RING_SMOOTH.length-1)/2,last=points.length-1;
    for(let r=0;r<points.length;r++){const tangent=new T.Vector3();
     PALM_RING_SMOOTH.forEach((weight,i)=>tangent.addScaledVector(raw[Math.min(last,Math.max(0,r+i-half))],weight));
     tangent.normalize();frames[r]={tangent,u:flat.clone().addScaledVector(tangent,-flat.dot(tangent)).normalize()};}}
   for(let r=0;r<points.length;r++){
    const {tangent,u}=frames[r],w=new T.Vector3().crossVectors(tangent,u).normalize();
    for(let j=0;j<n;j++){const a=j/n*Math.PI*2,d=w.clone().multiplyScalar(Math.cos(a)*radii[r][0]).addScaledVector(u,Math.sin(a)*radii[r][1]);
      positions.push(...points[r].clone().add(d).toArray());
      normals.push(...d.normalize().toArray());
      const [b0,b1,t]=bonePairs[r];
      if(b0===b1)skinIndices.push(b0,0,0,0),skinWeights.push(1,0,0,0);else skinIndices.push(b0,b1,0,0),skinWeights.push(1-t,t,0,0);}
   }
   // 13.06: wound outward. The rings turn clockwise about the tangent, so the old
   // order faced every tube inward: the renderer culled the near wall and drew the far
   // one from inside, and gun parts inside a hand's near wall showed through it.
   for(let r=0;r<points.length-1;r++)for(let j=0;j<n;j++){const a=start+r*n+j,b=start+r*n+(j+1)%n,c=a+n,d=b+n;indices.push(a,c,b,b,c,d);}
   for(let j=1;j<n-1;j++){indices.push(start,start+j,start+j+1);const last=start+(points.length-1)*n;indices.push(last,last+j+1,last+j);}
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
  const knuckles=[0,1,2,3].map(f=>onSurface((f-1.5)*.0198,spec.wrap[0],.013));
  const knuckleMid=knuckles[1].clone().add(knuckles[2]).multiplyScalar(.5);
  // A cupping palm ends above the knuckle line so its own half thickness clears
  // the firing fingers under it (the knuckles keep their finger's clearance).
  const palmEnd=cupping||seated?knuckleMid.clone().addScaledVector(knuckleMid.clone().sub(center).projectOnPlane(axis).normalize(),PALM_END_LIFT):knuckleMid;
  // 12.63: the palm starts inside the glove cuff (and narrower than it). It used
  // to start exactly where the cuff ended, with a differently oriented ellipse,
  // so its end cap showed as a dark lid on the back of the wrist.
  // A cupping palm turns with the knuckles around the firing fingers: kept flat
  // across `side`, its wide edge cut into the fingertips under the knuckle line.
  const palmFlat=cupping?palmAt.clone().add(palmEnd).multiplyScalar(.5).sub(center).projectOnPlane(axis).normalize():side;
  // 13.11 (M55): the palm runs up the grip to palmAt and turns 70-84 degrees there toward the knuckle line. Lofted
  // through palmAt, its 84 mm wide rings folded back through each other at the turn (inside-out faces, a ragged
  // band and shards on the palm's outline). It now follows a quadratic curve with palmAt as its control point,
  // never lower over the grip (along palmFlat) than the old path, and lifted at most PALM_TURN_LIFT mid-way, where
  // the turned rings' wide edges dip toward the grip's sides.
  const height=(p:T.Vector3)=>p.dot(palmFlat),path=(t:number)=>t<.5?wristAt.clone().lerp(palmAt,2*t):palmAt.clone().lerp(palmEnd,2*t-1);
  const bend=(t:number)=>{const b=wristAt.clone().multiplyScalar((1-t)*(1-t)).addScaledVector(palmAt,2*t*(1-t)).addScaledVector(palmEnd,t*t);
   return b.addScaledVector(palmFlat,Math.max(0,height(path(t))-height(b))+PALM_TURN_LIFT[support?1:0]*4*t*(1-t));};
  loft([at(.9),wristAt,bend(.3),bend(.55),bend(.8),palmEnd],[[.016,.015],[.022,.018],[.033,.02],[.04,.021],[.042,.02],[.041,.017]],[1,1,1,2,2,2],1,palmFlat);
  // The firing palm is a stop for the cupping fingers too (they ran into it).
  if(!support)for(const [a,b] of [[wristAt.clone().lerp(palmAt,.55),palmAt],[palmAt,knuckleMid]]){const width=new T.Vector3().crossVectors(b.clone().sub(a).normalize(),side).normalize();
   for(let s=0;s<=1;s+=.25)for(const k of [-.026,0,.026])handSpheres.push({center:a.clone().lerp(b,s).addScaledVector(width,k),radius:.019,...(cupHold?{}:{palm:hand})});}
  // Knuckle ridge: a low padded bar across the back of the hand.
  loft([knuckles[0].clone().addScaledVector(axis,-.006),knuckles[3].clone().addScaledVector(axis,.006)],[[.0105,.0105],[.0105,.0105]],[2,2],1);
  const fingers:T.Bone[]=[];
  const lengths=[1,1.08,1.02,.86];
  // 13.11 (M56): the thumb's path is found before the fingers', so a firing finger can stop short of it (see
  // FINGER_THUMB_CLEAR); its bones and tube are still made after the fingers'.
  const thumbPath=(()=>{let points:T.Vector3[];
   const [t0,t1]=spec.thumb.turn,authored=T.MathUtils.degToRad(Math.abs(t1-t0))*(spec.radius+.012);
   const radii:[number,number][]=[[.0128,.0118],[.0113,.0106],[.0101,.0095],[.0085,.008]];
   // Rooted where an uncupped palm sits, so a lifted palm does not stretch the thumb.
   const lie=spec.thumb.lie;
   const build=(along:number)=>[center.clone().addScaledVector(side,spec.radius+.018).addScaledVector(axis,along*.55),onSurface(along,t0,.012),
    ...(lie&&lieAlong(along,t0,lie,THUMB_CURL_LENGTH,[.5,1],.0105)
     ||curl(along,t0,Math.min(authored,THUMB_CURL_LENGTH),{marks:[.5,1],turn:Math.sign(t1-t0),alongEnd:along*.86,clearance:.0105}))];
   // 13.06: behind a rifle grip the surface lift pushes the thumb back and up,
   // and on a solid stock that put it up to 18 mm inside the stock's wrist.
   // The thumb slides down the grip until its path is clear.
   points=build(spec.thumb.along);
   for(const k of THUMB_LOWER_STEPS){if(!thumbBlocked(points,radii))break;points=build(spec.thumb.along*k);}
   return {points,radii};})();
  const thumbSegment=new T.Line3(),onThumb=new T.Vector3();
  const nearThumb=(p:T.Vector3)=>{const t=thumbPath.points;for(let i=2;i<t.length-1;i++){thumbSegment.set(t[i],t[i+1]);
   if(thumbSegment.closestPointToPoint(p,true,onThumb).distanceTo(p)<FINGER_THUMB_CLEAR)return true;}return false;};
  for(let f=0;f<5;f++){
   const thumb=f===4;let points:T.Vector3[];let radii:[number,number][];let indexMiddle:T.Vector3|undefined,indexJoint:T.Vector3|undefined,padTip:T.Vector3|undefined;
   if(thumb){({points,radii}=thumbPath);
   }else if(f===0&&spec.trigger){
    // Index finger on the trigger: straight first joint, curled pad on the blade.
    const tip=v(spec.trigger),knuckle=knuckles[0];
    const middle=knuckle.clone().lerp(tip,.55).addScaledVector(side,.012);
    const pad=[tip.clone().addScaledVector(side,.006),tip.clone().add(new T.Vector3(-.004,-.006,.004))];
    radii=[[.0106,.0102],[.01,.0095],[.0091,.0086],[.0079,.0075]];
    // 13.06: under a deep receiver the straight first joint rode 2-4 mm up into the
    // receiver's underside; the middle joint drops down the grip until the finger is clear.
    if(indexBlocked(knuckle,middle,pad[0],radii[1][0]))for(const k of INDEX_DROP_STEPS){const lower=middle.clone().addScaledVector(axis,k);
     if(!indexBlocked(knuckle,lower,pad[0],radii[1][0])){middle.copy(lower);break;}}
    points=[knuckle,middle,...pad];
    // 13.06: the pad lies across the trigger's front face. Centred on the trigger
    // point, the blade ran 4-5 mm into the fingertip; the pad moves toward the muzzle
    // (the middle ring half as far) to the first clear spot. With none, it stays.
    if(padBlocked(pad[0],pad[1],radii[3][0]))for(const k of TRIGGER_PAD_STEPS){const moved=[pad[0].clone().addScaledVector(toward,k/2),pad[1].clone().addScaledVector(toward,k)];
     if(!padBlocked(moved[0],moved[1],radii[3][0])){points=[knuckle,middle,...moved];break;}}
    // 13.12 (M57): the pad joint turns the finger 70-84 degrees within one short segment. Drawn through that corner,
    // the tube's rings 3.4 mm apart turned up to 40 degrees each and the 9 mm tube folded inside out on the inner
    // side (37-95 mm2). The corner is rounded: an arc of at least INDEX_PAD_FILLET radius from the middle segment
    // into the pad, ending on the same pad point. The arc is skin over the joint: the pad joint the trigger press
    // turns stays at the corner, where the two segments' axes meet.
    // Cutting the corner moves the finger up to 3 mm inward: a tighter arc is taken where the arc meets the gun.
    // The pad's dome keeps the pad segment's direction (an arc ending on the pad end arrives along its chord).
    indexMiddle=middle;indexJoint=points[2];const corner={points,radii};
    for(const k of INDEX_FILLET_STEPS){({points,radii,tip:padTip}=filletPadJoint(corner.points,corner.radii,INDEX_PAD_FILLET*k));
     if(!arcBlocked(points,radii))break;}
   }else{
    // 13.06: rings placed on the surface between the joints too; the tube drawn
    // straight between joints cut handguard ribs, vents and grip corners.
    points=[knuckles[f],...curl((f-1.5)*.0198,spec.wrap[0],FINGER_CURL_LENGTH*lengths[f],
     {marks:[.19,.38,.55,.72,.86,1],until:spec.wrap[1],wall:cupping?Infinity:FINGER_WALL_STEP,meets:support||cupHold?undefined:nearThumb})];
    radii=[[.0108,.0104],[.0106,.0102],[.0104,.0099],[.0101,.0096],[.0097,.0092],[.0091,.0086],[.0084,.0079]];
   }
   const curled=points.length===7&&!thumb;
   // A cupping thumb rides over the firing thumb, which lengthens its first
   // segment: an extra ring keeps the tube's rings evenly spaced there.
   let jointAt=curled?4:indexMiddle?3:2;
   if(points[1].distanceTo(points[0])>THUMB_BASE_SPLIT){points.splice(1,0,points[0].clone().lerp(points[1],.5));radii.splice(1,0,[(radii[0][0]+radii[1][0])/2,(radii[0][1]+radii[1][1])/2]);jointAt++;}
   const finger=addBone(points[0],palm),joint=addBone(indexJoint??points[jointAt],finger);fingers.push(finger);
   if(!support&&f===0&&spec.trigger&&bladePin){
    // The pad's way back: the blade's turn about its pin, carried to the pad's ring.
    const contact=v(spec.trigger),reach=Math.hypot(contact.y-bladePin.y,contact.z-bladePin.z);bladeTurn=-TRIGGER_TRAVEL/reach;
    const K=points[0],M=indexMiddle??points[jointAt-1],P=indexJoint??points[jointAt];
    const P2=P.clone().sub(bladePin).applyAxisAngle(xAxis,bladeTurn).add(bladePin);
    // The middle joint gives way outward and down the grip, away from the receiver over the finger.
    const a=M.distanceTo(K),b=P.distanceTo(M),u=P2.clone().sub(K).normalize();
    const out=side.clone().addScaledVector(axis,INDEX_BEND_DOWN);out.addScaledVector(u,-out.dot(u)).normalize();
    const at=(k:number)=>K.clone().add(M.clone().addScaledVector(out,k).sub(K).setLength(a));
    let lo=0,hi=.02;for(let n=0;n<30;n++){const k=(lo+hi)/2;if(at(k).distanceTo(P2)<b)lo=k;else hi=k;}
    const M2=at((lo+hi)/2);
    const turn=new T.Quaternion().setFromUnitVectors(M.clone().sub(K).normalize(),M2.clone().sub(K).normalize()),back=turn.clone().invert();
    const pad=back.clone().multiply(new T.Quaternion().setFromUnitVectors(P.clone().sub(M).normalize(),P2.clone().sub(M2).normalize()));
    press={base:finger,joint,turn,rest:joint.position.clone(),pressed:P2.clone().sub(K).applyQuaternion(back),pad};}
   if(!support){for(let i=0;i<points.length-1;i++)for(let s=0;s<1;s+=.25)handSpheres.push({center:points[i].clone().lerp(points[i+1],s),radius:(radii[i][0]+radii[i][1])/2});
    // The fingertip pad reaches past the last ring (see FINGERTIP_DOME).
    const n=points.length-1,r=(radii[n][0]+radii[n][1])/2,tip=padTip?.clone()??points[n].clone().sub(points[n-1]).normalize();
    for(const k of [.5,1])handSpheres.push({center:points[n].clone().addScaledVector(tip,r*.9*k*.6),radius:r*(1-.25*k)});}
   const bi=bones.indexOf(finger),ji=bones.indexOf(joint);loft(points,radii,points.map((_,i)=>i<jointAt?bi:ji),1,undefined,FINGER_RADIAL_SEGMENTS,true,padTip);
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
  rigs.push({root,wrist,finger:fingers,rest:root.position.clone(),wristRest:wrist.position.clone(),grip:center.clone().addScaledVector(side,palmLift-spec.radius-.014),curl:side.clone().cross(toward).normalize()});
 });
 for(const [m,s] of castSides)m.side=s;
 const smooth=(a:number,b:number,p:number)=>{const t=T.MathUtils.clamp((p-a)/(b-a),0,1);return t*t*(3-2*t);};
 const forearmDirection=new T.Vector3(),forearmTarget=new T.Vector3(),forearmPivot=new T.Vector3(),forearmTurn=new T.Quaternion();
 return {dispose(){for(const skeleton of skeletons)skeleton.dispose();},animateBolt(phase:number){boltPhase=T.MathUtils.clamp(phase,0,1);},animate(time:number,speed:number,reload:number,kick:number,
   ads:number){for(let i=0;i<rigs.length;i++){const r=rigs[i];
   r.root.position.copy(r.rest);r.root.quaternion.identity();
   r.wrist.position.copy(r.wristRest);
   r.wrist.rotation.set(0,0,0);
   if(i===1&&sidearm&&!sheriff)r.root.position.y-=reload*SIDEARM_RELOAD_DROP;
   else if(i===1){r.root.position.y+=reload*(sheriff?.055:-.065);
   r.root.position.z+=reload*(sheriff?-.045:.12);
   r.root.position.x-=reload*(sheriff?.04:0);
   r.wrist.rotation.x=reload*(sheriff?-.15:.32);}else{
   // 13.10 (M48): no wrist flex on a shot. The hands hold the gun, and the whole viewmodel already kicks; a 2° flex
   // slid the index pad 5-6 mm down and 3-4 mm forward on the trigger and pushed fingers up to 2.8 mm into the gun.
   // The dominant hand leaves the pistol grip, follows the mechanical handle
   // rearward, then returns before the next round is available. Shoulder/elbow
   // roots stay fixed; the modest wrist excursion remains within arm reach.
   const grip=smooth(.015,.17,boltPhase)*(1-smooth(.85,1,boltPhase))*(1-reload),pull=smooth(.17,.42,boltPhase)*(1-smooth(.58,.85,boltPhase));
   r.wrist.position.x+=.046*grip;r.wrist.position.y+=.055*grip;r.wrist.position.z+=(-.01+.075*pull)*grip;r.wrist.rotation.x=-.17*grip;r.wrist.rotation.z=-.24*grip;
  }
  let open=0,fist=0;
  if(i===1&&!sheriff&&reload>0)open=Math.min(1,reload*RELOAD_FINGER_OPEN);
  if(action?.hand===i&&actionAmount>0){const stroke=new T.Vector3(...action.travel).multiplyScalar(actionAmount);
   if(!action.at)r.root.position.add(stroke);
   else{const reach=smooth(0,KNOB_REACH,actionAmount);
    // The fist closes around the knob (grip centre onto it), held `clear` off the
    // receiver, and swings out on the way so the thumb clears the stock.
    // 13.06: the fingers open ahead of the hand so they leave the grip before it rises (KNOB_FINGER_EASE).
    r.wrist.position.addScaledVector(new T.Vector3(...action.at).add(stroke).add(new T.Vector3(...(action.clear??[0,0,0]))).sub(r.grip),reach);
    r.wrist.position.x+=KNOB_SWING*Math.sin(Math.PI*reach);open=Math.pow(Math.sin(Math.PI*reach),KNOB_FINGER_EASE);fist=reach;}
  }
  // 13.07: a moved wrist carries the forearm with it (FOREARM_PIVOT); the wrist keeps its world turn.
  if(r.wrist.position.distanceToSquared(r.wristRest)>1e-10){
   const length=r.wristRest.length(),rest=forearmDirection.copy(r.wristRest).divideScalar(length);
   const target=forearmTarget.copy(r.root.position).add(r.wrist.position),pivot=forearmPivot.copy(r.root.position).addScaledVector(rest,-FOREARM_PIVOT);
   const aim=target.clone().sub(pivot).normalize();
   r.root.quaternion.setFromUnitVectors(rest,aim);r.root.position.copy(target).addScaledVector(aim,-length);
   r.wrist.position.copy(r.wristRest);r.wrist.quaternion.premultiply(forearmTurn.copy(r.root.quaternion).invert());}
  for(let j=0;j<r.finger.length;j++){r.finger[j].rotation.set(0,0,Math.sin(time*1.9+j*.3)*.006*(1-ads)*Math.min(1,speed+.2));
   // Fingers (and the thumb, the other way) open off the grip while the hand travels.
   // On the knob the trigger finger closes into the fist with the others.
   if(open>0||fist>0)r.finger[j].quaternion.setFromAxisAngle(r.curl,(j===4?-1:1)*FINGER_OPEN*open+(j===0?INDEX_CLOSE*fist:0));}
  // A finger that leaves the trigger (bolt, pump, reload) lets go of it.
  if(i===0&&press){const k=triggerAmount*(1-Math.max(open,fist));press.base.quaternion.multiply(pressTurn.slerpQuaternions(noTurn,press.turn,k));
   press.joint.position.lerpVectors(press.rest,press.pressed,k);press.joint.quaternion.slerpQuaternions(noTurn,press.pad,k);}}
  if(blade&&bladePin){const angle=bladeTurn*triggerAmount;blade.rotation.set(angle,0,0);
   blade.position.copy(bladePin).sub(bladePin.clone().applyQuaternion(pinTurn.setFromAxisAngle(xAxis,angle)));}},
  /** 13.10 (M47): 1 holds the trigger at the back of its travel, 0 lets it rest. */
  animateTrigger(amount:number){triggerAmount=T.MathUtils.clamp(amount,0,1);},
  animateAction(amount:number){actionAmount=T.MathUtils.clamp(amount,0,1);}};
}
