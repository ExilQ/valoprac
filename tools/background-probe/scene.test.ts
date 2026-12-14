// Software render of a tactical map with a training bot, for background comfort checks.
// Copy into src/tests/_probe/ and run (see README.md). Not part of the suite.
// MAPS=garage,site OUT=/tmp/bg pnpm exec vitest run src/tests/_probe/scene.test.ts
import {mkdirSync,writeFileSync} from 'node:fs';
import {it} from 'vitest';
import {Color,Matrix4,Vector3} from 'three';
import {arenaLight,arenaPalette} from '../../config/arenaAppearance';
import {MAP_COURSES} from '../../config/mapCourses';
import {storeArenaTone} from '../../config/arenaTone';
import {levelFor,validateLevel} from '../../engine/tactical/levels';
import {tacticalBands,tacticalSurfaceStyle,paletteAt} from '../../engine/rendering/TacticalSurface';
import {arenaSky,SKY_CLOUDS,DEFAULT_CLOUDS,skySeed} from '../../engine/rendering/ArenaAtmosphere';
import {Target} from '../../engine/targets/Target';
import {SeededRandom} from '../../engine/simulation/random';
import {characterPartGeometry} from '../../engine/rendering/CharacterGeometry';
import {applyBotAppearance} from '../../engine/rendering/BotAppearance';
import type {Obstacle} from '../../engine/collision/environment';

// TONE=vivid renders the 13.09 look; the default is the comfort tone.
if(process.env.TONE==='vivid')storeArenaTone('vivid');

