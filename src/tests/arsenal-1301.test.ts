import {describe,expect,it} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {Weapon} from '../engine/weapons/Weapon';
import {Movement} from '../engine/movement/Movement';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput,type InputState} from '../engine/types';
import {ARSENAL_IDS,ARSENAL_SPECS} from '../config/arsenal';
import {ALL_GUNS,ALL_WEAPONS,ARSENAL_WEAPONS,PRIMARY_WEAPONS,SIDEARMS,WEAPONS,weaponCost,weaponForSlot,slotOf} from '../config/weapons';
import {CURRENT_SIMULATION_RULES} from '../engine/simulation/rules';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
import {validateReplay} from '../engine/replay/validation';

const DT=1/120;
const input=(patch:Partial<InputState>={}):InputState=>({...emptyInput(),...patch});
/** Steps a bare weapon and returns the times of its shots. */
function run(id:keyof typeof ARSENAL_WEAPONS,seconds:number,at:(tick:number)=>Partial<InputState>,setup?:(w:Weapon)=>void){
 const w=new Weapon(ARSENAL_WEAPONS[id],7);w.equipUntil=0;w.nextShot=0;w.infiniteMagazine=true;setup?.(w);const shots:number[]=[];
 for(let n=0;n<Math.round(seconds*120);n++){const t=n*DT;w.step(t,DT,input(at(n)),()=>shots.push(t));}
 return {w,shots};
}
const arsenal=(weapon:string)=>{const s=new Simulation('free',weapon as never,{...structuredClone(DEFAULT_SETTINGS),practiceMap:'range' as never,behavior:'stationary',infiniteMagazine:true});
  s.running=true;return s;};

