// Exports the browser's sculpted field-agent body (public/models/field-agent-body.bin) for the
// Unreal desktop client:
//   unreal/VALOPRAC/SourceAssets/Characters/field-agent_lod{0..3}.glb  skinned meshes (glTF 2.0)
//   unreal/VALOPRAC/Content/Data/character-rig.json                      hit-part rig + rest bones
// The browser stays the source of truth: the same baked levels of detail, skin weights and rest
// rig (bodyRig.ts, Target.ts) are written, so the Unreal body bends exactly where the browser's does.
//
// glTF space is the browser's own (metres, +Y up, the body faces +Z). Unreal's glTF import converts
// it; the client then lines the imported bones up with the rig at run time (ValopracCharacter.cpp),
// so no axis convention is assumed here.
import {createServer} from 'vite';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';

const server=await createServer({logLevel:'error',server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const check=process.argv.includes('--check'),stale=[];
const emit=(path,data)=>{const bytes=typeof data==='string'?Buffer.from(data):Buffer.from(data);
 if(!check){writeFileSync(path,bytes);return;}if(!existsSync(path)||!readFileSync(path).equals(bytes))stale.push(path);};
try{
 const load=path=>server.ssrLoadModule(path);
 const {decodeBodyAsset}=await load('/src/engine/rendering/body/bodyAsset.ts');
 const {BODY_BONES,restBodyRig}=await load('/src/engine/rendering/body/bodyRig.ts');
 const {fieldRestParts}=await load('/src/engine/rendering/body/CharacterBodies.ts');
 const {Target}=await load('/src/engine/targets/Target.ts');
 const {SeededRandom}=await load('/src/engine/simulation/random.ts');
 const THREE=await load('three');

 const asset=decodeBodyAsset(new Uint8Array(gunzipSync(readFileSync('public/models/field-agent-body.bin'))));
 const make=()=>new Target(0,'stationary',new SeededRandom(0));
 const restParts=fieldRestParts(make),restBones=restBodyRig(restParts);
 const bones=['root',...BODY_BONES];

 const glbDir='unreal/VALOPRAC/SourceAssets/Characters',dataDir='unreal/VALOPRAC/Content/Data';
 if(!check){mkdirSync(glbDir,{recursive:true});mkdirSync(dataDir,{recursive:true});}
 const lods=asset.lods.map((geometry,lod)=>{
  const glb=writeGlb(geometry,restBones,bones,`field-agent LOD${lod}`,THREE);
  emit(`${glbDir}/field-agent_lod${lod}.glb`,glb);
  return {file:`field-agent_lod${lod}.glb`,vertices:geometry.getAttribute('position').count,triangles:geometry.index.count/3,bytes:glb.length};
 });

 // Hit-part rig (Target.ts) in its rest pose: pivots and the 11 parts, local to their parents.
 const t=make();t.root.position.set(0,0,0);t.root.updateMatrixWorld(true);
 const named=new Map([[t.root,'root'],[t.upper,'upper'],[t.leftArm,'armLeft'],[t.rightArm,'armRight'],[t.leftHip,'hipLeft'],[t.rightHip,'hipRight'],[t.leftKnee,'kneeLeft'],[t.rightKnee,'kneeRight']]);
 const r=v=>Math.round(v*1e6)/1e6,vec=v=>[r(v.x),r(v.y),r(v.z)],quat=q=>[r(q.x),r(q.y),r(q.z),r(q.w)];
 const pivots=[...named].filter(([node])=>node!==t.root).map(([node,name])=>({name,parent:named.get(node.parent),position:vec(node.position),rotation:quat(node.quaternion)}));
 const partNames=BODY_BONES.slice(0,11);
 const parts=t.parts.map((p,i)=>({name:partNames[i],zone:p.zone,shape:p.shape,parent:named.get(p.node.parent),position:vec(p.node.position),rotation:quat(p.node.quaternion),size:vec(p.size)}));
 const matrix=m=>m.elements.map(r);
 const rig={schema:1,source:'src/engine/targets/Target.ts + src/engine/rendering/body/bodyRig.ts',
  units:'metres, +Y up, body faces +Z; matrices column-major (three.js)',
  sourceHash:asset.header.sourceHash,bones,pivots,parts,
  restParts:restParts.map(matrix),restBones:restBones.map(matrix),
  helpers:{pelvis:{parent:'chest',child:'abdomen',t:.35},kneeLeft:{parent:'thighLeft',child:'shinLeft',t:.5},kneeRight:{parent:'thighRight',child:'shinRight',t:.5},
   elbowLeft:{parent:'upperArmLeft',child:'forearmLeft',t:.5},elbowRight:{parent:'upperArmRight',child:'forearmRight',t:.5},
   shoulderLeft:{parent:'chest',child:'upperArmLeft',t:.5},shoulderRight:{parent:'chest',child:'upperArmRight',t:.5},
   hipLeft:{parent:'pelvis',child:'thighLeft',t:.5},hipRight:{parent:'pelvis',child:'thighRight',t:.5},
   footLeft:{parent:'shinLeft',child:'shinLeft',t:1,level:true},footRight:{parent:'shinRight',child:'shinRight',t:1,level:true}},
  lods,finishes:asset.header.finishes};
 emit(`${dataDir}/character-rig.json`,JSON.stringify(rig,null,1)+'\n');
 if(check&&stale.length){console.error(`Out of date; run pnpm export:unreal:character:\n${stale.join('\n')}`);process.exitCode=1;}
 else console.log(`Exported ${lods.length} body levels (${lods.map(l=>l.triangles).join('/')} triangles) and the hit-part rig`);
}finally{await server.close();}

/** One skinned glTF 2.0 binary: positions, normals, linear vertex colours, finish response in
 * TEXCOORD_0 (u roughness, v metalness), a body-scale planar TEXCOORD_1 for cloth detail, four bone
 * influences, and a flat skeleton (every bone a child of `root`) in the rest pose. */
function writeGlb(geometry,restBones,boneNames,name,THREE){
 const position=geometry.getAttribute('position'),normal=geometry.getAttribute('normal'),color=geometry.getAttribute('color'),
  finish=geometry.getAttribute('characterFinish'),skinIndex=geometry.getAttribute('skinIndex'),skinWeight=geometry.getAttribute('skinWeight'),index=geometry.index;
 const n=position.count;
 const pos=new Float32Array(n*3),nor=new Float32Array(n*3),uv0=new Float32Array(n*2),uv1=new Float32Array(n*2),col=new Uint8Array(n*4),joints=new Uint8Array(n*4),weights=new Uint8Array(n*4);
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(let i=0;i<n;i++){
  for(let k=0;k<3;k++){const p=position.array[i*3+k];pos[i*3+k]=p;if(p<min[k])min[k]=p;if(p>max[k])max[k]=p;}
  let nx=normal.getX(i),ny=normal.getY(i),nz=normal.getZ(i);const l=Math.hypot(nx,ny,nz)||1;nor[i*3]=nx/l;nor[i*3+1]=ny/l;nor[i*3+2]=nz/l;
  // characterFinish bytes are roughness, metalness (normalised); keep them exact for the material.
  uv0[i*2]=finish.array[i*2]/255;uv0[i*2+1]=finish.array[i*2+1]/255;
  uv1[i*2]=pos[i*3]+pos[i*3+2];uv1[i*2+1]=1-pos[i*3+1];
  col[i*4]=color.array[i*3];col[i*4+1]=color.array[i*3+1];col[i*4+2]=color.array[i*3+2];col[i*4+3]=255;
  // Bone 0 is the added root; weights renormalised so the four bytes sum to exactly 255.
  let sum=0;const w=[0,0,0,0];for(let k=0;k<4;k++){w[k]=skinWeight.array[i*4+k];sum+=w[k];}
  if(sum===0){w[0]=255;sum=255;}
  const scaled=w.map(x=>Math.floor(x*255/sum));let rest=255-scaled.reduce((a,b)=>a+b,0);
  for(let k=0;rest>0;k=(k+1)%4)if(w[k]>0){scaled[k]++;rest--;}
  for(let k=0;k<4;k++){joints[i*4+k]=scaled[k]?skinIndex.array[i*4+k]+1:0;weights[i*4+k]=scaled[k];}
 }
 const indices=n<65536?new Uint16Array(index.array):new Uint32Array(index.array);
 const ibm=new Float32Array(16*boneNames.length);
 const world=[new THREE.Matrix4(),...restBones];
 world.forEach((m,b)=>ibm.set(m.clone().invert().elements,b*16));

 const chunks=[],views=[],accessors=[];let offset=0;
 const add=(array,target)=>{const bytes=new Uint8Array(array.buffer,array.byteOffset,array.byteLength);const pad=(4-offset%4)%4;
  if(pad){chunks.push(new Uint8Array(pad));offset+=pad;}
  views.push({buffer:0,byteOffset:offset,byteLength:bytes.length,...(target?{target}:{})});chunks.push(bytes);offset+=bytes.length;return views.length-1;};
 const accessor=(array,type,componentType,count,extra={})=>{accessors.push({bufferView:add(array,extra.target),componentType,count,type,...extra.fields});return accessors.length-1;};
 const ARRAY=34962,ELEMENT=34963;
 const aPos=accessor(pos,'VEC3',5126,n,{target:ARRAY,fields:{min,max}});
 const aNor=accessor(nor,'VEC3',5126,n,{target:ARRAY});
 const aUv0=accessor(uv0,'VEC2',5126,n,{target:ARRAY});
 const aUv1=accessor(uv1,'VEC2',5126,n,{target:ARRAY});
 const aCol=accessor(col,'VEC4',5121,n,{target:ARRAY,fields:{normalized:true}});
 const aJoi=accessor(joints,'VEC4',5121,n,{target:ARRAY});
 const aWei=accessor(weights,'VEC4',5121,n,{target:ARRAY,fields:{normalized:true}});
 const aIdx=accessor(indices,'SCALAR',indices instanceof Uint16Array?5123:5125,indices.length,{target:ELEMENT});
 const aIbm=accessor(ibm,'MAT4',5126,boneNames.length);

 const nodes=[{name:'FieldAgent',mesh:0,skin:0}];
 const jointNodes=boneNames.map((bone,b)=>{
  const p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();world[b].decompose(p,q,s);
  const node={name:bone};
  if(b>0){node.translation=[p.x,p.y,p.z];node.rotation=[q.x,q.y,q.z,q.w];if(Math.abs(s.x-1)>1e-6||Math.abs(s.y-1)>1e-6||Math.abs(s.z-1)>1e-6)node.scale=[s.x,s.y,s.z];}
  nodes.push(node);return nodes.length-1;});
 nodes[jointNodes[0]].children=jointNodes.slice(1);
 const json={asset:{version:'2.0',generator:'VALOPRAC export-unreal-character.mjs',copyright:'Original VALOPRAC character; no Riot assets'},
  scene:0,scenes:[{name,nodes:[0,jointNodes[0]]}],nodes,
  meshes:[{name,primitives:[{attributes:{POSITION:aPos,NORMAL:aNor,TEXCOORD_0:aUv0,TEXCOORD_1:aUv1,COLOR_0:aCol,JOINTS_0:aJoi,WEIGHTS_0:aWei},indices:aIdx,material:0,mode:4}]}],
  materials:[{name:'M_FieldAgent',pbrMetallicRoughness:{baseColorFactor:[1,1,1,1],metallicFactor:1,roughnessFactor:1}}],
  skins:[{name:'FieldAgentSkeleton',skeleton:jointNodes[0],joints:jointNodes,inverseBindMatrices:aIbm}],
  accessors,bufferViews:views,buffers:[{byteLength:0}]};
 const pad=(4-offset%4)%4;if(pad){chunks.push(new Uint8Array(pad));offset+=pad;}
 json.buffers[0].byteLength=offset;
 let text=Buffer.from(JSON.stringify(json));const textPad=(4-text.length%4)%4;text=Buffer.concat([text,Buffer.alloc(textPad,0x20)]);
 const bin=Buffer.concat(chunks.map(c=>Buffer.from(c.buffer,c.byteOffset,c.byteLength)));
 const header=Buffer.alloc(12),jh=Buffer.alloc(8),bh=Buffer.alloc(8);
 header.writeUInt32LE(0x46546c67,0);header.writeUInt32LE(2,4);header.writeUInt32LE(12+8+text.length+8+bin.length,8);
 jh.writeUInt32LE(text.length,0);jh.writeUInt32LE(0x4e4f534a,4);bh.writeUInt32LE(bin.length,0);bh.writeUInt32LE(0x004e4942,4);
 return Buffer.concat([header,jh,text,bh,bin]);
}
