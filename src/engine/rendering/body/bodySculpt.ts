import {ellipsoid,noise3,polygon2,roundBox,roundCone,smax,smin,smoothstep,sphere,torusY,type Vec3} from './sdf';

/**
 * 13.11 sculpted field-agent body (visual only). One continuous surface in the rig's rest pose, built
 * from signed distances: anatomy under a fitted field jacket, a plate carrier, belt, cargo trousers,
 * gloves and boots. The bake (bodyBake.ts) turns it into skinned triangles. The hit surface is not this
 * one: bullets still test the field-agent parts (CharacterGeometry.ts), so replays and hit zones stay as
 * they were; the sculpt follows their outline (see character-body-1311.test.ts).
 *
 * Coordinates: metres, rest pose of engine/targets/Target.ts, +Y up, +Z the way the body faces,
 * side -1 is the rig's "left" (-X, parts 3, 4, 7, 8), side 1 its "right".
 * Designs are original: no model, name or look is taken from an existing game.
 */

/** Surface finishes. Colours are the field-agent palette (AgentSilhouette.ts), so BotAppearance maps them. */
export const BODY_FINISHES=[
  {name:'skin',color:0xb87c60,roughness:.79,metalness:0},
  {name:'skinLight',color:0xce9473,roughness:.72,metalness:0},
  {name:'lip',color:0x885446,roughness:.77,metalness:0},
  {name:'hair',color:0x2b2832,roughness:.77,metalness:0},
  {name:'hairLight',color:0x4e4146,roughness:.72,metalness:0},
  {name:'brow',color:0x302d37,roughness:.77,metalness:0},
  {name:'eye',color:0xe0ceae,roughness:.29,metalness:0},
  {name:'iris',color:0x323438,roughness:.22,metalness:0},
  {name:'jacket',color:0x3f696d,roughness:.84,metalness:0},
  {name:'shoulder',color:0x699799,roughness:.77,metalness:0},
  {name:'lining',color:0x163741,roughness:.91,metalness:0},
  {name:'undershirt',color:0x293442,roughness:.94,metalness:0},
  {name:'trousers',color:0x3c4658,roughness:.91,metalness:0},
  {name:'fold',color:0x505d6d,roughness:.86,metalness:0},
  {name:'piping',color:0xd8cab3,roughness:.7,metalness:0},
  {name:'signal',color:0xd16c4e,roughness:.75,metalness:0},
  {name:'leather',color:0x514749,roughness:.67,metalness:0},
  {name:'sole',color:0x292d39,roughness:.94,metalness:0},
  {name:'steel',color:0x8d9895,roughness:.41,metalness:.34},
  {name:'plate',color:0x293c46,roughness:.56,metalness:.12},
  {name:'bevel',color:0x52646a,roughness:.48,metalness:.16},
] as const;
export type BodyFinishName=typeof BODY_FINISHES[number]['name'];
const F=Object.fromEntries(BODY_FINISHES.map((f,i)=>[f.name,i])) as Record<BodyFinishName,number>;

/** Which limb a surface point belongs to: the bake skins each region along its own joint chain. */
export const BODY_REGIONS=['head','torso','armLeft','armRight','legLeft','legRight'] as const;
export type BodyRegion=typeof BODY_REGIONS[number];

/** Rest-pose joints the sculpt is laid out on (taken from Target at rest by the bake). */
export interface BodyRestRig {
  /** Forearm frames per side ([left, right]): elbow pivot and the bend about X (rad). */
  elbow:readonly [Vec3,Vec3];forearmBend:readonly [number,number];
}
/** Rest rig of the field-agent Target: forearms bent -0.38 (left) and -0.53 (right) rad at the elbow. */
export const FIELD_REST_RIG:BodyRestRig={elbow:[[-.34,.96,.025],[.34,.96,.025]],forearmBend:[-.38,-.53]};

/** Output of the last evaluation (no allocation per sample). */
export const sample={distance:0,finish:0,region:0,regions:new Float64Array(6)};