describe('13.01 arsenal: every VALORANT firearm',()=>{
 it('adds the sixteen missing firearms with the official shop values',()=>{
  expect(CURRENT_SIMULATION_RULES).toBe('air-control-v15');
  expect(ALL_GUNS).toHaveLength(20);expect(ARSENAL_IDS).toHaveLength(16);
  expect(SIDEARMS).toEqual(['sheriff','classic','shorty','frenzy','ghost','bandit']);
  expect(PRIMARY_WEAPONS).toHaveLength(14);
  expect(Object.fromEntries(ALL_GUNS.map(id=>[id,weaponCost(id)]))).toEqual({rifleA:2900,rifleB:2900,sheriff:800,operator:4700,classic:0,shorty:300,frenzy:450,ghost:500,bandit:600,stinger:1100,
    spectre:1600,bucky:850,judge:1850,bulldog:2050,guardian:2250,warden:2900,marshal:950,outlaw:2400,ares:1600,odin:3200});
  for(const id of ARSENAL_IDS){const s=ARSENAL_SPECS[id],p=ARSENAL_WEAPONS[id];expect(p.magazine).toBe(s.magazine);expect(p.reserve).toBe(s.reserve);expect(p.reloadTime).toBe(s.reload);
    expect(p.equipTime).toBe(s.equip);expect(p.movementSpeed).toBe(s.run);expect(p.reference?.first).toBe(s.spread[0]);expect(p.reference?.max).toBe(s.spread[2]);}
  expect([ARSENAL_WEAPONS.shorty.pellets,ARSENAL_WEAPONS.bucky.pellets,ARSENAL_WEAPONS.judge.pellets]).toEqual([15,15,12]);
  expect(ARSENAL_WEAPONS.warden).toMatchObject({fireRate:7,adsFireRate:7,adsZoom:2,penetration:'high'});
  expect(ARSENAL_WEAPONS.ghost.damage[0]).toMatchObject({head:105,body:30,leg:25.5});
  // The original five keep their objects untouched.
  for(const id of ['rifleA','rifleB','sheriff','operator','knife'] as const){expect(ALL_WEAPONS[id]).toBe(WEAPONS[id]);expect(WEAPONS[id].reference).toBeUndefined();
    expect(WEAPONS[id].alt).toBeUndefined();}
 });
 it('maps number keys to the chosen primary, the chosen sidearm and the knife',()=>{
  expect(weaponForSlot(1,'odin','ghost')).toBe('odin');expect(weaponForSlot(2,'odin','ghost')).toBe('ghost');expect(weaponForSlot(3,'odin','ghost')).toBe('knife');
  expect([slotOf('shorty'),slotOf('judge'),slotOf('sheriff'),slotOf('knife')]).toEqual([2,1,2,3]);
 });
 it('keeps sessions under earlier rules free of the arsenal',()=>{
  const old=new Simulation('free','rifleA',{...structuredClone(DEFAULT_SETTINGS),practiceMap:'range' as never},{},'contact-v13');
  expect(Object.keys(old.weapons)).toEqual(['rifleA','rifleB','sheriff','operator','knife']);
  expect(Object.keys(arsenal('rifleA').weapons)).toHaveLength(21);
 });
 it('spins the Odin up from 12 to 15.6 rounds per second while the trigger stays down',()=>{
  const {shots}=run('odin',2.5,()=>({fire:true}));
  const gap=(a:number,b:number)=>(shots[b]-shots[a])/(b-a);
  expect(1/gap(0,4)).toBeLessThan(13.2);expect(1/gap(shots.length-9,shots.length-1)).toBeCloseTo(15.6,0);
 });
 it('fires Stinger and Bulldog ADS bursts at the in-burst rate with the official burst cadence',()=>{
  for(const [id,count,rate,bursts] of [['stinger',4,18,2.118],['bulldog',3,13.333,2.105]] as const){
   const tap=run(id,.5,n=>({ads:true,firePresses:n===0?1:0}));
   expect(tap.shots).toHaveLength(count);expect((tap.shots[count-1]-tap.shots[0])/(count-1)).toBeCloseTo(1/rate,2);
   const hold=run(id,3,()=>({ads:true,fire:true}));
   const starts=hold.shots.filter((t,i)=>i%count===0);expect(hold.shots.length%count).toBeLessThanOrEqual(count);
   expect(1/((starts[starts.length-1]-starts[0])/(starts.length-1))).toBeCloseTo(bursts,1);
  }
 });
 it('fires the Classic alternate shot as three pellets at 2.22 shots per second',()=>{
  const {w,shots}=run('classic',1,()=>({scopePresses:1}),w=>{w.infiniteMagazine=undefined;});
  expect(w.shotKind).toBe('alt');expect(w.shotRounds).toBe(3);
  expect(shots.length).toBe(3);expect(shots[1]-shots[0]).toBeGreaterThanOrEqual(1/2.22-1e-9);
  expect(w.ammo).toBe(12-9);
 });
 it('reloads the Bucky and Marshal round by round and the Outlaw by rounds missing',()=>{
  const w=new Weapon(ARSENAL_WEAPONS.bucky,1);w.ammo=3;expect(w.reloadDuration()).toBeCloseTo(1);w.ammo=0;expect(w.reloadDuration()).toBeCloseTo(2.5);
  const m=new Weapon(ARSENAL_WEAPONS.marshal,1);m.ammo=4;expect(m.reloadDuration()).toBeCloseTo(.5);
  const o=new Weapon(ARSENAL_WEAPONS.outlaw,1);o.ammo=1;expect(o.reloadDuration()).toBe(2.3);o.ammo=0;expect(o.reloadDuration()).toBe(3.8);
  const v=new Weapon(WEAPONS.rifleA,1);v.ammo=3;expect(v.reloadDuration()).toBe(WEAPONS.rifleA.reloadTime);
 });
 it('tightens the Ares spread from 1.0 to 0.7 degrees over thirteen rounds',()=>{
  const w=new Weapon(ARSENAL_WEAPONS.ares,1),m=new Movement(),ref=ARSENAL_WEAPONS.ares.reference!;
  const spread=(index:number)=>{w.shotIndex=index;const s=w.calculateReferenceSpread(m,false,false,ref,false);return s.base+s.bloom;};
  expect(spread(0)).toBeCloseTo(1);expect(spread(13)).toBeCloseTo(.7);expect(spread(30)).toBeCloseTo(.7);expect(spread(6)).toBeLessThan(1);
 });
 it('casts every shotgun pellet and reports them on the shot',()=>{
  for(const [id,count] of [['shorty',15],['judge',12],['bucky',15]] as const){
   const s=arsenal(id);for(let n=0;n<90;n++)s.step(DT,input({fire:n===80,firePresses:n===80?1:0}));
   expect(s.shots.at(-1)?.pellets?.count).toBe(count);
  }
  const c=arsenal('classic');for(let n=0;n<120;n++)c.step(DT,input({scopePresses:n===100?1:0}));
  expect(c.shots.at(-1)?.pellets).toMatchObject({count:3,alt:'pellets'});
  const b=arsenal('bucky');for(let n=0;n<130;n++)b.step(DT,input({scopePresses:n===125?1:0}));
  expect(b.shots.at(-1)?.pellets?.alt).toBe('airburst');
  // Single-ray guns carry no pellet record.
  const v=arsenal('rifleA');for(let n=0;n<130;n++)v.step(DT,input({fire:n===125,firePresses:n===125?1:0}));
  expect(v.shots.at(-1)?.pellets).toBeUndefined();
 });
 it('records and verifies an arsenal session with weapon swaps, pellets, bursts and alternate fire',async()=>{
  const s=new Simulation('free','judge',{...structuredClone(DEFAULT_SETTINGS),practiceMap:'range' as never}),recorder=new ReplayRecorder(s);s.running=true;
  for(let n=0;n<720;n++){
   if(n===240)s.switchWeapon('classic');if(n===420)s.switchWeapon('bulldog');if(n===600)s.switchWeapon('odin');
   s.step(DT,input({fire:n%50<20,firePresses:n%50===0?1:0,ads:n>=420&&n<600,scopePresses:n>=240&&n<420&&n%60===30?1:0,strafe:n%200<60?1:0}));
  }
  const record=recorder.finish()!;expect(record.header.simulationRules).toBe('air-control-v15');
  expect(()=>validateReplay(record)).not.toThrow();
  expect((await new ReplayPlayer(record).verify()).passed).toBe(true);
 });
 it('rejects arsenal weapons inside recordings made under earlier rules',()=>{
  const s=new Simulation('free','rifleA',{...structuredClone(DEFAULT_SETTINGS),practiceMap:'range' as never},{},'contact-v13'),recorder=new ReplayRecorder(s);s.running=true;
  for(let n=0;n<60;n++)s.step(DT,input());
  const record=recorder.finish()!;const forged=structuredClone(record);forged.header.initial.weapon='odin' as never;
  expect(()=>validateReplay(forged)).toThrow();
 });
});
