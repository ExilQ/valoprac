import {describe,expect,it} from 'vitest';
import * as THREE from 'three';
import {LIGHT_BALANCE,LOW_LIGHT_BALANCE,unrealLookFor} from '../config/unrealLook';
import {SKY_SIDE,SkyOcclusion,patchSkyOcclusionShader} from '../engine/rendering/SkyOcclusion';

/** Linear irradiance on a vertical wall: sun (cos to its normal), hemisphere at mid-height, sky side term. */
function wall(normal:THREE.Vector3,toSun:THREE.Vector3,balance:{sunScale:number;skyScale:number},side=0){
  const sun=3.3*balance.sunScale*Math.max(0,normal.dot(toSun)),sky=1.04*balance.skyScale*(1+side*(normal.x*toSun.x+normal.z*toSun.z)/Math.hypot(toSun.x,toSun.z));
  return sun+sky;
}

describe('VWE 8.3 light and shade',()=>{
  it('keeps Minimum on the map lights and balances sun against sky above it',()=>{
    expect(unrealLookFor('minimum')).toMatchObject({sunScale:1,skyScale:1,fillScale:1});
    for(const preset of ['medium','high','ultra'] as const)expect(unrealLookFor(preset)).toMatchObject(LIGHT_BALANCE);
    expect(unrealLookFor('low')).toMatchObject(LOW_LIGHT_BALANCE);
    expect(LIGHT_BALANCE.sunScale).toBeGreaterThan(1);expect(LIGHT_BALANCE.skyScale).toBeLessThan(1);
    expect(LOW_LIGHT_BALANCE.skyScale).toBeGreaterThan(LIGHT_BALANCE.skyScale);
  });
  it('makes a wall turned from the sun darker against a sunlit one without darkening the sunlit one',()=>{
    const toSun=new THREE.Vector3(-35,65,38).normalize(),lit=new THREE.Vector3(0,0,1),shade=new THREE.Vector3(0,0,-1),none={sunScale:1,skyScale:1};
    const before=wall(lit,toSun,none)/wall(shade,toSun,none),after=wall(lit,toSun,LIGHT_BALANCE,SKY_SIDE)/wall(shade,toSun,LIGHT_BALANCE,SKY_SIDE);
    expect(after).toBeGreaterThan(before*1.6);
    expect(wall(lit,toSun,LIGHT_BALANCE,SKY_SIDE)).toBeGreaterThan(wall(lit,toSun,none)*.98);
  });
  it('scales sky light on vertical faces by their side of the sun, leaving floors alone',()=>{
    const sky=new SkyOcclusion([],[-10,-10,20,20],new THREE.Vector3(-35,65,38).normalize());
    const side=sky.uniforms.valopracSkySide.value;
    expect(Math.hypot(side.x,side.y)).toBeCloseTo(1);expect(side.x).toBeLessThan(0);expect(side.y).toBeGreaterThan(0);expect(side.z).toBe(SKY_SIDE);
    const shader={vertexShader:THREE.ShaderLib.standard.vertexShader,fragmentShader:THREE.ShaderLib.standard.fragmentShader};
    expect(patchSkyOcclusionShader(shader)).toBe(true);
    expect(shader.vertexShader).toContain('vSkyAoSide = 1.0 + valopracSkySide.z * dot( skyAoNormal.xz, valopracSkySide.xy );');
    expect(shader.fragmentShader).toContain('reflectedLight.indirectDiffuse *= vSkyAoSide;');
    sky.dispose();
  });
});
