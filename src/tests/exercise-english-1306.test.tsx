import {afterEach,describe,expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {ExerciseHUD,ExerciseSetup} from '../ui/ExerciseTraining';
import {MapPlanView} from '../ui/TrainingMapPlan';
import {validateExerciseOptions} from '../training/exercises/types';
import {WIDE_SWING_RUN_METERS} from '../training/modes/TapDrill';
import {setLocale,missingTranslations,clearMissingTranslations,translateText} from '../i18n/locale';

// C39: live play in the English interface left the one-minute tasks' newer text in Korean or half translated: the
// exposure task's map spots ("장거리 회랑 · 왼쪽 두 문 사이"), its description, the flash HUD line for side cues
// ("From the cue 42° · 남은 0.40 s"), the braking drill's prompts ("반대쪽으Seek to한 뒤"), the map signs and the
// floor plan's loading label.
const v=(x:number,y:number,z:number)=>({x,y,z});
const cue=(extra:object)=>({id:1,cueTime:1,deadline:1.6,source:v(0,0,-5),initialDirection:v(0,0,-1),maximumTurnDegrees:42,...extra});
const hud=(extra:object)=>renderToStaticMarkup(<ExerciseHUD report={{elapsedSeconds:1.2,flash:{active:cue(extra)}} as never}/>);
const hangul=/[가-힣]/;
const error=(raw:object)=>{try{validateExerciseOptions(raw);}catch(e){return (e as Error).message;}throw new Error('accepted');};

afterEach(async()=>{await setLocale('ko');clearMissingTranslations();});
describe('one-minute tasks in English (C39)',()=>{
  it('renders the setups, the flash HUD and the floor plan without Korean',async()=>{
    await setLocale('en');clearMissingTranslations();
    const html=[...(['warmup','flash','exposure'] as const).map(kind=>renderToStaticMarkup(<ExerciseSetup kind={kind} onStart={()=>{}}/>)),
      ...[{},{sourceDirection:v(1,0,0)},{sourceDirection:v(0,.8,-.6)},{sourceDirection:v(0,0,1),hold:true}].map(hud),
      renderToStaticMarkup(<MapPlanView map="range" plan={undefined}/>),renderToStaticMarkup(<MapPlanView map="range" plan={null}/>)].join('\n');
    expect(missingTranslations()).toEqual([]);
    expect(html).not.toMatch(hangul);
    expect(html).toContain('Long Corridor · between the right doors');
    expect(hud({sourceDirection:v(1,0,0)})).toContain('42° from the cue · 0.40 s left');
    expect(hud({})).toContain('42° turned · 0.40 s left');
  });
  it('keeps the Korean flash HUD line',()=>{
    expect(hud({sourceDirection:v(1,0,0)})).toContain('신호에서 42° · 남은 0.40초');
    expect(hud({})).toContain('42° 회전 · 남은 0.40초');
  });
  it('translates the drill prompts, map signs and the exposure options\' errors',async()=>{
    await setLocale('en');
    const errors=[error({schema:1,kind:'exposure',map:'nowhere'}),error({schema:1,kind:'exposure',map:'long',spread:'wide'}),
      error({schema:1,kind:'exposure',doors:'right'})];
    const lines=[...errors,'이번에는 반대쪽으로 이동한 뒤 제동하세요.',`${WIDE_SWING_RUN_METERS}m 이상 넓게 이동한 뒤 제동하세요.`,
      'VALOPRAC  /  전술 훈련 시설','VALOPRAC  /  전술 훈련 단지'];
    for(const line of lines)expect(translateText(line),line).not.toMatch(hangul);
    expect(translateText(`${WIDE_SWING_RUN_METERS}m 이상 넓게 이동한 뒤 제동하세요.`)).toBe('Move at least 1.5 m wide before braking.');
  });
});