const V=(x:number,y:number,z:number):Vec3=>[x,y,z];
interface Limb {side:number;bend:number;cos:number;sin:number;origin:Vec3;}

/**
 * Stitched seam relief at signed distance `across` from the seam line, `along` measured down it: a
 * shallow groove with a row of thread dashes either side. Millimetre scale, so only the texture bake
 * (detail on) asks for it; the mesh would only alias it.
 */
function seam(across:number,along:number){
  const a=Math.abs(across);if(a>.0055)return 0;
  let d=a<.0012?.0005*(1-(a/.0012)**2):0;
  const row=Math.abs(a-.0034);
  if(row<.0008&&((along%.0055)+.0055)%.0055<.0034)d-=.00028*(1-(row/.0008)**2);
  return d;
}
/** Raised round stud (rivet or snap) of radius r at 2-D distance `r0` from its centre. */
const stud=(r0:number,r:number)=>r0<r?-.0013*Math.sqrt(1-(r0/r)**2):0;

export function createBodySculpt(rig:BodyRestRig=FIELD_REST_RIG,options:{detail?:boolean}={}){
  const detail=!!options.detail;
  const limbs:Limb[]=[0,1].map(i=>({side:i?1:-1,bend:rig.forearmBend[i],cos:Math.cos(rig.forearmBend[i]),sin:Math.sin(rig.forearmBend[i]),origin:rig.elbow[i]}));
  // Pre-built segment ends (Vec3 tuples are read, never written).
  const leg=[-1,1].map(s=>({
    s,hip:V(s*.110,.80,-.008),knee:V(s*.112,.445,.008),shinTop:V(s*.112,.43,.012),ankle:V(s*.112,.135,.0),
    bootTop:V(s*.112,.2,-.004),bootLow:V(s*.112,.07,.0),
  }));
  const arm=[-1,1].map(s=>({s,top:V(s*.284,1.36,0),elbow:V(s*.29,.995,.018)}));
  const neckLow=V(0,1.445,-.012),neckHigh=V(0,1.6,-.008);
  const jawBack=V(.072,1.625,-.012),jawFront=V(.022,1.572,.078),chinTop=V(0,1.63,.005),chinTip=V(0,1.573,.083),noseTop=V(0,1.703,.122),noseTip=V(0,1.643,.152);

  // ---------- head ----------
  function head(x:number,y:number,z:number){
    const ax=Math.abs(x);
    // Cranium and face mass, jaw and chin.
    let d=ellipsoid(x,y,z,0,1.708,-.008,.108,.118,.122);
    d=smin(d,ellipsoid(x,y,z,0,1.668,.036,.086,.1,.096),.03);
    d=smin(d,roundCone(x,y,z,chinTop,chinTip,.056,.027),.03);
    d=smin(d,roundCone(ax,y,z,jawBack,jawFront,.019,.015),.02);
    // Cheekbones, brow ridge, temples.
    d=smin(d,ellipsoid(ax,y,z,.064,1.66,.086,.03,.022,.028),.02);
    d=smin(d,ellipsoid(x,y,z,0,1.71,.108,.088,.022,.032),.02);
    // Eye sockets carved under the brow; eyeballs sit back in them.
    d=smax(d,-ellipsoid(ax,y,z,.039,1.684,.13,.026,.0135,.022),.008);
    // Nose: bridge to tip, wings.
    d=smin(d,roundCone(x,y,z,noseTop,noseTip,.0105,.0145),.012);
    d=smin(d,ellipsoid(ax,y,z,.0145,1.642,.135,.011,.0095,.011),.007);
    // Lips and philtrum; a shallow mouth line.
    d=smin(d,ellipsoid(x,y,z,0,1.617,.122,.024,.0065,.009),.005);
    d=smin(d,ellipsoid(x,y,z,0,1.605,.119,.02,.0065,.009),.005);
    d=smax(d,-ellipsoid(x,y,z,0,1.611,.131,.026,.0022,.01),.003);
    // Ears.
    d=smin(d,ellipsoid(ax,y,z,.112,1.667,-.008,.016,.03,.02),.006);
    let finish=F.skin;
    // Fine skin variation: lighter on cheeks, nose and forehead planes.
    if(Math.abs(y-1.611)<.0105&&ax<.024&&z>.112)finish=F.lip;
    // Eyeballs: sclera with a dark iris facing forward.
    const eye=sphere(ax,y,z,.039,1.684,.106,.019);
    if(eye<d){d=eye;const dz=z-.106,dy=y-1.684,dx=ax-.037;finish=dz>.0125&&Math.hypot(dx,dy)<.0105?F.iris:F.eye;}
    // Upper lids overhang the eye.
    const lid=smin(smax(ellipsoid(ax,y,z,.039,1.6875,.108,.0215,.0185,.0205),1.6905-y,.002),smax(ellipsoid(ax,y,z,.039,1.6805,.108,.0215,.0175,.0198),y-1.6775,.002),.001);
    if(lid<d){d=smin(d,lid,.002);finish=F.skin;}
    // Brows: thin dark relief over the ridge.
    const brow=ellipsoid(ax,y,z,.044,1.708,.124,.025,.0055,.011);
    if(brow<d+.002){d=Math.min(d,brow);finish=F.brow;}
    // Hair: a close crop with volume on top swept to one side, hairline over the temples.
    const crown=ellipsoid(x,y,z,0,1.712,-.01,.118,.128,.132);
    const top=ellipsoid(x,y,z,-.01,1.785,.02,.092,.05,.106);
    const hairline=Math.max(1.698+Math.max(z,0)*.42-Math.max(-z-.03,0)*1.1-(ax>.095&&z>-.03&&z<.035?.035:0),1.6);
    const cut=hairline-y;
    let hair=smax(smin(crown,top,.03),cut,.008);
    const strand=Math.sin((x*.35+z*.94)*420+noise3(x*60,y*60,z*60)*1.4);hair-=.0011*strand;
    if(detail)hair-=.0002*Math.sin((x*.35+z*.94)*1350+noise3(x*140,y*140,z*140)*2.2);
    if(hair<d+.0005){d=smin(d,hair,.004);finish=strand>.82&&y>1.74?F.hairLight:F.hair;}
    // Earpiece (right side) with a small signal light.
    const ear=roundCone(x,y,z,V(.124,1.668,-.004),V(.141,1.668,.0),.019,.016);
    if(ear<d){d=smin(d,ear,.003);finish=x>.138?F.plate:F.sole;}
    const light=sphere(x,y,z,.14,1.672,.012,.0045);
    if(light<d){d=light;finish=F.signal;}
    // Neck into the collar.
    const neck=roundCone(x,y,z,neckLow,neckHigh,.06,.051);
    if(neck<d){finish=F.skin;}
    d=smin(d,neck,.02);
    return {d,finish};
  }

  // ---------- torso ----------
  const trapIn=V(.04,1.47,-.02),trapOut=V(.2,1.405,-.01),collarIn=V(.03,1.43,.03),collarOut=V(.21,1.4,.0);
  const vestFront:readonly (readonly [number,number])[]=[[-.155,1.06],[.155,1.06],[.16,1.3],[.12,1.38],[-.12,1.38],[-.16,1.3]];
  const vestBack:readonly (readonly [number,number])[]=[[-.165,1.04],[.165,1.04],[.17,1.36],[.13,1.43],[-.13,1.43],[-.17,1.36]];
  /** Fine relief of the jacket, carrier and belt (texture bake only). */
  function torsoDetail(x:number,y:number,z:number,ax:number,front:number,back:number,finish:number){
    let d=0;
    if(finish===F.jacket||finish===F.shoulder||finish===F.trousers)d+=cloth(x,y,z);
    // Yoke seam, placket edges, side seams.
    if(ax>.07)d+=seam(y-(1.39-(ax-.1)*.18),x);
    if(z>0&&y>.99&&y<1.46)d+=seam(ax-.009,y);
    if(ax>.12&&y<1.4)d+=seam(z+.012,y);
    // Carrier rims stitched all round; webbing rows stitched along their edges; four corner rivets.
    if(z>.02&&front<0){d+=seam(front+.0075,x+y);
      if(front<-.02&&y>1.09&&y<1.25){const r=((y-1.09)%.04+.04)%.04;d+=seam(r-.0005,x)*.6+seam(r-.0115,x)*.6;}
      for(const [cx,cy] of [[.12,1.09],[.12,1.33]])d+=stud(Math.hypot(ax-cx,y-cy),.0045);}
    if(z<-.02&&back<0)d+=seam(back+.0075,x+y);
    // Belt: stitched edges and holes past the buckle.
    if(y>.94&&y<.985){d+=seam(y-.9455,x)*.7+seam(y-.9795,x)*.7;
      if(ax>.04&&ax<.1&&z>.04&&((ax%.016)<.004)&&Math.abs(y-.9625)<.003)d+=.0012;}
    return d;
  }
  /** Woven cloth: soft wrinkles a few centimetres across and a finer crease grain. */
  function cloth(x:number,y:number,z:number){
    return .0009*noise3(x*42,y*42,z*42)+.00022*noise3(x*130+7,y*130,z*130);
  }
  function torso(x:number,y:number,z:number){
    const ax=Math.abs(x);
    let d=ellipsoid(x,y,z,0,.905,-.006,.168,.11,.112);
    d=smin(d,ellipsoid(ax,y,z,.074,.845,-.04,.084,.094,.068),.04);
    d=smin(d,ellipsoid(x,y,z,0,1.06,.004,.158,.15,.104),.06);
    d=smin(d,ellipsoid(x,y,z,0,1.27,-.004,.176,.198,.112),.06);
    d=smin(d,ellipsoid(ax,y,z,.084,1.33,.052,.094,.074,.064),.04);
    d=smin(d,ellipsoid(ax,y,z,.118,1.22,-.034,.09,.17,.08),.05);
    d=smin(d,roundCone(ax,y,z,trapIn,trapOut,.05,.044),.04);
    d=smin(d,roundCone(ax,y,z,collarIn,collarOut,.032,.042),.03);
    // Fabric drape: faint horizontal folds at the waist and under the arms.
    d+=.0014*Math.sin(y*150+noise3(x*30,y*12,z*30)*3)*smoothstep(1.12,1.0,y)*smoothstep(.96,1.0,y);
    let finish=F.jacket;
    // Shoulder yoke, a contrasting panel over the shoulders, with a stitched seam.
    if(y>1.39-(ax-.1)*.18&&ax>.07)finish=F.shoulder;
    // Front placket: a slim recessed line down the middle.
    if(ax<.006&&z>0&&y>.99&&y<1.46){d+=.0025;finish=F.lining;}
    // Plate carrier: front and back panels raised on the jacket, with webbing rows and a bevelled rim.
    const front=polygon2(x,y,vestFront),back=polygon2(x,y,vestBack);
    if(z>.02&&front<.006){
      const t=smoothstep(.006,-.004,front);d-=.017*t;
      finish=front>-.012?F.bevel:F.plate;
      if(front<-.02&&y>1.09&&y<1.25&&((y-1.09)%.04)<.012){d-=.003;finish=F.bevel;}
      if(front<-.02&&y>1.28&&y<1.33&&ax<.07){d-=.003;finish=F.piping;}
    }else if(z<-.02&&back<.006){
      const t=smoothstep(.006,-.004,back);d-=.009*t;finish=back>-.012?F.bevel:F.plate;
      if(back<-.025&&y>1.12&&y<1.3&&((y-1.12)%.045)<.013){d-=.0025;finish=F.bevel;}
    }
    // Carrier shoulder straps over the yoke.
    const strap=Math.abs(ax-.115-(1.43-y)*.05);
    if(y>1.37&&strap<.028){d-=.008*smoothstep(.028,.02,strap);finish=strap>.021?F.bevel:F.plate;}
    // Side cummerbund between the panels.
    if(ax>.13&&y>1.06&&y<1.15&&Math.abs(z)<.09){d-=.006;finish=F.plate;}
    // Belt with a steel buckle and two pouches.
    if(y>.94&&y<.985){d-=.007*smoothstep(.94,.946,y)*smoothstep(.985,.979,y);finish=F.leather;
      if(ax<.032&&z>.05){d-=.004;finish=F.steel;}}
    const pouch=roundBox(ax,y,z,.13,.935,-.075,.036,.036,.024,.008);
    if(pouch<d){d=smin(d,pouch,.006);finish=pouch>-.003&&y>.965?F.bevel:F.leather;}
    // Trousers below the belt.
    if(y<=.94&&finish===F.jacket)finish=F.trousers;
    // Collar: a stand-up ring around the neck with a lining edge.
    const collar=torusY(x,y,z,0,1.48,-.006,.07,.02,1,1.06);
    if(collar<d){d=smin(d,collar,.012);finish=y>1.492?F.lining:F.jacket;}
    if(detail)d+=torsoDetail(x,y,z,ax,front,back,finish);
    return {d,finish};
  }

  // ---------- arms ----------
  const local=[0,0,0];
  function toForearm(l:Limb,x:number,y:number,z:number){
    // Inverse of a rotation by `bend` about X: forearm frame (origin at the elbow pivot, -Y down the bone).
    const px=x-l.origin[0],py=y-l.origin[1],pz=z-l.origin[2];
    local[0]=px;local[1]=l.cos*py+l.sin*pz;local[2]=-l.sin*py+l.cos*pz;
  }
  function armSurface(i:number,x:number,y:number,z:number){
    const a=arm[i],l=limbs[i],s=a.s,sx=x*s;
    let d=ellipsoid(sx,y,z,.262,1.34,0,.062,.064,.072);
    d=smin(d,roundCone(x,y,z,a.top,a.elbow,.058,.046),.03);
    // Deltoid: a cap over the shoulder that tapers into the outside of the upper arm.
    d=smin(d,ellipsoid(sx,y,z,.288,1.29,.002,.06,.098,.07),.035);
    d=smin(d,ellipsoid(sx,y,z,.29,1.17,.024,.048,.1,.045),.03);
    d=smin(d,ellipsoid(sx,y,z,.29,1.19,-.028,.05,.12,.045),.03);
    let finish=y>1.39-(sx-.2)*.1?F.shoulder:F.jacket;
    // Elbow folds.
    d+=.0016*Math.sin((y-1.0)*170)*smoothstep(1.08,1.02,y)*smoothstep(.96,1.0,y)*(z>0?1:.3);
    // Arm band: woven signal band on the left sleeve, a piped tab on the right.
    if(s<0&&y>1.165&&y<1.215){d-=.004;finish=F.signal;}
    if(s>0&&y>1.15&&y<1.2&&z>-.01&&sx>.3){d-=.003;finish=F.piping;}
    toForearm(l,x,y,z);
    const lx=local[0]*s+.34,ly=local[1],lz=local[2],cx=.34-.051;
    // Forearm (sleeve) to the cuff.
    let f=roundCone(lx,ly,lz,V(cx,-.005,0),V(cx,-.15,.004),.05,.039);
    f=smin(f,ellipsoid(lx,ly,lz,cx+.006,-.045,.012,.047,.06,.044),.025);
    let ff=F.jacket;
    f+=.0012*Math.sin(ly*190)*smoothstep(-.02,-.06,ly)*smoothstep(-.14,-.1,ly);
    // Glove: cuff, palm, curled fingers with knuckle guard, thumb.
    const cuff=torusY(lx,ly,lz,cx,-.148,.004,.036,.011);
    let g=roundBox(lx,ly,lz,cx-.002,-.188,.006,.025,.04,.038,.019);
    // Four fingers curled round the grip, two segments each, the middle two a little longer.
    let fingers=Infinity;
    for(let k=0;k<4;k++){
      const fx=cx-.004+(k-1.5)*.0122,reach=k===1||k===2?1:.92;
      const knuckle=V(fx,-.197,.045),middle=V(fx,-.197-.026*reach,.057),tip=V(fx,-.197-.04*reach,.035);
      const finger=smin(roundCone(lx,ly,lz,knuckle,middle,.0088,.0082),roundCone(lx,ly,lz,middle,tip,.0082,.0072),.004);
      fingers=fingers===Infinity?finger:smin(fingers,finger,.004);
    }
    g=smin(g,fingers,.009);
    g=smin(g,roundCone(lx,ly,lz,V(cx-.024,-.16,.028),V(cx-.02,-.196,.05),.013,.011),.008);
    g=smin(g,cuff,.01);
    let gf=F.leather;
    if(lz>.048&&ly>-.215&&ly<-.18)gf=F.plate;
    if(ly>-.16&&cuff<.002)gf=F.sole;
    if(g<f){ff=gf;}
    f=smin(f,g,.008);
    if(f<d)finish=ff;
    d=smin(d,f,.035);
    if(detail){
      if(finish===F.jacket||finish===F.shoulder)d+=cloth(x,y,z);
      // Leather grain and knuckle stitching on the glove.
      if(finish===F.leather)d+=.00018*noise3(x*520,y*520,z*520)+seam(ly+.183,lx);
    }
    return {d,finish};
  }

  // ---------- legs ----------
  function legSurface(i:number,x:number,y:number,z:number){
    const g=leg[i],s=g.s,sx=x*s;
    let d=roundCone(x,y,z,g.hip,g.knee,.096,.06);
    d=smin(d,ellipsoid(sx,y,z,.152,.63,.0,.05,.13,.06),.04);
    d=smin(d,ellipsoid(sx,y,z,.112,.6,.034,.064,.14,.05),.04);
    d=smin(d,ellipsoid(sx,y,z,.07,.68,0,.045,.1,.06),.04);
    d=smin(d,ellipsoid(sx,y,z,.112,.62,-.04,.064,.14,.05),.04);
    d=smin(d,ellipsoid(sx,y,z,.112,.448,.044,.04,.046,.026),.03);
    d=smin(d,roundCone(x,y,z,g.shinTop,g.ankle,.058,.043),.04);
    d=smin(d,ellipsoid(sx,y,z,.104,.335,-.026,.046,.085,.045),.03);
    d=smin(d,ellipsoid(sx,y,z,.124,.345,-.022,.042,.075,.042),.03);
    // Cargo trousers: soft folds above the knee and at the boot.
    d+=.0018*Math.sin(y*120+noise3(x*25,y*8,z*25)*2.5)*(smoothstep(.56,.5,y)*smoothstep(.36,.42,y)+smoothstep(.27,.22,y)*smoothstep(.15,.19,y));
    let finish=F.trousers;
    // Bloused cuff over the boot.
    const blouse=torusY(x,y,z,g.s*.112,.19,.0,.045,.016);
    if(blouse<d){d=smin(d,blouse,.012);}
    // Cargo pocket on the outer thigh with a flap line.
    if(sx>.14&&y>.53&&y<.68&&Math.abs(z)<.055){d-=.006*smoothstep(.14,.155,sx);finish=y>.655?F.fold:F.fold;
      if(Math.abs(y-.655)<.003)d+=.002;}
    // Knee pad and shin guard (plate) on the front.
    const kneePad=ellipsoid(sx,y,z,.112,.45,.06,.055,.058,.02);
    if(kneePad<d+.001){d=smin(d,kneePad,.006);finish=kneePad>-.004?F.bevel:F.plate;}
    if(z>.02&&y>.24&&y<.39&&Math.abs(sx-.112)<.04){d-=.005;finish=Math.abs(sx-.112)>.033||y<.248||y>.383?F.bevel:F.plate;}
    // Boot: shaft, heel, forefoot and toe cap on a flat sole.
    let boot=roundCone(x,y,z,g.bootTop,g.bootLow,.05,.053);
    boot=smin(boot,ellipsoid(sx,y,z,.112,.045,-.036,.045,.048,.052),.02);
    boot=smin(boot,ellipsoid(sx,y,z,.112,.042,.08,.05,.042,.076),.03);
    boot=smin(boot,ellipsoid(sx,y,z,.112,.036,.128,.045,.034,.036),.02);
    boot=smax(boot,-y,.004);
    let bf=y<.022?F.sole:F.leather;
    // Laces over the instep.
    if(z>.04&&z<.11&&y>.06&&Math.abs(sx-.112)<.016&&((z*100)%1.6)<.6)bf=F.steel;
    if(boot<d){finish=bf;}
    d=smin(d,boot,.02);
    if(y<.022)d-=.0025*smoothstep(.022,.016,y)*smoothstep(-.001,.004,y);
    if(detail){
      if(finish===F.trousers||finish===F.fold)d+=cloth(x,y,z);
      // Outer and inner leg seams, pocket border, toe-cap seam and sole tread.
      if(y>.2&&y<.86){d+=seam(z+.004,y)*smoothstep(.1,.13,sx);d+=seam(z-.004,y)*smoothstep(.09,.06,sx);}
      if(sx>.14&&y>.53&&y<.68&&Math.abs(z)<.055)d+=seam(Math.max(Math.abs(z)-.05,Math.abs(y-.605)-.072),y+z);
      if(y<.09&&z>.06)d+=seam(z-.075-(y-.04)*.4,sx);
      if(y<.022&&y>.002&&Math.sin((z+sx*.4)*780)>.35)d+=.0009;
      if(finish===F.plate||finish===F.bevel)d+=.00012*noise3(x*300,y*300,z*300);
    }
    return {d,finish};
  }

  // Coarse bounds per region (lower bounds of the distance), so far samples skip the detail.
  const boxes=[
    {min:V(-.16,1.43,-.16),max:V(.16,1.86,.18)},
    {min:V(-.25,.76,-.16),max:V(.25,1.56,.17)},
    {min:V(-.4,.68,-.12),max:V(-.16,1.48,.24)},
    {min:V(.16,.68,-.12),max:V(.4,1.48,.24)},
    {min:V(-.24,-.01,-.13),max:V(.01,.86,.23)},
    {min:V(-.01,-.01,-.13),max:V(.24,.86,.23)},
  ];
  const boxDistance=(b:{min:Vec3;max:Vec3},x:number,y:number,z:number)=>
    Math.hypot(Math.max(b.min[0]-x,0,x-b.max[0]),Math.max(b.min[1]-y,0,y-b.max[1]),Math.max(b.min[2]-z,0,z-b.max[2]));
  const parts:((x:number,y:number,z:number)=>{d:number;finish:number})[]=[
    head,torso,(x,y,z)=>armSurface(0,x,y,z),(x,y,z)=>armSurface(1,x,y,z),(x,y,z)=>legSurface(0,x,y,z),(x,y,z)=>legSurface(1,x,y,z),
  ];
  /** Joins between regions: head and torso meet at the collar, arms at the shoulders, legs at the hips. */
  const JOIN=[0,.02,.028,.028,.035,.035];

  /** Signed distance at (x, y, z); sets `sample.finish` and `sample.region`. */
  function evaluate(x:number,y:number,z:number,band=Infinity){
    let d=Infinity,best=Infinity,finish=0,region=0;
    for(let r=0;r<parts.length;r++){
      const bound=boxDistance(boxes[r],x,y,z);
      if(bound>band&&bound>best+.04){sample.regions[r]=Infinity;continue;}
      const p=parts[r](x,y,z);sample.regions[r]=p.d;
      if(p.d<best){best=p.d;finish=p.finish;region=r;}
      d=d===Infinity?p.d:smin(d,p.d,JOIN[r]);
    }
    if(!Number.isFinite(d))d=band+1;
    sample.distance=d;sample.finish=finish;sample.region=region;
    return d;
  }
  return {evaluate,bounds:{min:V(-.42,-.012,-.17),max:V(.42,1.87,.26)}};
}

