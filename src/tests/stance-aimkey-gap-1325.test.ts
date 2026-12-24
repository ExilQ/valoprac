import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {aimKeyProblem,resolveAimKey} from '../config/aimKey';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {GUNPLAY_WEAPONS} from '../config/weapons';
import type {GunId} from '../engine/types';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {emptyInput} from '../engine/types';
import {simulationChecksum} from '../engine/replay/integrity';
import {Simulation} from '../engine/simulation/Simulation';
import {CURRENT_SIMULATION_RULES,type SimulationRulesId} from '../engine/simulation/rules';
import {GunplayRecoil,type KickStance} from '../engine/weapons/GunplayRecoil';
import {SeededRandom} from '../../packages/vwe-physics/src/step/random';

// 13.25 review: the stance changed the size of each kick but not the top of the spray, C could be chosen to aim although
// it also crouches, and the Sheriff's side jets stayed where the longer barrel had put them.
const still:KickStance={run:0,ads:0,scaledTop:true};
/** Climb (deg) of a long spray with nothing settling in between. */
function top(id:GunId,stance:KickStance,crouch=0){
 const profile={...GUNPLAY_WEAPONS[id],randomness:0},recoil=new GunplayRecoil(),rng=new SeededRandom(7);
 for(let i=0;i<40;i++)recoil.kick(i,profile,rng,crouch,i/10,stance);
 return recoil.pitch;}

describe('13.25 review fixes',()=>{
 it('running, crouching and aiming scale the top of a spray like they scale its kicks',()=>{
  for(const id of ['rifleA','rifleB','spectre','odin','frenzy'] as GunId[]){
   const p=GUNPLAY_WEAPONS[id],g=p.gunplay!,standing=top(id,still);
   expect(standing,id).toBeCloseTo(g.top!,6);
   expect(top(id,{run:1,ads:0,scaledTop:true})/standing,id).toBeCloseTo(g.run,6);
   expect(top(id,still,1)/standing,id).toBeCloseTo(p.crouchRecoil,6);
   expect(top(id,{run:0,ads:1,scaledTop:true})/standing,id).toBeCloseTo(g.ads,6);
  }
 });
 it('comes back to the standing top after a run and never kicks downward',()=>{
  const profile={...GUNPLAY_WEAPONS.rifleA,randomness:0},recoil=new GunplayRecoil(),rng=new SeededRandom(7);
  for(let i=0;i<30;i++)recoil.kick(i,profile,rng,0,i/10,{run:1,ads:0,scaledTop:true});
  const high=recoil.pitch;recoil.kick(30,profile,rng,0,3,still);expect(recoil.pitch).toBe(high);
 });
 it('does not let C aim while it still crouches',()=>{
  const s=structuredClone(DEFAULT_SETTINGS);s.bindings.crouch='ControlLeft';
  expect(aimKeyProblem('KeyC',s)).not.toBeNull();expect(resolveAimKey('KeyC',s)).toBe('KeyE');
  expect(aimKeyProblem('KeyE',s)).toBeNull();
 });
 it('puts the side jets of the Sheriff flash at the front of its cylinder',()=>{
  const v=createWeaponView('sheriff',g=>g,m=>m);v.root.updateMatrixWorld(true);
  const jet=v.muzzle.getWorldPosition(new T.Vector3()).z+v.muzzleEffect!.spec.cylinderGap!;
  const barrel=new T.Box3().setFromObject(v.root.getObjectByName('barrel')!).max.z;
  expect(jet).toBeGreaterThan(barrel);expect(jet-barrel).toBeLessThan(.022);
 });
 it('changes the top of a spray only under recoil-v19; 13.25 and 13.27 replays keep their recoil',()=>{
  const spray=(id:GunId,rules:SimulationRulesId)=>{const s=new Simulation('free',id,sanitizeSettings({...DEFAULT_SETTINGS,seed:77}),{},rules);s.running=true;
   for(let i=0;i<1800;i++)s.step(1/120,{...emptyInput(),strafe:Math.floor(i/90)%2?1:-1,crouch:i%900>600,fire:i%400<330,firePresses:i%400===0?1:0});
   return simulationChecksum(s);};
  // Recorded on 13.29, before recoil-v19 existed.
  expect(spray('rifleA','gunplay-v17')).toBe('1137d7d55ca4d619');expect(spray('rifleA','combat-v18')).toBe('04ed4c7b4dae8ffb');
  expect(spray('odin','gunplay-v17')).toBe('ed03b2b0f4c0fa88');expect(spray('odin','combat-v18')).toBe('6686c53a1485196c');
  expect(CURRENT_SIMULATION_RULES).toBe('recoil-v19');expect(spray('rifleA','recoil-v19')).not.toBe('04ed4c7b4dae8ffb');
 });
});
