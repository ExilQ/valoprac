import * as T from 'three';

/**
 * 13.11: muzzle flash, smoke and barrel heat for every first-person gun, in one mesh and one draw.
 *
 * A real muzzle flash has phases (see docs/REAL_FIREARM_MODELS_13.11.md): a white primary flash
 * and the reddish intermediate disc right at the muzzle, then, a few milliseconds later, the
 * secondary flash, a yellow-orange fireball where the propellant gases mix with air, and a few
 * glowing powder sparks. A muzzle device changes the shape: a pronged flash hider breaks the
 * blast into narrow jets and mostly stops the secondary flash, a slant compensator throws it up
 * and to the right, a brake throws it sideways, a top-ported compensator throws it upward, a
 * shotgun choke gives a wide cone with many sparks, and a suppressor leaves only a faint glow
 * (with a brighter "first round" flash when the can is cold). A revolver also flashes at the
 * gap between the cylinder and the barrel.
 *
 * Every part is driven by the time since the shot, never by frame counts, so the flash looks
 * the same at any frame rate; `firstFrame` keeps one frame of it on screen when a frame lands
 * after the real flash has already ended. Sustained fire heats the barrel: smoke wisps rise from
 * the muzzle and, much later, the barrel end (or the suppressor) glows dull red. All of it fades
 * when aiming down sights so it never hides the target.
 */
export type MuzzleDevice='crown'|'hider'|'slant'|'brake'|'comp'|'choke'|'suppressor'|'revolver';
export type MuzzleCaliber='pistol'|'magnum'|'rifle'|'shotgun';
export interface MuzzleEffectSpec{
 device:MuzzleDevice;caliber:MuzzleCaliber;
 /** Outer radius of the part that heats (barrel end or suppressor) and how far back it glows. */
 hotRadius:number;hotLength:number;
 /** Revolvers: distance (metres, +z) from the muzzle back to the cylinder gap. */
 cylinderGap?:number;
}
const DEVICE_INDEX:Record<MuzzleDevice,number>={crown:0,hider:1,slant:2,brake:3,comp:4,choke:5,suppressor:6,revolver:7};
/** Flash length (metres) and secondary-flash share per device, from the device's real behaviour. */
const DEVICE_LOOK:Record<MuzzleDevice,{length:number;secondary:number;sparks:number}>={
 crown:{length:.15,secondary:1,sparks:8},hider:{length:.085,secondary:.22,sparks:5},slant:{length:.1,secondary:.5,sparks:6},
 brake:{length:.07,secondary:.6,sparks:6},comp:{length:.08,secondary:.55,sparks:6},choke:{length:.21,secondary:1.05,sparks:14},
 suppressor:{length:.028,secondary:.04,sparks:0},revolver:{length:.14,secondary:1.15,sparks:9},
};
const CALIBER_SIZE:Record<MuzzleCaliber,number>={pistol:.72,magnum:1.05,rifle:1,shotgun:1.25};
/** Seconds after a shot when every flash part has ended. */
export const MUZZLE_FLASH_SECONDS=.075;
const SPARKS=14,PUFFS=6,SLEEVE_SEGMENTS=14;

