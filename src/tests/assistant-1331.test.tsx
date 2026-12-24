import {beforeEach,describe,expect,it,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import type {SessionData} from '../engine/types';
import {DEFAULT_SETTINGS,GRAPHICS_PRESETS,sanitizeSettings} from '../config/settings';
import {ALL_WEAPONS} from '../config/weapons';
import {Simulation} from '../engine/simulation/Simulation';
import {useApp} from '../app/store';
import {CoachCard} from '../ui/CoachCard';
import {useAssistant} from '../ui/assistantStore';
import {DEFENDER_SKILL_LABELS} from '../ui/CombatControls';
import {PRESET_LABELS} from '../ui/GraphicsQuality';
import {takeRequestedSetting} from '../ui/settingsIndex';
import {coachSession,loadCoach,readCard,resetCoachForTests} from '../training/coach/aiCoach';
import {askCoach,openCoachChat,pressCoachCommand,startCoachDrill} from '../training/coach/coachChat';
import {fightsOf} from '../training/coach/coachBots';
import {BOT_SKILL_NAMES,COACH_SETTINGS,PRESET_NAMES,coachChange,coachValues,settingPlace} from '../training/coach/coachSettings';
import {coachTraining,markStartedDrill,takeStartedDrill} from '../training/coach/coachTraining';

// 13.31: the chat with the AI coach. These go through the real assistant and the real store.
const memory=new Map<string,string>();
vi.stubGlobal('localStorage',{getItem:(k:string)=>memory.get(k)??null,setItem:(k:string,v:string)=>{memory.set(k,v);},removeItem:(k:string)=>{memory.delete(k);}});
const values={settings:structuredClone(DEFAULT_SETTINGS),weapon:'rifleA' as const,theme:'light' as const};
const app=()=>useApp.getState();

beforeEach(()=>{
  memory.clear();resetCoachForTests();
  useApp.setState({settings:structuredClone(DEFAULT_SETTINGS),weapon:'rifleA',mode:'free',screen:'menu',activeTab:'training',history:[]});
});

describe('settings',()=>{
  it('uses the names of the settings screen',()=>{
    expect(BOT_SKILL_NAMES).toEqual(DEFENDER_SKILL_LABELS);expect(PRESET_NAMES).toEqual(PRESET_LABELS);
  });
  it('knows where every setting is shown',()=>{for(const spec of COACH_SETTINGS)expect(settingPlace(spec.key),spec.key).not.toBeNull();});
  it('describes every setting with values the site itself keeps',()=>{
    const now=coachValues(values);
    for(const spec of COACH_SETTINGS){
      expect(now[spec.key],spec.key).toBeDefined();
      const tries=spec.kind==='number'?[spec.min,spec.max]:spec.kind==='boolean'?[true,false]:spec.options.map(o=>o.value);
      for(const value of tries){
        const change=coachChange(spec.key,value,values);
        expect(change,`${spec.key} ${value}`).not.toBeNull();
        if(change&&'patch' in change)for(const [key,wanted] of Object.entries(change.patch))
          expect(sanitizeSettings({...values.settings,...change.patch})[key as 'fov'],`${spec.key} ${value} → ${key}`).toEqual(wanted);
        if(change&&'weapon' in change)expect(Object.hasOwn(ALL_WEAPONS,change.weapon)).toBe(true);
      }
    }
  });
  it.each([['sensitivity',99],['sensitivity','1'],['brakingHud','yes'],['graphicsPreset','cinema'],['bindings',{}],['nothing',1]])('refuses %s = %s',(key,value)=>{
    expect(coachChange(key,value,values)).toBeNull();
  });
  it('changes, answers and takes back',async()=>{
    expect((await askCoach('감도 0.4로 바꿔줘')).text).toContain('0.4');expect(app().settings.sensitivity).toBe(.4);
    expect((await askCoach('감도 얼마야')).text).toBe('마우스 감도는 지금 0.4예요.');
    await askCoach('되돌려줘');expect(app().settings.sensitivity).toBe(DEFAULT_SETTINGS.sensitivity);
    await askCoach('볼륨 30으로');expect(app().settings.volume).toBe(.3);
    await askCoach('셰리프로 바꿔');expect(app().weapon).toBe('sheriff');
  });
  it('applies a whole graphics preset and brings hand-picked values back',async()=>{
    app().updateSettings({autoGraphics:false,graphicsPreset:'medium',shadowQuality:'off'});
    await askCoach('그래픽 최고로');expect(app().settings).toMatchObject({...GRAPHICS_PRESETS.ultra,autoGraphics:false});
    await askCoach('되돌려줘');expect(app().settings).toMatchObject({graphicsPreset:'medium',shadowQuality:'off'});
  });
  it('turns the music on again when the track was off',async()=>{
    app().updateSettings({musicTrack:'off'});
    await askCoach('음악 켜줘');expect(app().settings.musicTrack).not.toBe('off');expect(app().settings.musicVolume).toBe(.5);
  });
});

describe('trainings',()=>{
  const map=(settings:object,mode='precision')=>coachTraining({type:'startMode',mode:mode as 'free',settings},{behavior:'stationary'});
  it('starts what was described',async()=>{
    const reply=await askCoach('감도 0.4로 바꾸고 팬텀으로 헤드샷 2분 시작해줘');
    expect(reply.moved).toBe(true);
    expect(app()).toMatchObject({screen:'training',mode:'precision',weapon:'rifleB'});expect(app().settings).toMatchObject({sensitivity:.4,duration:120});
  });
  it('opens the free range when targets are described, and says so',()=>{
    const t=map({targetCount:3,targetDistance:25,duration:60});
    expect(t).toMatchObject({mode:'free',settings:{practiceMap:'range',targetCount:3,targetDistance:25,eliminationRule:'head'}});
    expect(t.notes.join(' ')).toContain('Esc');
    expect(map({targetSpeed:.6}).settings.behavior).toBe('strafe');
  });
  it('keeps plain headshot practice timed',()=>expect(map({duration:90})).toMatchObject({mode:'precision',settings:{duration:90},notes:[]}));
  it('says which conditions a training does not take',()=>{
    expect(map({targetCount:3},'spray').notes[0]).toContain('표적 수');
    expect(map({practiceMap:'hold-mid',targetCount:1},'free').notes).toEqual([]);
  });
  it('gives tracking a moving target',()=>expect(map({},'tracking').settings.behavior).toBe('random'));
  it('credits a session to the drill that was started, once',()=>{
    markStartedDrill('hs-core','precision');expect(takeStartedDrill('spray')).toBeUndefined();expect(takeStartedDrill('precision')).toBeUndefined();
    markStartedDrill('hs-core','precision');expect(takeStartedDrill('precision')).toBe('hs-core');expect(takeStartedDrill('precision')).toBeUndefined();
  });
  it('forgets the drill when the training is left without a result',()=>{
    startCoachDrill('hs-core');useApp.setState({screen:'menu'});expect(takeStartedDrill('precision')).toBeUndefined();
    startCoachDrill('hs-core');useApp.setState({screen:'results'});useApp.setState({screen:'menu'});expect(takeStartedDrill('precision')).toBe('hs-core');
  });
  it('walks through the plan',async()=>{
    expect((await askCoach('오늘 훈련 계획 짜줘')).card?.root.typeName).toBe('Report');
    expect((await askCoach('시작')).quick).toContain('다음');expect(app().screen).toBe('training');
    useApp.setState({screen:'menu'});
    expect((await openCoachChat(true)).quick[0]).toBe('다음');
  });
});

describe('pages, bots and fights',()=>{
  it.each([['감도 설정 어디 있어','마우스 감도'],['키 지정 바꾸고 싶어','키 지정'],['설정 초기화하고 싶어','기본 설정으로 되돌리기'],['화면 비율 설정 열어줘','화면 비율']])('shows the control for %s',async(text,label)=>{
    expect((await askCoach(text)).moved).toBe(true);expect(app().activeTab).toBe('settings');expect(takeRequestedSetting()?.label).toBe(label);
  });
  it.each([['친구랑 1:1 하고 싶어','versus'],['1대1 할래','versus'],['감도 연구실 열어줘','aim'],['맵 골라볼래','maps'],['무기 화면 열어줘','weapons'],['설정 열어줘','settings']])('opens the page for %s',async(text,tab)=>{
    expect((await askCoach(text)).moved).toBe(true);expect(app().activeTab).toBe(tab);
  });
  it('opens pages of the site, and other pages as a link',async()=>{
    await askCoach('기록 보여줘');expect(app().activeTab).toBe('history');
    expect(await askCoach('복기 연구실 열어줘')).toMatchObject({moved:false,link:{label:'복기 연구실 열기'}});
  });
  it('moves the site\'s own bot level',async()=>{
    await askCoach('봇 더 어렵게 해줘');expect(app().settings.defenderSkill).toBe('advanced');
    expect((await askCoach('봇 난이도 어때')).text).toContain('숙련');
    app().updateSettings({defenderSkill:'expert'});
    expect((await askCoach('봇 더 어렵게 해줘')).text).toContain('이미 가장 높은');
  });
  const lost=(id:string,at:number):SessionData=>{
    const sim=new Simulation('free','rifleA',{...structuredClone(DEFAULT_SETTINGS)}),s=sim.snapshot();
    const sample={shot:{after:.4,head:false,speed:2},head:[],early:0,held:null,sweep:0};
    return{...s,id,createdAt:at,summary:{...s.summary,shots:4},
      hold:{version:1,weapon:'rifleA',arena:'hold-mid',rounds:Array.from({length:4},(_,index)=>({
        index,start:0,end:1,result:'loss',angle:'close',side:1,wait:1,damageTaken:150,sample}))}} as unknown as SessionData;
  };
  it('reads the rounds of hold practice as fights, at the time they were fought',()=>{
    const session=lost('a',1_700_000_000_000);
    expect(fightsOf(session)[0]).toMatchObject({outcome:'loss',detail:{playerFirstShotAt:.4,shotSpeeds:[2]}});
    coachSession(session,[]);
    expect(loadCoach().duelReview()).toMatchObject({duels:4,losses:4,causes:[{cause:'moving'}]});
  });
  it('answers why fights are lost',async()=>{
    coachSession(lost('a',1_700_000_000_000),[]);
    expect((await askCoach('왜 자꾸 져?')).text).toContain('움직이면서 사격');
  });
});

describe('conversation',()=>{
  const said=()=>useAssistant.getState().messages.map(m=>`${m.from}: ${m.text}`);
  it('answers a question asked while the greeting still loads',async()=>{
    useAssistant.setState({messages:[],busy:false,greeting:false});
    const {greet,ask}=useAssistant.getState(),greeting=greet();
    expect(await ask('감도 0.4로 바꿔줘')).toBe(false);await greeting;
    expect(said()).toHaveLength(2);expect(said()[0]).toBe('player: 감도 0.4로 바꿔줘');expect(said()[1]).toMatch(/^coach: .*0\.4/);
    expect(app().settings.sensitivity).toBe(.4);expect(useAssistant.getState()).toMatchObject({busy:false,greeting:false});
  });
  it('greets once, and again after a training',async()=>{
    useAssistant.setState({messages:[]});await useAssistant.getState().greet();await useAssistant.getState().greet();
    expect(said()).toHaveLength(1);
    useApp.setState({history:[{id:'new'} as SessionData]});await useAssistant.getState().greet();expect(said()).toHaveLength(2);
  });
});

describe('cards',()=>{
  const draw=(card:NonNullable<ReturnType<typeof readCard>>,chat:boolean)=>renderToStaticMarkup(<CoachCard card={card} onDrill={()=>{}} {...(chat?{chat:{ask:()=>{},command:()=>{}}}:{})}/>);
  it('shows a guide in the chat, not on the results screen',async()=>{
    const {card}=await askCoach('마우스가 안 잠겨요');
    expect(draw(card!,true)).toContain('Pointer Lock');expect(draw(card!,false)).not.toContain('Pointer Lock');
  });
  it('draws every answer without raw markup',async()=>{
    for(const question of ['뭐 할 수 있어?','오늘 훈련 계획 짜줘','진행 상황 알려줘','봇 난이도 어때','사용법 알려줘']){
      const {card,text}=await askCoach(question);expect(text.length).toBeGreaterThan(0);if(card)expect(draw(card,true)).not.toMatch(/undefined|\[object|root =/);
    }
  });
  it('runs the buttons of a card',()=>{
    expect(pressCoachCommand('ai:plan')).toEqual({ask:'오늘 훈련 계획 짜줘'});
    expect(pressCoachCommand('page:history')).toMatchObject({moved:true});expect(app().activeTab).toBe('history');
    expect(pressCoachCommand('no-such-command')).toMatchObject({moved:false});
    expect(startCoachDrill('no-such-drill').moved).toBe(false);
    expect(startCoachDrill('hs-measure').moved).toBe(true);expect(app().screen).toBe('training');
  });
});
