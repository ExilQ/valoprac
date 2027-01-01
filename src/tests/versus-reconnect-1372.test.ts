import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {ALIVE_LIMIT,AWAY_LIMIT,RECONNECT_DELAYS,RECONNECT_WINDOW,SILENCE_LIMIT,VersusLink,versusResumeURL} from '../versus/link';
import {parseRelayMessage} from '../versus/protocol';

// 13.72 real-time 1:1 auto-reconnect: a page whose connection breaks comes back into its seat
// and its match; the other player waits for it; what may have been missed is sent again once.

const TOKEN='0f8fad5b-d9cb-469f-a165-70867728950e';
class FakeSocket{readyState=1;sent:string[]=[];closedWith:number|null=null;
 onopen:((e:Event)=>void)|null=null;onmessage:((e:MessageEvent)=>void)|null=null;onclose:((e:CloseEvent)=>void)|null=null;onerror:((e:Event)=>void)|null=null;
 constructor(readonly url=''){}
 send(text:string){this.sent.push(text);}close(code=1000){this.readyState=3;this.closedWith=code;}
 /** The network or the relay ended this socket. */
 drop(code=1006){this.readyState=3;this.onclose?.({code} as CloseEvent);}
 hear(m:object){this.onmessage?.({data:JSON.stringify(m)} as MessageEvent);}
 kinds(){return this.sent.map(t=>JSON.parse(t).t);}
}
const say=(m:object)=>JSON.stringify(m);
/** A host in a started party match on a relay that keeps seats, with every socket it dials. */
function match({token=TOKEN as string|null}={}){
 const clock={t:0},first=new FakeSocket(),sockets=[first],ended:string[]=[],deaths:number[]=[];
 const link=new VersusLink('ABC234',first,()=>clock.t,url=>{const s=new FakeSocket(url);sockets.push(s);return s;});
 link.handlers={over:r=>ended.push(r),died:m=>deaths.push(m.l)};
 first.hear({t:'hello',role:'host',peer:true,...(token?{token}:{})});first.hear({t:'h',v:2});first.hear({t:'r',n:1,k:0,y:1});
 expect(link.go()).toBe(true);
 return {clock,sockets,link,ended,deaths,last:()=>sockets.at(-1)!};
}

beforeEach(()=>{vi.useFakeTimers();});
afterEach(()=>{vi.useRealTimers();});

describe('13.72 relay messages',()=>{
 it('reads the seat token, a resumed greeting and the other player away or back',()=>{
  expect(parseRelayMessage(say({t:'hello',role:'guest',peer:true,token:TOKEN,resumed:true,away:true}))).toEqual({t:'hello',role:'guest',peer:true,token:TOKEN,resumed:true,away:true});
  expect(parseRelayMessage(say({t:'hello',role:'guest',peer:true,token:'not a token'}))).toEqual({t:'hello',role:'guest',peer:true});
  expect(parseRelayMessage(say({t:'peer',present:false,away:true}))).toEqual({t:'peer',present:false,away:true});
  expect(parseRelayMessage(say({t:'peer',present:true,back:true}))).toEqual({t:'peer',present:true,back:true});
  expect(parseRelayMessage(say({t:'peer',present:true,away:true}))).toEqual({t:'peer',present:true});
  expect(parseRelayMessage('{"t":"z"}')).toEqual({t:'z'});
  expect(versusResumeURL(TOKEN,'wss://relay.example/')).toBe(`wss://relay.example/api/versus?resume=${TOKEN}`);
 });
 it('asks the relay for a seat token when it opens a room or searches',()=>{
  const urls:string[]=[];const dial=(url:string)=>{urls.push(url);return new FakeSocket(url);};
  new VersusLink('ABC234',undefined,()=>0,dial).close();new VersusLink(null,undefined,()=>0,dial).close();
  expect(urls[0]).toMatch(/\?room=ABC234&r=1$/);expect(urls[1]).toMatch(/\?queue=1&v=\d+&r=1$/);
 });
});

