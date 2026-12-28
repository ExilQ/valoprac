import {describe,expect,it} from 'vitest';
import {shipped} from './liteAssets';
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync,gzipSync} from 'node:zlib';
import {Euler,Matrix4,MeshStandardMaterial,Quaternion,ShaderLib,Vector3,type BufferGeometry,type Mesh} from 'three';
import {Target} from '../engine/targets/Target';
import {SeededRandom} from '../engine/simulation/random';
import {poseWeaponHold} from '../engine/targets/weaponHold';
import {characterPartSourceGeometry} from '../engine/rendering/CharacterGeometry';
import {BODY_ASSETS,bodyTextureFiles,decodeBodyAsset,readBodyHeader,type BodyLook,type BodyTextureFiles} from '../engine/rendering/body/bodyAsset';
import {bakeBodyTextures,encodePng,shrinkMap} from '../engine/rendering/body/bodyTextures';
import {BODY_MAPS_GLSL,patchBodyMaps} from '../engine/rendering/body/bodyMaps';
import {BODY_DQ_GLSL,patchDualQuaternionSkinning,skinDualQuaternion} from '../engine/rendering/body/bodySkinning';
import {BAKE,bakeBody,encodeBody,finishLooks,unwrapBody} from '../engine/rendering/body/bodyBake';
import {BODY_BONE_COUNT,poseBodyRig,restBodyRig} from '../engine/rendering/body/bodyRig';
import {CharacterBodies,SHADOW_LEVEL,bodyLevelsInUse,fieldRestParts} from '../engine/rendering/body/CharacterBodies';
import {BODY_FINISHES} from '../engine/rendering/body/bodySculpt';
import {crumpleBody} from '../engine/rendering/body/bodyDeath';
import {deathFall} from '../engine/rendering/deathPose';

/**
 * 13.11 sculpted body: the shipped asset matches its generator, is well formed, follows the hit
 * surface (the parts bullets test) at rest and in motion, and keeps its feet on the ground.
 * `BODY_BAKE=1 pnpm exec vitest run src/tests/character-body-1311.test.ts` rebuilds the asset, its maps
 * (13.12). After a rebake, run `python3 tools/body-textures/webp_body_maps.py` for the WebP copies (VWE 5.2).
 */
const MODELS='public/models/',LOOKS=['agent','trainingBot'] as const;
const assetPath=(look:BodyLook)=>`public${BODY_ASSETS[look].url}`;
const SOURCES=[...['sdf.ts','bodySculpt.ts','surfaceNets.ts','decimate.ts','bodyBake.ts','bodyRig.ts','meshCodec.ts','bodyAtlas.ts','bodyTextures.ts','bodyExport.ts']
  .map(f=>`src/engine/rendering/body/${f}`)];
const sourceHash=()=>{const h=createHash('sha256');for(const f of SOURCES)h.update(readFileSync(f,'utf8').replace(/\r\n/g,'\n'));return h.digest('hex').slice(0,24);};
/** `BODY_BAKE=1` bakes both looks, `BODY_BAKE=agent` or `trainingBot` one (two processes bake them side by side). */
const baking=(look:BodyLook)=>process.env.BODY_BAKE==='1'||process.env.BODY_BAKE===look;

