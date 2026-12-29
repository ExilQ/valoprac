import {describe,it,expect,afterEach} from 'vitest';
import {renderToString} from 'react-dom/server';
import {useApp} from '../app/store';
import {topbarTrail} from '../app/App';
import {SettingsPanel} from '../ui/SettingsPanel';
import {MusicControl} from '../ui/music/MusicControl';
import {ThemeToggle} from '../ui/theme/ThemeToggle';
import {THEME_BOOTSTRAP_SCRIPT} from '../ui/theme/bootstrap';
import {DEFAULT_SETTINGS} from '../config/settings';
import {readFileSync,readdirSync} from 'node:fs';

const initialSnapshot={...useApp.getInitialState()};
function serverState(patch:Partial<ReturnType<typeof useApp.getState>>){Object.assign(useApp.getInitialState(),patch);useApp.setState(patch);}
afterEach(()=>{Object.assign(useApp.getInitialState(),initialSnapshot);useApp.setState(initialSnapshot);});

describe('UI/UX small fixes: theme, top bar, settings values, music button',()=>{
 it('starts from the system theme on every page that bootstraps the theme',()=>{
  expect(THEME_BOOTSTRAP_SCRIPT).toContain("var p='system'");
  const pages=['index.html',...readdirSync('public').filter(f=>f.endsWith('.html')).map(f=>'public/'+f),'public/interface-theme.js'];
  for(const page of pages){const text=readFileSync(page,'utf8');expect(text,page).not.toContain("var p='light'");}
  expect(readFileSync('public/interface-theme.js','utf8').trim()).toBe(THEME_BOOTSTRAP_SCRIPT);
 });
 it('puts a light/dark switch in the top bar that names the theme it switches to',()=>{
  const html=renderToString(<ThemeToggle/>);
  expect(html).toContain('class="theme-toggle"');expect(html).toContain('aria-label="어두운 테마로 바꾸기"');
  expect(readFileSync('src/app/App.tsx','utf8')).toContain('<ThemeToggle/>');
 });
 it('shows a location in the top bar only where the page heading does not already say it',()=>{
  expect(topbarTrail('menu','training')).toBe('');expect(topbarTrail('menu','settings')).toBe('');expect(topbarTrail('menu','versus')).toBe('');
  expect(topbarTrail('menu','maps')).toBe('훈련 › 맵으로 고르기');expect(topbarTrail('results','training')).toBe('훈련 기록 › 훈련 결과');
 });
 it('shows each slider value once, in the number box, with the unit beside it',()=>{
  serverState({settings:{...DEFAULT_SETTINGS}});
  const html=renderToString(<SettingsPanel initialTab="graphics"/>);
  expect(html).not.toMatch(/settings-field-heading[^>]*>(?:(?!<\/div>).)*<output/);
  expect((html.match(/class="settings-value-input"/g)??[]).length).toBeGreaterThan(0);
 });
 it('labels the music button as music, with the track in its accessible name',()=>{
  serverState({settings:{...DEFAULT_SETTINGS,musicTrack:'shuffle'}});
  const html=renderToString(<MusicControl/>);
  expect(html).toContain('<span class="music-button-label">음악</span>');expect(html).toContain('aria-label="메뉴 음악: 무작위 재생"');
  serverState({settings:{...DEFAULT_SETTINGS,musicTrack:'off'}});
  expect(renderToString(<MusicControl/>)).toContain('<span class="music-button-label">음악 끔</span>');
 });
});
