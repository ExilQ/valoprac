import * as THREE from 'three';
import {translateText} from '../../i18n/locale';
import {FLICK_PROFILES,RANGE_CONSOLE_COLUMNS,RANGE_PANEL,rangeConsoleLayout,type RangeConsoleButtonId,type RangeConsoleSnapshot} from '../../training/range/RangeConsole';

const WIDTH=3072,HEIGHT=Math.round(WIDTH*(RANGE_PANEL.yMax-RANGE_PANEL.yMin)/(RANGE_PANEL.xMax-RANGE_PANEL.xMin));
const PX=WIDTH/(RANGE_PANEL.xMax-RANGE_PANEL.xMin);
const onOff=(on:boolean)=>on?'켬':'끔';
const sens=(value:number)=>value.toFixed(3).replace(/0$/,'');

/** What each button says, given the console's current values. */
export function rangeConsoleLabel(id:RangeConsoleButtonId,s:RangeConsoleSnapshot):[string,string]{
  switch(id){
    case 'sens-down-coarse':return['감도','-0.05'];
    case 'sens-down':return['감도','-0.01'];
    case 'sens-up':return['감도','+0.01'];
    case 'sens-up-coarse':return['감도','+0.05'];
    case 'targets-down':return['표적 수','-1'];
    case 'targets-up':return['표적 수','+1'];
    case 'distance-down':return['거리','-2m'];
    case 'distance-up':return['거리','+2m'];
    case 'flick-easy':return['플릭 30','쉬움'];
    case 'flick-normal':return['플릭 30','중간'];
    case 'flick-hard':return['플릭 30','어려움'];
    case 'flick-stop':return['플릭','중지'];
    case 'strafe':return['좌우 이동',onOff(s.strafe)];
    case 'head-only':return['머리만 유효',onOff(s.headOnly)];
    case 'infinite-magazine':return['무한 탄창',onOff(s.infiniteMagazine)];
    case 'reset-targets':return['표적','다시 놓기'];
  }
}

/** The status strip across the top of the panel. */
export function rangeConsoleStatus(s:RangeConsoleSnapshot):[string,string]{
  const values=`감도 ${sens(s.sensitivity)} · 표적 ${s.targets}개 · 거리 ${s.distance}m`;
  if(s.flick)return[values,`플릭 ${FLICK_PROFILES[s.flick.difficulty].label} ${s.flick.kills}/${s.flick.goal} · ${s.flick.seconds.toFixed(1)}초`];
  if(s.result){const accuracy=s.result.shots?Math.round(s.result.hits/s.result.shots*100):0;
    return[values,`플릭 ${FLICK_PROFILES[s.result.difficulty].label} 완료 ${s.result.seconds.toFixed(1)}초 · 명중률 ${accuracy}% · 놓침 ${s.result.timeouts}`];}
  return[values,'버튼을 쏘면 바뀝니다'];
}

/** Painted face of the range console: one canvas texture on a plane just in front of the panel. */
export class RangeConsoleView {
  readonly mesh:THREE.Mesh;
  private readonly canvas=document.createElement('canvas');private readonly texture:THREE.CanvasTexture;
  private readonly material:THREE.MeshBasicMaterial;private readonly geometry:THREE.PlaneGeometry;
  private key='';
  constructor(){
    this.canvas.width=WIDTH;this.canvas.height=HEIGHT;
    this.texture=new THREE.CanvasTexture(this.canvas);this.texture.colorSpace=THREE.SRGBColorSpace;this.texture.anisotropy=4;
    this.material=new THREE.MeshBasicMaterial({map:this.texture,toneMapped:false});
    this.geometry=new THREE.PlaneGeometry(RANGE_PANEL.xMax-RANGE_PANEL.xMin,RANGE_PANEL.yMax-RANGE_PANEL.yMin);
    this.mesh=new THREE.Mesh(this.geometry,this.material);
    this.mesh.position.set((RANGE_PANEL.xMin+RANGE_PANEL.xMax)/2,(RANGE_PANEL.yMin+RANGE_PANEL.yMax)/2,RANGE_PANEL.zMax+.002);
    this.mesh.name='range-console-face';
  }
  /** Repaints only when what the face shows has changed. Returns true when it did. */
  update(s:RangeConsoleSnapshot|null){
    if(!s)return false;
    const lit=s.pressedAge<.35?s.pressed:null,status=rangeConsoleStatus(s);
    const key=[status.join('|'),lit,s.strafe,s.headOnly,s.infiniteMagazine,s.flick?.difficulty??''].join('#');
    if(key===this.key)return false;
    this.key=key;this.paint(s,lit,status);return true;
  }
  /** Forces the next update to repaint, for a language change. */
  invalidate(){this.key='';}
  private paint(s:RangeConsoleSnapshot,lit:RangeConsoleButtonId|null,status:[string,string]){
    const ctx=this.canvas.getContext('2d');if(!ctx)return;
    const header=RANGE_PANEL.header*PX;
    ctx.fillStyle='#1d262b';ctx.fillRect(0,0,WIDTH,HEIGHT);
    ctx.fillStyle='#11181c';ctx.fillRect(0,0,WIDTH,header);
    ctx.textBaseline='middle';ctx.font=`600 ${Math.round(header*.5)}px sans-serif`;
    ctx.fillStyle='#e9f1ec';ctx.textAlign='left';ctx.fillText(translateText(status[0]),24,header/2,WIDTH/2-48);
    ctx.fillStyle=s.flick?'#ffd36b':'#9fd8c4';ctx.textAlign='right';ctx.fillText(translateText(status[1]),WIDTH-24,header/2,WIDTH/2-48);
    const columnWidth=WIDTH/RANGE_CONSOLE_COLUMNS;
    for(const b of rangeConsoleLayout()){
      const x=(b.xMin-RANGE_PANEL.xMin)*PX,y=(RANGE_PANEL.yMax-b.yMax)*PX,h=(b.yMax-b.yMin)*PX;
      const flick=b.id.startsWith('flick-')&&b.id!=='flick-stop',active=flick&&s.flick?.difficulty===b.id.slice(6)||
        b.id==='strafe'&&s.strafe||b.id==='head-only'&&s.headOnly||b.id==='infinite-magazine'&&s.infiniteMagazine;
      ctx.fillStyle=lit===b.id?'#f2c14e':active?'#2f6f5f':flick?'#3a3550':'#2c3a41';
      ctx.fillRect(x+6,y+6,columnWidth-12,h-12);
      ctx.strokeStyle='#5f7c86';ctx.lineWidth=3;ctx.strokeRect(x+6,y+6,columnWidth-12,h-12);
      const [top,bottom]=rangeConsoleLabel(b.id,s);
      ctx.textAlign='center';ctx.fillStyle=lit===b.id?'#1b1b1b':'#f4f1e6';
      ctx.font=`600 ${Math.round(h*.24)}px sans-serif`;ctx.fillText(translateText(top),x+columnWidth/2,y+h*.36,columnWidth-36);
      ctx.font=`700 ${Math.round(h*.3)}px sans-serif`;ctx.fillText(translateText(bottom),x+columnWidth/2,y+h*.68,columnWidth-36);
    }
    this.texture.needsUpdate=true;
  }
  dispose(){this.mesh.removeFromParent();this.texture.dispose();this.material.dispose();this.geometry.dispose();}
}
