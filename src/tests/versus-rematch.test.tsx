import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {useApp} from '../app/store';
import {DEFAULT_SETTINGS} from '../config/settings';
import {Simulation} from '../engine/simulation/Simulation';
import {emptyInput,type SessionData} from '../engine/types';
import {setLocale,missingTranslations,clearMissingTranslations} from '../i18n/locale';
import {GREETING_LIMIT,SILENCE_LIMIT,VersusLink} from '../versus/link';
import {VersusOpponent} from '../versus/opponent';
import {versusOutcome,type VersusReport} from '../versus/report';
import {parsePeerMessage,VERSUS_PROTOCOL} from '../versus/protocol';
import {allowsWeapon,countsHit,DEFAULT_SETUP,startingWeapon,type MatchSetup} from '../versus/rules';
import {ShotGuard} from '../versus/shotGuard';
import {REMATCH_WINDOW_MS,setVersusLinkFactory,useVersus} from '../versus/store';
import {levelFor} from '../engine/tactical/levels';
import {DuelHud,VersusResult} from '../ui/DuelReport';
import {VersusLobby} from '../ui/VersusLobby';
import {recentMatches,VersusRecord} from '../ui/VersusRecord';
import {VersusRematch} from '../ui/VersusRematch';

// Protocol 2: rules the guest agrees to, match after match in one room, latency, and matches that end when a side is gone.

class FakeSocket{readyState=1;sent:string[]=[];onopen=null;onmessage=null;onclose:(()=>void)|null=null;onerror=null;other:VersusLink|null=null;
 send(text:string){this.sent.push(text);this.other?.receive(text);}close(){this.readyState=3;}
 last(t:string){return this.sent.map(x=>JSON.parse(x)).filter(m=>m.t===t).at(-1);}}
let now=0;
const links:VersusLink[]=[];
/** Two links joined as the relay joins them. */
function room(code:string|null='ABC234'){
 const a=new FakeSocket(),b=new FakeSocket(),host=new VersusLink(code,a,()=>now),guest=new VersusLink(code,b,()=>now);links.push(host,guest);
 a.other=guest;b.other=host;
 host.receive('{"t":"hello","role":"host","peer":false}');guest.receive('{"t":"hello","role":"guest","peer":true}');host.receive('{"t":"peer","present":true}');
 // The guest greeted before the host knew it was there; over the relay the greeting comes second.
 if(!host.compatible)host.receive(JSON.stringify({t:'h',v:VERSUS_PROTOCOL}));
 return {host,guest,a,b};
}
const pistols:MatchSetup={map:'duel-mid',first:3,arms:'sidearm',gun:null,head:true};
beforeEach(()=>{now=0;vi.useFakeTimers();});
afterEach(()=>{for(const l of links.splice(0))l.close();vi.useRealTimers();});

describe('1:1 rules',()=>{
 it('accepts only listed values from the other player',()=>{
  const go=(setup:unknown)=>parsePeerMessage(JSON.stringify({t:'go',v:VERSUS_PROTOCOL,n:1,setup}));
  expect(go(pistols)).toEqual({t:'go',v:VERSUS_PROTOCOL,n:1,setup:pistols});
  expect(go({...pistols,extra:'x'})).toEqual({t:'go',v:VERSUS_PROTOCOL,n:1,setup:pistols});
  for(const bad of [{map:'range'},{first:4},{arms:'all'},{head:1},{gun:'sheriff'},{arms:'same',gun:null},{arms:'same',gun:'knife'},{arms:'same',gun:'bfg'}])expect(go({...pistols,...bad})).toBeNull();
  expect(go(null)).toBeNull();
 });
 it('knows which weapons and hits a rule allows',()=>{
  const same:MatchSetup={...DEFAULT_SETUP,arms:'same',gun:'operator'};
  expect(['rifleA','operator','knife'].map(w=>allowsWeapon(same,w as never))).toEqual([false,true,true]);
  expect(['rifleA','ghost','sheriff','knife'].map(w=>allowsWeapon(pistols,w as never))).toEqual([false,true,true,true]);
  expect(countsHit(pistols,'ghost','head')).toBe(true);expect(countsHit(pistols,'ghost','body')).toBe(false);expect(countsHit(pistols,'knife','head')).toBe(false);
  // The gun of the rule goes into its slot even when the player holds the knife.
  expect(startingWeapon(same,'knife','classic')).toBe('operator');expect(startingWeapon(pistols,'knife','classic')).toBe('classic');expect(startingWeapon(pistols,'ghost','classic')).toBe('ghost');
 });
 it('the player who is hit checks the rules again',()=>{
  let t=0;const guard=new ShotGuard(()=>t,pistols),hit=(w:string,z:string)=>{t+=5;return guard.admit({t:'f',o:[0,1.6,-10],i:[0,1.6,0],w:w as never,h:z as never,d:10,l:1},[0,1.6,0]);};
  expect(hit('ghost','head')).toBe(true);expect(hit('ghost','body')).toBe(false);expect(hit('rifleA','head')).toBe(false);
 });
 it('plays the pillar arena from mirrored starts',()=>{
  const level=levelFor('duel-mid')!,feed=(role:'host'|'guest')=>({role,sample:()=>null,present:()=>false});
  const a=new VersusOpponent(feed('host'),level),b=new VersusOpponent(feed('guest'),level);
  expect(Math.abs(a.yaw-b.yaw)).toBeCloseTo(Math.PI);expect(Math.hypot(a.spawn.x-b.spawn.x,a.spawn.z-b.spawn.z)).toBeGreaterThan(13);
 });
});

