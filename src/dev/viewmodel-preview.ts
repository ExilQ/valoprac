// Dev-only: render the first-person viewmodel of every weapon at rest, in ADS,
// while strafing, reloading or firing. Open /dev/viewmodel-preview.html and call
// viewmodelPreview.show({weapon,ads,strafe,reload,fire}).
import {Simulation} from '../engine/simulation/Simulation';
import {RangeRenderer} from '../engine/rendering/RangeRenderer';
import {DEFAULT_SETTINGS,GRAPHICS_PRESETS} from '../config/settings';
import {emptyInput,type Settings,type WeaponId} from '../engine/types';
import * as THREE from 'three';
const host=document.getElementById('stage')!,status=document.getElementById('status')!;
let renderer:RangeRenderer|null=null,sim:Simulation|null=null;
(window as unknown as {viewmodelPreview:unknown}).viewmodelPreview={
 async show({weapon='rifleA',ads=false,strafe=0,reload=0,fire=0,preset='high',fov,closeup,draw}:{draw?:number;weapon?:WeaponId;ads?:boolean;strafe?:number;reload?:number;fire?:number;preset?:Settings['graphicsPreset'];fov?:number;closeup?:{from:[number,number,number];to:[number,number,number];fov?:number}}){
  renderer?.dispose();
  const settings={...structuredClone(DEFAULT_SETTINGS),...GRAPHICS_PRESETS[preset],graphicsPreset:preset,autoGraphics:false,renderScale:1,practiceMap:'range' as const,targetCount:3,frameLimit:0,infiniteReserve:true,...(fov?{fov}:{})};
  sim=new Simulation('free',weapon,settings);renderer=new RangeRenderer(host,sim,settings,{recordFrames:false});await renderer.prepare();sim.running=true;
  // Settle the equip motion, then hold the requested input.
  for(let i=0;i<150;i++){sim.step(1/120,emptyInput());if(i%15===14)renderer.render(1,15/120,false,false);}
  const input={...emptyInput(),ads,strafe};
  if(reload){sim.weapon.ammo=Math.max(0,sim.weapon.ammo-5);sim.step(1/120,{...input,reload:true});}
  const ticks=reload?Math.round(reload*120):fire?Math.round(fire*120):ads?60:strafe?54:1;
  for(let i=0;i<ticks;i++){sim.step(1/120,{...input,fire:fire>0});if(i%6===5||i===ticks-1)renderer.render(1,6/120,false,ads);}
  // Freeze the swap motion at draw progress `draw` (0 = swap pressed, 1 = ready).
  if(draw!==undefined){const w=sim.weapon;w.equipUntil=sim.time+w.profile.equipTime*(1-draw);renderer.render(1,0,false,false);}
  if(closeup){
   // Inspect the hands: render the weapon scene from a point in weapon-root space.
   const r=renderer as unknown as {renderer:THREE.WebGLRenderer;weaponScene:THREE.Scene;weapon:THREE.Object3D;weaponCamera:THREE.PerspectiveCamera};
   const cam=new THREE.PerspectiveCamera(closeup.fov??40,r.weaponCamera.aspect,.005,4);r.weapon.updateMatrixWorld(true);
   cam.position.copy(r.weapon.localToWorld(new THREE.Vector3(...closeup.from)));cam.lookAt(r.weapon.localToWorld(new THREE.Vector3(...closeup.to)));
   const bg=r.weaponScene.background;
   r.weaponScene.background=new THREE.Color(0x8fa3ab);
   r.renderer.setRenderTarget(null);
   r.renderer.autoClear=true;
   r.renderer.render(r.weaponScene,cam);
   r.weaponScene.background=bg;
  }
  status.textContent=`${weapon}${draw!==undefined?` draw ${draw}`:''}${ads?' ADS':''}${strafe?' strafe':''}${reload?` reload ${reload}s`:''}${fire?` fire ${fire}s`:''}`;return true;
 },
 dispose(){renderer?.dispose();renderer=null;return true;}
};
