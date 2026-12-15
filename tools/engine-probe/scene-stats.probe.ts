import {it,vi} from 'vitest';
const stub=():any=>new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>0:k==='then'?undefined:k==='length'?0:stub(),apply:()=>stub(),construct:()=>stub()});
function fakeCanvas():any{return {style:{},width:300,height:150,setAttribute(){},addEventListener(){},removeEventListener(){},remove(){},getContext:()=>new Proxy({},{get:(t,k)=>k==='canvas'?fakeCanvas():k==='measureText'?()=>({width:10}):k==='getImageData'||k==='createImageData'?(_x:number,_y:number,w=1,h=1)=>({data:new Uint8ClampedArray(Math.max(1,(w|0)*(h|0))*4),width:w,height:h}):typeof k==='string'&&/^(create|get)/.test(k)?()=>stub():()=>undefined,set:()=>true}),toDataURL:()=>'',closest:()=>null,parentElement:null};}
(globalThis as any).window={devicePixelRatio:1,addEventListener(){},removeEventListener(){},dispatchEvent(){},location:{hash:''}};
(globalThis as any).document={createElement:(n:string)=>n==='canvas'?fakeCanvas():{style:{},setAttribute(){},appendChild(){}},createElementNS:()=>fakeCanvas(),addEventListener(){},removeEventListener(){},documentElement:{lang:'ko'}};
(globalThis as any).ResizeObserver=class{observe(){}disconnect(){}};
vi.mock('three',async()=>{const actual=await vi.importActual<typeof import('three')>('three');
  class WebGLRenderer{domElement=fakeCanvas();capabilities={getMaxAnisotropy:()=>16,isWebGL2:true,maxTextureSize:8192,maxSamples:4};
    info={autoReset:false,reset(){},render:{calls:0,triangles:0},memory:{},programs:[]};shadowMap={enabled:false,autoUpdate:false,needsUpdate:false,type:0,render(){}};
    renderLists={dispose(){}};extensions={has:()=>false,get:()=>null};outputColorSpace='';toneMapping=0;toneMappingExposure=1;autoClear=true;
    private ratio=1;getContext(){return new Proxy({},{get:(t,k)=>k==='getContextAttributes'?()=>({antialias:true}):k==='getParameter'?()=>'NVIDIA GeForce RTX 3060':k==='isContextLost'?()=>false:()=>null});}
    setPixelRatio(r:number){this.ratio=r;}getPixelRatio(){return this.ratio;}setSize(){}getSize(v:any){return v.set(1920,1080);}getDrawingBufferSize(v:any){return v.set(1920,1080);}
    setClearColor(){}render(){}compile(){}clearDepth(){}clear(){}setRenderTarget(){}getRenderTarget(){return null;}dispose(){}forceContextLoss(){}getClearColor(c:any){return c;}getClearAlpha(){return 1;}
    initTexture(){}copyFramebufferToTexture(){}readRenderTargetPixels(){}setViewport(){}setScissor(){}setScissorTest(){}getCurrentViewport(v:any){return v;}state={buffers:{depth:{setMask(){}},color:{setMask(){}}},reset(){}};}
  class PMREMGenerator{constructor(){}fromScene(){return new actual.WebGLRenderTarget(1,1);}fromEquirectangular(){return new actual.WebGLRenderTarget(1,1);}compileEquirectangularShader(){}dispose(){}}
  return {...actual,WebGLRenderer,PMREMGenerator};});
import * as T from 'three';
import {RangeRenderer} from '../../src/engine/rendering/RangeRenderer';
import {Simulation} from '../../src/engine/simulation/Simulation';
import {DEFAULT_SETTINGS,sanitizeSettings,GRAPHICS_PRESETS} from '../../src/config/settings';
import type {Mode,Settings} from '../../src/engine/types';
function stats(scene:T.Scene,camera:T.Camera){
  scene.updateMatrixWorld(true);(camera as any).updateMatrixWorld?.(true);
  const frustum=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  let draws=0,tris=0,casters=0,casterTris=0,instances=0;const mats=new Set<string>();const sphere=new T.Sphere();
  const visit=(o:T.Object3D)=>{if(!o.visible)return;const m=o as T.Mesh;
    if((m as any).isMesh||(m as any).isLine||(m as any).isPoints){const g=m.geometry as T.BufferGeometry;
      let inView=true;if(m.frustumCulled&&g){if(!g.boundingSphere)g.computeBoundingSphere();sphere.copy(g.boundingSphere!).applyMatrix4(m.matrixWorld);inView=frustum.intersectsSphere(sphere);}
      const count=(m as any).isInstancedMesh?(m as any).count:1;const groups=Array.isArray(m.material)?Math.max(1,g.groups.length):1;
      const t=(g.index?g.index.count:(g.getAttribute('position')?.count??0))/3*count;
      if(inView){draws+=groups;tris+=t;instances+=count;for(const mm of [m.material].flat())mats.add((mm as any).type);}
      if(m.castShadow){casters+=groups;casterTris+=t;}}
    for(const c of o.children)visit(c);};
  visit(scene);return {draws,tris:Math.round(tris),instances,shadowDraws:casters,shadowTris:Math.round(casterTris),materialTypes:[...mats].join(',')};
}
const MAPS:[string,Mode,Partial<Settings>][]=[['range','free',{targetCount:5}],['duel','free',{practiceMap:'duel',targetCount:1,combatMode:'gunfight'}],
  ['ascent','free',{practiceMap:'ascent',combatMode:'gunfight'}],['complex','free',{practiceMap:'complex',combatMode:'gunfight'}]];
it('scene stats',async()=>{
  const out:string[]=[];
  for(const preset of ['minimum','low','medium','high','ultra'] as const)for(const [name,mode,patch] of MAPS){
    try{const settings=sanitizeSettings({...DEFAULT_SETTINGS,...GRAPHICS_PRESETS[preset],...patch} as Settings);
      const sim=new Simulation(mode,'rifleA',settings);const host:any={clientWidth:1920,clientHeight:1080,appendChild(){},closest:()=>null};
      const rr=new RangeRenderer(host,sim,settings,{recordFrames:false});sim.running=true;for(let i=0;i<60;i++)sim.step(1/120,{} as never);
      rr.render(1,1/144,false,false);const r:any=rr;
      const w=stats(r.scene,r.camera),v=stats(r.weaponScene,r.weaponCamera);
      out.push(`${preset.padEnd(8)} ${name.padEnd(8)} world draws ${w.draws} tris ${w.tris} | shadow draws ${w.shadowDraws} tris ${w.shadowTris} | viewmodel draws ${v.draws} tris ${v.tris} | shadow ${r.sun.shadow.mapSize.x} pp:${!!r.composer}`);
      rr.dispose();}catch(e){out.push(`${preset} ${name} FAILED ${(e as Error).stack?.split('\n').slice(0,4).join(' | ')}`);}
  }
  console.log(out.join('\n'));
},300000);
