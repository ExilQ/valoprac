import {afterEach,describe,expect,it} from 'vitest';
import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {useApp} from '../app/store';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {ALL_WEAPONS} from '../config/weapons';
import {DEFAULT_WARMUP_OPTIONS} from '../training/exercises/types';
import {validateSessionOptions} from '../training/platform/SessionOptions';
import {setLocale,missingTranslations,clearMissingTranslations} from '../i18n/locale';
import {ChallengeInvite,ChallengeShare,useChallenge} from '../ui/ChallengeCard';
import {
 CHALLENGE_PREFIX,challengeCodeFromHash,challengeFromSession,challengeURL,compareWithChallenge,decodeChallenge,encodeChallenge,
} from '../training/challenge/challenge';
import type {SessionData,Settings} from '../engine/types';

// 13.10 content: a finished session can be sent to a friend as a link that carries the drill
// conditions and the score. The link keeps everything in the fragment, copies no personal
// preference, and the friend's result screen says who won.
const isWeapon=(id:string)=>Object.hasOwn(ALL_WEAPONS,id);
function session(patch:Partial<Settings>={},score:{eliminations:number;headshotAccuracy:number}={eliminations:12,headshotAccuracy:41.66},options={}):SessionData{
 const s=new Simulation('precision','rifleA',{...DEFAULT_SETTINGS,duration:60,...patch},options).snapshot();
 return {...s,duration:60,summary:{...s.summary,...score}};
}
const initial={...useApp.getInitialState()};
function present(challenge:ReturnType<typeof challengeFromSession>){Object.assign(useChallenge.getInitialState(),{challenge,error:''});useChallenge.setState({challenge,error:''});}
afterEach(async()=>{Object.assign(useApp.getInitialState(),initial);useApp.setState(initial);present(null);
 await setLocale('ko');clearMissingTranslations();});

describe('13.10 friend challenges',()=>{
 it('round-trips the drill and score through a fragment-only link',()=>{
  const source=session({practiceMap:'range',targetCount:5,seed:77,sensitivity:0.9,fov:90,crosshairColor:'#00ff00'});
  const challenge=challengeFromSession(source)!;
  const url=new URL(challengeURL(challenge)!);
  expect(url.origin+url.pathname).toBe('https://valoprac.trade/');expect(url.search).toBe('');
  const code=challengeCodeFromHash(url.hash)!;expect(code.startsWith(CHALLENGE_PREFIX)).toBe(true);
  const decoded=decodeChallenge(code,isWeapon,DEFAULT_SETTINGS);
  expect(decoded.mode).toBe('precision');expect(decoded.weapon).toBe('rifleA');
  expect(decoded.settings).toMatchObject({practiceMap:'range',targetCount:5,seed:77,duration:60});
  expect(decoded.score).toEqual({headshotAccuracy:41.7,eliminations:12,duration:60});
 });
 it('never carries personal preferences',()=>{
  const decoded=decodeChallenge(encodeChallenge(challengeFromSession(session({sensitivity:0.9,dpi:1600,fov:90,crosshairColor:'#00ff00'}))!),isWeapon,DEFAULT_SETTINGS);
  for(const key of ['sensitivity','dpi','fov','crosshairColor','bindings','crosshairAdvanced','graphicsPreset','volume','movementTools'])expect(Object.hasOwn(decoded.settings,key)).toBe(false);
 });
 it('keeps one-minute task options so the friend runs the same task',()=>{
  const decoded=decodeChallenge(encodeChallenge(challengeFromSession(session({},undefined,{exercise:DEFAULT_WARMUP_OPTIONS}))!),isWeapon,DEFAULT_SETTINGS);
  expect(validateSessionOptions(decoded.options)).toEqual(validateSessionOptions({exercise:DEFAULT_WARMUP_OPTIONS}));
 });
 it('rejects tampered or foreign codes',()=>{
  const good=encodeChallenge(challengeFromSession(session())!);
  const forge=(value:unknown)=>CHALLENGE_PREFIX+btoa(JSON.stringify(value)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  const base={v:1,m:'precision',w:'rifleA',s:{},r:{headshotAccuracy:10,eliminations:1,duration:60}};
  for(const code of ['VP-S1.abc',good+'!',forge({...base,v:2}),forge({...base,m:'teleport'}),forge({...base,w:'railgun'}),forge({...base,r:{...base.r,headshotAccuracy:101}}),
   CHALLENGE_PREFIX+btoa('{"__proto__":{"x":1},"v":1}'),CHALLENGE_PREFIX+'A'.repeat(7000)])expect(()=>decodeChallenge(code,isWeapon,DEFAULT_SETTINGS)).toThrow();
  const wrongTypes=decodeChallenge(forge({...base,s:{targetCount:'99',practiceMap:7,seed:Infinity,duration:30}}),isWeapon,DEFAULT_SETTINGS);
  expect(wrongTypes.settings).toEqual({duration:30});
 });
 it('decides the winner by eliminations, then headshot accuracy, only for the same drill length',()=>{
  const sent=challengeFromSession(session({},{eliminations:12,headshotAccuracy:40}))!;
  expect(compareWithChallenge(session({},{eliminations:13,headshotAccuracy:10}),sent)).toBe('win');
  expect(compareWithChallenge(session({},{eliminations:11,headshotAccuracy:90}),sent)).toBe('loss');
  expect(compareWithChallenge(session({},{eliminations:12,headshotAccuracy:40.04}),sent)).toBe('tie');
  expect(compareWithChallenge(session({},{eliminations:12,headshotAccuracy:45}),sent)).toBe('win');
  expect(compareWithChallenge({...session(),duration:120},sent)).toBe('different');
 });
 it('renders the invitation and the comparison in English without missing text',async()=>{
  const sent=challengeFromSession(session({},{eliminations:12,headshotAccuracy:40}))!;
  present(sent);
  await setLocale('en');clearMissingTranslations();
  const invite=renderToStaticMarkup(h(ChallengeInvite));
  expect(invite).toContain('A friend sent you a challenge');expect(invite).toContain('Take the challenge');
  expect(renderToStaticMarkup(h(ChallengeShare,{session:session({},{eliminations:13,headshotAccuracy:20})}))).toContain('Challenge won!');
  present(null);
  expect(renderToStaticMarkup(h(ChallengeShare,{session:session()}))).toContain('Send challenge');
  expect(missingTranslations()).toEqual([]);
 });
});