const vertexShader=`
attribute vec2 aUv;attribute float aPart;attribute float aSeed;
uniform float uAge,uAds,uTime,uSmoke,uGlow,uSize,uLength,uSecondary,uFirst,uSparks,uDevice;
varying vec2 vUv;varying float vPart;varying float vSeed;varying float vLevel;
float hash(float n){return fract(sin(n)*43758.5453);}
void main(){
 vUv=aUv;vPart=aPart;vSeed=aSeed;
 float a=uAge,size=uSize*(1.-.5*uAds),level=0.;
 float core=exp(-a/.0045),inter=smoothstep(0.,.0015,a)*exp(-a/.009),second=uSecondary*smoothstep(.002,.009,a)*exp(-max(a-.009,0.)/.016);
 vec3 p=position;
 if(aPart<.5){level=max(core,inter);p.xy*=size*(1.+uFirst*.6);}
 else if(aPart<2.5){level=max(core,max(inter,second*.8));p*=size;p.z*=uLength/.1*(1.+uFirst*.4);}
 else if(aPart<3.5){level=second;vec4 mv=modelViewMatrix*vec4(position*vec3(1.,1.,uLength/.1)*size,1.);mv.xy+=aUv*.05*size*(.6+.8*smoothstep(.004,.03,a))*(1.+uFirst);vLevel=level*(1.-.35*uAds);
  gl_Position=level<.003?vec4(2.,2.,2.,1.):projectionMatrix*mv;return;}
 else if(aPart<4.5){float k=floor(aSeed);level=step(k,uSparks-.5)*smoothstep(0.,.002,a)*(1.-smoothstep(.03,.07,a));
  vec3 dir=normalize(vec3(hash(k*1.7+uTime*0.)-.5,hash(k*3.1)-.5,-1.2-hash(k*5.3)))*vec3(.9,.9,1.);
  if(uDevice>2.5&&uDevice<3.5)dir.x*=3.;if(uDevice>3.5&&uDevice<4.5)dir.y=abs(dir.y)*3.;if(uDevice>4.5&&uDevice<5.5)dir.xy*=1.8;
  vec4 mv=modelViewMatrix*vec4(normalize(dir)*a*(2.4+hash(k*7.9)*2.)*size,1.);mv.xy+=aUv*.0028;vLevel=level*(1.-.4*uAds);
  gl_Position=level<.003?vec4(2.,2.,2.,1.):projectionMatrix*mv;return;}
 else if(aPart<5.5){float k=floor(aSeed),t=fract(uTime/2.4+k/${PUFFS}.),drift=hash(k*2.3)-.5;
  level=uSmoke*sin(3.14159*t)*(.65+.35*hash(k*4.1+floor(uTime/2.4+k/${PUFFS}.)));
  vec3 c=vec3(drift*.05*t+.012*sin(uTime*.9+k),.11*t+.03*t*t,-.012-.02*t);
  vec4 mv=modelViewMatrix*vec4(c,1.);mv.xy+=aUv*(.012+.05*t);vLevel=level*(1.-.75*uAds);
  gl_Position=level<.003?vec4(2.,2.,2.,1.):projectionMatrix*mv;return;}
 else if(aPart<6.5){level=uGlow;}
 else{level=core*1.2;p.x*=size;}
 vLevel=level*(1.-.35*uAds);
 gl_Position=level<.003?vec4(2.,2.,2.,1.):projectionMatrix*modelViewMatrix*vec4(p,1.);
}`;
const fragmentShader=`
uniform float uAge,uDevice,uSeed,uGlow,uFirst;
varying vec2 vUv;varying float vPart;varying float vSeed;varying float vLevel;
// 1 below lo, 0 above hi (smoothstep needs its first edge below the second).
float fall(float lo,float hi,float x){return 1.-smoothstep(lo,hi,x);}
float lobes(float th){return .55+.2*sin(th*3.+uSeed*6.)+.14*sin(th*5.-uSeed*11.)+.08*sin(th*9.+uSeed*3.);}
vec3 flame(float t){return mix(vec3(1.,.97,.86),mix(vec3(1.,.72,.32),vec3(.85,.28,.08),smoothstep(.5,1.,t)),smoothstep(0.,.55,t));}
void main(){
 float a=0.;vec3 col=vec3(0.);
 if(vPart<.5){
  float r=length(vUv),th=atan(vUv.y,vUv.x),s=lobes(th);
  if(uDevice>.5&&uDevice<1.5)s=.2+.75*pow(max(0.,cos(4.*(th-.39))),14.);
  else if(uDevice<2.5&&uDevice>1.5)s=.25+.7*pow(max(0.,cos(th-.79)),3.)*(.85+.15*sin(uSeed*7.));
  else if(uDevice<3.5&&uDevice>2.5)s=.22+.78*pow(abs(cos(th)),10.);
  else if(uDevice<4.5&&uDevice>3.5)s=.25+.7*pow(max(0.,sin(th)),5.);
  else if(uDevice<5.5&&uDevice>4.5)s=.75+.12*sin(th*7.+uSeed*9.);
  else if(uDevice<6.5&&uDevice>5.5)s=.32+uFirst*.3;
  float d=r/max(s,.05);a=fall(.2,1.,d)*vLevel;col=flame(d);
 }else if(vPart<2.5){
  float v=clamp(vUv.y,0.,1.),u=vUv.x,c=0.,w=.18+.82*pow(sin(3.14159*min(v*1.15,1.)),.7)*(.45+.55*v);
  if(uDevice>.5&&uDevice<1.5)w=.42*(1.-v)+.08;
  if(uDevice>1.5&&uDevice<2.5)c=.55*v;
  if(uDevice>3.5&&uDevice<4.5&&vPart>1.5)c=.6*v;
  if(uDevice>2.5&&uDevice<3.5)w=mix(1.,.25,smoothstep(.05,.3,v));
  if(uDevice>4.5&&uDevice<5.5)w=.3+.7*sqrt(v);
  if(uDevice>5.5&&uDevice<6.5)w=.3;
  float n=.8+.2*sin(v*17.+uSeed*13.+u*5.),d=abs(u-c)/max(w,.05);
  a=fall(.25,1.,d)*fall(.62,1.,v)*smoothstep(0.,.04,v)*n*vLevel*.85;col=flame(clamp(v*.8+d*.4,0.,1.));
 }else if(vPart<3.5){
  float r=length(vUv),n=.82+.18*sin(atan(vUv.y,vUv.x)*5.+uSeed*17.);a=fall(.15,n,r)*vLevel*.8;col=mix(vec3(1.,.8,.42),vec3(.92,.34,.1),smoothstep(.1,.9,r/n));
 }else if(vPart<4.5){
  float r=length(vUv);a=fall(.2,1.,r)*vLevel;col=vec3(1.,.74,.36);
 }else if(vPart<5.5){
  float r=length(vUv),n=.78+.22*sin(atan(vUv.y,vUv.x)*3.+vSeed*7.);float sm=fall(.05,n,r)*vLevel*.2;
  gl_FragColor=vec4(vec3(.56,.57,.59)*sm,sm);if(sm<.002)discard;return;
 }else if(vPart<6.5){
  float v=clamp(vUv.y,0.,1.),g=vLevel*pow(1.-v,1.4);col=mix(vec3(.45,.05,.01),vec3(1.,.36,.06),smoothstep(.55,1.,uGlow));
  gl_FragColor=vec4(col*g*1.4,g*.1);if(g<.002)discard;return;
 }else{
  float v=clamp(vUv.y,0.,1.),u=vUv.x;a=fall(.2,1.,abs(u)/(.3+.7*v))*fall(.5,1.,v)*vLevel*.8;col=flame(v);
 }
 if(a<.002)discard;
 // Premultiplied: fire adds light (low alpha), smoke above darkens the background.
 gl_FragColor=vec4(col*a*1.6,a*.15);
}`;