describe('13.72 coming back after a broken connection',()=>{
 it('keeps the match, dials back with the token and carries on where it was',()=>{
  const {link,sockets,ended,last}=match();
  sockets[0].drop();
  expect(link.rejoining()).toBe(true);expect(link.started).not.toBeNull();expect(ended).toEqual([]);expect(link.lost()).toBe(false);
  vi.advanceTimersByTime(RECONNECT_DELAYS[0]);
  expect(last().url).toBe(versusResumeURL(TOKEN));
  last().hear({t:'hello',role:'host',peer:true,token:TOKEN,resumed:true});
  expect(link.rejoining()).toBe(false);expect(link.status).toBe('paired');expect(link.started).not.toBeNull();expect(link.compatible).toBe(true);
  // The start of the match is sent again; a guest already in it ignores it.
  expect(last().kinds()).toContain('go');
  link.close();
 });
 it('sends its last death again after coming back, and the other side counts it once',()=>{
  const {link,sockets,deaths,last}=match();
  // The death was sent into a connection that was already dead.
  sockets[0].readyState=3;link.send({t:'k',l:2});sockets[0].drop();
  vi.advanceTimersByTime(RECONNECT_DELAYS[0]);
  last().hear({t:'hello',role:'host',peer:true,token:TOKEN,resumed:true});
  expect(last().sent.map(t=>JSON.parse(t))).toContainEqual({t:'k',l:2});
  last().hear({t:'k',l:3});last().hear({t:'k',l:3});expect(deaths).toEqual([3]);
  link.close();
 });
 it('waits longer between tries and gives up once the window is over',()=>{
  const {link,sockets,ended,clock}=match();
  sockets[0].drop();
  let elapsed=0;
  for(let i=0;elapsed<RECONNECT_WINDOW;i++){const wait=RECONNECT_DELAYS[Math.min(i,RECONNECT_DELAYS.length-1)];
   clock.t+=wait;elapsed+=wait;vi.advanceTimersByTime(wait);
   const s=sockets.at(-1)!;if(s!==sockets[0]&&s.readyState===1)s.drop();}
  expect(sockets.length).toBeGreaterThan(4);
  expect(link.rejoining()).toBe(false);expect(link.status).toBe('closed');expect(ended).toEqual(['connection']);
 });
 it('does not come back after the relay said the seat is gone, or after leaving on purpose',()=>{
  const gone=match();gone.sockets[0].drop(4002);expect(gone.link.status).toBe('closed');expect(gone.ended).toEqual(['connection']);
  const lost=match();lost.sockets[0].drop();vi.advanceTimersByTime(RECONNECT_DELAYS[0]);lost.last().drop(4004);
  expect(lost.link.status).toBe('closed');
  const left=match();left.link.close();vi.advanceTimersByTime(RECONNECT_WINDOW);expect(left.sockets.length).toBe(1);
 });
 it('ends as before on a relay that hands out no token',()=>{
  const {link,sockets,ended}=match({token:null});
  sockets[0].drop();expect(link.status).toBe('closed');expect(ended).toEqual(['connection']);
  vi.advanceTimersByTime(RECONNECT_WINDOW);expect(sockets.length).toBe(1);
 });
 it('notices a connection that stopped answering without closing, and comes back',()=>{
  const {link,sockets,clock,last}=match();
  clock.t=1000;link.tick();expect(sockets[0].sent).toContain('{"t":"z"}');
  sockets[0].hear({t:'z'});clock.t=2000;link.tick();
  clock.t+=ALIVE_LIMIT+1;link.tick();
  expect(link.rejoining()).toBe(true);expect(sockets[0].closedWith).toBe(4000);
  vi.advanceTimersByTime(RECONNECT_DELAYS[0]);expect(last().url).toBe(versusResumeURL(TOKEN));
  link.close();
 });
});