const OUT=process.env.OUT??'/tmp/bg';
const lin=(hex:number)=>{const c=new Color(hex);return [c.r,c.g,c.b];};
const srgb=(v:number)=>v<=.0031308?v*12.92:1.055*Math.pow(v,1/2.4)-.055;
/** Three.js NeutralToneMapping (Khronos PBR Neutral). */
function neutral(c:number[],exposure:number){
 let [r,g,b]=c.map(v=>v*exposure);const x=Math.min(r,g,b),offset=x<.08?x-6.25*x*x:.04;r-=offset;g-=offset;b-=offset;
 const start=.76,peak=Math.max(r,g,b);if(peak<start)return [r,g,b];
 const d=1-start,np=1-d*d/(peak+d-start);r*=np/peak;g*=np/peak;b*=np/peak;
 const t=1-1/(.15*(peak-np)+1);return [r+(np-r)*t,g+(np-g)*t,b+(np-b)*t];
}
function rayBox(o:Vector3,d:Vector3,min:Vector3,max:Vector3){
 let t0=0,t1=Infinity,axis=-1,sign=0;
 for(let a=0;a<3;a++){const k=(['x','y','z'] as const)[a],inv=1/d[k];let n=(min[k]-o[k])*inv,f=(max[k]-o[k])*inv,s=-1;if(n>f){[n,f]=[f,n];s=1;}
  if(n>t0){t0=n;axis=a;sign=s;}if(f<t1)t1=f;if(t0>t1)return null;}
 return axis<0?null:{t:t0,axis,sign};
}
export function views(map:string){const level=levelFor(map)!;return validateLevel(level).flatMap(v=>v.visible.map(id=>({position:v.position,angle:level.angles.find(a=>a.id===id)!.position})));}
export function renderMap(map:string,view:{position:{x:number;y:number;z:number};angle:{x:number;y:number;z:number}},W:number){
 const H=Math.round(W*9/16),level=levelFor(map)!,light=arenaLight(map),obstacles=level.obstacles as Obstacle[];
 const pick=view,angle={position:view.angle};
 const eye=new Vector3(pick.position.x,pick.position.y+1.64,pick.position.z),bot=new Vector3(angle.position.x,angle.position.y,angle.position.z);
 const look=bot.clone().add(new Vector3(0,1.4,0)).sub(eye).normalize();
 // Camera basis (VALORANT 103° horizontal FOV).
 const fwd=look,right=new Vector3().crossVectors(fwd,new Vector3(0,1,0)).normalize(),up=new Vector3().crossVectors(right,fwd);
 const tanX=Math.tan(103/2*Math.PI/180),tanY=tanX*H/W;
 // Lights (RangeRenderer: hemisphere, sun from the map centre offset, fill, environment).
 const b=level.bounds;
 const toSun=new Vector3(-35,65,38).normalize(),toFill=new Vector3(4,5,-2).normalize();
 const sun=lin(light.sun).map(v=>v*light.sunIntensity),fill=lin(light.fill).map(v=>v*light.fillIntensity);
 const sky=lin(light.ambient),ground=lin(light.ground),env=light.environmentIntensity*.6;
 const shade=(albedo:number[],n:Vector3,p:Vector3)=>{
  let lit=1;const o=p.clone().addScaledVector(n,.01);
  for(const ob of obstacles)if(rayBox(o,toSun,ob.box.min,ob.box.max)){lit=0;break;}
  const sd=Math.max(0,n.dot(toSun))*lit,fd=Math.max(0,n.dot(toFill)),w=.5*n.y+.5;
  return albedo.map((a,i)=>a/Math.PI*(sun[i]*sd+fill[i]*fd+(ground[i]+(sky[i]-ground[i])*w)*light.ambientIntensity)+a*env);
 };
 const skyTex=arenaSky(light.zenith,light.horizon,{sun:{x:toSun.x,y:toSun.y,z:toSun.z},sunColor:light.sun,clouds:SKY_CLOUDS[map]??DEFAULT_CLOUDS,seed:skySeed(map)});
 const sd=skyTex.image.data as Uint8Array,sw=skyTex.image.width,sh=skyTex.image.height;
 const skyAt=(d:Vector3)=>{const u=Math.atan2(d.z,d.x)/(2*Math.PI)+.5,v=Math.asin(Math.max(-1,Math.min(1,d.y)))/Math.PI+.5;
  const i=(Math.min(sh-1,Math.floor(v*sh))*sw+Math.min(sw-1,Math.floor(u*sw)))*4;
  return [0,1,2].map(k=>{const s=sd[i+k]/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;});};
 // Bot triangles, rasterised into a depth buffer first.
 const depth=new Float32Array(W*H).fill(Infinity),botColor=new Float32Array(W*H*3),botMask=new Uint8Array(W*H);
 const t=new Target(0,'stationary',new SeededRandom(1));t.lookYaw=Math.atan2(eye.x-bot.x,eye.z-bot.z);t.spawn(bot.x,bot.z,0,bot.y);t.updatePose(0,true);
 const project=(p:Vector3)=>{const v=p.clone().sub(eye),z=v.dot(fwd);return {x:(v.dot(right)/(z*tanX)*.5+.5)*W,y:(.5-v.dot(up)/(z*tanY)*.5)*H,z};};
 t.parts.forEach((part,j)=>{
  const g=applyBotAppearance(characterPartGeometry(j),'trainingBot'),m=new Matrix4().copy(part.node.matrixWorld).scale(part.size);
  const pos=g.getAttribute('position'),col=g.getAttribute('color'),idx=g.getIndex();const n=idx?idx.count:pos.count;
  const vert=(k:number)=>{const i=idx?idx.getX(k):k;return {p:new Vector3().fromBufferAttribute(pos,i).applyMatrix4(m),c:[col.getX(i),col.getY(i),col.getZ(i)]};};
  for(let k=0;k<n;k+=3){const a=vert(k),bb=vert(k+1),c=vert(k+2);
   const normal=new Vector3().crossVectors(bb.p.clone().sub(a.p),c.p.clone().sub(a.p)).normalize();
   if(normal.dot(eye.clone().sub(a.p))<0)normal.negate();
   const albedo=[0,1,2].map(i=>(a.c[i]+bb.c[i]+c.c[i])/3),color=shade(albedo,normal,a.p.clone().add(bb.p).add(c.p).multiplyScalar(1/3));
   const P=[project(a.p),project(bb.p),project(c.p)];if(P.some(q=>q.z<.05))continue;
   const x0=Math.max(0,Math.floor(Math.min(...P.map(q=>q.x)))),x1=Math.min(W-1,Math.ceil(Math.max(...P.map(q=>q.x))));
   const y0=Math.max(0,Math.floor(Math.min(...P.map(q=>q.y)))),y1=Math.min(H-1,Math.ceil(Math.max(...P.map(q=>q.y))));
   const area=(P[1].x-P[0].x)*(P[2].y-P[0].y)-(P[2].x-P[0].x)*(P[1].y-P[0].y);if(Math.abs(area)<1e-9)continue;
   for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const px=x+.5,py=y+.5;
    const w0=((P[1].x-px)*(P[2].y-py)-(P[2].x-px)*(P[1].y-py))/area,w1=((P[2].x-px)*(P[0].y-py)-(P[0].x-px)*(P[2].y-py))/area,w2=1-w0-w1;
    if(w0<0||w1<0||w2<0)continue;const z=w0*P[0].z+w1*P[1].z+w2*P[2].z,i=y*W+x;
    if(z<depth[i]){depth[i]=z;botMask[i]=1;botColor.set(color,i*3);}}
  }
 });
 const image=new Uint8Array(W*H*3),role=new Uint8Array(W*H);// 0 sky 1 wall 2 cover 3 floor 4 bot
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const i=y*W+x,d=fwd.clone().addScaledVector(right,((x+.5)/W*2-1)*tanX).addScaledVector(up,(1-(y+.5)/H*2)*tanY).normalize();
  let best=Infinity,hit:{o:Obstacle,axis:number,sign:number}|null=null;
  for(const o of obstacles){const r=rayBox(eye,d,o.box.min,o.box.max);if(r&&r.t<best){best=r.t;hit={o,axis:r.axis,sign:r.sign};}}
  const tf=d.y<0?-eye.y/d.y:Infinity,fp=eye.clone().addScaledVector(d,tf);
  const onFloor=tf<best&&fp.x>=b[0]&&fp.x<=b[0]+b[2]&&fp.z>=b[1]&&fp.z<=b[1]+b[3];
  let c:number[],dist=Infinity;
  if(onFloor){dist=tf;role[i]=3;c=shade(lin(paletteAt(map,fp.x,fp.z).floor).map(v=>v*.92),new Vector3(0,1,0),fp);}
  else if(hit){dist=best;const p=eye.clone().addScaledVector(d,best),n=new Vector3().setComponent(hit.axis,hit.sign);
   const style=tacticalSurfaceStyle(hit.o,map),bands=tacticalBands(hit.o,map),local=p.y-(hit.o.box.min.y+hit.o.box.max.y)/2;
   const band=bands?.find(f=>local<f.below);const hex=band?band.color.getHex():style.tint;
   role[i]=hit.o.kind==='cover'?2:1;c=shade((band?[band.color.r,band.color.g,band.color.b]:lin(hex)).map(v=>v*.92),n,p);}
  else{role[i]=0;c=skyAt(d);}
  if(botMask[i]&&depth[i]*1/(d.dot(fwd))<dist*1.0001){role[i]=4;c=[botColor[i*3],botColor[i*3+1],botColor[i*3+2]];}
  // Linear fog toward the horizon colour (screen-space mix like three's fog chunk, approximated in linear).
  if(role[i]&&dist<Infinity){const f=Math.min(1,Math.max(0,(dist-light.fogNear)/(light.fogFar-light.fogNear))),h=lin(light.horizon);c=c.map((v,k)=>v+(h[k]-v)*f);}
  const out=neutral(c,light.exposure);for(let k=0;k<3;k++)image[i*3+k]=Math.round(255*Math.min(1,Math.max(0,srgb(out[k]))));
 }
 skyTex.dispose();
 return {image,role,width:W,height:H,bot:project(bot.clone().add(new Vector3(0,1.4,0)))};
}
it('renders background comfort probes',()=>{
 mkdirSync(OUT,{recursive:true});
 const maps=(process.env.MAPS??['garage','site','long',...MAP_COURSES.slice(0,3).map(c=>c.id)].join(',')).split(',');
 for(const map of maps){
  // The view that shows most of the bot between 6 and 22 m (a typical duel distance).
  const span=(v:ReturnType<typeof views>[number])=>Math.hypot(v.position.x-v.angle.x,v.position.z-v.angle.z);
  const all=views(map),near=all.filter(v=>span(v)>6&&span(v)<22);
  const options=(near.length?near:[...all].sort((a,b)=>Math.abs(span(a)-14)-Math.abs(span(b)-14))).slice(0,16);
  let chosen=options[0],most=-1;for(const v of options){const r=renderMap(map,v,192),n=r.role.reduce((s,x)=>s+(x===4?1:0),0);if(n>most){most=n;chosen=v;}}
  const r=renderMap(map,chosen,+(process.env.W??800));
  writeFileSync(`${OUT}/${map}.rgb`,r.image);writeFileSync(`${OUT}/${map}.role`,r.role);
  writeFileSync(`${OUT}/${map}.json`,JSON.stringify({width:r.width,height:r.height,bot:r.bot,palette:arenaPalette(map),light:arenaLight(map)}));}
},600000);
