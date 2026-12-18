import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {shipped} from './liteAssets';
import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {readFileSync} from 'node:fs';
import {FORM_STUDY,clearFormStudy,meshPieces,prepareFormStudy,registerFormStudy,sampleFormStudyClip,type FormStudyId,type FormStudyTemplate} from '../engine/rendering/FormStudyModels';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {poseViewmodel} from '../engine/rendering/viewmodel';

/** eXiL's GLB as shipped in public/, parsed in node with its images left out (no image decoder here). */
async function loadShipped(id:FormStudyId){
  const bytes=readFileSync(`public/${FORM_STUDY[id].file}`),jsonLength=bytes.readUInt32LE(12),json=JSON.parse(bytes.subarray(20,20+jsonLength).toString());
  for(const m of json.materials??[]){delete m.normalTexture;delete m.occlusionTexture;delete m.emissiveTexture;
    if(m.pbrMetallicRoughness){delete m.pbrMetallicRoughness.baseColorTexture;delete m.pbrMetallicRoughness.metallicRoughnessTexture;}}
  delete json.images;delete json.textures;delete json.samplers;
  let text=Buffer.from(JSON.stringify(json));while(text.length%4)text=Buffer.concat([text,Buffer.from(' ')]);
  const rest=bytes.subarray(20+jsonLength),head=Buffer.alloc(20);head.write('glTF',0);head.writeUInt32LE(2,4);head.writeUInt32LE(20+text.length+rest.length,8);
  head.writeUInt32LE(text.length,12);head.write('JSON',16);const glb=Buffer.concat([head,text,rest]);
  const packed=glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength) as ArrayBuffer;
  const gltf=await new Promise<{scene:T.Object3D;animations:T.AnimationClip[]}>((resolve,reject)=>new GLTFLoader().parse(packed,'',resolve as never,reject));
  return prepareFormStudy(id,gltf);
}
const templates={} as Record<FormStudyId,FormStudyTemplate>;
const SHIPPED=shipped('public/models/form-study/Ash.glb');
beforeAll(async()=>{if(!SHIPPED)return;for(const id of ['rifleA','rifleB'] as const)templates[id]=await loadShipped(id);},60000);
afterAll(()=>clearFormStudy());
const pieces=(t:FormStudyTemplate,material:string,magazine=false)=>t.parts.filter(p=>p.magazine===magazine&&p.material.name===material).flatMap(p=>meshPieces(p.geometry));
const bodyMesh=(t:FormStudyTemplate)=>{const g=new T.Group();
 for(const p of t.parts)if(!p.magazine)g.add(new T.Mesh(p.geometry,new T.MeshBasicMaterial({side:T.DoubleSide})));
 g.updateMatrixWorld(true);return g;};
/** Does a ray from behind the gun, along the bore at (x, y), meet the body between z0 and z1? */
const blocked=(body:T.Object3D,x:number,y:number,z0:number,z1:number)=>new T.Raycaster(new T.Vector3(x,y,1),new T.Vector3(0,0,-1)).intersectObject(body,true).some(h=>h.point.z>z0&&h.point.z<z1);