describe('13.72 the other player away',()=>{
 it('waits for it instead of ending the match, and sends again what it may have missed',()=>{
  const {link,sockets,ended,clock}=match();
  sockets[0].hear({t:'peer',present:false,away:true});
  expect(link.away()).toBe(true);expect(link.peer).toBe(true);expect(ended).toEqual([]);
  clock.t+=SILENCE_LIMIT+1;link.tick();expect(ended).toEqual([]);
  const before=sockets[0].sent.length;
  sockets[0].hear({t:'peer',present:true,back:true});
  expect(link.away()).toBe(false);expect(link.compatible).toBe(true);
  expect(sockets[0].sent.slice(before).map(t=>JSON.parse(t).t)).toContain('go');
  link.close();
 });
 it('ends the match once the relay lets the seat go, or the wait is too long',()=>{
  const released=match();released.sockets[0].hear({t:'peer',present:false,away:true});released.sockets[0].hear({t:'peer',present:false});
  expect(released.ended).toEqual(['opponent']);expect(released.link.away()).toBe(false);
  const slow=match();slow.sockets[0].hear({t:'peer',present:false,away:true});slow.clock.t+=AWAY_LIMIT+1;slow.link.tick();
  expect(slow.ended).toEqual(['connection']);
  released.link.close();slow.link.close();
 });
 it('a death from the last match is not sent again into the next one',()=>{
  const {link,sockets,last}=match();
  link.send({t:'k',l:4});link.finish(1,0);
  sockets[0].hear({t:'r',n:2,k:0,y:1});expect(link.go()).toBe(true);
  sockets[0].drop();vi.advanceTimersByTime(RECONNECT_DELAYS[0]);last().hear({t:'hello',role:'host',peer:true,token:TOKEN,resumed:true});
  expect(last().kinds()).not.toContain('k');
  link.close();
 });
});

describe('13.74 review fixes',()=>{
 /** A host in a party room with a ready guest, before any match. */
 function lobby(){
  const clock={t:0},first=new FakeSocket(),sockets=[first];
  const link=new VersusLink('ABC234',first,()=>clock.t,url=>{const s=new FakeSocket(url);sockets.push(s);return s;});
  first.hear({t:'hello',role:'host',peer:true,token:TOKEN});first.hear({t:'h',v:2});first.hear({t:'r',n:1,k:0,y:1});
  return {clock,sockets,link,last:()=>sockets.at(-1)!};
 }
 it('starts no match while reconnecting, and never sends a start that did not go out',()=>{
  const {link,sockets,last}=lobby();
  // The connection is already dead but has not said so: the start cannot go out.
  sockets[0].readyState=3;expect(link.go()).toBe(false);expect(link.match).toBe(0);
  sockets[0].drop();expect(link.canStart()).toBe(false);expect(link.go()).toBe(false);
  vi.advanceTimersByTime(RECONNECT_DELAYS[0]);last().hear({t:'hello',role:'host',peer:true,token:TOKEN,resumed:true});
  expect(last().kinds()).not.toContain('go');expect(link.match).toBe(0);
  expect(link.go()).toBe(true);expect(link.match).toBe(1);
  link.close();
 });
 it('does not start while the guest is away either',()=>{
  const {link,sockets}=lobby();
  sockets[0].hear({t:'peer',present:false,away:true});expect(link.canStart()).toBe(false);
  sockets[0].hear({t:'peer',present:true,back:true});expect(link.canStart()).toBe(true);
  link.close();
 });
 it('gives up on a try that stays connecting, or connected with no greeting, once the window ends',()=>{
  const {link,sockets,clock,last}=lobby();
  sockets[0].drop();vi.advanceTimersByTime(RECONNECT_DELAYS[0]);
  // The try opens and the relay never greets it.
  clock.t=RECONNECT_WINDOW-1;link.tick();expect(link.rejoining()).toBe(true);
  clock.t=RECONNECT_WINDOW+1;link.tick();
  expect(link.rejoining()).toBe(false);expect(link.status).toBe('closed');expect(last().closedWith).toBe(4000);
 });
});

describe('13.76 review fixes',()=>{
 it('a guest keeps its match number when the host sends the rules of the last match again after a reconnect',()=>{
  const clock={t:0},first=new FakeSocket(),sockets=[first];
  const link=new VersusLink('ABC234',first,()=>clock.t,url=>{const s=new FakeSocket(url);sockets.push(s);return s;});
  const setup={...link.setup},rules={t:'u',k:1,n:0,setup};
  first.hear({t:'hello',role:'guest',peer:true,token:TOKEN});first.hear({t:'h',v:2});first.hear(rules);
  expect(link.setReady(true)).toBe(true);first.hear({t:'go',v:2,n:1,setup});expect(link.match).toBe(1);
  // The host's page comes back and sends again the rules it offered before this match.
  first.hear({t:'peer',present:false,away:true});first.hear({t:'peer',present:true,back:true});first.hear(rules);
  link.finish(3,1);expect(link.match).toBe(1);
  // Ready for the next match counts for match 2, which the host takes.
  expect(link.setReady(true)).toBe(true);expect(JSON.parse(first.sent.at(-1)!)).toMatchObject({t:'r',n:2,k:1,y:1});
  link.close();
 });
});
