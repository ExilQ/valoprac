import {describe,it,expect,vi} from 'vitest';
import {RenderCadence} from '../engine/rendering/RenderCadence';
import {DEFAULT_SETTINGS,loadSettings,persistSettings,sanitizeSettings} from '../config/settings';
import {parseRoute} from '../app/navigation';
import {renderToStaticMarkup} from 'react-dom/server';
import {WeaponSelection} from '../ui/WeaponSelection';
import {SettingsPanel} from '../ui/SettingsPanel';
// These tests verify the calibration evidence recorded for the 12.35 rules
// (acceleration-v10); reference-v11 behaviour is covered by its own tests.
vi.mock('../engine/simulation/rules',async original=>({...await original<typeof import('../engine/simulation/rules')>(),CURRENT_SIMULATION_RULES:'acceleration-v10'}));
describe('Tactical interface and persisted display controls',()=>{
 it('renders real weapon characteristics and honest substitute-audio labels',()=>{const html=renderToStaticMarkup(<WeaponSelection/>);for(const name of ['밴달','팬텀','셰리프','자체 제작 대체음','피해','aria-pressed="true"','9.75'])expect(html).toContain(name);expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);});
 it('renders eight accessible settings categories and no disconnected save button',()=>{const html=renderToStaticMarkup(<SettingsPanel/>);for(const label of ['감도','조준점','조작·키','그래픽','화면 정보','사운드','이동·규칙','일반·진단'])expect(html).toContain(label);expect(html.match(/role="tab"/g)).toHaveLength(8);expect(html).toContain('자동 저장');});
 it('restores weapon deep links and sends the removed engine-status page to training',()=>{expect(parseRoute('/weapons.html').activeTab).toBe('weapons');expect(parseRoute('/unreal.html').activeTab).toBe('training');});
 it('persists new options and rejects unreasonable limits',()=>{let value='';const s=sanitizeSettings({...DEFAULT_SETTINGS,frameLimit:144,hudScale:1.15,showHeadshotConfirmation:false,showControlHints:false,interfaceVolume:.4});persistSettings(s,{setItem:(_k,v)=>{value=v;}});expect(loadSettings({getItem:()=>value})).toEqual(s);expect(sanitizeSettings({frameLimit:-100,hudScale:100,interfaceVolume:10}).frameLimit).toBe(0);expect(sanitizeSettings({hudScale:100}).hudScale).toBe(1.25);});
 it('caps drawing independently from simulation opportunities at 240Hz',()=>{const g=new RenderCadence();let draws=0;for(let i=0;i<240;i++)draws+=Number(g.shouldDraw(i*1000/240,60));expect(draws).toBe(60);expect(g.shouldDraw(1000,0)).toBe(true);});
 it('uses stable pacing across supported frame limits',()=>{for(const limit of [60,120,144,165,240]){const g=new RenderCadence();let n=0;for(let i=0;i<960;i++)n+=Number(g.shouldDraw(i*1000/240,limit));expect(Math.abs(n-4*limit)).toBeLessThanOrEqual(1);}});
});
