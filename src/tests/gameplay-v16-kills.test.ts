import {describe,it,expect} from 'vitest';
import {Vector3} from 'three';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS,SETTINGS_KEY,loadSettingsForApplication,persistSettings,upgradeEliminationRule} from '../config/settings';
import {emptyInput,type GunId,type Settings} from '../engine/types';
import {DEFAULT_EXPOSURE_OPTIONS} from '../training/exercises/types';
import {CURRENT_SIMULATION_RULES} from '../engine/simulation/rules';
import {nextAttemptSeed} from '../engine/freshSeed';

// gameplay-v16 (13.13): in damage mode a shot only removes a bot once its damage
// is used up, headshots included, as in VALORANT; headshot-only mode is unchanged.
const DT=1/120,DEG=180/Math.PI;
function aim(s:Simulation,drop:number){
 const t=s.targets[0],p=t.headPosition(new Vector3());p.y-=drop;
 const d=p.sub(s.movement.position).sub(new Vector3(0,s.movement.eyeHeight,0));
 const yaw=Math.atan2(-d.x,-d.z),pitch=Math.atan2(d.y,Math.hypot(d.x,d.z)),gain=s.settings.sensitivity*s.settings.degreesPerCount;
 s.look(-(yaw-s.viewYaw)*DEG/gain,-(pitch-s.viewPitch)*DEG/gain);
}
/** Fires single, spaced shots at a still target until it falls or `limit` shots hit. */
function shotsToKill(weapon:GunId,rule:Settings['eliminationRule'],drop:number,limit=12){
 const s=new Simulation('free',weapon,{...structuredClone(DEFAULT_SETTINGS),eliminationRule:rule},{exercise:{...DEFAULT_EXPOSURE_OPTIONS,exposureSeconds:1.5}});
 s.running=true;let hits=0,ticks=0;
 while(!s.targets[0].active&&ticks++<600)s.step(DT,emptyInput());
 const target=s.targets[0];
 while(hits<limit&&target.active&&ticks++<4000){
  aim(s,drop);const before=s.shots.length;
  s.step(DT,{...emptyInput(),fire:true,firePresses:1});
  if(s.shots.length>before&&s.shots.at(-1)!.targetId!==undefined)hits++;
  for(let i=0;i<38&&target.active;i++)s.step(DT,emptyInput());
  if(!target.active)return{hits:s.exercise!.snapshot().score===1?hits:Infinity,rules:s.rules};
 }
 return{hits:Infinity,rules:s.rules};
}

describe('gameplay-v16 kills',()=>{
 it('damage mode removes a bot after its body damage and a Vandal headshot',()=>{
  expect(CURRENT_SIMULATION_RULES).toBe('footwork-v20');
  const body=shotsToKill('rifleA','damage',.45);expect(body.rules).toBe('footwork-v20');expect(body.hits).toBe(4);
  expect(shotsToKill('rifleA','damage',0).hits).toBe(1);
  // A Classic headshot deals less than the bot's 150, so the bot stays up.
  const c=new Simulation('free','classic',{...structuredClone(DEFAULT_SETTINGS),eliminationRule:'damage'},{exercise:{...DEFAULT_EXPOSURE_OPTIONS}});
  c.running=true;for(let i=0;i<600&&!c.targets[0].active;i++)c.step(DT,emptyInput());
  aim(c,0);c.step(DT,{...emptyInput(),fire:true,firePresses:1});
  expect(c.shots.at(-1)!.hit).toBe('head');expect(c.targets[0].health).toBeLessThan(150);expect(c.targets[0].active).toBe(true);
 });
 it('headshot-only mode still ignores body shots',()=>{
  expect(shotsToKill('rifleA','head',.45,6).hits).toBe(Infinity);
  expect(shotsToKill('rifleA','head',0).hits).toBe(1);
 });
});

describe('13.13 kill rule migration',()=>{
 const store=(items:Record<string,string>={})=>({getItem:(k:string)=>items[k]??null,setItem:(k:string,v:string)=>{items[k]=v;},items});
 it('moves headshot-only profiles to damage mode once and keeps a later choice',()=>{
  expect(upgradeEliminationRule({...DEFAULT_SETTINGS,eliminationRule:'head'}).eliminationRule).toBe('damage');
  expect(upgradeEliminationRule({...DEFAULT_SETTINGS,eliminationRule:'any'}).eliminationRule).toBe('any');
  const fresh=store();expect(loadSettingsForApplication(fresh).eliminationRule).toBe('damage');
  // A new profile keeps damage mode on the next load, before anything is saved.
  expect(loadSettingsForApplication(fresh).eliminationRule).toBe('damage');expect(fresh.items[SETTINGS_KEY]).toBeUndefined();
  // Once saved, the player's own choice of headshot-only stays.
  persistSettings({...DEFAULT_SETTINGS,eliminationRule:'head'},fresh);expect(loadSettingsForApplication(fresh).eliminationRule).toBe('head');
  // A 13.12 profile (saved before randomSeed existed) moves once.
  const {randomSeed:_,...before1313}=DEFAULT_SETTINGS;
  const saved=store({[SETTINGS_KEY]:JSON.stringify({...before1313,eliminationRule:'head'})});
  expect(loadSettingsForApplication(saved).eliminationRule).toBe('damage');
  saved.items[SETTINGS_KEY]=JSON.stringify({...DEFAULT_SETTINGS,eliminationRule:'head'});
  expect(loadSettingsForApplication(saved).eliminationRule).toBe('head');
 });
});

describe('13.13 seed of the next attempt',()=>{
 it('follows the latest settings unless the session is pinned',()=>{
  const draw=()=>777;
  expect(nextAttemptSeed(5,{randomSeed:true,seed:5},draw)).toBe(777);
  // Turning random seeds off mid-session and typing a seed applies on restart.
  expect(nextAttemptSeed(777,{randomSeed:false,seed:123},draw)).toBe(123);
  // Exercises, scenarios and challenge links keep their seed.
  expect(nextAttemptSeed(5,{randomSeed:true,seed:9})).toBe(5);
 });
});

describe('13.13 challenge seed pin',()=>{
 it('ends when the player leaves for any menu tab',async()=>{
  const {useApp}=await import('../app/store');
  useApp.setState({seedPinned:true});useApp.getState().setTab('training');expect(useApp.getState().seedPinned).toBe(false);
  useApp.setState({seedPinned:true});useApp.getState().menu();expect(useApp.getState().seedPinned).toBe(false);
 });
});
