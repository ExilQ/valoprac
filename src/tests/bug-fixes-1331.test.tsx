import {afterEach,describe,expect,it,vi} from 'vitest';
import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {useApp} from '../app/store';
import {DEFAULT_SETTINGS} from '../config/settings';
import {ALL_WEAPONS} from '../config/weapons';
import {finishedNumber,typedNumber} from '../components/utility/NumberInput';
import {Simulation} from '../engine/simulation/Simulation';
import {challengeFromSession,compareWithChallenge,decodeChallenge,encodeChallenge} from '../training/challenge/challenge';
import {DEFAULT_WARMUP_OPTIONS} from '../training/exercises/types';
import type {SimulationOptions} from '../training/platform/SessionOptions';
import {VersusLink} from '../versus/link';
import {setVersusLinkFactory,useVersus} from '../versus/store';
import {DuelHud} from '../ui/DuelReport';
import {clearMissingTranslations,missingTranslations,setLocale} from '../i18n/locale';
import type {SessionData,Settings} from '../engine/types';

const exercise:SimulationOptions={exercise:DEFAULT_WARMUP_OPTIONS};
const initialApp={...useApp.getInitialState()},initialVersus={...useVersus.getInitialState()};
afterEach(async()=>{useVersus.setState(initialVersus);useApp.setState(initialApp);vi.unstubAllGlobals();await setLocale('ko');clearMissingTranslations();});

describe('13.31 number fields',()=>{
  it('stores a number only once it is complete and in range',()=>{
    expect(['0','0.','0.4','0.42'].map(text=>typedNumber(text,.01,5))).toEqual([null,null,.4,.42]);
    expect(['1','16','160','1600'].map(text=>typedNumber(text,100,32000))).toEqual([null,null,160,1600]);
    for(const text of ['','-','abc'])expect(typedNumber(text,0,10)).toBeNull();
  });
  it('moves a finished number into range and leaves a blank field alone',()=>{
    expect(finishedNumber('50',100,32000)).toBe(100);
    expect(finishedNumber('99999',100,32000)).toBe(32000);
    expect(finishedNumber('',100,32000)).toBeNull();
  });
});

describe('13.31 borrowed settings',()=>{
  const own:Partial<Settings>={practiceMap:'complex',targetCount:7,duration:180};
  function memory(){const saved=new Map<string,string>();vi.stubGlobal('localStorage',{
    getItem:(k:string)=>saved.get(k)??null,
    setItem:(k:string,v:string)=>void saved.set(k,v),removeItem:(k:string)=>void saved.delete(k)});return saved;}
  it('gives the own settings back with the menu, not on the results page',()=>{
    useApp.getState().updateSettings(own);
    useApp.getState().startSession(exercise,'sheriff');
    expect(useApp.getState().settings).toMatchObject({practiceMap:'range',targetCount:1,duration:60});
    useApp.setState({screen:'results'});
    expect(useApp.getState().settings.targetCount).toBe(1);
    useApp.getState().startSession(exercise);
    useApp.getState().menu();
    expect(useApp.getState().settings).toMatchObject(own);
    expect(useApp.getState().borrowed).toEqual({});
  });
  it('never saves a borrowed value',()=>{
    const saved=memory();
    useApp.getState().updateSettings(own);
    useApp.getState().startSession(exercise);
    useApp.getState().updateSettings({sensitivity:.77});
    const text=[...saved.values()].join();
    expect(text).toContain('"targetCount":7');expect(text).toContain('"sensitivity":0.77');expect(text).not.toContain('"targetCount":1,');
  });
  it('keeps what the player changes during the session',()=>{
    useApp.getState().updateSettings(own);
    useApp.getState().startSession(exercise);
    useApp.getState().updateSettings({targetCount:4,sensitivity:.77});
    useApp.getState().menu();
    expect(useApp.getState().settings).toMatchObject({...own,targetCount:4,sensitivity:.77});
  });
  it('puts the weapon of a task into its slot',()=>{
    useApp.getState().startSession(exercise,'operator');
    expect(useApp.getState()).toMatchObject({weapon:'operator',primaryWeapon:'operator',secondaryWeapon:'classic'});
    useApp.getState().startSession(exercise,'sheriff');
    expect(useApp.getState()).toMatchObject({weapon:'sheriff',primaryWeapon:'operator',secondaryWeapon:'sheriff'});
  });
});

describe('13.31 friend challenge comparison',()=>{
  function session(patch:Partial<Settings>={},options:SimulationOptions={},eliminations=12):SessionData{
    const s=new Simulation('free','rifleA',{...DEFAULT_SETTINGS,duration:60,...patch},options).snapshot();
    return {...s,duration:60,summary:{...s.summary,eliminations}};
  }
  const sent=(s:SessionData)=>decodeChallenge(encodeChallenge(challengeFromSession(s)!),id=>Object.hasOwn(ALL_WEAPONS,id),DEFAULT_SETTINGS);
  it('compares the same task, whatever its seed',()=>{
    expect(compareWithChallenge(session({seed:9},exercise,20),sent(session({seed:5},exercise)))).toBe('win');
  });
  it('does not count another one-minute drill',()=>{
    const challenge=sent(session({},exercise));
    expect(compareWithChallenge(session({},{},40),challenge)).toBe('different');
    expect(compareWithChallenge(session({practiceMap:'complex'},{},40),sent(session()))).toBe('different');
    expect(compareWithChallenge(session({targetCount:DEFAULT_SETTINGS.targetCount+3},{},40),sent(session()))).toBe('different');
  });
});

describe('13.31 lost match connection',()=>{
  class FakeSocket{readyState=1;onopen=null;onmessage=null;onclose:(()=>void)|null=null;onerror:(()=>void)|null=null;send(){}close(){this.readyState=3;}}
  function room(){const socket=new FakeSocket();setVersusLinkFactory(code=>new VersusLink(code,socket,()=>0));useVersus.getState().create();return socket;}
  it('keeps the error when the close follows a failed connection',()=>{
    const socket=room();socket.onerror!();socket.onclose!();
    expect(useVersus.getState().status).toBe('error');expect(useVersus.getState().error).not.toBe('');
  });
  it('says so when an open connection drops, and stays silent when the player leaves',()=>{
    const socket=room(),link=useVersus.getState().link!;link.receive('{"t":"hello","role":"host","peer":true}');
    expect(link.lost()).toBe(false);
    socket.onclose!();
    expect(link.lost()).toBe(true);expect(useVersus.getState()).toMatchObject({status:'closed',error:''});expect(useVersus.getState().notice).not.toBe('');
    const second=room();useVersus.getState().leave();second.onclose?.();
    expect(useVersus.getState()).toMatchObject({status:'idle',notice:'',error:''});
  });
  it('shows the lost connection in the match, in English too',async()=>{
    await setLocale('en');clearMissingTranslations();
    const html=renderToStaticMarkup(h(DuelHud,{live:{round:2,wins:1,losses:0,between:false,lastResult:null,resumeIn:0},
      versus:{waiting:true,opponentPaused:false,connectionLost:true}}));
    expect(html).toContain('Connection lost');expect(html).not.toContain('Waiting');expect(missingTranslations()).toEqual([]);
  });
});
