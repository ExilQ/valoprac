import {describe,expect,it} from 'vitest';
import {ammoCountLabel} from '../ui/GameHUD';
import {ALL_WEAPONS} from '../config/weapons';

describe('ammo count matches its magazine format',()=>{
 it('does not pad single-digit magazines ("2 / 6", not "02 / 6")',()=>{
  expect(ammoCountLabel(2,6)).toBe('2');expect(ammoCountLabel(0,5)).toBe('0');
 });
 it('keeps two-digit magazines steady and gives three-digit magazines a stable width',()=>{
  expect(ammoCountLabel(5,25)).toBe('05');expect(ammoCountLabel(99,100)).toBe('099');expect(ammoCountLabel(100,100)).toBe('100');
 });
 it('never changes width while a magazine empties, for every weapon',()=>{
  for(const [id,w] of Object.entries(ALL_WEAPONS)){if(!w.magazine)continue;const width=ammoCountLabel(w.magazine,w.magazine).length;
   for(let n=0;n<=w.magazine;n++)expect(ammoCountLabel(n,w.magazine).length,`${id} ${n}`).toBe(width);}
 });
});
