import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {SeededRandom} from '../engine/simulation/random';
import type {SimulationRulesId} from '../engine/simulation/rules';
import {integrityHash,simulationChecksum} from '../engine/replay/integrity';
import {withMath} from '../engine/math/deterministic';
import {obstaclesFor} from '../engine/tactical/map';
import {levelFor,standingSpace,visibleBetween} from '../engine/tactical/levels';
import {MAP_GEOMETRY_VERSIONS,type MapGeometryVersion} from '../engine/tactical/courseArchitecture';
import {MAP_COURSES} from '../config/mapCourses';
import {LEVEL_IDS} from '../config/tactical';
import {DEFAULT_SETTINGS} from '../config/settings';
import {navGridFor} from '../training/squad/NavGrid';
import type {SimulationOptions} from '../training/platform/SessionOptions';
import {emptyInput,type Mode,type PracticeMap,type Settings,type WeaponId} from '../engine/types';

/**
 * VWE 11 moves maps, world queries, navigation and characters onto VWE. Nothing a player or a saved replay can
 * notice may change, so the numbers below were recorded on production before the first move (13.55) and every later
 * step has to give the same bits. Record again only for a deliberate change of maps or rules:
 *   VWE11_RECORD=1 pnpm exec vitest run src/tests/vwe11-parity.test.ts
 */
const FILE=new URL('./fixtures/vwe11-parity.json',import.meta.url),RECORD=!!process.env.VWE11_RECORD;
const recorded:Record<string,string>=existsSync(FILE)?JSON.parse(readFileSync(FILE,'utf8')):{},seen:Record<string,string>={};
const same=(key:string,value:string)=>{seen[key]=value;if(!RECORD)expect(value,key).toBe(recorded[key]);};
const PLAIN=['range','tactical','complex','bunny','wallbang','listen',...LEVEL_IDS] as PracticeMap[],COURSES=MAP_COURSES.map(c=>c.id) as PracticeMap[];
const MAPS=[...PLAIN.map(id=>[id,'architecture-2']),...COURSES.flatMap(id=>MAP_GEOMETRY_VERSIONS.map(g=>[id,g]))] as [PracticeMap,MapGeometryVersion][];

/** Everything collision, sight, shots and the renderer read from a map's solids. */
const solids=(map:PracticeMap,geometry:MapGeometryVersion)=>obstaclesFor(map,geometry).map(o=>({min:[o.box.min.x,o.box.min.y,o.box.min.z],max:[o.box.max.x,o.box.max.y,o.box.max.z],
  kind:o.kind,color:o.color,material:o.material??null,surface:o.surfaceId??null,ground:o.groundSurfaceId??null,ramp:o.ramp??null,art:o.art??null}));
function queries(map:PracticeMap,geometry:MapGeometryVersion){
  const obstacles=obstaclesFor(map,geometry),level=levelFor(map,geometry),rng=new SeededRandom(1101),[x,z,w,d]=level?.bounds??[-12,-30,24,40],out:unknown[]=[];
  const point=()=>({x:x+rng.next()*w,y:rng.next()<.5?0:rng.next()*3,z:z+rng.next()*d});
  for(let i=0;i<400;i++){const a=point(),b=point();
    out.push(standingSpace(obstacles,a,.3),standingSpace(obstacles,a,.4,1.2),visibleBetween(obstacles,{...a,y:a.y+1.6},{...b,y:b.y+1.6},'footwork-v20'),visibleBetween(obstacles,a,b));}
  return out;
}
describe('VWE 11: maps and what is asked of them stay the same',()=>{
  it.each(MAPS)('%s %s',(map,geometry)=>{
    same(`solids ${map} ${geometry}`,integrityHash(solids(map,geometry)));
    same(`queries ${map} ${geometry}`,integrityHash(queries(map,geometry)));
  });
  it.each(COURSES)('paths across %s',map=>{
    const level=levelFor(map)!,rng=new SeededRandom(77);
    const paths=withMath('portable-1',()=>{const grid=navGridFor(level),spots=grid.spots(6),pick=()=>spots[Math.floor(rng.next()*spots.length)];
      return[grid.columns,grid.rows,spots,...Array.from({length:24},(_,i)=>{const a=pick(),b=pick();return[grid.path(a,b,i%3?undefined:[pick()]),grid.clear(a,b)];})];});
    same(`paths ${map}`,integrityHash(paths));
  });
});

