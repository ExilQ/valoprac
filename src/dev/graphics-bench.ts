// Dev-only: per-feature render cost. Open /dev/graphics-bench.html and call
// graphicsBench.run({patch, frames}). Each frame is forced to finish on the GPU
// (1-pixel readback), so the time includes rasterisation, not just submission.
import {Simulation} from '../engine/simulation/Simulation';
import {RangeRenderer} from '../engine/rendering/RangeRenderer';
import {DEFAULT_SETTINGS,GRAPHICS_PRESETS} from '../config/settings';
import {emptyInput,type Settings} from '../engine/types';
const host=document.getElementById('stage')!;
let renderer:RangeRenderer|null=null;
const median=(a:number[])=>{const s=a.slice().sort((x,y)=>x-y);return s[Math.floor(s.length/2)]??0;};
function toggleSkyLight(renderer:RangeRenderer,settings:Settings,on:boolean){
  (renderer as unknown as {applySkyLight(on:boolean,shadows:boolean):void}).applySkyLight(on,settings.shadowQuality!=='off');}
(window as unknown as {graphicsBench:unknown}).graphicsBench={
 async run({patch={},preset='low',frames=24,map='range',abSkyLight=false,detail,abArtDetail=false,grade=true,realElapsed=false}:{patch?:Partial<Settings>;preset?:Settings['graphicsPreset'];frames?:number;map?:Settings['practiceMap'];
  /** VWE 7.2: alternate the baked sky light off/on every frame and time both (drift-free A/B). */abSkyLight?:boolean;
  /** VWE 7.3: force weathered material detail on or off (default: the preset's own). */detail?:boolean;
  /** VWE 7.4: alternate the optional architecture finishes off/on every frame and time both. */abArtDetail?:boolean;
  /** VWE 7.5: false compiles the tone curve without the map grade. */grade?:boolean;
  /** VWE 7.6: pass real frame intervals, so frame-interval dynamic resolution can react. */realElapsed?:boolean}){
  renderer?.dispose();renderer=null;
  const settings:Settings={...structuredClone(DEFAULT_SETTINGS),...GRAPHICS_PRESETS[preset],autoGraphics:false,practiceMap:map,targetCount:5,frameLimit:0,...patch};
  const sim=new Simulation('free','rifleA',settings);const p0=performance.now();renderer=new RangeRenderer(host,sim,settings,{recordFrames:false,neutralGrade:!grade});await renderer.prepare();
  const library=(renderer as unknown as {materialLibrary:{setDetail(on:boolean):void;stats():{textureSets:number;estimatedTextureBytes:number}}}).materialLibrary;
  if(detail!==undefined)library.setDetail(detail);const prepareMs=performance.now()-p0;sim.running=true;
  const gl=renderer.renderer.getContext(),pixel=new Uint8Array(4),times:number[]=[],cpu:number[]=[],onTimes:number[]=[],offTimes:number[]=[];
  let last=performance.now();
  for(let i=0;i<frames+4;i++){
   await new Promise(r=>requestAnimationFrame(r));const now=performance.now(),elapsed=realElapsed?(now-last)/1000:1/60;last=now;sim.step(1/120,emptyInput());sim.step(1/120,emptyInput());
   if(abSkyLight)toggleSkyLight(renderer,settings,i%2===1);
   if(abArtDetail)renderer.benchArtDetailOff=i%2===0;
   const t0=performance.now();renderer.render(1,elapsed,false,false);const t1=performance.now();gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);const t2=performance.now();
   if(i>=4){cpu.push(t1-t0);times.push(t2-t0);(i%2?onTimes:offTimes).push(t2-t0);}
  }
  const info=renderer.renderer.info,r=renderer as unknown as {composer:{passes:unknown[]}|null;sun:{shadow:{mapSize:{x:number}}}};
  const size=renderer.renderer.getDrawingBufferSize(new (await import('three')).Vector2());
  const ab=abSkyLight?{skyLightOnMs:+median(onTimes).toFixed(2),skyLightOffMs:+median(offTimes).toFixed(2)}:abArtDetail?
   {artDetailOnMs:+median(onTimes).toFixed(2),artDetailOffMs:+median(offTimes).toFixed(2)}:{};
  const {textureSets,estimatedTextureBytes}=library.stats();
  // Time to (re)build the weathered maps on this machine: off, then on.
  library.setDetail(false);const d0=performance.now();library.setDetail(true);const detailMs=Math.round(performance.now()-d0);library.setDetail(detail??true);
  return {...ab,prepareMs:Math.round(prepareMs),detailMs,textureSets,estimatedTextureBytes,
   frameMs:+median(times).toFixed(2),cpuMs:+median(cpu).toFixed(2),calls:info.render.calls,triangles:info.render.triangles,
   programs:info.programs?.length??0,passes:r.composer?.passes.length??0,shadowMap:renderer.renderer.shadowMap.enabled?r.sun.shadow.mapSize.x:0,
   buffer:[size.x,size.y],resolution:+renderer.resolutionFactor.toFixed(3)};
 }
};
