import {describe,expect,it} from 'vitest';
import {cos,sin,tan} from '../engine/math/portable';
import {remPio2Tables} from '../engine/math/remPio2Large';

// Reference values are V8's (fdlibm) results, so these hold on any engine.
const KNOWN:[string,(x:number)=>number,number,number][]=[
 ['sin',sin,1e22,-0.8522008497671888],
 ['sin',sin,Number.MAX_VALUE,0.004961954789184062],
 ['sin',sin,-1e300,0.8178819121159085],
 ['cos',cos,1e300,-0.5753861119575491],
 ['sin',sin,2**60*1.37,-0.4579065406230428],
 ['tan',tan,2**60*1.37,0.5150802776033532],
];

describe('portable trigonometry beyond 2^19·π/2',()=>{
 it('derives fdlibm\'s 2/π and π/2 tables exactly',()=>{
  const {twoOverPi,pio2}=remPio2Tables();
  expect([...twoOverPi.slice(0,6)]).toEqual([0xa2f983,0x6e4e44,0x1529fc,0x2757d1,0xf534dd,0xc0db62]);
  expect([twoOverPi[64],twoOverPi[65]]).toEqual([0x60e27b,0xc08c6b]);
  expect([pio2[0],pio2[1],pio2[2]]).toEqual([1.57079625129699707031,7.54978941586159635335e-08,5.39030252995776476554e-15]);
 });
 it('returns the fdlibm result for huge finite arguments',()=>{
  for(const [,fn,x,expected] of KNOWN)expect(Object.is(fn(x),expected)).toBe(true);
 });
 it('stays bounded and matches this engine bit for bit on a sweep',()=>{
  let seed=7;const next=()=>{seed=(seed*1103515245+12345)%2147483648;return seed/2147483648;};
  for(let i=0;i<4000;i++){
   const x=(next()<.5?-1:1)*2**(19+next()*1000);
   expect(Math.abs(sin(x))).toBeLessThanOrEqual(1);expect(Math.abs(cos(x))).toBeLessThanOrEqual(1);
   expect(Object.is(sin(x),Math.sin(x))&&Object.is(cos(x),Math.cos(x))&&Object.is(tan(x),Math.tan(x))).toBe(true);
  }
 });
});
