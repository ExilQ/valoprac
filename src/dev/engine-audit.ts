import {Simulation} from '../engine/simulation/Simulation';
import {RangeRenderer} from '../engine/rendering/RangeRenderer';
import {DEFAULT_SETTINGS,GRAPHICS_PRESETS} from '../config/settings';
import {emptyInput,type PracticeMap,type Settings} from '../engine/types';
import {deterministicState,integrityHash} from '../engine/replay/integrity';
const host=document.getElementById('stage')!,status=document.getElementById('status')!;
let renderer:RangeRenderer|null=null;
const percentile=(a:number[],q:number)=>{const s=a.slice().sort((a,b)=>a-b);return s[Math.min(s.length-1,Math.floor((s.length-1)*q))]??null;};
const textures=()=>{const seen=new Set<any>();
  let bytes=0;
  for(const scene of[renderer!.scene,(renderer as any).weaponScene])scene.traverse((o:any)=>{for(const m of(Array.isArray(o.material)?o.material:[o.material]))if(m)for(const v of Object.values(m) as any[]){if(!v?.isTexture||seen.has(v))continue;
  seen.add(v);
  const w=v.image?.width??0,h=v.image?.height??0;
  bytes+=w*h*4*(v.generateMipmaps?4/3:1);}});
  return{uniqueMaterialTextures:seen.size,estimatedRGBA8Bytes:Math.round(bytes),method:'CPU-visible texture dimensions only, RGBA8/mipmap estimate; excludes hidden render targets and driver allocation'};};