function play(sim:Simulation,seed:number,ticks:number){
  const rng=new SeededRandom(seed);sim.running=true;let forward=0,strafe=0,walk=false,crouch=false,ads=false,turn=0,tilt=0;
  for(let i=0;i<ticks;i++){
    if(i%30===0){forward=Math.floor(rng.next()*3)-1;strafe=Math.floor(rng.next()*3)-1;walk=rng.next()<.25;crouch=rng.next()<.15;ads=rng.next()<.2;turn=(rng.next()-.5)*30;tilt=(rng.next()-.5)*3;}
    const press=i%23===0,jump=i%110<3,input={...emptyInput(),forward,strafe,walk,crouch,ads,jump,jumpHeld:jump,jumpPresses:i%110===0?1:0,fire:i%46<14,firePresses:press?1:0,reload:i%500===499};
    sim.look(turn,tilt);sim.step(1/120,input);
    if(!sim.running&&!sim.completed){sim.retryTactical();sim.running=true;}
  }
  return simulationChecksum(sim);
}
type Case=[name:string,mode:Mode,weapon:WeaponId,patch:Partial<Settings>,options?:SimulationOptions,rules?:SimulationRulesId];
const free=(practiceMap:PracticeMap,patch:Partial<Settings>={}):Partial<Settings>=>({practiceMap,targetCount:3,behavior:'mixed',botMovement:'random',eliminationRule:'damage',...patch});
const GUNS:WeaponId[]=['rifleA','rifleB','sheriff','operator'];
const CASES:Case[]=[
  ...[...PLAIN.filter(id=>id!=='listen'),...COURSES].map((id,i):Case=>[`fight ${id}`,'free',GUNS[i%4],free(id)]),
  ...(['precision','braking','spray','tracking'] as Mode[]).map((mode):Case=>[`mode ${mode}`,mode,'rifleA',{behavior:'mixed'}]),
  ['range console','free','rifleA',free('range'),{rangeConsole:1}],
  ['listen','free','rifleA',{},{listen:{version:1}}],
  ['hold','free','operator',free('hold-mid' as PracticeMap),{hold:{version:1,recent:''}}],
  ['clutch','free','rifleA',free('ascent'),{clutch:{version:1,bots:3}}],
  ['site defence','free','rifleA',free('ascent'),{site:{version:1,task:'defend',bots:3}} as SimulationOptions],
  ['site retake','free','rifleB',free('ascent'),{site:{version:1,task:'retake',bots:2}} as SimulationOptions],
  ['smoke edge','free','rifleA',free('ascent'),{smoke:{version:1,task:'edge',bots:2}} as SimulationOptions],
  ...(['legacy-v2','materials-v3','training-v7','reference-v11','air-control-v15','stance-v19'] as SimulationRulesId[]).flatMap((rules):Case[]=>
    [[`${rules} ascent`,'free','rifleA',free('ascent'),undefined,rules],[`${rules} tactical`,'free','sheriff',free('tactical'),undefined,rules]]),
];
describe('VWE 11: movement, bots, hits and the replay checksum stay the same',()=>{
  it.each(CASES)('%s',(name,mode,weapon,patch,options,rules)=>{
    for(const seed of [11,29]){
      const settings=structuredClone({...DEFAULT_SETTINGS,seed,...patch}) as Settings;
      const sim=new Simulation(mode,weapon,settings,options,rules,undefined,'portable-1');
      same(`play ${name} ${seed}`,play(sim,seed,1500));
      same(`shots ${name} ${seed}`,integrityHash([sim.shots,sim.kills]));
    }
  });
  it('is complete',()=>{if(RECORD)writeFileSync(FILE,JSON.stringify(seen,null,1)+'\n');else expect(Object.keys(recorded).sort()).toEqual(Object.keys(seen).sort());});
});
