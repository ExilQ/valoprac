import {afterEach,describe,expect,it,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {useApp} from '../app/store';
import {selectedTraining,trainingChoice} from '../app/trainingNavigation';
import {DEFAULT_SETTINGS,loadSettingsForApplication,SETTINGS_KEY} from '../config/settings';
import type {Mode,Settings} from '../engine/types';
import {clearMissingTranslations,missingTranslations,setLocale,translateText} from '../i18n/locale';
import {MainMenu} from '../ui/MainMenu';
import {entryOf,isPanel,TRAINING_ENTRIES,variantOf} from '../ui/trainingList';

const initial={...useApp.getInitialState()};
const show=(mode:Mode,patch:Partial<Settings>)=>{
  const next={mode,settings:{...DEFAULT_SETTINGS,...patch}};
  Object.assign(useApp.getInitialState(),next);useApp.setState(next);
  return renderToStaticMarkup(<MainMenu/>);};
afterEach(async()=>{Object.assign(useApp.getInitialState(),initial);useApp.setState(initial);await setLocale('ko');clearMissingTranslations();vi.unstubAllGlobals();});
const variants=TRAINING_ENTRIES.flatMap(entry=>entry.variants);

describe('training list',()=>{
  it('is short, and still leads to every training once',()=>{
    expect(TRAINING_ENTRIES).toHaveLength(14);expect(new Set(variants.map(v=>v.id)).size).toBe(variants.length);
    expect(variants.map(v=>v.id).sort()).toEqual(['free','warmup','precision','tracking','exposure','fd-flick','fd-micro','spray','weapon-task','skill-test','challenge',
      'tactical','fd-angles','fd-preaim','vertical','mixed','hold','deathmatch','clutch','site','smoke','flash','listen','wallbang','braking','bunny','movement'].sort());
  });
  it('marks the entry and the training inside it for whatever is selected',()=>{
    for(const {id,name} of variants){
      if(isPanel(id))continue;
      const choice=trainingChoice(id==='precision'||id==='tracking'?'timed':id),mode=id==='tracking'?'tracking':choice.mode;
      expect(variantOf(selectedTraining(mode,{...DEFAULT_SETTINGS,...choice.settings}),mode)).toBe(id);
      const html=show(mode,choice.settings),entry=entryOf(id),list=html.match(/<button[^>]*class="mode-card selected"[^>]*>[\s\S]*?<\/button>/g)!;
      expect(list).toHaveLength(1);expect(list[0]).toContain(`<strong>${entry.name}</strong>`);
      const inside=html.match(/<div class="training-variants"[\s\S]*?<\/div>/)?.[0];
      if(entry.variants.length===1)expect(inside).toBeUndefined();
      else{const on=inside!.match(/<button[^>]*aria-pressed="true"[^>]*>[\s\S]*?<\/button>/g)!;expect(on).toHaveLength(1);expect(on[0]).toContain(`<strong>${name}</strong>`);}
    }
  });
  it('has English for every name, note and group',async()=>{
    await setLocale('en');clearMissingTranslations();
    for(const entry of TRAINING_ENTRIES){for(const text of [entry.name,entry.desc,entry.category])translateText(text);if(entry.variants.length>1)translateText(`${entry.name} 종류`);
      for(const v of entry.variants){translateText(v.name);translateText(v.desc);}}
    expect(missingTranslations()).toEqual([]);
  });
  it('moves a player off the retired corner map, whose recordings still open',()=>{
    const items=new Map([[SETTINGS_KEY,JSON.stringify({...DEFAULT_SETTINGS,practiceMap:'tactical'})]]);
    const storage={getItem:(k:string)=>items.get(k)??null,setItem:(k:string,v:string)=>{items.set(k,v);}};
    expect(loadSettingsForApplication(storage)).toMatchObject({practiceMap:'complex',peekScenario:'free',drill:'none'});
    expect(JSON.parse(items.get(SETTINGS_KEY)!).practiceMap).toBe('complex');
  });
});