describe.each(LOOKS)('13.11 sculpted body asset (%s)',look=>{
  const ASSET=assetPath(look);
  // Registered only when baking: a skipped test would break the release summary (all passed, none skipped).
  if(baking(look))it('bakes the asset',()=>{
    const lods=unwrapBody(bakeBody({variant:look}));mkdirSync('public/models',{recursive:true});
    const bytes=encodeBody(lods,sourceHash(),look);writeFileSync(ASSET,gzipSync(bytes,{level:9,mtime:0} as never));
    // The maps are baked from the decoded asset: the very positions, normals and tangents the browser draws.
    const decoded=decodeBodyAsset(bytes),baked=bakeBodyTextures(decoded,finishLooks(look),look);
    for(const {level,maps} of baked){
      const files=decoded.lods[level].userData.texture as BodyTextureFiles&{size:number;colorSize?:number};
      const png=(rgb:Uint8Array,size=maps.size)=>encodePng(size,size,rgb),color=files.colorSize??maps.size;
      writeFileSync(MODELS+files.normal,png(maps.normal));
      writeFileSync(MODELS+files.orm,png(shrinkMap(maps.orm,maps.size,color,false),color));
      writeFileSync(MODELS+files.albedo,png(shrinkMap(maps.albedo[0],maps.size,color,true),color));
    }
  },7_200_000);
  it('ships the asset its generator makes (rebake with BODY_BAKE=1 after changing the sculpt or the rig)',()=>{
    expect(existsSync(ASSET)).toBe(true);
    expect(readBodyHeader(gunzipSync(readFileSync(ASSET))).header.sourceHash).toBe(sourceHash());
  });
  it('fits one Cloudflare static asset (25 MiB per file; the ChatGPT Sites Worker leaves /models/ out)',()=>{
    expect(readFileSync(ASSET).byteLength).toBeLessThan(24*1024*1024);
  });
  it.skipIf(!shipped(`${MODELS}${bodyTextureFiles(0,look).normal}`))('ships every textured level\'s maps at the atlas sizes its header names (13.12, 13.57)',()=>{
    const {header}=readBodyHeader(gunzipSync(readFileSync(ASSET)));
    expect(header.lods.map(l=>l.texture?.size)).toEqual([...BAKE.textures]);
    expect(header.lods.map(l=>l.texture?.colorSize)).toEqual([...BAKE.colorTextures]);
    for(const lod of header.lods){if(!lod.texture)continue;
      for(const [name,size] of [[lod.texture.normal,lod.texture.size],[lod.texture.orm,lod.texture.colorSize],[lod.texture.albedo,lod.texture.colorSize]] as const){
        const png=readFileSync(MODELS+name),view=new DataView(png.buffer,png.byteOffset);
        expect(png.subarray(1,4).toString(),name).toBe('PNG');expect([view.getUint32(16),view.getUint32(20)],name).toEqual([size,size]);
        expect(png.byteLength,name).toBeLessThan(24*1024*1024);
      }}
  });
});

// An older file (before a rebake) fails 'ships the asset its generator makes' above instead of here.
const loadAsset=(look:BodyLook)=>{try{const f=assetPath(look);return existsSync(f)?decodeBodyAsset(new Uint8Array(gunzipSync(readFileSync(f)))):null;}catch{return null;}};
const assets={agent:loadAsset('agent'),trainingBot:loadAsset('trainingBot')};
const restParts=fieldRestParts(()=>new Target(0,'stationary',new SeededRandom(0)));
const inverse=restBodyRig(restParts).map(m=>m.clone().invert());

