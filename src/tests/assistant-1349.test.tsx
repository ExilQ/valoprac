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
import {coachTraining} from '../training/coach/coachTraining';
import {homeFor,useWelcome} from '../app/welcome';
import {useRanking} from '../ranking/useRanking';
import {useProblems} from '../training/coach/problems/useProblems';
import {lossCauses,readFight} from '@valoprac/ai';

// 13.49: the chat with the AI coach. These go through the real assistant and the real store.
const memory=new Map<string,string>();
vi.stubGlobal('localStorage',{getItem:(k:string)=>memory.get(k)??null,setItem:(k:string,v:string)=>{memory.set(k,v);},removeItem:(k:string)=>{memory.delete(k);}});
const values={settings:structuredClone(DEFAULT_SETTINGS),weapon:'rifleA' as const,theme:'light' as const};
const app=()=>useApp.getState();

beforeEach(()=>{
  memory.clear();resetCoachForTests();
  useApp.setState({settings:{...structuredClone(DEFAULT_SETTINGS),eliminationRule:'damage'},weapon:'rifleA',mode:'free',screen:'menu',activeTab:'training',history:[]});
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
  it('takes back two graphics presets one after the other',async()=>{
    app().updateSettings({autoGraphics:false,graphicsPreset:'medium',shadowQuality:'off'});
    await askCoach('그래픽 높음으로');await askCoach('그래픽 최고로');
    await askCoach('되돌려줘');expect(app().settings).toMatchObject(GRAPHICS_PRESETS.high);
    await askCoach('되돌려줘');expect(app().settings).toMatchObject({graphicsPreset:'medium',shadowQuality:'off'});
  });
  it('turns automatic bot skill off for a skill chosen by hand, and back on with it',async()=>{
    app().updateSettings({defenderAuto:true,defenderSkill:'normal'});
    expect((await askCoach('봇 더 어렵게 해줘')).notes.join()).toContain('자동 조절');expect(app().settings).toMatchObject({defenderAuto:false,defenderSkill:'advanced'});
    await askCoach('되돌려줘');expect(app().settings).toMatchObject({defenderAuto:true,defenderSkill:'normal'});
    app().updateSettings({defenderAuto:false});await askCoach('봇 실력 자동으로 해줘');expect(app().settings.defenderAuto).toBe(true);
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
  it('gives the player\'s own settings back, and keeps what the chat was told to change',async()=>{
    const own=structuredClone(app().settings);
    await askCoach('감도 0.4로 바꾸고 팬텀으로 헤드샷 2분 시작해줘');app().menu();
    expect(app()).toMatchObject({mode:'free',weapon:'rifleA'});expect(app().settings).toEqual({...own,sensitivity:.4});
  });
  it('runs a coach drill as the results screen does, with what was asked for on top',async()=>{
    startCoachDrill('hs-core');const plain=structuredClone(app().settings);
    expect(app()).toMatchObject({screen:'training',drill:{id:'hs-core'},sessionOptions:{coach:{version:1,drill:'hs-core'}}});
    app().menu();app().startDrill('hs-core');expect(app().settings).toEqual(plain);app().menu();
  });
  it.each([['실력 측정 하고 싶어','실력 측정',{skillTest:{}}],['클러치 3명으로 시작해줘','클러치 훈련',{clutch:{bots:3}}],['1대4 연습','클러치 훈련',{clutch:{bots:4}}],['거점 방어 훈련','거점 방어',{site:{task:'defend'}}],
    ['리테이크 연습할래','거점 탈환',{site:{task:'retake'}}],['연막 연습 시작','연막 가장자리 각 잡기',{smoke:{task:'edge'}}],['섬광 훈련 하자','섬광 피하고 교전',{smoke:{task:'flash'}}],
    ['플래시 회피 연습','플래시 회피',{exercise:{}}],['소리로 위치 맞히기 시작','소리로 위치 맞히기',{listen:{}}],['저격총 과제 시작해줘','저격총 한 발 끊기',{weaponTask:{task:'sniper'}}],
    ['워밍업 하자','1분 워밍업',{exercise:{}}]])('starts the site\'s own training for %s',async(text,title,options)=>{
    const reply=await askCoach(text);expect(reply.text).toContain(title);
    expect(app().screen).toBe('training');expect(app().sessionOptions).toMatchObject(options);
  });
  it('says which wishes a training of its own does not take',async()=>{
    const reply=await askCoach('팬텀으로 거점 되찾기 5명 3분 시작');
    expect(reply.text).toContain('2, 3명');expect(reply.text).toContain('팬텀으로 바꿔줘');expect(reply.text).toContain('정해진 대로');
    expect(app().sessionOptions).toMatchObject({site:{task:'retake',bots:2}});
  });
  it('explains a training, then starts it',async()=>{
    const reply=await askCoach('클러치가 뭐야');expect(reply.text).toContain('한 명씩');expect(app().screen).toBe('menu');
    await askCoach('그걸로 시작');expect(app().sessionOptions).toMatchObject({clutch:{version:1}});
  });
  it('leaves the look of a flash to the settings',async()=>{await askCoach('섬광 표시 바꿔줘');expect(app().screen).toBe('menu');});
  it.each([['플릭 연습하자','fd-flick'],['플릭 연습 2분','fd-flick'],['프리에임 훈련','fd-preaim'],['수직 각체크 훈련 시작','mid']])('opens the map for %s',async(text,map)=>{
    await askCoach(text);expect(app().screen).toBe('training');expect(app().settings.practiceMap).toBe(map);
  });
  it('walks through the plan',async()=>{
    expect((await askCoach('오늘 훈련 계획 짜줘')).card?.root.typeName).toBe('Report');
    expect((await askCoach('시작')).quick).toContain('다음');expect(app().screen).toBe('training');
    useApp.setState({screen:'menu'});
    expect((await openCoachChat(true)).quick[0]).toBe('다음');
  });
});

describe('pages, bots and fights',()=>{
  it.each(['오늘의 도전 열어줘','오늘의 도전 하고 싶어','순위표 보여줘','내 순위 몇 등이야'])('opens the challenge without using up a run for %s',async text=>{
    useWelcome.setState({seen:false,reopened:true});
    useRanking.setState({shown:false,run:null});const reply=await askCoach(text);
    expect(reply.moved).toBe(true);expect(app()).toMatchObject({screen:'menu',activeTab:'training'});expect(useRanking.getState()).toMatchObject({shown:true,run:null});
    expect(homeFor(useWelcome.getState(),'ready',0)).toBe('menu');
  });
  it.each(['오늘의 도전 하지 마','감도 연구실 열지 마','친구랑 1:1 하지 마','맵 선택 화면 열지 마','키 지정 설정 열지 마','클러치 훈련 시작하지 마'])('does nothing for %s',async text=>{
    const reply=await askCoach(text);expect(reply.moved).toBe(false);expect(app()).toMatchObject({screen:'menu',activeTab:'training'});
  });
  it('counts the moving shots of a round and names the site\'s own bot (13.50: data contract 1)',()=>{
    const fight=(shots:number,moving:number)=>{
      const round={index:0,result:'loss',shots,hits:3,heads:0},contact={round:0,firstShotDelay:.4,botFirstShotDelay:.3,movingShots:moving};
      return fightsOf({duel:{rounds:[round],contacts:[contact]},settings:{defenderSkill:'advanced'}} as unknown as SessionData)[0]!;
    };
    expect(fight(100,30)).toMatchObject({outcome:'loss',opponent:{engine:'site-defender',skill:'advanced',difficulty:.7},detail:{playerShots:100,movingShots:30}});
    const causes=(shots:number,moving:number)=>{const {value,issues}=readFight(fight(shots,moving));expect(issues).toEqual([]);
      return lossCauses({...value!.detail,outcome:'loss',at:1,difficulty:.7});};
    expect(causes(100,50)).toContain('moving');expect(causes(100,49)).not.toContain('moving');expect(causes(10,3)).not.toContain('moving');
  });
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

describe('problems',()=>{
  beforeEach(()=>useProblems.setState({cases:[],active:null,messages:[]}));
  it.each([['각을 잡고 있어도 먼저 죽어요','hold'],['몸만 맞고 머리에 안 맞아','headshot'],['연사하면 총이 튀어서 안 맞아요','spray']])('hands %s to the problem coach',async(text,problem)=>{
    const reply=await askCoach(text);expect(reply.moved).toBe(true);expect(app().activeTab).toBe('coach');
    expect(useProblems.getState().messages[0]).toMatchObject({from:'me',text});expect(useProblems.getState().cases[0]?.problem).toBe(problem);
  });
  it.each(['마우스가 안 잠겨요','내 약점 분석해줘','지난주 헤드샷 기록 어때','헤드샷 1분 시작해줘'])('keeps %s in the chat',async text=>{
    await askCoach(text);expect(useProblems.getState().messages).toHaveLength(0);
  });
  it('answers a message about more than the game with where to get help',async()=>{
    const reply=await askCoach('살기 싫어');expect(reply.text).toContain('109');expect(reply.moved).toBe(false);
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
