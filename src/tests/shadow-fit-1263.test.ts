import {describe,expect,it} from 'vitest';
import * as THREE from 'three';
import {applyShadowFit,fitDirectionalShadow,shadowCoverage} from '../engine/rendering/ShadowFit';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {MAP_COURSES} from '../config/mapCourses';

/** Projects a world point with the shadow camera exactly as three's LightShadow does. */
function shadowNdc(light:THREE.DirectionalLight,p:THREE.Vector3){
  light.updateMatrixWorld(true);light.target.updateMatrixWorld(true);
  light.shadow.updateMatrices(light);
  return p.clone().applyMatrix4(light.shadow.matrix);
}

describe('12.63 sun shadow frustum fit',()=>{
  const maps=['tactical','complex','garage','long','site','bunny','wallbang',...MAP_COURSES.map(c=>c.id)];
  for(const map of maps)it(`${map}: every caster and receiver corner lands inside the shadow map`,()=>{
    const sim=new Simulation('free','rifleA',sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:map} as never),{});
    const b=sim.level?.bounds??[-24,-24,48,48],cx=b[0]+b[2]/2,cz=b[1]+b[3]/2;
    const light=new THREE.DirectionalLight();light.position.set(cx-35,65,cz+38);light.target.position.set(cx,0,cz);
    const box=shadowCoverage(sim.level?.bounds??null,sim.obstacles,[]);
    expect(box.isEmpty()).toBe(false);
    const texel=applyShadowFit(light.shadow.camera,fitDirectionalShadow(light.position,light.target.position,box),4096);
    expect(texel).toBeLessThan(.04);
    for(let i=0;i<8;i++){
      const p=new THREE.Vector3(i&1?box.max.x:box.min.x,i&2?box.max.y:box.min.y,i&4?box.max.z:box.min.z),uvz=shadowNdc(light,p);
      // light.shadow.matrix maps into [0,1] texture space (x, y) and depth (z).
      for(const v of [uvz.x,uvz.y,uvz.z]){expect(v).toBeGreaterThanOrEqual(0);expect(v).toBeLessThanOrEqual(1);}
    }
  });
  it('a caster between the light and the floor really shadows it (orientation check)',()=>{
    const light=new THREE.DirectionalLight();light.position.set(-35,65,38);light.target.position.set(0,0,0);
    const box=new THREE.Box3(new THREE.Vector3(-20,0,-20),new THREE.Vector3(20,6,20));
    applyShadowFit(light.shadow.camera,fitDirectionalShadow(light.position,light.target.position,box),2048);
    const top=shadowNdc(light,new THREE.Vector3(0,6,0)),floor=shadowNdc(light,new THREE.Vector3(0,0,0));
    // The roof point is nearer the light (smaller depth) than the floor point under it.
    expect(top.z).toBeLessThan(floor.z);
  });
});
