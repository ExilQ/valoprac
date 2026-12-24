import {afterEach,describe,expect,it} from 'vitest';
import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {useApp} from '../app/store';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {BOT_MOVEMENT_STYLES,BOT_MOVEMENT_STYLE_IDS} from '../engine/tactical/botMovementStyles';
import {setLocale} from '../i18n/locale';
import {BotStyleControls} from '../ui/BotStyleControls';
import {DuelSetup} from '../ui/DuelReport';
import {DeathReplay} from '../ui/PeekingFeedback';
import {botStyleName} from '../ui/botStyleNames';

const OLD_NAMES=/썸띵|프리미 |플래시백|텍스처 스타일|카론|케인제라|팝핀|프로 선수|Something style|Primmie|FlashBack|Texture style|Karon|Canezerra|Poppin|Pro-inspired|Pro styles/;
const death=(style:string)=>({lastDeath:{style,bot:0,weapon:'rifleA',region:'head',cause:'shot',time:3,duration:.4,
 player:{x:0,y:0,z:0},defender:{x:1,y:0,z:1},line:[],path:[]}}) as never;
afterEach(async()=>{await setLocale('ko');});

describe('bot style display names',()=>{
 it('shows no real person\'s name in either language',async()=>{
  for(const locale of ['ko','en'] as const){
   await setLocale(locale);
   for(const botMovement of BOT_MOVEMENT_STYLE_IDS){
    useApp.setState(s=>({settings:{...s.settings,botMovement}}));
    const html=[h(BotStyleControls),h(DuelSetup),h(DeathReplay,{report:death(botMovement)})].map(e=>renderToStaticMarkup(e)).join('');
    expect(html,`${locale}/${botMovement}`).not.toMatch(OLD_NAMES);
   }
  }
 });
 it('gives every style its own name',()=>{
  expect(new Set(BOT_MOVEMENT_STYLE_IDS.map(botStyleName)).size).toBe(BOT_MOVEMENT_STYLE_IDS.length);
 });
 it('keeps saved choices',()=>{
  for(const id of ['something','primmie','flashback','texture','karon','canezerra','poppin'] as const)
   expect(sanitizeSettings({...DEFAULT_SETTINGS,botMovement:id}).botMovement).toBe(id);
 });
 it('keeps the engine text that recorded replays hash',()=>{
  // Editing any of these makes existing replays of that style fail verification.
  expect(Object.values(BOT_MOVEMENT_STYLES).map(s=>s.name)).toEqual([
   '빠른 템포 근접 교전','와이드 피킹','지글 후 앉아 피킹','썸띵 스타일 (대충 브레이킹 한 발 → 와이드)','프리미 스타일 (앉았다 일어서기)',
   '플래시백 스타일 (앉아서 좌우 이동)','텍스처 스타일 (빠른 템포 선사격)','카론 스타일 (브레이킹 때 앉기)',
   '케인제라 스타일 (빠른 좌우·앉기·데드존·서서 스프레이)','팝핀 스윙']);
 });
});
