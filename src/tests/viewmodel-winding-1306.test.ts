import {describe,expect,it} from 'vitest';
import {Group,Mesh,MeshStandardMaterial,type Object3D} from 'three';
import {backFacingArea} from './helpers/winding';
import {ALL_GUNS,isArsenal,KNIFE_SKIN_IDS} from '../config/weapons';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {createKnifeView} from '../engine/rendering/KnifeView';
import {defenderWeaponGeometry} from '../engine/rendering/DefenderWeaponGeometry';

// Audit M52. The sheriff's fluted cylinder wall was wound toward its axis: back-face culling dropped
// the near wall, so the frame window showed the far wall from inside, a hollow half-pipe (29,337 mm2
// of first hits on back faces, 52 % of what it showed). A ray through a seam of a merged detail mesh can
// still land on a single back face (two rays, 2 % of the Guardian's details); a wall wound the wrong way
// shows a quarter or more of its mesh from inside.
const MAX_SHARE=.1;
function worst(root:Object3D){return [...backFacingArea(root)].filter(([,{back,seen}])=>back>MAX_SHARE*seen)
 .map(([name,{back,seen}])=>[name,Math.round(back*1e6),Math.round(back/seen*100)+'%']);}
const gun=(id:(typeof ALL_GUNS)[number])=>{const g=new Group();g.add((isArsenal(id)?createArsenalView(id,x=>x,m=>m):createWeaponView(id,x=>x,m=>m)).root);return g;};

// A full ray scan of one model takes 1-6 s; under a loaded full build that passes the 5 s default.
const SCAN_MS=30000;
describe('M52: every viewmodel part is wound outward',()=>{
 for(const id of ALL_GUNS)it(`${id}`,()=>{expect(worst(gun(id))).toEqual([]);},SCAN_MS);
 for(const skin of KNIFE_SKIN_IDS)it(`knife ${skin}`,()=>{expect(worst(createKnifeView(x=>x,m=>m,undefined,skin).root)).toEqual([]);},SCAN_MS);
 for(const id of ['rifleA','rifleB','operator','sheriff'] as const)it(`third-person ${id}`,()=>{
  expect(worst(new Mesh(defenderWeaponGeometry(id),new MeshStandardMaterial()))).toEqual([]);},SCAN_MS);
 it('the sheriff cylinder shows its outer wall',()=>{
  const cylinder=[...backFacingArea(gun('sheriff'))].find(([name])=>name.startsWith('revolver cylinder (120'));
  expect(cylinder).toBeDefined();expect(cylinder![1].back*1e6).toBeLessThan(50);},SCAN_MS);
});