function geometryBytes(){
 const arrays=new Set<ArrayBufferView>();
 for(const scene of [renderer!.scene,(renderer as any).weaponScene])scene.traverse((node:any)=>{
  const geometry=node.geometry;
  if(!geometry)return;
  for(const attribute of Object.values(geometry.attributes) as any[])arrays.add(attribute.array);
  if(geometry.index)arrays.add(geometry.index.array);
 });
 return [...arrays].reduce((sum,array)=>sum+array.byteLength,0);
}
(window as any).engineAudit={async run(spec:{map:PracticeMap;preset:Settings['graphicsPreset'];weapon?:any;frames?:number;scenario?:any;camera?:any;stockEffects?:boolean;overrides?:Partial<Settings>}){
 renderer?.dispose();renderer=null;status.textContent='그래픽과 재질 준비 중';
 const settings={...structuredClone(DEFAULT_SETTINGS),...GRAPHICS_PRESETS[spec.preset],graphicsPreset:spec.preset,autoGraphics:false,renderScale:1,practiceMap:spec.map,peekScenario:spec.scenario??'wide',seed:20261107,targetCount:8,frameLimit:0,physicsDiagnostics:false,...(!spec.stockEffects?{postProcessing:false,ambientOcclusion:false,antialias:false}:{}),...(spec.overrides??{})};
 const sim=new Simulation('free',spec.weapon??'rifleA',settings);
 const started=performance.now();
 renderer=new RangeRenderer(host,sim,settings,{recordFrames:false});
 const constructMs=performance.now()-started,authorityBeforeWarm=integrityHash(deterministicState(sim));
 await renderer.prepare();
 const authorityAfterWarm=integrityHash(deterministicState(sim)),programsAfterWarm=renderer.renderer.info.programs?.length??0;
 const prepareMs=performance.now()-started;
 const aimed=spec.camera==='target'?(()=>{const t=sim.targets.find(x=>x.active&&x.enabled)??sim.targets[0];
   if(!t)return null;
   const from=sim.movement.position,dx=t.position.x-from.x,dz=t.position.z-from.z,d=Math.hypot(dx,dz)||1,back=Math.min(9,d*.8);
   return {position:{x:t.position.x-dx/d*back,y:t.position.y+1.5,z:t.position.z-dz/d*back},target:{x:t.position.x,y:t.position.y+1.2,z:t.position.z},fov:103};})():null;
 const camera=aimed??(spec.camera&&spec.camera!=='target'?spec.camera:undefined)??{position:{x:sim.movement.position.x,y:sim.movement.position.y+1.64,z:sim.movement.position.z},target:{x:sim.movement.position.x,y:sim.movement.position.y+1.64,z:sim.movement.position.z-18},fov:103};
 renderer.inspectionCamera=camera;
 sim.running=true;
 const frames:number[]=[],renderCPU:number[]=[],simulationCPU:number[]=[],drawCalls:number[]=[],triangles:number[]=[],gpuTimes:number[]=[],gl=renderer.renderer.getContext() as WebGL2RenderingContext,ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
 let previous=0;
 const pending:WebGLQuery[]=[];
 for(let i=0;i<(spec.frames??48);i++){const now=await new Promise<number>(resolve=>requestAnimationFrame(resolve));
   if(previous)frames.push(now-previous);
   previous=now;
   const step=performance.now();
   for(let t=0;t<2;t++)sim.step(1/120,emptyInput());
   simulationCPU.push((performance.now()-step)/2);
   let query:WebGLQuery|null=null;
   if(ext){query=gl.createQuery();
   if(query)gl.beginQuery(ext.TIME_ELAPSED_EXT,query);}
   const start=performance.now();
   renderer.render(1,1/60,false,sim.ads);
   renderCPU.push(performance.now()-start);
   if(query){gl.endQuery(ext.TIME_ELAPSED_EXT);
   pending.push(query);}
   drawCalls.push(renderer.renderer.info.render.calls);
   triangles.push(renderer.renderer.info.render.triangles);
   if(ext)for(let j=pending.length-1;j>=0;j--){const q=pending[j];
   if(gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE)){if(!gl.getParameter(ext.GPU_DISJOINT_EXT))gpuTimes.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6);
   gl.deleteQuery(q);
   pending.splice(j,1);}}}
 for(const q of pending)gl.deleteQuery(q);
 sim.running=false;
 const counts=new Set<any>();
 for(const s of[renderer.scene,(renderer as any).weaponScene])s.traverse((o:any)=>{if(o.material)for(const m of(Array.isArray(o.material)?o.material:[o.material]))counts.add(m);});
 const row={spec,settings:{preset:settings.graphicsPreset,renderScale:renderer.renderer.getPixelRatio(),viewport:[host.clientWidth,host.clientHeight]},camera,geometryBytes:geometryBytes(),constructMs,preparationMs:prepareMs,preparationAuthorityUnchanged:authorityBeforeWarm===authorityAfterWarm,shaderProgramsAfterWarm:programsAfterWarm,shaderProgramsAddedDuringFrames:(renderer.renderer.info.programs?.length??0)-programsAfterWarm,preparation:renderer.preparationStatus,observedFrames:frames.length,averageFPS:1000/(frames.reduce((n,x)=>n+x,0)/frames.length),onePercentLowFPS:1000/(percentile(frames,.99)??Infinity),frameMs:{median:percentile(frames,.5),p95:percentile(frames,.95),p99:percentile(frames,.99),max:Math.max(...frames)},renderCPUMs:{median:percentile(renderCPU,.5),p95:percentile(renderCPU,.95)},simulationStepMs:{median:percentile(simulationCPU,.5),p95:percentile(simulationCPU,.95)},gpuTimerSupported:!!ext,gpuFrameMs:gpuTimes.length?{samples:gpuTimes.length,median:percentile(gpuTimes,.5),p95:percentile(gpuTimes,.95)}:null,drawCalls:{min:Math.min(...drawCalls),max:Math.max(...drawCalls)},triangles:{min:Math.min(...triangles),max:Math.max(...triangles)},materials:counts.size,materialLibrary:(renderer as any).materialMemory??null,characterBatches:(renderer as any).characterRendering??null,multiDrawSupported:!!gl.getExtension('WEBGL_multi_draw'),shaderPrograms:renderer.renderer.info.programs?.length??0,renderMemory:{...renderer.renderer.info.memory},textures:textures(),heap:(performance as any).memory?.usedJSHeapSize??null,capabilities:renderer.capabilities,authority:{ticks:sim.ticks,time:sim.time,position:sim.movement.position.toArray(),profile:sim.movement.profile.id},raw:{frames,renderCPU,simulationCPU},limits:['Software-renderer observations are not physical integrated/discrete GPU qualifications.','No physical input-to-photon measurement; fixed simulation-step CPU duration is measured separately.','Only finite warm frames; 1%low is an observational percentile, not long-run hardware confidence.']};
 status.textContent='측정 완료';
 return row;},async firstShotCheck(){if(!renderer)throw Error('Prepare a scene first');
   const s=renderer.simulation,previous=s.onShot;
   const before={programs:renderer.renderer.info.programs?.length??0,shots:s.shots.length,ammo:s.weapon.ammo};
   renderer.inspectionCamera=null;
   s.onShot=shot=>renderer!.addShot(shot);
   s.running=true;
   s.step(1/120,{...emptyInput(),fire:true,firePresses:1});
   renderer.render(1,1/120,false,s.ads);
   await new Promise(resolve=>requestAnimationFrame(resolve));
   s.running=false;
   s.onShot=previous;
   const after={programs:renderer.renderer.info.programs?.length??0,shots:s.shots.length,ammo:s.weapon.ammo};
   return{before,after,passed:after.programs===before.programs&&after.shots===before.shots+1&&after.ammo===before.ammo-1};},async cycleQuality(){if(!renderer)throw Error('Prepare a scene first');
   const rows=[];
   for(const preset of ['low','high','medium','ultra','low'] as const){const s={...(renderer as any).settings,...GRAPHICS_PRESETS[preset],graphicsPreset:preset,autoGraphics:false,renderScale:1,postProcessing:false,ambientOcclusion:false,antialias:false};
   renderer.applySettings(s);
   await renderer.prepare();
   renderer.render(1,1/60,false,renderer.simulation.ads);
   rows.push({preset,memory:{...renderer.renderer.info.memory},materials:renderer.materialMemory});}
   return rows;},
/** Dev only: the live renderer, for scene-graph statistics in profiling scripts. */
current(){return renderer;},
async sprayFloor(count=150){if(!renderer)throw Error('Prepare a scene first');
  const s=renderer.simulation,authority=integrityHash(deterministicState(s));
  for(let i=0;i<count;i++)renderer.addDefenderShot({origin:{x:0,y:1.6,z:0},impact:{x:(i%8)-4,y:0,z:3-(i%6)}});
  renderer.render(1,1/60,false,s.ads);
  return{shotsInjected:count,authorityUnchanged:authority===integrityHash(deterministicState(s)),decals:(renderer as any).decalBatch.count,pool:(renderer as any).surfaceImpacts.length,calls:renderer.renderer.info.render.calls,programs:renderer.renderer.info.programs?.length??0};},
dispose(){if(!renderer)return null;
  const before={...renderer.renderer.info.memory};
  renderer.dispose();
  const after={...renderer.renderer.info.memory};
  renderer=null;
  return{before,after,canvasCount:host.querySelectorAll('canvas').length};}};
