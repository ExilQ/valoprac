import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {setLocale,translateText} from '../i18n/locale';
import {localizedHostProps} from '../i18n/host';

// 13.13 (C46): a labelled count such as "지나간 표적 22개" read "escaped targets 22 items" in English.
// The bare counter after a label and its number is dropped; a count with nothing in front keeps "items".
describe('a counter after a labelled count',()=>{
 beforeAll(async()=>{await setLocale('en');});
 afterAll(async()=>{await setLocale('ko');});
 const render=(children:unknown[])=>(localizedHostProps('p',{children}) as {children:string|string[]}).children;
 const text=(children:unknown[])=>{const out=render(children);return Array.isArray(out)?out.join(''):out;};
 it('reads the warm-up result line without "items"',()=>{
  const line=text(['발사 ',30,'발 · 명중률 ','50.0','% · 지나간 표적 ',22,'개']);
  expect(line).toMatch(/escaped targets 22$/);
  expect(line).not.toMatch(/items/);
 });
 it('drops the counter after other labelled counts',()=>{
  expect(translateText('벽 탄착 18개')).toBe('Wall impacts 18');
  expect(translateText('경로 표본 240개')).toBe('Route samples 240');
  expect(translateText('수비각 3개')).toBe('Defensive angles 3');
  expect(text(['경로 표본 ',240,'개'])).toBe('Route samples 240');
 });
 it('keeps "items" where no label stands in front, and leaves counted phrases alone',()=>{
  expect(translateText('7개')).toBe('7 items');
  expect(text([7,'개'])).toBe('7 items');
  expect(translateText('3개 방어각 · 엄폐하며 순차 확인')).toBe('3 defensive angles · use cover to clear them in sequence');
  expect(translateText('25개/분')).toBe('25 targets/min');
 });
});
