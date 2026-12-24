import {afterEach,describe,expect,it,vi} from 'vitest';
import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {useApp} from '../app/store';
import {setLocale,missingTranslations,clearMissingTranslations} from '../i18n/locale';
import {VERSUS_RELAY_URL,VersusLink,versusQueueURL} from '../versus/link';
import {activeVersusLink} from '../versus/active';
import {VersusOpponent} from '../versus/opponent';
import {parseRelayMessage,VERSUS_MAPS,VERSUS_PROTOCOL} from '../versus/protocol';
import {quickSetup} from '../versus/rules';
import {AUTO_START_MS,ONLINE_BUSY_ERROR,REQUEUE_DELAY_MS,SEARCH_LIMIT_MS,onlineBusy,setVersusLinkFactory,useVersus} from '../versus/store';
import {QuickMatchBadge,QuickMatchPanel} from '../ui/QuickMatchStatus';
import {VersusLobby} from '../ui/VersusLobby';
import {DuelHud} from '../ui/DuelReport';

// Quick match (open rooms): besides a party code, a player can ask the relay for any
// opponent. The relay pairs two waiting players (server/versus-relay), the one who waited
// longer hosts and starts on a random arena, and a quick-match room ends when either leaves.

const HELLO='{"t":"h","v":2}',go=(map:'duel'|'duel-close')=>JSON.stringify({t:'go',v:2,n:1,setup:quickSetup(map)});
class FakeSocket{readyState=1;sent:string[]=[];onopen=null;onmessage=null;onclose:(()=>void)|null=null;onerror=null;
 send(text:string){this.sent.push(text);}close(){this.readyState=3;}}

describe('quick match protocol',()=>{
 it('asks the relay line for this protocol version',()=>{
  expect(versusQueueURL()).toBe(`${VERSUS_RELAY_URL}/api/versus?queue=1&v=${VERSUS_PROTOCOL}`);
  expect(versusQueueURL('ws://localhost:8080/')).toBe(`ws://localhost:8080/api/versus?queue=1&v=${VERSUS_PROTOCOL}`);
 });
 it('reads the relay messages of the line',()=>{
  expect(parseRelayMessage('{"t":"queued"}')).toEqual({t:'queued'});
  expect(parseRelayMessage('{"t":"timeout"}')).toEqual({t:'timeout'});
  expect(parseRelayMessage('{"t":"hello","role":"host","peer":true,"open":true}')).toEqual({t:'hello',role:'host',peer:true,open:true});
  expect(parseRelayMessage('{"t":"hello","role":"host","peer":true,"open":"yes"}')).toEqual({t:'hello',role:'host',peer:true});
 });
});

describe('quick match link',()=>{
 it('searches, pairs, and ends for good when the other player leaves',()=>{
  const socket=new FakeSocket(),link=new VersusLink(null,socket,()=>0);
  expect(link.quick).toBe(true);expect(link.code).toBeNull();
  link.receive('{"t":"queued"}');expect(link.status).toBe('searching');
  link.receive('{"t":"hello","role":"guest","peer":true,"open":true}');expect(link.status).toBe('paired');expect(link.role).toBe('guest');
  link.receive(HELLO);link.receive(go('duel-close'));expect(activeVersusLink('duel-close')).toBeNull();
  link.receive('{"t":"peer","present":false}');expect(link.status).toBe('left');expect(link.gone()).toBe(true);expect(link.peer).toBe(false);
  // The relay then closes the socket; the link stays "left" so the player is told why.
  socket.onclose?.();expect(link.status).toBe('left');
 });
 it('tells the player when nobody came',()=>{
  const socket=new FakeSocket(),link=new VersusLink(null,socket,()=>0);
  link.receive('{"t":"queued"}');link.receive('{"t":"timeout"}');socket.onclose?.();expect(link.status).toBe('timeout');
 });
 it('keeps a party room waiting for a rejoin, as before',()=>{
  const link=new VersusLink('ABC234',new FakeSocket(),()=>0);expect(link.quick).toBe(false);
  link.receive('{"t":"hello","role":"host","peer":true}');link.receive('{"t":"peer","present":false}');
  expect(link.status).toBe('waiting');expect(link.gone()).toBe(false);
 });
 it('shows in the match HUD that the opponent left',async()=>{
  const link=new VersusLink(null,new FakeSocket(),()=>0);
  link.receive('{"t":"hello","role":"host","peer":true,"open":true}');
  const opponent=new VersusOpponent(link,{angles:[],spawn:{x:0,y:0,z:0}} as never,()=>0);
  expect(opponent.live()).toMatchObject({waiting:true,opponentPaused:false,latency:null});expect(opponent.live().opponentLeft).toBeUndefined();
  link.receive('{"t":"peer","present":false}');
  const live=opponent.live();expect(live.opponentLeft).toBe(true);
  await setLocale('en');clearMissingTranslations();
  const html=renderToStaticMarkup(h(DuelHud,{live:{round:2,wins:1,losses:0,between:false,lastResult:null,resumeIn:0},versus:live}));
  expect(html).toContain('Your opponent left');expect(missingTranslations()).toEqual([]);
  await setLocale('ko');
 });
});

