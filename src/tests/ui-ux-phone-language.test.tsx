import {describe,it,expect,afterEach} from 'vitest';
import {renderToString} from 'react-dom/server';
import {readFileSync} from 'node:fs';
import {SettingsPanel} from '../ui/SettingsPanel';
import {MusicControl} from '../ui/music/MusicControl';
import {setLocale,missingTranslations,clearMissingTranslations} from '../i18n/locale';

afterEach(async()=>{await setLocale('ko');clearMissingTranslations();});
describe('13.70: the language picker on phones lives in Settings › General',()=>{
 it('offers the language picker in the general settings tab',()=>{
  const html=renderToString(<SettingsPanel initialTab="general"/>);
  expect(html).toContain('settings-language-card');expect(html).toContain('aria-label="Language"');
 });
 it('keeps the top-bar picker in a wrapper that phones hide',()=>{
  expect(readFileSync('src/app/App.tsx','utf8')).toContain('<span className="topbar-language"><LanguageSelect/></span>');
  expect(readFileSync('src/ui/precisionUtility.css','utf8')).toMatch(/max-width:680px\)\{\.precision-shell \.utility-topbar \.topbar-language\{display:none\}/);
 });
 it('translates the new settings card and the music button in English',async()=>{
  await setLocale('en');clearMissingTranslations();
  renderToString(<SettingsPanel initialTab="general"/>);
  expect(renderToString(<MusicControl/>)).toContain('>Music<');
  expect(missingTranslations()).toEqual([]);
 });
});
