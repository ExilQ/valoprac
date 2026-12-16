import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {setLocale,translateText} from '../i18n/locale';
import {localizedHostProps} from '../i18n/host';
import english from '../i18n/catalog.en.json';

// 13.13 (C44): a count in front of a word that starts with D or d ("3defensive angles") was glued to it,
// because the number spacing kept D and x glued for units such as "3D" and "2x".
describe('a number before a translated word starting with D',()=>{
 beforeAll(async()=>{await setLocale('en');});
 afterAll(async()=>{await setLocale('ko');});
 it('spaces the angle lines of the in-game panel and the death replay',()=>{
  expect(translateText('3개 방어각 · 엄폐하며 순차 확인')).toBe('3 defensive angles · use cover to clear them in sequence');
  expect(translateText('2개 방어각 · 교차 사선, 한쪽씩 끊어 상대')).toBe('2 defensive angles · crossfire, cut off one line at a time');
  expect(translateText('3번 수비각')).toBe('3 defensive angle');
  expect(translateText('2번 수비수의 실제 탄도 명중')).toBe("2 defender's actual ballistic hit");
 });
 it('spaces the panel line as rendered, a number and a text child joined',()=>{
  const props=localizedHostProps('span',{children:[3,'개 방어각 · 엄폐하며 순차 확인']}) as {children:string[]};
  expect(props.children.join('')).toBe('3 defensive angles · use cover to clear them in sequence');
 });
 it('keeps units glued',()=>{
  expect(translateText('2배')).toBe('2x');
  expect(translateText('1.25배 감도')).toBe('1.25x Sensitivity');
  expect(translateText('5배 · ADS 배율')).toBe('5x · ADS multiplier');
 });
 it('never glues a number to a translated word',()=>{
  const glued=english.entries.filter(e=>/^[가-힣]/.test(e.source)&&/^[A-Za-z]{2}/.test(e.en))
   .map(e=>translateText(`3${e.source}`)).filter(out=>/^3[A-Za-z]{2}/.test(out));
  expect(glued).toEqual([]);
 });
});
