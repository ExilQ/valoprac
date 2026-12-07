import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {setLocale,translateText} from '../i18n/locale';
import english from '../i18n/catalog.en.json';
import {random} from '../aim/math';

const HANGUL=/[가-힣]/;
describe('English translation of composed labels',()=>{
 beforeAll(async()=>{await setLocale('en');});
 afterAll(async()=>{await setLocale('ko');});
 it('does not let a leading "· 감도" fragment split "감도 탐색"',()=>{
  expect(translateText('큰 각도 플릭 · 감도 0.28 · 감도 탐색 · 조건 1')).toBe('Large-angle flicks · Sensitivity 0.28 · Sensitivity Explorer · Conditions 1');
  expect(translateText('· 감도 탐색 ·')).toBe('· Sensitivity Explorer ·');
 });
 it('fully translates any two catalog phrases joined with a separator',()=>{
  // The previous greedy split left Hangul in about 4% of these pairs.
  const sources=english.entries.map(e=>e.source).filter(s=>HANGUL.test(s)&&s.length<40),rng=random(3),left:string[]=[];
  for(let i=0;i<5000;i++){const a=sources[Math.floor(rng()*sources.length)],b=sources[Math.floor(rng()*sources.length)],out=translateText(`${a} · ${b}`);
   if(HANGUL.test(out))left.push(`${a} · ${b} => ${out}`);}
  expect(left).toEqual([]);
 });
});
