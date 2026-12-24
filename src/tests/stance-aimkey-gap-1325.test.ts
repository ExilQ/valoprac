import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {aimKeyProblem,resolveAimKey} from '../config/aimKey';
import {DEFAULT_SETTINGS} from '../config/settings';
import {GUNPLAY_WEAPONS} from '../config/weapons';
import {emptyInput,type GunId} from '../engine/types';
import {Simulation} from '../engine/simulation/Simulation';
import {CURRENT_SIMULATION_RULES,type SimulationRulesId} from '../engine/simulation/rules';
import {replayCompatibility,simulationChecksum} from '../engine/replay/integrity';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
import {createWeaponView} from '../engine/rendering/WeaponView';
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
/** Whole magazines fired at a wall while running, crouching and aiming. */
function sprays(weapon:GunId,rules?:SimulationRulesId,recorder?:(s:Simulation)=>ReplayRecorder){
 const s=new Simulation('free',weapon,{...structuredClone(DEFAULT_SETTINGS),analysisWall:true,infiniteReserve:true},{},rules);s.running=true;
 const r=recorder?.(s);
 for(let i=0;i<120*16;i++){const part=Math.floor(i/480);
  s.step(1/120,{...emptyInput(),strafe:part===1?(Math.floor(i/60)%2?1:-1):0,crouch:part===2,ads:part===3,fire:i%480<400,firePresses:i%480===0?1:0,reload:i%480===401});}
 return {s,r};}

describe('13.25 review fixes',()=>{
 it('running, crouching and aiming scale the top of a spray like they scale its kicks',()=>{
  for(const id of ['rifleA','rifleB','spectre','odin','frenzy'] as GunId[]){
   const p=GUNPLAY_WEAPONS[id],g=p.gunplay!,standing=top(id,still);
   expect(standing,id).toBeCloseTo(g.top!,6);
   expect(top(id,{...still,run:1})/standing,id).toBeCloseTo(g.run,6);
   expect(top(id,still,1)/standing,id).toBeCloseTo(p.crouchRecoil,6);
   expect(top(id,{...still,ads:1})/standing,id).toBeCloseTo(g.ads,6);
  }
 });
 it('comes back to the standing top after a run and never kicks downward',()=>{
  const profile={...GUNPLAY_WEAPONS.rifleA,randomness:0},recoil=new GunplayRecoil(),rng=new SeededRandom(7);
  for(let i=0;i<30;i++)recoil.kick(i,profile,rng,0,i/10,{...still,run:1});
  const high=recoil.pitch;recoil.kick(30,profile,rng,0,3,still);expect(recoil.pitch).toBe(high);
 });
 it('leaves sprays recorded on 13.25 to 13.27 as they were',()=>{
  // Checksums taken with the recoil code of 13.27.
  for(const [weapon,rules,sum] of [
   ['rifleA','combat-v18','a759f17c365f7184'],
   ['rifleA','gunplay-v17','a2c00c7a1487dc34'],
   ['spectre','combat-v18','e693dbaeb52c1f56'],
   ['spectre','gunplay-v17','905bae7f766f0d75'],
   ['sheriff','combat-v18','7747edb1edcf4067'],
   ['sheriff','gunplay-v17','fb8bf0295f51d9a5'],
  ] as [GunId,SimulationRulesId,string][])expect(simulationChecksum(sprays(weapon,rules).s),`${weapon} ${rules}`).toBe(sum);
  expect(replayCompatibility('combat-v18').calibrationFingerprint).toBe('3054c5d1947276f3');
 },60000);
 it('replays running, crouched and aimed sprays exactly under the new rules',async()=>{
  const {s,r}=sprays('rifleA',undefined,sim=>new ReplayRecorder(sim)),record=r!.finish()!;
  expect(record.header.simulationRules).toBe(CURRENT_SIMULATION_RULES);expect((await new ReplayPlayer(record).verify()).passed).toBe(true);
  expect(simulationChecksum(s)).not.toBe(simulationChecksum(sprays('rifleA','combat-v18').s));
 },60000);
 it('keeps the current map geometry for the rules of 13.25 and 13.27',()=>{
  const geometry=(rules?:SimulationRulesId)=>new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{},rules).mapGeometry;
  for(const rules of ['gunplay-v17','combat-v18'] as const)expect(geometry(rules),rules).toBe(geometry());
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
});
