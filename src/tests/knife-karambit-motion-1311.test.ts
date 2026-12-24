import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createKnifeView,KNIFE_CONTACT_PHASE,KNIFE_GRIPS,KNIFE_SWING_SECONDS,KNIFE_WINDUP_PHASE,type KnifeAttackPose} from '../engine/rendering/KnifeView';
import {KARAMBIT,karambitEdge,karambitSpine} from '../engine/rendering/KarambitGeometry';
import {poseViewmodel} from '../engine/rendering/viewmodel';
import type {KnifeSkinId} from '../engine/types';

// 13.11: the karambit was a straight tube handle with a 130 mm blade; attacks jumped to their wind-up on
// the press frame and the blade stopped dead on the crosshair at contact (keys joined by smoothstep).
// See docs/KNIFE_MOTION_13.11.md for the sources behind the shapes and timings tested here.
// The swords moved by both arms have their own rules: knife-two-handed.test.ts.
const SKINS=(Object.keys(KNIFE_GRIPS) as KnifeSkinId[]).filter(s=>!['great','iai'].includes(KNIFE_GRIPS[s]));
const knife=createKnifeView(g=>g,m=>m);
const ATTACKS:KnifeAttackPose[]=[...[0,1,2].map(combo=>({kind:'slash' as const,phase:0,combo})),{kind:'stab',phase:0}];
const tipAt=(skin:KnifeSkinId,attack:KnifeAttackPose|null)=>{knife.setSkin(skin);poseViewmodel('knife',0,0,0,0,1,0,0,0,knife.root);knife.animate(1,0,attack);return knife.tip(new T.Vector3());};
/** Tip speed (m/s, viewmodel space) over 1 ms around `seconds` into an attack. */
const speed=(skin:KnifeSkinId,a:KnifeAttackPose,seconds:number)=>{const S=KNIFE_SWING_SECONDS[a.kind];
 const p=tipAt(skin,{...a,phase:Math.max(0,seconds-.0005)/S}),q=tipAt(skin,{...a,phase:Math.min(S,seconds+.0005)/S});return p.distanceTo(q)/.001;};

describe('13.11 karambit model',()=>{
 it('has a hooked blade with the edge on its concave side',()=>{
  const [rz,ry]=karambitSpine(0),[tz,ty]=KARAMBIT.tip,chord=Math.hypot(tz-rz,ty-ry);
  // The blade curves down and forward from the handle into a claw, about 10 cm along its chord.
  expect(ty).toBeLessThan(ry-.05);expect(chord).toBeGreaterThan(.08);expect(chord).toBeLessThan(.11);
  // The edge runs inside the spine all along (the concave side), and the spine bows out past the chord.
  // Signed distance from the root-tip chord, positive on the spine's (convex) side.
  const raw=(p:number[])=>((tz-rz)*(p[1]-ry)-(ty-ry)*(p[0]-rz))/chord,convex=Math.sign(raw(karambitSpine(.5))),side=(p:number[])=>convex*raw(p);
  for(const t of [.2,.4,.6,.8]){const s=karambitSpine(t),e=karambitEdge(t);
   expect(side(s),`spine ${t}`).toBeGreaterThan(.005);expect(side(e),`edge ${t}`).toBeLessThan(side(s)-.008);}
 });
 it('leaves room in the ring for a gloved finger',()=>{
  // Inner diameter 28 mm; the gloved index finger through it is 15.6 mm thick.
  expect(2*(KARAMBIT.ring.radius-KARAMBIT.ring.tube)).toBeGreaterThan(.026);
 });
});

describe('13.11 attack motion',()=>{
 it('starts every attack from the rest pose, without a jump on the press frame',()=>{
  for(const skin of SKINS){const rest=tipAt(skin,null);
   for(const a of ATTACKS){expect(tipAt(skin,{...a,phase:0}).distanceTo(rest),`${skin} ${a.kind}${a.combo??''}`).toBeLessThan(1e-9);
    // The first millisecond moves the tip less than 2 mm (it moved 10-30 cm in one frame before).
    expect(tipAt(skin,{...a,phase:.001/KNIFE_SWING_SECONDS[a.kind]}).distanceTo(rest),`${skin} ${a.kind}${a.combo??''}`).toBeLessThan(.002);}}
 });
 it('moves continuously: no step over 6 cm in any 4 ms (a 250 fps frame)',()=>{
  for(const skin of SKINS)for(const a of ATTACKS){const S=KNIFE_SWING_SECONDS[a.kind];let prev=tipAt(skin,{...a,phase:0});
   for(let ms=4;ms<=S*1000;ms+=4){const p=tipAt(skin,{...a,phase:ms/1000/S});expect(p.distanceTo(prev),`${skin} ${a.kind}${a.combo??''} ${ms} ms`).toBeLessThan(.06);prev=p;}}
 });
 it('carries the slash through the crosshair at speed instead of stopping on it',()=>{
  for(const skin of SKINS)for(const combo of [0,1,2]){const a:KnifeAttackPose={kind:'slash',phase:0,combo},S=KNIFE_SWING_SECONDS.slash;
   let peak=0;for(let ms=1;ms<S*1000;ms++)peak=Math.max(peak,speed(skin,a,ms/1000));
   const contact=speed(skin,a,KNIFE_CONTACT_PHASE.slash*S),recovery=speed(skin,a,.8*S);
   // Before 13.11 the contact speed was 0. Now it is a quarter of the peak or more (the peak comes just
   // before contact, as the wrist snaps over) and far above the recovery.
   expect(contact,`${skin} ${combo}`).toBeGreaterThan(.25*peak);expect(contact,`${skin} ${combo}`).toBeGreaterThan(2*recovery);
   // Peak blade speed of a real slash is about 12 m/s (Li et al. 2024); keep the viewmodel in that range.
   expect(peak,`${skin} ${combo}`).toBeGreaterThan(5);expect(peak,`${skin} ${combo}`).toBeLessThan(20);}
 });
 it('cocks the wrist before contact: the wind-up comes between the press and the hit',()=>{
  for(const kind of ['slash','stab'] as const)expect(KNIFE_WINDUP_PHASE[kind]).toBeLessThan(KNIFE_CONTACT_PHASE[kind]);
 });
 it('rips the karambit back toward the body after it hooks through',()=>{
  const S=KNIFE_SWING_SECONDS;
  for(const combo of [0,1,2]){const contact=tipAt('karambit',{kind:'slash',phase:KNIFE_CONTACT_PHASE.slash,combo}),after=tipAt('karambit',{kind:'slash',phase:.3,combo});
   expect(after.z,`slash ${combo}`).toBeGreaterThan(contact.z+.02);}
  // Right click: the point goes in on the crosshair, then the fist pulls down so the concave edge rips out.
  const contact=tipAt('karambit',{kind:'stab',phase:KNIFE_CONTACT_PHASE.stab}),rip=tipAt('karambit',{kind:'stab',phase:.3});
  expect(rip.y).toBeLessThan(contact.y-.04);expect(.3*S.stab-KNIFE_CONTACT_PHASE.stab*S.stab).toBeLessThan(.08);
 });
 it('is a pure function of the attack phase (frame-rate independent)',()=>{
  const a:KnifeAttackPose={kind:'slash',phase:.17,combo:1},first=tipAt('field',a);
  for(const p of [.9,.02,.5])tipAt('field',{...a,phase:p});
  expect(tipAt('field',a).distanceTo(first)).toBe(0);
 });
});
