import {afterEach,describe,expect,it,vi} from 'vitest';
import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {useApp} from '../app/store';
import {setLocale,missingTranslations,clearMissingTranslations} from '../i18n/locale';
import {VERSUS_RELAY_URL,VersusLink,versusQueueURL} from '../versus/link';
import {activeVersusLink} from '../versus/active';
import {VersusOpponent} from '../versus/opponent';
import {parseRelayMessage,VERSUS_MAPS,VERSUS_PROTOCOL} from '../versus/protocol';
import {AUTO_START_MS,setVersusLinkFactory,useVersus} from '../versus/store';
import {VersusLobby} from '../ui/VersusLobby';
import {DuelHud} from '../ui/DuelReport';

// Quick match (open rooms): besides a party code, a player can ask the relay for any
// opponent. The relay pairs two waiting players (server/versus-relay), the one who waited
// longer hosts and starts on a random arena, and a quick-match room ends when either leaves.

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
  link.receive('{"t":"go","map":"duel-close","v":1}');expect(activeVersusLink('duel-close')).toBeNull();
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
  expect(opponent.live()).toEqual({waiting:true,opponentPaused:false});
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
  useVersus.getState().findMatch();useVersus.getState().link!.receive('{"t":"timeout"}');html.push(lobby());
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
  host.receive('{"t":"hello","role":"host","peer":true,"open":true}');
  expect(useVersus.getState().startsAt).not.toBeNull();expect(made[0].socket.sent).toEqual([]);
  vi.advanceTimersByTime(AUTO_START_MS-1);expect(made[0].socket.sent).toEqual([]);
  vi.advanceTimersByTime(1);
  const go=JSON.parse(made[0].socket.sent[0]);expect(go.t).toBe('go');expect(VERSUS_MAPS).toContain(go.map);
  expect(useVersus.getState().started).toBe(go.map);expect(useApp.getState().screen).toBe('training');
  expect(activeVersusLink(go.map)).toBe(host);
 });
 it('does not start when the opponent leaves during the countdown, and a guest never starts',()=>{
  vi.useFakeTimers();const made=fake();
  useVersus.getState().findMatch();const host=useVersus.getState().link!;
  host.receive('{"t":"hello","role":"host","peer":true,"open":true}');host.receive('{"t":"peer","present":false}');
  vi.advanceTimersByTime(AUTO_START_MS*2);expect(made[0].socket.sent).toEqual([]);expect(useVersus.getState().notice).toContain('상대가 나갔습니다');
  useVersus.getState().findMatch();useVersus.getState().link!.receive('{"t":"hello","role":"guest","peer":true,"open":true}');
  vi.advanceTimersByTime(AUTO_START_MS*2);expect(made[1].socket.sent).toEqual([]);expect(useVersus.getState().startsAt).toBeNull();
 });
});