describe('1:1 room',()=>{
 it('starts only once the guest agreed to the rules as they stand',()=>{
  const {host,guest}=room();expect(host.compatible&&guest.compatible).toBe(true);
  expect(host.canStart()).toBe(false);host.propose(pistols);expect(guest.setup).toEqual(pistols);
  guest.setReady(true);expect(host.canStart()).toBe(true);
  // New rules take the agreement back on both sides.
  host.propose({...pistols,first:9});expect(guest.ready).toBe(false);expect(host.peerReady).toBe(false);expect(host.go()).toBe(false);
  guest.setReady(true);expect(host.go()).toBe(true);expect(guest.started).toBe('duel-mid');expect(guest.setup.first).toBe(9);
 });
 it('a start under other rules than agreed is refused, and the host is not left waiting',()=>{
  const {host,guest,b}=room();host.propose(pistols);guest.setReady(true);
  guest.receive(JSON.stringify({t:'go',v:VERSUS_PROTOCOL,n:1,setup:{...pistols,head:false}}));
  expect(guest.started).toBeNull();expect(b.last('e')).toEqual({t:'e',n:1,w:0,l:0});
 });
 it('plays three matches in one room',()=>{
  const {host,guest}=room();
  for(let n=1;n<=3;n++){guest.setReady(true);host.setReady(true);expect(host.go()).toBe(true);expect([host.match,guest.match]).toEqual([n,n]);
   host.finish(5,n);expect(guest.ended).toBe('opponent');guest.finish(n,5);expect([host.started,guest.started]).toEqual([null,null]);}
 });
 it('takes new rules and a ready that arrive while this player is still finishing',()=>{
  const {host,guest}=room();guest.setReady(true);host.go();host.finish(5,0);host.propose(pistols);
  expect(guest.setup).not.toEqual(pistols);guest.finish(0,5);expect(guest.setup).toEqual(pistols);
  guest.setReady(true);expect(host.canStart()).toBe(true);
 });
 it('a player who returns gets the rules and the match count again',()=>{
  const {host}=room();host.propose(pistols);const socket=new FakeSocket(),again=new VersusLink('ABC234',socket,()=>now);links.push(again);
  host.receive('{"t":"peer","present":false}');expect(host.compatible).toBe(false);
  (host as unknown as {socket:FakeSocket}).socket.other=again;socket.other=host;
  again.receive('{"t":"hello","role":"guest","peer":true}');host.receive('{"t":"peer","present":true}');host.receive(JSON.stringify({t:'h',v:VERSUS_PROTOCOL}));
  expect(again.setup).toEqual(pistols);again.setReady(true);expect(host.canStart()).toBe(true);
 });
 it('does not play against another version, and says whose page is old',()=>{
  const older=new VersusLink('ABC234',new FakeSocket(),()=>now);older.receive('{"t":"hello","role":"guest","peer":true}');
  older.receive('{"t":"go","map":"duel","v":1}');expect(older.status).toBe('outdated');expect(older.outdated).toBe('peer');expect(older.started).toBeNull();
  const silent=new VersusLink('ABC234',new FakeSocket(),()=>now);silent.receive('{"t":"hello","role":"host","peer":true}');
  vi.advanceTimersByTime(GREETING_LIMIT-1);expect(silent.status).toBe('paired');vi.advanceTimersByTime(1);expect(silent.status).toBe('outdated');
  const newer=new VersusLink('ABC234',new FakeSocket(),()=>now);newer.receive('{"t":"hello","role":"host","peer":true}');
  newer.receive(`{"t":"h","v":${VERSUS_PROTOCOL+1}}`);expect(newer.outdated).toBe('self');
 });
});