describe('quick match lobby',()=>{
 const initial={...useVersus.getInitialState()},app=useApp.getState();
 afterEach(async()=>{vi.useRealTimers();useVersus.getState().leave();Object.assign(useVersus.getInitialState(),initial);useVersus.setState(initial);useApp.setState(app,true);
  await setLocale('ko');clearMissingTranslations();});
 const lobby=()=>{Object.assign(useVersus.getInitialState(),useVersus.getState());return renderToStaticMarkup(h(VersusLobby));};
 const fake=()=>{const made:{code:string|null;socket:FakeSocket}[]=[];
  setVersusLinkFactory(code=>{const socket=new FakeSocket();made.push({code,socket});return new VersusLink(code,socket,()=>0);});return made;};

 it('renders the search, the match found and the endings in English without missing text',async()=>{
  await setLocale('en');clearMissingTranslations();const made=fake();
  const html=[lobby()];
  useVersus.getState().findMatch();expect(made[0].code).toBeNull();expect(useVersus.getState().quick).toBe(true);
  const link=useVersus.getState().link!;html.push(lobby());
  link.receive('{"t":"queued"}');html.push(lobby());
  useVersus.setState({searchSince:Date.now()-45000});html.push(lobby());
  link.receive('{"t":"hello","role":"guest","peer":true,"open":true}');html.push(lobby());
  link.receive('{"t":"peer","present":false}');html.push(lobby());
  // The relay's queue timeout only ends the search once it has run for the whole limit.
  useVersus.getState().findMatch();useVersus.setState({searchSince:Date.now()-SEARCH_LIMIT_MS});useVersus.getState().link!.receive('{"t":"timeout"}');html.push(lobby());
  expect(missingTranslations()).toEqual([]);
  expect(html[0]).toContain('Quick match');expect(html[0]).toContain('Create room');
  expect(html[2]).toContain('Looking for an opponent');expect(html[2]).toContain('Cancel search');
  expect(html[3]).toContain('invite a friend');
  expect(html[4]).toContain('Opponent found');
  expect(html[5]).toContain('Your opponent left. You can search again.');expect(html[5]).toContain('Quick match');
  expect(html[6]).toContain('Nobody else is searching right now');
 });
 it('cancelling a search closes the socket and leaves the line',()=>{
  const made=fake();useVersus.getState().findMatch();useVersus.getState().link!.receive('{"t":"queued"}');
  useVersus.getState().leave();expect(made[0].socket.readyState).toBe(3);expect(useVersus.getState().status).toBe('idle');expect(useVersus.getState().quick).toBe(false);
 });
 it('the host starts the match by itself on a duel arena; the guest waits for it',()=>{
  vi.useFakeTimers();const made=fake();
  useVersus.getState().findMatch();const host=useVersus.getState().link!;
  host.receive('{"t":"hello","role":"host","peer":true,"open":true}');host.receive(HELLO);
  expect(useVersus.getState().startsAt).not.toBeNull();expect(made[0].socket.sent).toEqual([HELLO]);
  vi.advanceTimersByTime(AUTO_START_MS-1);expect(made[0].socket.sent).toEqual([HELLO]);
  vi.advanceTimersByTime(1);
  const start=JSON.parse(made[0].socket.sent[1]);expect(start.t).toBe('go');expect(VERSUS_MAPS).toContain(start.setup.map);expect(start.setup).toEqual(quickSetup(start.setup.map));
  expect(useVersus.getState().started).toBe(start.setup.map);expect(useApp.getState().screen).toBe('training');
  expect(activeVersusLink(start.setup.map)).toBe(host);
 });
 it('does not start when the opponent leaves during the countdown, and a guest never starts',()=>{
  vi.useFakeTimers();const made=fake();
  useVersus.getState().findMatch();const host=useVersus.getState().link!;
  host.receive('{"t":"hello","role":"host","peer":true,"open":true}');host.receive('{"t":"peer","present":false}');
  vi.advanceTimersByTime(AUTO_START_MS*2);expect(made[0].socket.sent).toEqual([HELLO]);expect(useVersus.getState().notice).toContain('상대가 나갔습니다');
  useVersus.getState().findMatch();useVersus.getState().link!.receive('{"t":"hello","role":"guest","peer":true,"open":true}');
  // The guest sees the same countdown but never sends the start itself.
  useVersus.getState().link!.receive(HELLO);
  expect(useVersus.getState().startsAt).not.toBeNull();vi.advanceTimersByTime(AUTO_START_MS*2);expect(made[1].socket.sent).toEqual([HELLO]);
 });

 it('keeps searching across the relay timeout, with the same clock, until the limit',()=>{
  vi.useFakeTimers();const made=fake();
  useVersus.getState().findMatch();const since=Date.now()-60_000;useVersus.setState({searchSince:since});
  useVersus.getState().link!.receive('{"t":"queued"}');useVersus.getState().link!.receive('{"t":"timeout"}');made[0].socket.onclose?.();
  expect(useVersus.getState().status).toBe('searching');expect(useVersus.getState().notice).toBe('');expect(made).toHaveLength(1);
  vi.advanceTimersByTime(REQUEUE_DELAY_MS);
  expect(made).toHaveLength(2);expect(made[1].code).toBeNull();expect(made[0].socket.readyState).toBe(3);
  expect(useVersus.getState().searchSince).toBe(since);expect(useVersus.getState().quick).toBe(true);
  // Cancelling during the pause stops the next ask.
  useVersus.getState().link!.receive('{"t":"timeout"}');useVersus.getState().leave();vi.advanceTimersByTime(REQUEUE_DELAY_MS*4);expect(made).toHaveLength(2);
 });
 it('keeps the search when the player goes to train or leaves a training, and pressing again does not restart it',()=>{
  const made=fake();useVersus.getState().findMatch();useVersus.getState().link!.receive('{"t":"queued"}');
  useApp.setState({screen:'training'});useApp.setState({screen:'menu'});useApp.setState({screen:'training'});
  expect(useVersus.getState().status).toBe('searching');expect(made[0].socket.readyState).toBe(1);
  useVersus.getState().findMatch();expect(made).toHaveLength(1);
 });
 it('refuses a quick match while a 1:1 room is open or a match is on',()=>{
  const made=fake();useVersus.getState().create();useVersus.getState().link!.receive('{"t":"hello","role":"host","peer":false}');
  expect(onlineBusy(useVersus.getState())).toBe(true);
  useVersus.getState().findMatch();expect(made).toHaveLength(1);expect(useVersus.getState().error).toBe(ONLINE_BUSY_ERROR);expect(useVersus.getState().quick).toBe(false);
  useVersus.getState().leave();expect(onlineBusy(useVersus.getState())).toBe(false);
  useVersus.getState().findMatch();const quick=useVersus.getState().link!;expect(onlineBusy(useVersus.getState())).toBe(false);
  quick.receive('{"t":"hello","role":"guest","peer":true,"open":true}');quick.receive(HELLO);quick.receive(go('duel'));
  expect(onlineBusy(useVersus.getState())).toBe(true);useVersus.getState().findMatch();expect(made).toHaveLength(2);
  // Once the opponent has left, the match is over and a new search may start.
  quick.receive('{"t":"peer","present":false}');expect(onlineBusy(useVersus.getState())).toBe(false);
 });
 it('shows the background search in the pause menu and the training HUD in English without missing text',async()=>{
  await setLocale('en');clearMissingTranslations();const made=fake();
  // Server rendering reads the store's initial state, so copy the live one in first, as lobby() does.
  const render=()=>{Object.assign(useVersus.getInitialState(),useVersus.getState());
   return renderToStaticMarkup(h('div',null,h(QuickMatchPanel),h(QuickMatchBadge,{cancel:true})));};
  const html=[render()];
  useVersus.getState().findMatch();html.push(render());
  useVersus.getState().link!.receive('{"t":"queued"}');html.push(render());
  useVersus.getState().link!.receive('{"t":"hello","role":"host","peer":true,"open":true}');html.push(render());
  useVersus.getState().leave();useVersus.getState().create();useVersus.getState().link!.receive('{"t":"hello","role":"host","peer":false}');html.push(render());
  useVersus.getState().findMatch();html.push(render());
  useVersus.getState().leave();useVersus.getState().findMatch();
  useVersus.getState().link!.receive('{"t":"hello","role":"guest","peer":true,"open":true}');useVersus.getState().link!.receive(HELLO);
  useVersus.getState().link!.receive(go('duel'));html.push(render());
  expect(missingTranslations()).toEqual([]);expect(made).toHaveLength(3);
  expect(html[0]).toContain('Quick match');expect(html[0]).toContain('Keep training');expect(html[0]).not.toContain('Searching for a match');
  expect(html[1]).toContain('Connecting to the quick match server');
  expect(html[2]).toContain('Searching for a match');expect(html[2]).toContain('Cancel search');
  expect(html[3]).toContain('Opponent found');expect(html[3]).toContain('until you enter the arena');expect(html[3]).not.toContain('Cancel search');
  expect(html[4]).toContain('in a 1:1 room');expect(html[4]).not.toContain('Searching for a match');
  expect(html[5]).toContain('during a 1:1 match');expect(html[5]).toContain('role="alert"');
  expect(html[6]).toContain('during a 1:1 match');expect(html[6]).not.toContain('Searching for a match');
 });
});