/** Skinned world positions of a level for a posed target (what the vertex shader computes: dual quaternion skinning). */
function skin(geometry:BufferGeometry,t:Target,limp=0){
  const bones=Array.from({length:BODY_BONE_COUNT},()=>new Matrix4());
  poseBodyRig({parts:t.parts.map(p=>p.node.matrixWorld),ground:t.position.y,scale:t.scale,air:t.legAir??0,limp},bones);
  const m=bones.map((b,i)=>b.clone().multiply(inverse[i]));
  const P=geometry.getAttribute('position'),I=geometry.getAttribute('skinIndex'),W=geometry.getAttribute('skinWeight');
  const out=new Float32Array(P.count*3),index=[0,0,0,0],weight=[0,0,0,0],r=[0,0,0];
  for(let i=0;i<P.count;i++){for(let k=0;k<4;k++){index[k]=I.getComponent(i,k);weight[k]=W.getComponent(i,k);}
    skinDualQuaternion(m,index,weight,[P.getX(i),P.getY(i),P.getZ(i)],r);out[i*3]=r[0];out[i*3+1]=r[1];out[i*3+2]=r[2];}
  return out;
}
/** The hit surface's triangles in world space. */
function hitTriangles(t:Target){
  const tris:number[]=[],v=new Vector3();
  t.parts.forEach((p,j)=>{const m=new Matrix4().copy(p.node.matrixWorld).scale(p.size),g=characterPartSourceGeometry(j),P=g.getAttribute('position'),idx=g.index!;
    for(let i=0;i<idx.count;i++){v.fromBufferAttribute(P,idx.getX(i)).applyMatrix4(m);tris.push(v.x,v.y,v.z);}});
  return new Float32Array(tris);
}
const sub=(a:number[],b:number[])=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],dot=(a:number[],b:number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
/** Distance from a point to a triangle (Ericson, Real-Time Collision Detection 5.1.5). */
function pointTriangle(p:number[],a:number[],b:number[],c:number[]){
  const ab=sub(b,a),ac=sub(c,a),ap=sub(p,a),d1=dot(ab,ap),d2=dot(ac,ap);let q:number[];
  if(d1<=0&&d2<=0)q=a;else{
    const bp=sub(p,b),d3=dot(ab,bp),d4=dot(ac,bp);
    if(d3>=0&&d4<=d3)q=b;else{
      const vc=d1*d4-d3*d2;
      if(vc<=0&&d1>=0&&d3<=0){const v=d1/(d1-d3);q=[a[0]+ab[0]*v,a[1]+ab[1]*v,a[2]+ab[2]*v];}else{
        const cp=sub(p,c),d5=dot(ab,cp),d6=dot(ac,cp);
        if(d6>=0&&d5<=d6)q=c;else{
          const vb=d5*d2-d1*d6;
          if(vb<=0&&d2>=0&&d6<=0){const w=d2/(d2-d6);q=[a[0]+ac[0]*w,a[1]+ac[1]*w,a[2]+ac[2]*w];}else{
            const va=d3*d6-d5*d4;
            if(va<=0&&d4-d3>=0&&d5-d6>=0){const w=(d4-d3)/((d4-d3)+(d5-d6));q=[b[0]+(c[0]-b[0])*w,b[1]+(c[1]-b[1])*w,b[2]+(c[2]-b[2])*w];}else{
              const den=1/(va+vb+vc),v=vb*den,w=vc*den;q=[a[0]+ab[0]*v+ac[0]*w,a[1]+ab[1]*v+ac[1]*w,a[2]+ab[2]*v+ac[2]*w];}}}}}}
  return Math.hypot(p[0]-q[0],p[1]-q[1],p[2]-q[2]);
}
/** 95th percentile and worst distance from every `step`-th visual vertex to the hit surface. */
function deviation(points:Float32Array,tris:Float32Array,step=13){
  const d:number[]=[];
  for(let i=0;i<points.length/3;i+=step){const p=[points[i*3],points[i*3+1],points[i*3+2]];let best=Infinity;
    for(let t=0;t<tris.length;t+=9){
      // Cheap reject: farther than the best so far from the triangle's first corner by more than its size.
      const dx=p[0]-tris[t],dy=p[1]-tris[t+1],dz=p[2]-tris[t+2];if(dx*dx+dy*dy+dz*dz>(best+.25)*(best+.25))continue;
      best=Math.min(best,pointTriangle(p,[tris[t],tris[t+1],tris[t+2]],[tris[t+3],tris[t+4],tris[t+5]],[tris[t+6],tris[t+7],tris[t+8]]));}
    d.push(best);}
  d.sort((a,b)=>a-b);return {p95:d[Math.floor(d.length*.95)],max:d[d.length-1]};
}
function posed(name:'rest'|'aim'|'crouch'|'run'|'strafe'){
  const t=new Target(0,'stationary',new SeededRandom(2));t.spawn(0,0,0);t.lookYaw=0;
  const [vx,vz,crouch,hold]={rest:[0,0,0,false],aim:[0,0,0,true],crouch:[0,0,1,true],run:[0,5.4,0,true],strafe:[4,0,0,true]}[name] as [number,number,number,boolean];
  for(let time=0;time<=1.1;time+=1/64){t.velocity.set(vx,0,vz);t.crouch=crouch;t.position.set(0,0,0);t.updatePose(time,false);
    if(hold)poseWeaponHold(t,'rifleA',1-.45*Math.min(1,Math.hypot(vx,vz)/5.4),0,0);t.root.updateMatrixWorld(true);}
  return t;
}

describe.each(LOOKS)('13.11 sculpted body (%s)',look=>{
  const asset=assets[look];
  if(!asset){it.skip('needs the baked asset (BODY_BAKE=1)',()=>{});return;}
  it('has every level within its triangle budget, with normalised skin weights',()=>{
    const lods=asset!.lods;expect(lods).toHaveLength(BAKE.lods.length);
    const budget=BAKE.lods;
    lods.forEach((g,i)=>{
      expect(g.index!.count/3).toBeLessThanOrEqual(budget[i]);
      const I=g.getAttribute('skinIndex'),W=g.getAttribute('skinWeight');
      // Plain loops: one expect per vertex is too slow for the close-up level.
      let badBone=0,badSum=0;
      for(let v=0;v<I.count;v++){let sum=0;for(let k=0;k<4;k++){if(I.getComponent(v,k)>=BODY_BONE_COUNT)badBone++;sum+=(W.array as Uint8Array)[v*4+k];}
        if(sum!==255)badSum++;}
      expect([badBone,badSum],`level ${i}`).toEqual([0,0]);
    });
  },60_000);
  it('is watertight: no open edge (surface nets may let two sheets touch along an edge, never leave a hole)',()=>{
    for(const g of asset!.lods){
      // Atlas seams split vertices (same position, two texture coordinates): weld them first.
      const edges=new Map<number,number>(),idx=g.index!,P=g.getAttribute('position'),n=P.count,seen=new Map<string,number>(),weld=new Uint32Array(n);
      for(let v=0;v<n;v++){const key=`${P.getX(v)},${P.getY(v)},${P.getZ(v)}`;let w=seen.get(key);if(w===undefined){w=v;seen.set(key,w);}weld[v]=w;}
      for(let t=0;t<idx.count;t+=3)for(let k=0;k<3;k++){const a=weld[idx.getX(t+k)],b=weld[idx.getX(t+(k+1)%3)],key=Math.min(a,b)*n+Math.max(a,b);edges.set(key,(edges.get(key)??0)+1);}
      const counts=[...edges.values()];
      // Separate glove fingers, straps and pouches touch along some edges (four faces meet there); no edge is left open.
      expect(counts.every(c=>c%2===0)).toBe(true);expect(counts.filter(c=>c!==2).length).toBeLessThan(200);
    }
  },60_000);
  // In a deep crouch the hit parts overlap at the knee while the skinned knee keeps its volume, so that
  // pose gets 3.5 cm. Running gets 3.3 cm: since 13.0.12 the pelvis really follows the swinging hips (before, a
  // bug turned it about the map centre, which only happened to sit closer to the hit surface at the origin).
  it('fits the hit surface: 95% of the body within 3 cm at rest and moving (3.5 cm crouched, 3.3 cm running), 5 cm at worst standing (12 cm moving: the feet stay level)',()=>{
    for(const name of ['rest','aim','crouch','run','strafe'] as const){
      const t=posed(name),{p95,max}=deviation(skin(asset!.lods[1],t),hitTriangles(t),3);
      expect(p95,name).toBeLessThan(name==='crouch'?.035:name==='run'?.033:.03);expect(max,name).toBeLessThan(name==='rest'||name==='aim'?.05:.12);
    }
  },60_000);
  it('keeps the soles on the ground through a walk and a crouch, level while planted',()=>{
    const t=new Target(0,'stationary',new SeededRandom(3));t.spawn(0,0,0);t.lookYaw=0;
    let lowest=Infinity,planted=0,level=0;
    for(let time=0;time<=2;time+=1/30){
      t.velocity.set(0,0,time<1?2.5:0);t.crouch=time<1?0:1;t.position.set(0,0,0);t.updatePose(time);
      const p=skin(asset!.lods.at(-1)!,t);
      for(const side of [-1,1]){
        let low=Infinity,heel=Infinity,toe=Infinity;
        for(let i=0;i<p.length;i+=3){if(p[i+1]>.12||Math.sign(p[i])!==side)continue;low=Math.min(low,p[i+1]);
          if(p[i+2]<-.03+p[i+2]*0&&p[i+1]<.04)heel=Math.min(heel,p[i+1]);if(p[i+2]>.08&&p[i+1]<.04)toe=Math.min(toe,p[i+1]);}
        lowest=Math.min(lowest,low);
        if(low<.01&&Number.isFinite(heel)&&Number.isFinite(toe)){planted++;if(Math.abs(heel-toe)<.025)level++;}
      }
    }
    expect(lowest).toBeGreaterThan(-.02);
    expect(level/planted).toBeGreaterThan(.8);
  });
  it('folds the legs when dying: knees down on the floor, joints joined, the upper body where deathFall puts it',()=>{
    for(const yaw of [0,Math.PI/2,Math.PI]){
      const t=new Target(0,'stationary',new SeededRandom(4));t.spawn(2,0,1);t.lookYaw=yaw;
      for(let time=0;time<=1;time+=1/32){t.updatePose(time,false);poseWeaponHold(t,'rifleA',1,0,0);t.root.updateMatrixWorld(true);}
      for(const age of [0,.1,.22,.4,.6,.9]){
        const legs=new Matrix4(),upper=new Matrix4();deathFall(age,2,0,1,{x:2,z:11},1,legs,upper);
        const parts=t.parts.map(p=>p.node.matrixWorld.clone());crumpleBody(parts,age,upper,0,1);
        const at=(j:number,x:number,y:number,z:number)=>new Vector3(x,y,z).applyMatrix4(parts[j]);
        for(const [thigh,shin] of [[7,8],[9,10]]){
          expect(at(thigh,0,-.185,0).distanceTo(at(shin,0,.21,-.01)),`knee ${age}`).toBeLessThan(1e-4);
          expect(at(shin,0,.21,-.01).y,`knee height ${age}`).toBeGreaterThan(.03);
          expect(at(shin,0,-.11,-.01).y,`ankle height ${age}`).toBeGreaterThan(.03);
        }
        // The head and chest fall exactly as before; the hips stay joined to the pelvis.
        expect(at(0,0,0,0).distanceTo(new Vector3().setFromMatrixPosition(t.parts[0].node.matrixWorld).applyMatrix4(upper))).toBeLessThan(1e-6);
        const hip=new Vector3(-.1118,.79,0).applyAxisAngle(new Vector3(0,1,0),yaw).add(new Vector3(2,0,1));
        expect(at(7,0,.185,0).y).toBeCloseTo(new Vector3().copy(hip).applyMatrix4(legs).y,2);
      }
    }
  });
});

describe('13.11 dual quaternion skinning',()=>{
  const turn=(angle:number,pivot:Vector3)=>new Matrix4().makeTranslation(pivot.x,pivot.y,pivot.z).multiply(new Matrix4().makeRotationX(angle))
    .multiply(new Matrix4().makeTranslation(-pivot.x,-pivot.y,-pivot.z));
  it('matches the bone matrix when one bone holds the vertex (with the body scale)',()=>{
    const m=new Matrix4().compose(new Vector3(.3,-1.2,2),new Quaternion().setFromEuler(new Euler(.4,-1.1,2.3)),new Vector3(1.07,1.07,1.07));
    const p=new Vector3(.12,.9,-.04),r=skinDualQuaternion([m],[0,0,0,0],[1,0,0,0],[p.x,p.y,p.z],[0,0,0]);
    expect(new Vector3(...(r as [number,number,number])).distanceTo(p.clone().applyMatrix4(m))).toBeLessThan(1e-9);
  });
  it('keeps a 90° knee round where blend skinning pinches it',()=>{
    // A tube of radius 6 cm around Y, bent 90° at y = 0 and weighted half and half at the crease.
    const pivot=new Vector3(),bent=turn(-Math.PI/2,pivot),still=new Matrix4(),front=[0,.06*Math.SQRT1_2,.06*Math.SQRT1_2] as const;
    const dq=skinDualQuaternion([still,bent],[0,1,0,0],[.5,.5,0,0],[0,0,.06],[0,0,0]);
    const lbs=new Vector3(0,0,.06).applyMatrix4(still).multiplyScalar(.5).add(new Vector3(0,0,.06).applyMatrix4(bent).multiplyScalar(.5));
    expect(Math.hypot(dq[0],dq[1],dq[2])).toBeCloseTo(.06,6);expect(lbs.length()).toBeLessThan(.045);
    expect(Math.hypot(dq[0]-front[0],dq[1]-front[1],dq[2]-front[2])).toBeLessThan(1e-9);
  });
  it('patches the standard vertex shader in place of blend skinning',()=>{
    const shader=ShaderLib.physical.vertexShader,patched=patchDualQuaternionSkinning(shader);
    expect(patched).not.toContain('#include <skinning_vertex>');expect(patched).not.toContain('#include <skinnormal_vertex>');
    expect(patched).toContain(BODY_DQ_GLSL.functions.trim().split('\n')[1]);
    for(const chunk of Object.values(BODY_DQ_GLSL))expect(chunk.split('{').length).toBe(chunk.split('}').length);
  });
});

describe('13.12 baked body maps',()=>{
  it('patches the standard shader: atlas colour, tangent-space relief, occlusion, finish response',()=>{
    const shader=patchBodyMaps({vertexShader:ShaderLib.standard.vertexShader,fragmentShader:ShaderLib.standard.fragmentShader});
    expect(shader.vertexShader).toContain('attribute vec4 bodyTangent;');expect(shader.fragmentShader).toContain('uniform sampler2D bodyNormalMap;');
    expect(shader.fragmentShader).not.toContain('#include <color_fragment>');expect(shader.fragmentShader).toContain('roughnessFactor=clamp(bodyOrm.g');
    for(const chunk of Object.values(BODY_MAPS_GLSL))expect(chunk.split('{').length).toBe(chunk.split('}').length);
  });
  it('fetches maps only for the levels a preset draws',()=>{
    expect(bodyLevelsInUse('low',4)).toEqual([2,3]);expect(bodyLevelsInUse('medium',4)).toEqual([1,2,3]);expect(bodyLevelsInUse('ultra',4)).toEqual([0,1,2,3]);
  });
  it('gives every textured level texture coordinates inside its atlas and unit tangents',()=>{
    for(const g of LOOKS.flatMap(look=>assets[look]?.lods??[])){const uv=g.getAttribute('bodyUv'),tan=g.getAttribute('bodyTangent');if(!uv)continue;
      let bad=0;for(let v=0;v<uv.count;v++){const u=uv.getX(v),w=uv.getY(v),l=Math.hypot(tan.getX(v),tan.getY(v),tan.getZ(v));
        if(!(u>0&&u<1&&w>0&&w<1)||Math.abs(l-1)>1e-3||Math.abs(Math.abs(tan.getW(v))-1)>0)bad++;}
      expect(bad).toBe(0);}
  });
});

describe('13.57 body shadows and looks',()=>{
  const asset=assets.trainingBot;
  it.skipIf(!asset)('casts each body\'s shadow from a shadow-only copy at the 10k level or coarser, never from the drawn close-up level',()=>{
    const head=new MeshStandardMaterial(),outfit=new MeshStandardMaterial();
    const bodies=new CharacterBodies(asset!,2,{head,outfit},g=>g,restParts,[],"line",7);
    const t=posed('aim'),parts=t.parts.map(p=>p.node.matrixWorld.clone());
    const drawn=(i:number)=>bodies.group.children.filter(o=>o.name.startsWith(`sculpted character ${i} lod`)&&o.visible) as Mesh[];
    const shadow=(i:number)=>bodies.group.children.filter(o=>o.name.startsWith(`sculpted character ${i} shadow`)&&o.visible) as Mesh[];
    for(const [detail,distance,level,cast] of [['ultra',2,0,2],['high',12,2,2],['medium',3,1,2],['ultra',40,3,3],['low',4,2,3]] as const){
      bodies.update(0,parts,{ground:0,scale:1,air:0,limp:0},true,distance,detail,true);
      expect(drawn(0).map(m=>m.name),`${detail} ${distance} m`).toEqual([`sculpted character 0 lod ${level}`]);
      expect(drawn(0)[0].castShadow).toBe(false);
      expect(shadow(0).map(m=>[m.name,m.layers.mask]),`${detail} ${distance} m`).toEqual([[`sculpted character 0 shadow ${cast}`,1<<7]]);
      expect(SHADOW_LEVEL[detail]).toBeLessThanOrEqual(cast);
    }
    bodies.update(0,parts,{ground:0,scale:1,air:0,limp:0},true,2,'ultra',false);expect(shadow(0)).toEqual([]);
    bodies.update(1,parts,{ground:0,scale:1,air:0,limp:0},false,2,'ultra',true);expect([...drawn(1),...shadow(1)]).toEqual([]);
    bodies.dispose();
  });
  it('gives each look its own asset, colours and maps (the bot is not the agent recoloured)',()=>{
    expect(BODY_ASSETS.agent.url).not.toBe(BODY_ASSETS.trainingBot.url);
    expect(bodyTextureFiles(1,'trainingBot').albedo).toBe('training-bot-body-1-bot.png');expect(bodyTextureFiles(1,'agent').albedo).toBe('field-agent-body-1-agent.png');
    if(assets.agent&&assets.trainingBot){
      expect(assets.trainingBot.header.finishes).not.toEqual(assets.agent.header.finishes);
      // The bot's head carries no human features: no skin, lip, brow, eye or iris finish on its surface.
      const human=new Set(['skinLight','lip','brow','eye','iris','hair','hairLight'].map(n=>BODY_FINISHES.findIndex(f=>f.name===n)));
      const g=assets.trainingBot.lods[1],head=g.userData.headVertex as Uint8Array,colors=g.getAttribute('color');
      const humanColours=new Set([...human].map(i=>assets.agent!.header.finishes[i].slice(0,3).join()));
      let found=0;for(let v=0;v<colors.count;v++)if(head[v]&&humanColours.has([colors.getX(v),colors.getY(v),colors.getZ(v)].map(c=>Math.round(c*255)).join()))found++;
      expect(found).toBe(0);
    }
  });
});