describe('1:1 connection',()=>{
 it('measures the round trip once a second, and a missing echo counts as delay',()=>{
  const {host,a}=room();a.other=null;const echo=()=>host.receive(JSON.stringify({t:'q',i:a.last('p').i}));
  expect(host.latency()).toBeNull();host.tick();now=80;echo();expect(host.latency()).toBe(80);
  host.tick();expect(a.sent.filter(x=>x.includes('"p"'))).toHaveLength(1);
  now=1000;host.tick();now=1100;echo();now=2000;host.tick();now=2060;echo();expect(host.latency()).toBe(80);
  now=3000;host.tick();now=3900;expect(host.latency()).toBe(900);
 });
 it('answers and takes only a few probes and ready messages a second',()=>{
  const {host,a}=room();a.other=null;const before=a.sent.length;
  for(let i=0;i<100;i++)host.receive(JSON.stringify({t:'p',i}));expect(a.sent.length-before).toBeLessThanOrEqual(6);
  let changes=0;host.onChange=()=>{changes++;};for(let i=0;i<100;i++)host.receive(JSON.stringify({t:'r',n:1,k:0,y:i%2}));expect(changes).toBeLessThanOrEqual(10);
  now=2000;host.receive(JSON.stringify({t:'p',i:7}));expect(a.last('q').i).toBe(7);
 });
 it('ends the match when the other player leaves, falls silent, or this connection breaks',()=>{
  const start=()=>{const r=room();r.guest.setReady(true);r.host.go();const seen:string[]=[];r.host.handlers={over:x=>seen.push(x)};return {...r,seen};};
  const left=start();left.host.receive('{"t":"peer","present":false}');expect(left.seen).toEqual(['opponent']);
  const silent=start();silent.a.other=null;now+=SILENCE_LIMIT;silent.host.tick();expect(silent.seen).toEqual([]);now+=1;silent.host.tick();
   silent.host.tick();expect(silent.seen).toEqual(['connection']);
  const broken=start();broken.a.onclose!();expect(broken.seen).toEqual(['connection']);expect(broken.host.status).toBe('closed');
 });
});

describe('1:1 rounds and results',()=>{
 function sides(setup:MatchSetup=DEFAULT_SETUP){
  const make=(role:'host'|'guest')=>{const sim=new Simulation('free','rifleA',{...DEFAULT_SETTINGS,practiceMap:setup.map}),feed={role,setup,last:null as never,
    sample(){return this.last;},present(){return !!this.last;}},opponent=new VersusOpponent(feed,sim.level!,()=>0);sim.attachVersus(opponent);sim.running=true;return {sim,feed,opponent};};
  const a=make('host'),b=make('guest');
  const share=(from:typeof a,to:typeof a)=>{const p=from.sim.movement.position;to.feed.last={life:from.opponent.life,position:{x:p.x,y:p.y,z:p.z},velocity:{x:0,y:0,z:0},yaw:0,pitch:0,crouch:0,
    alive:from.opponent.alive,playing:true,weapon:'rifleA',air:false} as never;};
  const tick=(n:number)=>{for(let i=0;i<n;i++){share(a,b);share(b,a);a.sim.step(1/120,emptyInput());b.sim.step(1/120,emptyInput());}};
  tick(2);return {a,b,tick};
 }
 it('a round where both fall counts for neither, on both sides',()=>{
  const {a,b,tick}=sides(),la=a.opponent.life,lb=b.opponent.life;
  a.sim.versusHit(150,la);b.sim.versusHit(150,lb);a.sim.versusOpponentDied(lb);b.sim.versusOpponentDied(la);
  for(const s of [a,b])expect(s.sim.duel!.live(s.sim.time)).toMatchObject({wins:0,losses:0,lastResult:'draw',between:true});
  tick(200);for(const s of [a,b]){expect(s.opponent.alive).toBe(true);expect(s.sim.snapshot().duel!.rounds).toEqual([]);}
 });
 it('ends at the rounds of the rules; anything shorter is void, not lost',()=>{
  const {a,b,tick}=sides({...DEFAULT_SETUP,first:3});
  for(let i=0;i<3;i++){expect(a.sim.completed).toBe(false);const life=b.opponent.life;b.sim.versusHit(150,life);a.sim.versusOpponentDied(life);
   if(i<2)expect(b.sim.versusReport()).toMatchObject({outcome:'void',reason:'quit',complete:false});tick(200);}
  expect(a.sim.completed).toBe(true);expect(a.sim.versusReport()).toMatchObject({outcome:'win',wins:3,firstTo:3});expect(b.sim.versusReport()).toMatchObject({outcome:'loss',losses:3});
  // A stalled screen still shows the last life when the next one falls: the win counts all the same, an old life does not.
  const slow=sides(),shown=slow.a.opponent.remoteLife;expect(slow.a.sim.versusOpponentDied(shown-1)).toBe(false);
  expect(slow.a.sim.versusOpponentDied(shown+1)).toBe(true);expect(slow.a.sim.duel!.live(slow.a.sim.time)).toMatchObject({wins:1,losses:0,between:true});
  // Saved before outcomes existed.
  expect(versusOutcome({role:'host',wins:2,losses:5,firstTo:5,complete:true})).toBe('loss');
 });
});

