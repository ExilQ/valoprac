import {describe,expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {arenaLight,arenaPalette,LIGHT_MOODS} from '../config/arenaAppearance';
import {MAP_COURSES} from '../config/mapCourses';
import {DEFAULT_SETTINGS} from '../config/settings';
import {Simulation} from '../engine/simulation/Simulation';
import {INITIAL_TELEMETRY} from '../engine/Runtime';
import {InputDiagnostics} from '../engine/input/InputDiagnostics';
import {GameHUD,HINT_FADE_SECONDS} from '../ui/GameHUD';

const rgb=(hex:number)=>[(hex>>16)&255,(hex>>8)&255,hex&255].map(v=>v/255);
/** HSL lightness of an sRGB colour. */
const lightness=(hex:number)=>{const c=rgb(hex);return (Math.max(...c)+Math.min(...c))/2;};
/** WCAG relative luminance of an sRGB colour. */
const luminance=(hex:number)=>{const [r,g,b]=rgb(hex).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b;};
const COURSES=MAP_COURSES.map(c=>c.id);

describe('12.57 map identity without losing readability',()=>{
  it('keeps every map lit inside the readability guard rails',()=>{
    for(const map of [...COURSES,'range','tactical','complex']){
      const l=arenaLight(map);
      expect(l.exposure,map).toBeGreaterThanOrEqual(.92);expect(l.exposure,map).toBeLessThanOrEqual(1.05);
      expect(l.sunIntensity,map).toBeGreaterThanOrEqual(3.1);expect(l.sunIntensity,map).toBeLessThanOrEqual(3.6);
      // Shadows are lit by the sky: never let the fill drop (VALORANT: no dark areas).
      expect(l.ambientIntensity,map).toBeGreaterThanOrEqual(1);
      expect(luminance(l.horizon),map).toBeGreaterThan(.6);expect(luminance(l.ambient),map).toBeGreaterThan(.5);
      expect(l.fogFar,map).toBeGreaterThanOrEqual(150);
    }
  });
  it('gives most maps their own sky so a screenshot tells you where you are',()=>{
    const horizons=new Set(COURSES.map(m=>arenaLight(m).horizon));
    // The four fundamentals drills share one neutral sky on purpose.
    expect(horizons.size).toBeGreaterThanOrEqual(14);
    for(const id of Object.keys(LIGHT_MOODS))expect(COURSES,id).toContain(id);
    // The sunset map really is warm on the horizon; the cold map really is cold.
    const [sr,,sb]=rgb(arenaLight('sunset').horizon),[ir,,ib]=rgb(arenaLight('icebox').horizon);
    expect(sr).toBeGreaterThan(sb+.15);expect(ib).toBeGreaterThan(ir);
  });
  it('renders steel decks as painted steel and keeps wall skirts out of the dark',()=>{
    for(const course of MAP_COURSES){
      const p=arenaPalette(course.id);
      expect(['steel','brushed-metal'],course.id).not.toContain(p.floorFamily);
      expect(lightness(p.skirt),course.id).toBeGreaterThanOrEqual(.4);
    }
  });
});

describe('12.57 HUD keeps the centre and edges clear',()=>{
  const render=(patch:Record<string,unknown>,time:number)=>{
    const s=new Simulation('free','rifleA',{...DEFAULT_SETTINGS,...patch});
    const runtime={simulation:s,input:{diagnostics:new InputDiagnostics(),locked:false,rawConfirmation:'accepted',keyboardStatus:'idle'}} as Parameters<typeof GameHUD>[0]['runtime'];
    return renderToStaticMarkup(<GameHUD runtime={runtime} settings={s.settings} telemetry={{...INITIAL_TELEMETRY,time,summary:s.summary()}} mode="free" weapon="rifleA"/>);
  };
  it('fades the control-hint strip after the first seconds of play',()=>{
    expect(render({showControlHints:true},1)).not.toContain('data-faded="true"');
    expect(render({showControlHints:true},HINT_FADE_SECONDS+1)).toContain('data-faded="true"');
  });
  it('does not stack the angle summary under the duel score',()=>{
    expect(render({practiceMap:'duel'},1)).not.toContain('class="drill-hud"');
  });
});