export interface MuzzleEffectState{
 /** Seconds since the last shot (a large number when there is none). */
 age:number;
 /** True on the first rendered frame after a shot: the flash then shows even past its real end. */
 firstFrame:boolean;
 ads:number;time:number;
 /** Barrel heat in rounds of rapid fire still stored (see MuzzleHeat). */
 heat:number;
 /** True when this shot followed a long rest (suppressor first-round flash). */
 coldShot:boolean;
 seed:number;
 enabled:boolean;
}
export interface MuzzleEffect{mesh:T.Mesh;spec:MuzzleEffectSpec;update(state:MuzzleEffectState):void}

/** Smoke level from barrel heat (rounds of rapid fire): wisps after about a magazine. */
export const muzzleSmoke=(heat:number)=>T.MathUtils.smoothstep(heat,10,40);
/** Glow level: a suppressor glows long before a bare barrel (bare: about 150 rounds, the
 * rapid-fire overheating limits of a carbine barrel). */
export const muzzleGlow=(heat:number,device:MuzzleDevice)=>device==='suppressor'?T.MathUtils.smoothstep(heat,55,120):T.MathUtils.smoothstep(heat,120,190);

export function createMuzzleEffect(spec:MuzzleEffectSpec,geometry:(g:T.BufferGeometry)=>T.BufferGeometry,material:(m:T.Material)=>T.Material):MuzzleEffect{
 const pos:number[]=[],uv:number[]=[],part:number[]=[],seed:number[]=[],idx:number[]=[];
 const quad=(corners:[number,number,number][],uvs:[number,number][],p:number,s=0)=>{const b=pos.length/3;
  corners.forEach((c,i)=>{pos.push(...c);uv.push(...uvs[i]);part.push(p);seed.push(s);});idx.push(b,b+1,b+2,b,b+2,b+3);};
 const square:[number,number][]=[[-1,-1],[1,-1],[1,1],[-1,1]];
 const w=.05,L=.1;
 // 0: face-on star at the muzzle; 1, 2: crossed side plumes (u across, v along the flash).
 quad([[-w,-w,-.004],[w,-w,-.004],[w,w,-.004],[-w,w,-.004]],square,0);
 quad([[-w,0,0],[w,0,0],[w,0,-L],[-w,0,-L]],[[-1,0],[1,0],[1,1],[-1,1]],1);
 quad([[0,-w,0],[0,w,0],[0,w,-L],[0,-w,-L]],[[-1,0],[1,0],[1,1],[-1,1]],2);
 // 3: secondary fireball (screen-facing); 4: sparks; 5: smoke puffs (screen-facing).
 const c:[number,number,number]=[0,0,-L*.45];quad([c,c,c,c],square,3);
 for(let k=0;k<SPARKS;k++)quad([[0,0,0],[0,0,0],[0,0,0],[0,0,0]],square,4,k+.5);
 for(let k=0;k<PUFFS;k++)quad([[0,0,0],[0,0,0],[0,0,0],[0,0,0]],square,5,k+.5);
 // 6: heat glow sleeve around the barrel end or suppressor, v = 0 at the muzzle.
 const r=spec.hotRadius*1.05+.0006;
 for(let i=0;i<SLEEVE_SEGMENTS;i++){const a0=i/SLEEVE_SEGMENTS*Math.PI*2,a1=(i+1)/SLEEVE_SEGMENTS*Math.PI*2;
  const x0=Math.cos(a0)*r,y0=Math.sin(a0)*r,x1=Math.cos(a1)*r,y1=Math.sin(a1)*r,h=spec.hotLength;
  quad([[x0,y0,0],[x1,y1,0],[x1,y1,h],[x0,y0,h]],[[0,0],[1,0],[1,1],[0,1]],6);}
 // 7: revolver cylinder-gap jets, left and right.
 const gap=spec.cylinderGap;
 if(gap)for(const x of [-1,1])quad([[x*.012,0,gap+.003],[x*.012,0,gap-.003],[x*.06,.006,gap-.012],[x*.06,.006,gap+.012]],[[-.2,0],[.2,0],[1,1],[-1,1]],7);
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('aUv',new T.Float32BufferAttribute(uv,2));
 g.setAttribute('aPart',new T.Float32BufferAttribute(part,1));g.setAttribute('aSeed',new T.Float32BufferAttribute(seed,1));g.setIndex(idx);
 // Bounds cover the whole effect so it is never culled while the shader moves vertices.
 g.boundingSphere=new T.Sphere(new T.Vector3(0,.06,-.05),.4);
 const look=DEVICE_LOOK[spec.device];
 const uniforms={uAge:{value:1},uAds:{value:0},uTime:{value:0},uSmoke:{value:0},uGlow:{value:0},uSize:{value:CALIBER_SIZE[spec.caliber]},
  uLength:{value:look.length},uSecondary:{value:look.secondary},uFirst:{value:0},uSparks:{value:look.sparks},uDevice:{value:DEVICE_INDEX[spec.device]},uSeed:{value:0}};
 const shader=material(new T.ShaderMaterial({vertexShader,fragmentShader,uniforms,transparent:true,depthWrite:false,premultipliedAlpha:true,
  blending:T.NormalBlending,toneMapped:false,fog:false,side:T.DoubleSide}));
 const mesh=new T.Mesh(geometry(g),shader);mesh.name='muzzle flash';mesh.frustumCulled=false;mesh.renderOrder=5;mesh.visible=false;
 const effect:MuzzleEffect={mesh,spec,update(s){
  const smoke=muzzleSmoke(s.heat),glow=muzzleGlow(s.heat,spec.device);
  const age=s.firstFrame?Math.min(s.age,.004):s.age;
  uniforms.uAge.value=age;uniforms.uAds.value=s.ads;uniforms.uTime.value=s.time;uniforms.uSmoke.value=smoke;uniforms.uGlow.value=glow;uniforms.uSeed.value=s.seed;
  uniforms.uFirst.value=spec.device==='suppressor'&&s.coldShot?1:0;
  mesh.visible=s.enabled&&(age<MUZZLE_FLASH_SECONDS||smoke>.003||glow>.003);
 }};
 mesh.userData.muzzleEffect=effect;
 return effect;
}