describe('1:1 rematch',()=>{
 const versus={...useVersus.getInitialState()},app=useApp.getState(),initialApp={...useApp.getInitialState()};
 afterEach(async()=>{useVersus.getState().leave();Object.assign(useVersus.getInitialState(),versus);useVersus.setState(versus);
   Object.assign(useApp.getInitialState(),initialApp);useApp.setState(app,true);
  vi.useRealTimers();await setLocale('ko');clearMissingTranslations();});
 const report=(outcome:'win'|'loss'|'void',wins=5,losses=3,setup:MatchSetup={...DEFAULT_SETUP}):VersusReport=>
  ({role:'host',wins,losses,firstTo:5,complete:outcome!=='void',outcome,...(outcome==='void'?{reason:'opponent' as const}:{}),setup});
 const session=(versus:VersusReport,id='x')=>({id,createdAt:Date.UTC(2026,11,24),versus,settings:{...DEFAULT_SETTINGS}}) as unknown as SessionData;
 const say=(m:object)=>useVersus.getState().link!.receive(JSON.stringify(m));
 function open(quick=false){const socket=new FakeSocket();setVersusLinkFactory(code=>new VersusLink(code,socket,()=>Date.now()));
  if(quick)useVersus.getState().findMatch();else useVersus.getState().create();
  say({t:'hello',role:'host',peer:true});say({t:'h',v:VERSUS_PROTOCOL});return socket;}
 const finish=(r:VersusReport)=>useApp.setState({screen:'results',result:session(r)});

 it('keeps the room and its score, and starts again once both ask',()=>{
  const socket=open();say({t:'r',n:1,k:0,y:1});useVersus.getState().go();expect(useApp.getState().screen).toBe('training');
  finish(report('win'));expect(socket.last('e')).toEqual({t:'e',n:1,w:5,l:3});expect(useVersus.getState()).toMatchObject({started:null,score:{wins:1,losses:0}});
  useVersus.getState().setReady(true);expect(useApp.getState().screen).toBe('results');say({t:'r',n:2,k:0,y:1});
  expect(useApp.getState().screen).toBe('training');expect(useVersus.getState().rematchUntil).toBeNull();
  finish(report('void',1,2));expect(useVersus.getState().score).toEqual({wins:1,losses:0});
  vi.advanceTimersByTime(REMATCH_WINDOW_MS-1);expect(useVersus.getState().link).not.toBeNull();vi.advanceTimersByTime(1);
  expect(useVersus.getState().link).toBeNull();expect(socket.readyState).toBe(3);
 });
 it('a quick match waits for both too, instead of starting by itself again',()=>{
  const socket=open(true);vi.advanceTimersByTime(3000);expect(useVersus.getState().started).not.toBeNull();
  finish(report('loss',2,5));say({t:'p',i:1});vi.advanceTimersByTime(10_000);expect(useVersus.getState().started).toBeNull();
  say({t:'r',n:2,k:0,y:1});useVersus.getState().setReady(true);expect(socket.last('go').n).toBe(2);expect(useVersus.getState().started).not.toBeNull();
 });
 it('leaving the results closes the room',()=>{
  const socket=open();say({t:'r',n:1,k:0,y:1});useVersus.getState().go();finish(report('win'));useApp.setState({screen:'menu'});
  expect(socket.readyState).toBe(3);expect(useVersus.getState().status).toBe('idle');
 });
 it('lends the weapon of the rules, refuses others during the match, and gives the own ones back',()=>{
  useApp.getState().setWeapon('rifleB');open();useVersus.getState().setSetup({arms:'same',map:'duel-mid'});expect(useVersus.getState().setup.gun).toBe('rifleB');
  useVersus.getState().setSetup({gun:'sheriff'});say({t:'r',n:1,k:2,y:1});
  const map=useApp.getState().settings.practiceMap;useVersus.getState().go();
  expect(useApp.getState()).toMatchObject({weapon:'sheriff'});expect(useApp.getState().settings.practiceMap).toBe('duel-mid');
  useApp.getState().setWeapon('operator');expect(useApp.getState().weapon).toBe('sheriff');
  finish(report('win'));expect(useApp.getState()).toMatchObject({weapon:'rifleB',primaryWeapon:'rifleB'});
  useApp.setState({screen:'menu'});expect(useApp.getState().settings.practiceMap).toBe(map);
 });
 it('counts the last 50 matches, without empty ones',()=>{
  const history=[session(report('void',0,0),'empty'),...Array.from({length:60},(_,i)=>session(report(i%2?'win':'loss'),`${i}`)),{id:'other'} as SessionData];
  const list=recentMatches(history);expect(list).toHaveLength(50);expect(list[0].id).toBe('0');
 });
 it('renders every state in English without missing text',async()=>{
  vi.useRealTimers();await setLocale('en');clearMissingTranslations();
  const render=(c:Parameters<typeof h>[0])=>{Object.assign(useVersus.getInitialState(),useVersus.getState());
   Object.assign(useApp.getInitialState(),useApp.getState());return renderToStaticMarkup(h(c));};
  open();const html=[render(VersusLobby)];
  useVersus.getState().setSetup({arms:'same',head:true});say({t:'r',n:1,k:1,y:1});useVersus.setState({latency:210});html.push(render(VersusLobby));
  useVersus.setState({role:'guest',ready:false});html.push(render(VersusLobby));useVersus.setState({ready:true,setup:pistols});html.push(render(VersusLobby));
  useVersus.setState({role:'host',ready:false});
  useVersus.getState().go();finish(report('win'));html.push(render(VersusRematch));
  useVersus.setState({peerReady:true});html.push(render(VersusRematch));useVersus.setState({ready:true});html.push(render(VersusRematch));
  useVersus.setState({quick:true});html.push(render(VersusRematch));useVersus.setState({quick:false});
  say({t:'peer',present:false});html.push(render(VersusRematch));
  useVersus.setState({status:'left'});html.push(render(VersusRematch));useVersus.setState({status:'closed'});html.push(render(VersusRematch));
  useVersus.getState().leave();html.push(render(VersusRematch));html.push(render(VersusRecord));
  useApp.setState({history:Array.from({length:12},(_,i)=>session(report((['win','loss','void'] as const)[i%3],2,3,pistols),`${i}`))});html.push(render(VersusRecord));
  for(const v of [1,VERSUS_PROTOCOL+1]){open();say({t:'h',v});say({t:'hello',role:'host',peer:true});useVersus.getState().link!.receive(JSON.stringify({t:'h',v}));html.push(render(VersusLobby));}
  for(const lastResult of ['win','loss','draw'] as const)html.push(renderToStaticMarkup(h(DuelHud,{live:{round:2,wins:1,losses:0,between:true,lastResult,resumeIn:1},
   versus:{waiting:false,opponentPaused:false,latency:210,setup:pistols}})));
  for(const reason of ['quit','opponent','connection'] as const)html.push(renderToStaticMarkup(h(VersusResult,{report:{...report('void'),reason}})));
  expect(missingTranslations()).toEqual([]);for(const page of html)expect(page.replace(/<[^>]*>/g,' ')).not.toMatch(/[가-힣]/);
  expect(html[1]).toContain('slow connection');expect(html[4]).toContain('Rematch');expect(html.join()).toContain('Please refresh this page');expect(html.join()).toContain('Ask them to refresh');
 });
});
