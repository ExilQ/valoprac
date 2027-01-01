import 'fake-indexeddb/auto';
import {gunzipSync,gzipSync} from 'node:zlib';
import {readFileSync,readdirSync} from 'node:fs';
import {beforeEach,describe,expect,it,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {DEFAULT_SETTINGS} from '../config/settings';
import {DamageFeed} from '../engine/combat/vitals';
import {Simulation} from '../engine/simulation/Simulation';
import {emptyInput,type SessionData} from '../engine/types';
import {clearHistory,dropSessionsUntil} from '../storage/history';
import {clearMissingTranslations,missingTranslations,setLocale} from '../i18n/locale';
import {bindVersus,type VersusBridge} from '../versus/bridge';
import type {VersusLink,RemoteSample} from '../versus/link';
import {DEFAULT_SETUP} from '../versus/rules';
import {ALIVE,decodeMatch,encodeMatch,isMatchFile,matchDuration,MAX_MATCH_BYTES,RECORDING_HZ,UNITS,type MatchRecording} from '../versus/replay/format';
import {firstWins,matchRounds,poseAt} from '../versus/replay/playback';
import {MatchStage} from '../versus/replay/stage';
import {loadMatches,MAX_MATCHES,saveMatch} from '../versus/replay/storage';
import {keepMatch,useMatchReplays} from '../versus/replay/store';
import {MatchRounds,MatchReplayViewer} from '../ui/MatchReplayViewer';
import {MatchList} from '../ui/ReplayLibrary';
import {SessionReplay} from '../ui/SessionReplay';

// Real-time 1:1 replay: both players as they were shown here, kept on this device.

/** A match against a scripted player: it walks sideways and, in the rounds I should lose, shoots me. */
function play(lose:readonly boolean[]){
 const sim=new Simulation('free','rifleA',{...structuredClone(DEFAULT_SETTINGS),practiceMap:'duel'});
 const foe:RemoteSample={life:0,position:{x:0,y:0,z:0},velocity:{x:0,y:0,z:0},yaw:0,pitch:0,crouch:0,alive:true,playing:true,weapon:'operator',air:false};
 const link={role:'host',setup:{...DEFAULT_SETUP,first:3},ended:null,handlers:{},provider:null,
  send:()=>true,present:()=>true,sample:()=>({...foe,position:{...foe.position}})} as unknown as VersusLink;
 const audio=new Proxy({},{get:()=>()=>undefined}),view={audio,renderer:{addDefenderShot:()=>undefined},damage:new DamageFeed(),publish:()=>undefined,finish:()=>undefined};
 const bridge:VersusBridge=bindVersus(sim,link,view as never),home={...sim.level!.angles[0].position};
 foe.position={...home};sim.running=true;
 const step=(ticks:number,edit?:(i:number)=>Partial<ReturnType<typeof emptyInput>>)=>{for(let i=0;i<ticks;i++){
  foe.position.x=home.x+Math.sin(sim.time)*2;foe.velocity.x=Math.cos(sim.time)*2;foe.yaw=Math.PI+Math.sin(sim.time)*4;
  // Both computers start a round together, each with the next life of its own player.
  if(foe.life!==sim.versus!.life){foe.life=sim.versus!.life;foe.alive=true;}
  sim.step(1/120,{...emptyInput(),...edit?.(i)});bridge.recorder.sample();}};
 for(const lost of lose){
  step(240,i=>({strafe:i<120?1:-1}));
  const eye={x:sim.movement.position.x,y:1.6,z:sim.movement.position.z};
  // 13.75: the hit page checks the line of fire through the arena, so the shot comes from a clear metre in front of me.
  const to=Math.hypot(foe.position.x-eye.x,foe.position.z-eye.z),from=[eye.x+(foe.position.x-eye.x)/to,1.6,eye.z+(foe.position.z-eye.z)/to] as [number,number,number];
  if(lost){link.handlers.shot!({t:'f',o:from,i:[eye.x,eye.y,eye.z],w:'operator',h:'body',d:150,l:sim.versus!.life});expect(sim.versus!.alive).toBe(false);}
  else{bridge.shot({weapon:'rifleA',targetId:0,damage:160,hit:'head',impact:{x:foe.position.x,y:1.68,z:foe.position.z}} as never);link.handlers.died!({t:'k',l:foe.life});}
  if(!lost)foe.alive=false;step(200);
 }
 const wins=lose.filter(l=>!l).length;
 return {sim,bridge,recording:bridge.recorder.finish(1000,wins,lose.length-wins)!};
}
const match=play([false,true,false,false]);
const repack=async(r:MatchRecording,edit:(plain:Buffer)=>Buffer)=>{const file=await encodeMatch(r);return new Uint8Array([...file.subarray(0,4),...gzipSync(edit(gunzipSync(file.subarray(4))))]);};
const swap=(from:string,to:string)=>(plain:Buffer)=>{expect(plain.includes(from)).toBe(true);expect(to.length).toBe(from.length);
 const at=plain.indexOf(from);return Buffer.concat([plain.subarray(0,at),Buffer.from(to),plain.subarray(at+from.length)]);};

describe('1:1 match recording',()=>{
 it('keeps where both players were, their shots and the rounds, and reads back the same',async()=>{
  const r=match.recording,back=await decodeMatch(await encodeMatch(r));
  expect(back.rounds).toEqual(r.rounds);expect(r.rounds.map(x=>x.won)).toEqual([true,false,true,true]);
  for(const key of ['x','z','yaw','state'] as const){expect(back.me[key]).toEqual(r.me[key]);expect(back.foe[key]).toEqual(r.foe[key]);}
  expect(back.me.health).toEqual(r.me.health);expect(back.shots.map(s=>[s.mine,s.weapon,s.zone,s.damage])).toEqual([
   [true,'rifleA','head',160],[false,'operator','body',150],[true,'rifleA','head',160],[true,'rifleA','head',160]]);
  // I walked, the other player swayed with a turning view, and I was dead between the lost round and the next.
  expect(Math.max(...r.me.x)-Math.min(...r.me.x)).toBeGreaterThan(UNITS.position);expect(poseAt(r,'foe',1.5).weapon).toBe('operator');
  const lost=r.rounds[1];expect(poseAt(r,'me',lost.end+.5)).toMatchObject({alive:false,health:0});expect(poseAt(r,'me',lost.start+1)).toMatchObject({alive:true,health:150});
 });
 it('leaves the match itself untouched',()=>{
  const plain=new Simulation('free','rifleA',{...structuredClone(DEFAULT_SETTINGS),practiceMap:'duel'});
  expect(Object.keys(plain)).toEqual(expect.arrayContaining(['versus']));expect(match.sim.duel!.record.rounds).toHaveLength(4);
 });
 it('holds a ten-minute match in under a megabyte',async()=>{
  // Noisier than play: every sample both views jitter and both players change speed.
  let seed=7;const random=()=>(seed=seed*16807%2147483647)/2147483647-.5,count=600*RECORDING_HZ;
  const walk=(scale:number,limit:number)=>{let v=0,at=0;return Array.from({length:count},()=>{v=v*.9+random()*scale;at=Math.max(-limit,Math.min(limit,at+v));return Math.round(at);});};
  const yaw=()=>walk(900,1e9).map(v=>v<<16>>16),level=(max:number)=>Array.from({length:count},(_,i)=>Math.floor(i/40)%2*max);
  const track=()=>({x:walk(12,3000),y:walk(1,200),z:walk(12,3000),yaw:yaw(),pitch:walk(60,9000),crouch:level(20),state:level(ALIVE)});
  const shots=Array.from({length:3000},(_,i)=>({...match.recording.shots[0],time:i/5,impact:{x:random()*20,y:random()*3,z:random()*20}}));
  const r:MatchRecording={...match.recording,count,me:{...track(),aim:level(50),zoom:level(20).map(v=>v+20),health:level(150)},foe:track(),shots},began=performance.now(),bytes=await encodeMatch(r);
  expect(matchDuration(r)).toBeCloseTo(600,0);expect(bytes.length).toBeLessThan(1_000_000);expect(performance.now()-began).toBeLessThan(3000);
  expect((await decodeMatch(bytes)).foe.yaw).toEqual(r.foe.yaw);
 });
 it('says nothing about who the other player was',async()=>{
  const plain=gunzipSync((await encodeMatch({...match.recording,room:'ABC234',peer:'someone'} as MatchRecording)).subarray(4)).toString('latin1');
  expect(plain).not.toMatch(/ABC234|someone|room|role|peer/);
  const header=JSON.parse(plain.slice(plain.indexOf('{'),plain.indexOf(']}')+2));
  expect(Object.keys(header).sort()).toEqual(['count','createdAt','losses','rounds','setup','shots','start','wins']);
 });
 it('refuses damaged and altered files before showing them',async()=>{
  const r=match.recording,file=await encodeMatch(r),bad=(bytes:Uint8Array)=>expect(decodeMatch(bytes)).rejects.toThrow('손상됐거나');
  expect(isMatchFile(file)).toBe(true);
  await bad(new Uint8Array());await bad(new Uint8Array(MAX_MATCH_BYTES+1));await bad(file.subarray(0,file.length>>1));await bad(file.subarray(4));
  await bad(await repack(r,p=>Buffer.concat([p,Buffer.from([0])])));await bad(await repack(r,p=>p.subarray(0,p.length-5)));
  await bad(await repack(r,swap('"map":"duel"','"map":"dual"')));await bad(await repack(r,swap(`"count":${r.count}`,`"count":${'9'.repeat(String(r.count).length)}`)));
  await bad(await repack(r,swap('"won":true','"won":1234')));await bad(await repack(r,swap('"wins":3','"wins":x')));
  // Values out of range inside the columns.
  for(const edit of [{x:r.me.x.map(()=>200*501)},{state:r.me.state.map(()=>21<<4)},{health:r.me.health.map(()=>151)},{pitch:r.me.pitch.map(()=>-20001)}])
   await bad(await encodeMatch({...r,me:{...r.me,...edit}}));
  // 13.76: a match with no round has nothing to show.
  await bad(await encodeMatch({...r,rounds:[]}));
  // A small file that unpacks to far more than any match.
  await bad(new Uint8Array([...file.subarray(0,4),...gzipSync(Buffer.alloc(30_000_000))]));
 },30_000);
 it('is dropped when no round was finished',()=>{
  expect(play([]).bridge.recorder.finish(0,0,0)).toBeNull();
 });
});

describe('1:1 replay on screen',()=>{
 const settings=structuredClone(DEFAULT_SETTINGS);
 it('shows both players at any time, forwards and backwards',()=>{
  const r=match.recording,stage=new MatchStage(r,settings),s=stage.simulation,time=r.rounds[0].start+1;
  stage.show(time,'opponent',true);
  const me=poseAt(r,'me',time),foe=poseAt(r,'foe',time);
  expect(s.movement.position.x).toBeCloseTo(me.position.x);expect(s.targets[0]).toMatchObject({enabled:true,active:true});expect(s.targets[0].position.x).toBeCloseTo(foe.position.x);
  expect(s.targets[1].active).toBe(true);expect(s.targets[1].position.x).toBeCloseTo(me.position.x);expect(s.versus!.self?.weapon).toBe('rifleA');expect(s.versus!.held?.weapon).toBe('operator');
  // The other player's eyes are at its head, looking where it looked.
  const view=stage.opponentView();expect(view.eye.y).toBeGreaterThan(1.4);expect(view.direction.x).toBeCloseTo(-Math.sin(foe.yaw)*Math.cos(foe.pitch));
  expect(stage.show(time,'first-person')).toEqual([]);expect(s.targets[1].active).toBe(false);
  const fired=stage.show(r.rounds[0].end+.1,'first-person');expect(fired).toHaveLength(1);expect(stage.show(r.rounds[0].end+.2,'first-person')).toHaveLength(0);
  expect(s.targets[0].active).toBe(false);
  stage.show(r.rounds[1].end+.3,'top-down',true);expect(s.targets[1].active).toBe(false);expect(s.targets[0].active).toBe(true);
  expect(stage.show(time,'top-down',true)).toEqual([]);expect(s.targets[0].active&&s.targets[1].active).toBe(true);
 });
 it('tells per round who saw first, who shot first and where I fell',()=>{
  const r=match.recording,open=matchRounds(r,()=>true),walls=matchRounds(r,()=>false);
  expect(open.map(x=>x.firstShot)).toEqual(['me','foe','me','me']);expect(firstWins(open,'firstShot')).toEqual({first:3,won:3});
  expect(walls.every(x=>x.sawFirst===null)).toBe(true);expect(open.every(x=>x.sawFirst!==null)).toBe(true);
  expect(open[1].place.x).toBeCloseTo(poseAt(r,'me',r.rounds[1].end-1/30).position.x);expect(open[1].distance).toBeGreaterThan(5);
  // A player who looks away sees nothing: turn the other one round and I am first.
  const away={...r,foe:{...r.foe,yaw:r.foe.yaw.map((_,i)=>Math.round((poseAt(r,'me',i/30).position.z<poseAt(r,'foe',i/30).position.z?Math.PI:0)*UNITS.yaw)<<16>>16)}};
  expect(matchRounds(away,()=>true)[0].sawFirst).toBe('me');
 });
 it('keeps the shot that ended the round, even when its saved time is rounded past the end',()=>{
  const r=match.recording,late={...r,shots:r.shots.map(s=>({...s,time:s.time+.01}))};
  expect(matchRounds(late,()=>true).map(x=>x.firstShot)).toEqual(['me','foe','me','me']);
 });
 it('explains its limits, in English too',async()=>{
  const r=match.recording,session={...match.sim.snapshot(),id:'m1'} as SessionData,stored=[{id:'m1',createdAt:5,seconds:60,wins:3,losses:1,map:'duel' as const,bytes:new Uint8Array()}];
  useMatchReplays.setState({matches:stored,saving:null,failed:null});
  const all=()=>renderToStaticMarkup(<><MatchReplayViewer recording={r} onClose={()=>undefined}/><MatchRounds rounds={matchRounds(r,()=>true)} map="duel" onWatch={()=>undefined}/>
   <MatchList matches={stored} onWatch={()=>undefined}/><SessionReplay session={session}/></>);
  const html=all();
  for(const text of ['내 시점','상대 시점','위에서 보기',
   '지연 때문에 상대가 본 화면과 조금 다를 수 있습니다','내가 먼저 쏜 3라운드 중 3라운드를 이겼습니다','이 기기에만'])expect(html).toContain(text);
  try{await setLocale('en');clearMissingTranslations();const english=all();expect(missingTranslations()).toEqual([]);expect(english).toContain('Opponent&#x27;s view');}
  finally{await setLocale('ko');useMatchReplays.setState({matches:null});}
 });
});

describe('1:1 recordings on this device',()=>{
 beforeEach(async()=>{await clearHistory();});
 it('keeps the last ten and goes with the history',async()=>{
  for(let i=1;i<=MAX_MATCHES+2;i++)await saveMatch({id:`m${i}`,createdAt:i,seconds:1,wins:1,losses:0,map:'duel',bytes:new Uint8Array(3)});
  expect((await loadMatches()).map(m=>m.id)).toEqual(Array.from({length:MAX_MATCHES},(_,i)=>`m${MAX_MATCHES+2-i}`));
  await dropSessionsUntil(10);expect((await loadMatches()).map(m=>m.id)).toEqual(['m12','m11']);
  await clearHistory();expect(await loadMatches()).toEqual([]);
 });
 it('saves a finished match and reports one it could not save',async()=>{
  await keepMatch('x',match.recording);expect(useMatchReplays.getState()).toMatchObject({saving:null,failed:null});
  expect((await decodeMatch(useMatchReplays.getState().matches![0].bytes)).rounds).toHaveLength(4);
  vi.stubGlobal('CompressionStream',undefined);
  try{await keepMatch('y',match.recording);}finally{vi.unstubAllGlobals();}
  expect(useMatchReplays.getState().failed).toBe('y');
 });
 it('is out of reach of the account sync and the replay upload',()=>{
  for(const dir of ['src/app','src/app/sync'])for(const file of readdirSync(dir).filter(f=>f.endsWith('.ts')))
   expect(readFileSync(`${dir}/${file}`,'utf8'),file).not.toMatch(/versus\/replay|valoprac-matches/);
 });
});
