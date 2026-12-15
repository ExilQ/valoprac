import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {Target} from '../engine/targets/Target';
import {SeededRandom} from '../engine/simulation/random';
import {Simulation} from '../engine/simulation/Simulation';
import {CLOCK_GAIT_FIELD_GEOMETRY,FIELD_CHARACTER_GEOMETRY,FIELD_GEOMETRY_VERSIONS,type CharacterGeometryVersion} from '../engine/targets/characterProfile';
import {gaitAdvance,gaitCycle} from '../engine/targets/gait';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {cameraAspect,fovAspect,letterboxBox,FOV_REFERENCE_ASPECT} from '../config/aspect';
import {cameraVerticalFov,horizontalFov} from '../engine/rendering/projection';
import {readFileSync} from 'node:fs';

const DT=1/120;
function walk(vx:number,vz:number,seconds:number,geometry:CharacterGeometryVersion=FIELD_CHARACTER_GEOMETRY,onFrame?:(t:Target,i:number)=>void){
  const t=new Target(0,'stationary',new SeededRandom(1),geometry);t.spawn(0,0,0);t.velocity.set(vx,0,vz);
  for(let i=0;i<seconds*120;i++){const time=i*DT;t.position.set(vx*time,0,vz*time);t.updatePose(time);onFrame?.(t,i);}
  return t;
}
const foot=(knee:{matrixWorld:import('three').Matrix4},out:Vector3)=>out.set(0,-.42,0).applyMatrix4(knee.matrixWorld);

describe('12.58 VALORANT-style bot footwork',()=>{
  it('is the current body version and still accepts the clock-gait replays',()=>{
    // 12.59 moved the body to field-agent-5 (facing), 13.06 to field-agent-6 (two-handed hold), 13.09 to
    // field-agent-7 (duel line hold), field-agent-8 (duel clearing), field-agent-9 (crouch stance) and field-agent-10
    // (duel push); 12.58 replays keep field-agent-4.
    expect(FIELD_CHARACTER_GEOMETRY).toBe('field-agent-10');
    expect(FIELD_GEOMETRY_VERSIONS).toEqual(expect.arrayContaining([CLOCK_GAIT_FIELD_GEOMETRY,'field-agent-4']));
    expect(new Simulation('free','rifleA',DEFAULT_SETTINGS).characterGeometry).toBe(FIELD_CHARACTER_GEOMETRY);
  });
  it('plants each foot while the body runs over it (no skating)',()=>{
    const left=new Vector3(),prev=new Vector3();let planted=0,slip=0;const speeds:number[]=[];
    walk(0,5.4,3,undefined,(t,i)=>{foot(t.leftKnee,left);if(i>60&&left.y<.004&&prev.y<.004){speeds.push(Math.hypot(left.x-prev.x,left.z-prev.z)/DT);planted++;}prev.copy(left);});
    // 13.10 (field-agent-9): a sprinting foot is down about a third of each cycle, as in VALORANT's run.
    expect(planted).toBeGreaterThan(80);
    // At 5.4 m/s a planted foot (outside the touch-down frame) barely moves.
    speeds.sort((a,b)=>a-b);const at=(q:number)=>speeds[Math.floor(speeds.length*q)];
    // Most planted frames do not move at all; only the very ends of a long
    // running stride, where the leg is fully extended, let the foot ease off.
    expect(at(.75)).toBeLessThan(.01);expect(at(.95)).toBeLessThan(1.08);void slip;
  });
  it('keeps the head steady enough to aim at while running',()=>{
    let lo=9,hi=-9;const head=new Vector3();
    walk(0,5.4,3,undefined,(t,i)=>{if(i>60){t.headPosition(head);lo=Math.min(lo,head.y);hi=Math.max(hi,head.y);}});
    expect(hi-lo).toBeLessThan(.03);
  });
  it('side-steps when strafing without crossing the legs',()=>{
    const l=new Vector3(),r=new Vector3();let crossed=0,lifted=0;
    for(const vx of [5.4,-5.4])walk(vx,0,2,undefined,t=>{foot(t.leftKnee,l);foot(t.rightKnee,r);if(l.x-t.position.x>r.x-t.position.x-.02)crossed++;if(Math.max(l.y,r.y)>.05)lifted++;});
    // 13.10: the side shuffle keeps its feet low (about 6.5 cm at full strafe speed).
    expect(crossed).toBe(0);expect(lifted).toBeGreaterThan(30);
  });
  it('steps faster but with longer strides as speed rises, and settles when it stops',()=>{
    const hz=(speed:number)=>gaitAdvance(speed,1)/(2*Math.PI);
    expect(hz(5.4)).toBeGreaterThan(hz(2.6));expect(gaitCycle(5.4)).toBeGreaterThan(gaitCycle(2.6));
    expect(gaitCycle(5.4,1)).toBeLessThan(gaitCycle(5.4,0));
    const still=walk(0,0,.5),old=walk(0,0,.5,CLOCK_GAIT_FIELD_GEOMETRY),a=new Vector3(),b=new Vector3();
    expect(still.headPosition(a).distanceTo(old.headPosition(b))).toBeLessThan(.001);
  });
});

describe('12.58 16:9 and 4:3 screen aspect',()=>{
  it('stores only known choices and defaults to the window aspect',()=>{
    expect(DEFAULT_SETTINGS).toMatchObject({aspectRatio:'native',aspectFit:'letterbox'});
    expect(sanitizeSettings({aspectRatio:'4:3',aspectFit:'stretch'})).toMatchObject({aspectRatio:'4:3',aspectFit:'stretch'});
    expect(sanitizeSettings({aspectRatio:'21:9',aspectFit:'zoom'})).toMatchObject({aspectRatio:'native',aspectFit:'letterbox'});
  });
  it('letterboxes inside the window and stretches by rendering at the fixed aspect',()=>{
    expect(letterboxBox(1920,1080,4/3)).toEqual({width:1440,height:1080,left:240,top:0});
    expect(letterboxBox(1920,1200,16/9)).toEqual({width:1920,height:1080,left:0,top:60});
    expect(cameraAspect(1440,1080,{aspectRatio:'4:3',aspectFit:'letterbox'})).toBeCloseTo(4/3);
    expect(cameraAspect(1920,1080,{aspectRatio:'4:3',aspectFit:'stretch'})).toBeCloseTo(4/3);
    expect(cameraAspect(2560,1080,{aspectRatio:'native',aspectFit:'stretch'})).toBeCloseTo(2560/1080);
  });
  it('keeps the 16:9 view height in 4:3, so 4:3 trims the sides like VALORANT',()=>{
    const native=cameraVerticalFov(103,1,16/9),four=cameraVerticalFov(103,1,fovAspect(4/3,{aspectRatio:'4:3',aspectFit:'letterbox'}));
    expect(four).toBeCloseTo(native,6);expect(fovAspect(4/3,{aspectRatio:'native',aspectFit:'letterbox'})).toBeCloseTo(4/3);
    // Horizontal view at 4:3 with the 16:9 height of FOV 103: about 87°.
    const h=2*Math.atan(Math.tan(four*Math.PI/360)*4/3)*180/Math.PI;expect(h).toBeGreaterThan(85);expect(h).toBeLessThan(88);
    expect(FOV_REFERENCE_ASPECT).toBeCloseTo(16/9);expect(horizontalFov(103,1)).toBeCloseTo(103);
  });
  it('paints black bars around a letterboxed stage',()=>{
    expect(readFileSync('src/ui/styles.css','utf8')).toMatch(/\.game-stage\[style\*="--stage-aspect"\]\{[^}]*box-shadow:0 0 0 100vmax #000/);
  });
});