/** Heat each shot adds, by cartridge class (a shotgun shell or a magnum heats a barrel more than a pistol round). */
export const MUZZLE_HEAT_WEIGHT:Record<MuzzleCaliber,number>={pistol:.7,magnum:1.3,rifle:1,shotgun:1.6};

/** Per-weapon barrel heat in "rounds of rapid fire": each shot adds its weight, and the barrel
 * cools exponentially with time (frame-rate independent). */
export class MuzzleHeat{
 private state=new Map<string,{heat:number;at:number;lastShot:number;magazineShot:number;restBefore:number}>();
 /** Heat after recording shots seen since the last call. Returns the stored state. */
 update(id:string,time:number,lastShot:number,magazineShot:number,weight=1,cooling=45){
  let s=this.state.get(id);
  if(!s){s={heat:0,at:time,lastShot,magazineShot,restBefore:99};this.state.set(id,s);return s;}
  const dt=Math.max(0,time-s.at);s.heat*=Math.exp(-dt/cooling);s.at=time;
  if(lastShot!==s.lastShot){
   const shots=magazineShot>s.magazineShot?magazineShot-s.magazineShot:1;
   s.restBefore=lastShot-s.lastShot;s.heat=Math.min(260,s.heat+shots*weight);s.lastShot=lastShot;
  }
  s.magazineShot=magazineShot;
  return s;
 }
 reset(){this.state.clear();}
}
