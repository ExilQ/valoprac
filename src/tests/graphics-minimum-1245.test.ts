import {describe,expect,it} from 'vitest';
import * as THREE from 'three';
import {DEFAULT_SETTINGS,GRAPHICS_PRESETS,sanitizeSettings} from '../config/settings';
import {automaticGraphicsPatch} from '../config/graphicsPolicy';
import {SimpleMaterialSwap} from '../engine/rendering/SimpleMaterials';
import {createEnemyRim,useEnemyRim} from '../engine/rendering/CharacterMaterial';
import {recommendPreset} from '../engine/rendering/graphicsBenchmark';

describe('12.45 minimum graphics preset',()=>{
 it('is the cheapest bundle and survives sanitising',()=>{
  expect(GRAPHICS_PRESETS.minimum).toMatchObject({shadowQuality:'off',antialias:false,postProcessing:false,ambientOcclusion:false,textureQuality:'low',effectsQuality:'low'});
  expect(GRAPHICS_PRESETS.minimum.renderScale!).toBeLessThan(GRAPHICS_PRESETS.low.renderScale!);
  expect(sanitizeSettings({...DEFAULT_SETTINGS,...GRAPHICS_PRESETS.minimum}).graphicsPreset).toBe('minimum');
  expect(sanitizeSettings({...DEFAULT_SETTINGS,graphicsPreset:'potato'}).graphicsPreset).toBe(DEFAULT_SETTINGS.graphicsPreset);
 });
 it('is applied automatically only for software rendering',()=>{
  const s=structuredClone(DEFAULT_SETTINGS);
  expect(automaticGraphicsPatch(s,true,'software').graphicsPreset).toBe('minimum');
  expect(automaticGraphicsPatch(s,true,'integrated').graphicsPreset).toBe('low');
  expect(automaticGraphicsPatch({...s,autoGraphics:false},true,'software')).toEqual({});
 });
 it('is recommended when even Low misses the frame budget',()=>{
  const m=(preset:'minimum'|'low',ms:number)=>({preset,medianMs:ms,p90Ms:ms,fps:Math.round(1000/ms),completed:true});
  expect(recommendPreset([m('minimum',12),m('low',30)],1000/60)).toBe('minimum');
  expect(recommendPreset([m('minimum',8),m('low',12)],1000/60)).toBe('low');
 });
 it('swaps PBR surfaces for Lambert stand-ins and restores them exactly',()=>{
  const scene=new THREE.Scene();
  const surface=new THREE.MeshStandardMaterial({color:0x808890,map:new THREE.Texture(),normalMap:new THREE.Texture()});surface.userData.surfaceMaterialManaged=true;
  const sign=new THREE.MeshStandardMaterial({map:new THREE.Texture(),transparent:true});
  const basic=new THREE.MeshBasicMaterial();
  const rim=createEnemyRim('red'),character=useEnemyRim(new THREE.MeshStandardMaterial({vertexColors:true}),rim);
  const a=new THREE.Mesh(new THREE.BoxGeometry(),surface),b=new THREE.Mesh(new THREE.BoxGeometry(),sign),c=new THREE.Mesh(new THREE.BoxGeometry(),basic),d=new THREE.Mesh(new THREE.BoxGeometry(),character);
  scene.add(a,b,c,d);
  const swap=new SimpleMaterialSwap();swap.apply([scene],true);
  expect(a.material).toBeInstanceOf(THREE.MeshLambertMaterial);
  expect((a.material as unknown as THREE.MeshLambertMaterial).map).toBeNull();
  expect((a.material as unknown as THREE.MeshLambertMaterial).color.getHex()).toBe(0x808890);
  expect((b.material as unknown as THREE.MeshLambertMaterial).map).toBe(sign.map);
  expect(c.material).toBe(basic);
  expect((d.material as unknown as THREE.MeshLambertMaterial).vertexColors).toBe(true);
  expect((d.material as THREE.Material).userData.enemyRim).toBe(rim);
  surface.color.setHex(0xff0000);swap.sync();expect((a.material as unknown as THREE.MeshLambertMaterial).color.getHex()).toBe(0xff0000);
  swap.apply([scene],true);expect(a.material).toBeInstanceOf(THREE.MeshLambertMaterial);
  swap.apply([scene],false);
  expect(a.material).toBe(surface);expect(b.material).toBe(sign);expect(c.material).toBe(basic);expect(d.material).toBe(character);
  swap.dispose();
 });
});
