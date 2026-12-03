import { useEffect, useRef, useState } from 'react';
import { Box3, Color, Mesh, PMREMGenerator, Scene, Vector3, type Material, type Object3D, type WebGLRenderTarget } from 'three';
import { viewmodelLights } from '../engine/rendering/ViewmodelLighting';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { WEAPON_FINISHES, type FinishId } from '../config/weaponFinishes';
import { createOrbitPreview, disposePreviewGeometry } from '../engine/rendering/OrbitPreview';
import { SurfaceMaterialLibrary } from '../engine/rendering/SurfaceMaterials';
import { createWeaponView } from '../engine/rendering/WeaponView';
import type { WeaponId } from '../engine/types';
import './orbitPreview.css';

/** Bounds of the meshes that will actually draw (every ancestor visible). */
export function visibleBounds(root:Object3D){
  const box=new Box3(),part=new Box3();root.updateMatrixWorld(true);
  root.traverseVisible(object=>{if(object instanceof Mesh&&object.geometry){
    object.geometry.computeBoundingBox();
    if(object.geometry.boundingBox){part.copy(object.geometry.boundingBox).applyMatrix4(object.matrixWorld);box.union(part);}}});
  return box;
}

export default function WeaponInspect({weapon,finish}:{weapon:WeaponId;finish:FinishId}) {
  const host=useRef<HTMLDivElement>(null);
  const preview=useRef<ReturnType<typeof createOrbitPreview>|null>(null);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    if(!host.current)return;
    const scene=new Scene();
    scene.background=new Color(0x17292e);
    // 12.63: the same key / fill / rim rig as the first-person view.
    for(const light of viewmodelLights())scene.add(light);
    const surfaces=new SurfaceMaterialLibrary({quality:'high'});
    const materials=new Set<Material>();
    const model=createWeaponView(weapon,g=>g,m=>{materials.add(m);return m;},surfaces,finish==='original'?undefined:WEAPON_FINISHES[finish]);
    scene.add(model.root);
    model.root.traverse(object=>{if(object.name.endsWith('articulated glove'))object.visible=false;});
    // Iron sights only show while aiming in game; on the bench they would float.
    model.sights.visible=false;
    // 12.63: frame the visible weapon only. Box3.setFromObject also counted the
    // hidden arms (elbow to muzzle), which pushed the camera out until the gun
    // filled about a tenth of the view.
    const bounds=visibleBounds(model.root),target=bounds.getCenter(new Vector3());
    let orbit:ReturnType<typeof createOrbitPreview>;
    try {
      orbit=createOrbitPreview(host.current,scene,'장착 무기 3D 보기',target,Math.max(.55,bounds.getSize(new Vector3()).length()*1.05));
    } catch {
      model.dispose?.();surfaces.dispose();disposePreviewGeometry(scene);
      materials.forEach(material=>{if(!material.userData.surfaceMaterialManaged)material.dispose();});
      setFailed(true);
      return;
    }
    preview.current=orbit;
    setFailed(false);
    const room=new RoomEnvironment(),pmrem=new PMREMGenerator(orbit.renderer);
    let reflection:WebGLRenderTarget|undefined;
    try {
      reflection=pmrem.fromScene(room,.04,.1,30,{size:64});
      scene.environment=reflection.texture;
    } catch {
      // The direct lights still render the model if reflection preparation fails.
    } finally {
      room.dispose();pmrem.dispose();
    }
    orbit.turn(-80,-65);
    return ()=>{
      preview.current=null;
      orbit.dispose();reflection?.dispose();model.dispose?.();surfaces.dispose();disposePreviewGeometry(scene);
      materials.forEach(material=>{if(!material.userData.surfaceMaterialManaged)material.dispose();});
    };
  },[weapon,finish]);
  return <div className="orbit-preview weapon-inspect">
    <div ref={host} className="orbit-preview-viewport"/>
    {failed?<p role="status">3D 보기를 열 수 없습니다. 무기 도식에서 스킨을 계속 미리 볼 수 있습니다.</p>:
      <div className="orbit-preview-actions" role="group" aria-label="무기 카메라 조작">
        <button type="button" onClick={()=>preview.current?.turn(85,0)}>왼쪽 회전</button>
        <button type="button" onClick={()=>preview.current?.turn(-85,0)}>오른쪽 회전</button>
        <button type="button" onClick={()=>preview.current?.zoom(.8)}>확대</button>
        <button type="button" onClick={()=>preview.current?.zoom(1.25)}>축소</button>
      </div>}
  </div>;
}
