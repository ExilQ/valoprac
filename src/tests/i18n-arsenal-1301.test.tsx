import {afterEach,describe,expect,it} from 'vitest';
import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {setLocale,missingTranslations,clearMissingTranslations} from '../i18n/locale';
import {BuyMenu} from '../ui/BuyMenu';
import {PauseMenu} from '../ui/PauseMenu';
import {ScopeOverlay} from '../components/ScopeOverlay';
import {ALL_GUNS,ALL_WEAPONS} from '../config/weapons';
afterEach(async()=>{await setLocale('ko');clearMissingTranslations();});
describe('13.01 English coverage of the buy menu, pause menu and fixed scopes',()=>{
it('renders the shop for every weapon, the pause menu and the Marshal/Outlaw scope without leftover Korean',async()=>{await setLocale('en');clearMissingTranslations();
 for(const id of ALL_GUNS)renderToStaticMarkup(h(BuyMenu,{weapon:id,primary:'rifleA',secondary:'classic',onBuy:()=>{},onClose:()=>{}}));
 renderToStaticMarkup(h(PauseMenu,{title:'x',subtitle:'y',facts:[['장착 무기','밴달'],['1 주무기','밴달'],['2 보조 무기','클래식'],['훈련 시간','무제한'],['경과','12초']],ready:true,overview:null,onResume(){},onResumeLocked(){},
   onShop(){},onRestart(){},onFinish(){},onExit(){},onInspect(){},onDiagnostics(){}}));
 for(const id of ['marshal','outlaw'] as const)renderToStaticMarkup(h(ScopeOverlay,{amount:1,zoom:3.5,fixed:{name:ALL_WEAPONS[id].name,zoom:3.5}}));
 expect(missingTranslations()).toEqual([]);});
});
