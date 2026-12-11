import {describe,expect,it} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {MAP_COURSES} from '../config/mapCourses';
import {ARSENAL_IDS} from '../config/arsenal';
import {defenderWeaponGeometry} from '../engine/rendering/DefenderWeaponGeometry';

// 13.09 audit M37 (guard, no defect in play): the third-person hold has its own pose for the Sheriff and the
// operator and gives every other weapon the rifle hold. Defenders carry only rifleA, rifleB, the operator and
// the Sheriff (map angles, the mixed rotation and the defender weapon setting), and rifleB's body is rifleA's
// with a longer muzzle, so no arsenal gun is ever held with a hold made for another shape.
const HELD=['rifleA','rifleB','operator','sheriff'];
const MAPS=['range','tactical','long','garage','site','mid','tower','multi','complex','bunny','wallbang',...MAP_COURSES.map(c=>c.id)];
describe('defender weapons have a third-person hold (M37)',()=>{
 it('every map hands defenders only the four held weapons',()=>{
  const seen=new Set<string>();
  for(const map of MAPS){
   const sim=new Simulation('free','rifleA',sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:map,defenderWeapon:'mixed',targetCount:8}));
   for(const m of Object.values(sim.defenders?.memories??{})){expect(HELD,`${map} ${m.weapon}`).toContain(m.weapon);seen.add(m.weapon);}
  }
  expect([...seen].sort()).toEqual([...HELD].sort());
 });
 it('the setting refuses arsenal weapons for defenders',()=>{
  for(const id of ARSENAL_IDS)expect(sanitizeSettings({...DEFAULT_SETTINGS,defenderWeapon:id as never}).defenderWeapon,id).not.toBe(id);
 });
 it('rifleB shares rifleA\'s receiver, grip and magazine (the rifle hold fits both)',()=>{
  const behind=(id:'rifleA'|'rifleB')=>{const p=defenderWeaponGeometry(id).getAttribute('position'),out:string[]=[];
   for(let i=0;i<p.count;i++)if(p.getZ(i)<.4)out.push([p.getX(i),p.getY(i),p.getZ(i)].map(v=>v.toFixed(4)).join(','));return out.sort();};
  expect(behind('rifleB')).toEqual(behind('rifleA'));
 });
});