describe.skipIf(!SHIPPED)('FORM STUDY rifles by eXiL',()=>{
  it('keep the real length and all 13 motion clips',()=>{
    for(const [id,length] of [['rifleA',.903],['rifleB',.961]] as const){const t=templates[id],box=new T.Box3();
      for(const p of t.parts){p.geometry.computeBoundingBox();box.union(p.geometry.boundingBox!);}
      expect(box.max.z-box.min.z).toBeCloseTo(length,2);expect(t.clips.size).toBe(13);expect(t.clips.has('Equip')).toBe(true);}
  });
  it('put right-side parts on the right (the files came mirrored)',()=>{
    // AK selector lever: a long thin stamped bar on the right of the receiver.
    expect(pieces(templates.rifleA,'Stamp').some(p=>p.box.min.x>.02&&p.box.max.z-p.box.min.z>.07&&p.box.max.x-p.box.min.x<.006)).toBe(true);
    // AR forward assist: a blued plunger on the right, behind the handguard.
    expect(pieces(templates.rifleB,'Blued').some(p=>p.box.min.x>.018&&p.box.max.x>.033)).toBe(true);
  });
  it('keep faces pointing outward after the mirror (winding follows the normals)',()=>{
    for(const t of Object.values(templates))for(const p of t.parts){const g=p.geometry,pos=g.getAttribute('position'),n=g.getAttribute('normal'),idx=g.getIndex()!;
      let agree=0,total=0;const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),face=new T.Vector3(),vn=new T.Vector3();
      for(let i=0;i<idx.count;i+=3){a.fromBufferAttribute(pos,idx.getX(i));b.fromBufferAttribute(pos,idx.getX(i+1));c.fromBufferAttribute(pos,idx.getX(i+2));
        face.subVectors(b,a).cross(c.clone().sub(a));if(face.lengthSq()<1e-14)continue;
        vn.fromBufferAttribute(n,idx.getX(i)).add(new T.Vector3().fromBufferAttribute(n,idx.getX(i+1))).add(new T.Vector3().fromBufferAttribute(n,idx.getX(i+2)));
        total++;if(face.dot(vn)>0)agree++;}
      expect(agree/total,p.name).toBeGreaterThan(.97);}
  });
  it('split the magazine from the body, leaving the catch and trigger guard on the gun',()=>{
    for(const t of Object.values(templates)){const mag=new T.Box3();for(const p of t.parts)if(p.magazine){p.geometry.computeBoundingBox();mag.union(p.geometry.boundingBox!);}
      expect(mag.isEmpty()).toBe(false);expect(mag.min.y).toBeLessThan(-.17);expect(mag.max.y).toBeLessThan(-.02);expect(mag.max.z).toBeLessThan(.008);
      const grip=new T.Vector3(...t.config.grips[0].center);expect(mag.containsPoint(grip)).toBe(false);}
  });
  it('line up the measured notch and front post on the ADS sight line',()=>{
    for(const t of Object.values(templates)){const body=bodyMesh(t),[ry,rz]=t.config.rearSight,[fy,fz]=t.config.frontSight;
      // The front post tip: solid just under it, open just over it.
      expect(blocked(body,0,fy-.002,fz-.03,fz+.03)).toBe(true);expect(blocked(body,0,fy+.002,fz-.03,fz+.03)).toBe(false);
      // The rear ears: solid at their tops beside the centre, open between them.
      expect(blocked(body,.009,ry-.002,rz-.03,rz+.03)).toBe(true);expect(blocked(body,0,ry-.002,rz-.03,rz+.03)).toBe(false);
      const c=Math.cos(t.ads.pitch),s=Math.sin(t.ads.pitch);
      expect(ry*c-rz*s).toBeCloseTo(t.ads.y,5);expect(fy*c-fz*s).toBeCloseTo(t.ads.y,5);}
  });
  it('fire from the real muzzle',()=>{
    for(const t of Object.values(templates)){const box=new T.Box3();for(const p of t.parts){p.geometry.computeBoundingBox();box.union(p.geometry.boundingBox!);}
      expect(t.config.muzzle[2]).toBeCloseTo(box.min.z,2);
      expect(blocked(bodyMesh(t),0,t.config.muzzle[1],box.min.z-.01,box.min.z+.04)).toBe(true);}
  });
  it('replace the built-in model with the arms holding it, and aim with its own sights',()=>{
    for(const id of ['rifleA','rifleB'] as const){registerFormStudy(templates[id]);
      const start=performance.now(),v=createWeaponView(id,g=>g,m=>m);console.info(`${id} view built in ${(performance.now()-start).toFixed(0)} ms`);
      expect(v.root.name).toContain(FORM_STUDY[id].name);expect(v.magazine.children.length).toBeGreaterThan(0);
      expect(v.muzzle.position.toArray()).toEqual([...FORM_STUDY[id].muzzle]);
      expect(v.root.children.some(o=>o instanceof T.SkinnedMesh||o.children.some(c=>c instanceof T.SkinnedMesh))).toBe(true);
      // A skin keeps the built-in model.
      expect(createWeaponView(id,g=>g,m=>m,undefined,{steel:0x333333} as never).root.name).not.toContain(FORM_STUDY[id].name);
      const out=new T.Object3D();poseViewmodel(id,1,0,0,0,0,0,0,0,out);
      expect(out.position.y).toBeCloseTo(-templates[id].ads.y,6);expect(out.rotation.x).toBeCloseTo(templates[id].ads.pitch,6);
      // eXiL's Equip clip replaces the built-in draw: the base pose is at rest even at the start of a draw.
      const drawing=new T.Object3D();poseViewmodel(id,0,0,1,0,0,0,0,0,drawing);const rest=new T.Object3D();poseViewmodel(id,0,0,0,0,0,0,0,0,rest);
      expect(drawing.position.distanceTo(rest.position)).toBeLessThan(1e-9);}
    clearFormStudy();
  },60000);
  it('play the Equip clip in the game frame: from below the screen up to rest',()=>{
    const clip=templates.rifleA.clips.get('Equip')!,pose={position:new T.Vector3(),quaternion:new T.Quaternion()};
    sampleFormStudyClip(clip,0,pose);expect(pose.position.y).toBeLessThan(-.2);
    sampleFormStudyClip(clip,clip.duration,pose);expect(pose.position.length()).toBeLessThan(.003);expect(pose.quaternion.angleTo(new T.Quaternion())).toBeLessThan(.02);
    // The mirror is undone in the motion too: the rotation is a proper rotation in the game frame.
    sampleFormStudyClip(clip,.1,pose);expect(new T.Matrix4().makeRotationFromQuaternion(pose.quaternion).determinant()).toBeCloseTo(1,6);
  });
});
