import {clamp,ellipsoid,noise3,polygon2,roundBox,roundCone,smax,smin,smoothstep,sphere,torusY,type Vec3} from './sdf';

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

/**
 * Surface finishes. `color` is the field agent's palette (AgentSilhouette.ts); 13.57: `bot` is the training
 * bot's own colour for the same finish (its asset is baked with these, no recolouring). The bot reads by value,
 * as in BotAppearance.ts: a charcoal suit, a dark helmet with a lit visor band, high-visibility orange shoulders,
 * knee pads and crest, and a yellow carrier rim.
 */
const SUIT=0x22262c,SUIT_DARK=0x15181c,SUIT_MID=0x313740,FACE=0x9aa1a8,HELMET=0x14171c,HELMET_EDGE=0x2a2f37,GLOW=0xfff3c4,ORANGE=0xff7a18,YELLOW=0xffc531,METAL=0xa8afb6;
export const BODY_FINISHES=[
  {name:'skin',color:0xb87c60,bot:SUIT_DARK,roughness:.79,metalness:0},
  {name:'skinLight',color:0xce9473,bot:SUIT_DARK,roughness:.72,metalness:0},
  {name:'lip',color:0x885446,bot:SUIT_DARK,roughness:.77,metalness:0},
  {name:'hair',color:0x2b2832,bot:HELMET,roughness:.77,metalness:0},
  {name:'hairLight',color:0x4e4146,bot:HELMET_EDGE,roughness:.72,metalness:0},
  {name:'brow',color:0x302d37,bot:HELMET,roughness:.77,metalness:0},
  {name:'eye',color:0xe0ceae,bot:HELMET,roughness:.29,metalness:0},
  {name:'iris',color:0x323438,bot:GLOW,roughness:.22,metalness:0},
  {name:'jacket',color:0x3f696d,bot:SUIT,roughness:.84,metalness:0},
  {name:'shoulder',color:0x699799,bot:ORANGE,roughness:.77,metalness:0},
  {name:'lining',color:0x163741,bot:SUIT_DARK,roughness:.91,metalness:0},
  {name:'undershirt',color:0x293442,bot:SUIT_DARK,roughness:.94,metalness:0},
  {name:'trousers',color:0x3c4658,bot:SUIT_MID,roughness:.91,metalness:0},
  {name:'fold',color:0x505d6d,bot:SUIT_MID,roughness:.86,metalness:0},
  {name:'piping',color:0xd8cab3,bot:YELLOW,roughness:.7,metalness:0},
  {name:'signal',color:0xd16c4e,bot:ORANGE,roughness:.75,metalness:0},
  {name:'leather',color:0x514749,bot:SUIT_DARK,roughness:.67,metalness:0},
  {name:'sole',color:0x292d39,bot:SUIT_DARK,roughness:.94,metalness:0},
  {name:'steel',color:0x8d9895,bot:METAL,roughness:.41,metalness:.34},
  {name:'plate',color:0x293c46,bot:SUIT_MID,roughness:.56,metalness:.12},
  {name:'bevel',color:0x52646a,bot:YELLOW,roughness:.48,metalness:.16},
  // 13.57: webbing rows and pads no longer share the rim's finish (the bot's rows were all yellow).
  {name:'webbing',color:0x3b4e57,bot:SUIT_DARK,roughness:.62,metalness:.06},
  {name:'pad',color:0x30434c,bot:ORANGE,roughness:.6,metalness:.08},
  // Training bot head: helmet shell, face mask, visor glass with its lit band.
  {name:'helmet',color:0x2b3036,bot:HELMET,roughness:.42,metalness:.18},
  {name:'mask',color:0x9aa1a8,bot:FACE,roughness:.55,metalness:.05},
  {name:'visor',color:0x181b20,bot:0x0d0f12,roughness:.18,metalness:.3},
  {name:'glow',color:0xfff3c4,bot:GLOW,roughness:.3,metalness:0},
] as const;
/** Which body is baked: the field agent (`agent` look) or the training bot (default look). */
export type BodyVariant='agent'|'trainingBot';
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

export function createBodySculpt(rig:BodyRestRig=FIELD_REST_RIG,options:{detail?:boolean;variant?:BodyVariant}={}){
  const detail=!!options.detail,bot=options.variant==='trainingBot';
  const limbs:Limb[]=[0,1].map(i=>({side:i?1:-1,bend:rig.forearmBend[i],cos:Math.cos(rig.forearmBend[i]),sin:Math.sin(rig.forearmBend[i]),origin:rig.elbow[i]}));
  // Pre-built segment ends (Vec3 tuples are read, never written).
  const leg=[-1,1].map(s=>({
    s,hip:V(s*.110,.80,-.008),knee:V(s*.112,.445,.008),shinTop:V(s*.112,.43,.012),ankle:V(s*.112,.135,.0),
    bootTop:V(s*.112,.2,-.004),bootLow:V(s*.112,.07,.0),
  }));
  const arm=[-1,1].map(s=>({s,top:V(s*.284,1.36,0),elbow:V(s*.29,.995,.018)}));
  const neckLow=V(0,1.445,-.012),neckHigh=V(0,1.61,-.022);
  // Face landmarks (13.57): eye line 1.689, brow 1.712, nose base 1.636, mouth 1.611, chin 1.58.
  const jawAngle=V(.066,1.622,-.018),jawFront=V(.024,1.585,.084),cheekIn=V(.044,1.671,.097),cheekOut=V(.072,1.667,.036);
  const browIn=V(.012,1.709,.111),browOut=V(.058,1.713,.09),noseTop=V(0,1.701,.112),noseTip=V(0,1.645,.13);
  const neckMuscleTop=V(.058,1.648,-.024),neckMuscleLow=V(.014,1.474,.034);
  const EYE_X=.032,EYE_Y=1.689,EYE_Z=.095,EYE_R=.0125;
  const botJaw=V(.06,1.63,-.02),botChin=V(.026,1.588,.078),botPodIn=V(.084,1.676,-.01),botPodOut=V(.1,1.676,-.01);

  // ---------- head ----------
  function head(x:number,y:number,z:number){
    if(bot)return botHead(x,y,z);
    const ax=Math.abs(x);
    // Cranium, forehead, the face below the eyes, jaw line and chin.
    let d=ellipsoid(x,y,z,0,1.716,-.016,.084,.11,.103);
    d=smin(d,ellipsoid(x,y,z,0,1.736,.034,.07,.066,.077),.03);
    d=smin(d,ellipsoid(x,y,z,0,1.648,.036,.062,.074,.078),.03);
    d=smin(d,ellipsoid(x,y,z,0,1.618,.074,.034,.028,.036),.02);
    d=smin(d,roundCone(ax,y,z,jawAngle,jawFront,.017,.014),.022);
    d=smin(d,ellipsoid(x,y,z,0,1.587,.095,.023,.019,.016),.014);
    // Cheeks, cheekbones and the brow ridge.
    d=smin(d,ellipsoid(ax,y,z,.046,1.657,.066,.023,.02,.025),.018);
    d=smin(d,roundCone(ax,y,z,cheekIn,cheekOut,.0105,.009),.016);
    d=smin(d,roundCone(ax,y,z,browIn,browOut,.0088,.0068),.012);
    // Temples a little hollow; eye sockets carved under the brow.
    d=smax(d,-ellipsoid(ax,y,z,.079,1.708,.05,.012,.022,.02),.012);
    d=smax(d,-ellipsoid(ax,y,z,EYE_X,EYE_Y+.001,.108,.018,.0105,.014),.007);
    // Nose: bridge, tip, wings and nostrils.
    d=smin(d,roundCone(x,y,z,noseTop,noseTip,.0072,.009),.01);
    d=smin(d,sphere(x,y,z,0,1.639,.128,.0098),.008);
    d=smin(d,ellipsoid(ax,y,z,.0132,1.6355,.114,.0082,.0068,.0088),.006);
    d=smax(d,-ellipsoid(ax,y,z,.0072,1.6312,.122,.0032,.002,.0045),.0015);
    // Lips with a philtrum above and a fold below; a thin mouth line.
    const lips=smin(ellipsoid(x,y,z,0,1.6165,.1155,.0205,.0045,.0068),ellipsoid(x,y,z,0,1.6062,.113,.0178,.0054,.007),.003);
    d=smin(d,lips,.006);
    d=smax(d,-ellipsoid(x,y,z,0,1.6262,.1235,.0032,.0066,.0035),.002);
    d=smax(d,-ellipsoid(x,y,z,0,1.6112,.123,.0215,.001,.007),.0018);
    d=smax(d,-ellipsoid(x,y,z,0,1.5975,.1125,.015,.0024,.006),.004);
    // Ears: a shell with a rolled rim and a hollow bowl, and the lobe.
    let ear=ellipsoid(ax,y,z,.0835,1.675,-.008,.0085,.0305,.019);
    ear=smin(ear,ellipsoid(ax,y,z,.0828,1.646,-.003,.0062,.0095,.0075),.004);
    ear=smax(ear,-ellipsoid(ax,y,z,.0905,1.67,-.004,.0058,.021,.012),.0022);
    d=smin(d,ear,.005);
    let finish=F.skin;
    if(lips<.0012&&z>.106)finish=F.lip;
    // Eyeballs: sclera with a dark iris looking forward.
    const eye=sphere(ax,y,z,EYE_X,EYE_Y,EYE_Z,EYE_R);
    if(eye<d){d=eye;finish=z-EYE_Z>.0098&&Math.hypot(ax-EYE_X+.0008,y-EYE_Y)<.0063?F.iris:F.eye;}
    // Lids: a thin shell over the eye, open in an almond shape; a crease above the upper lid.
    const ex=ax-EYE_X,upper=1.6934-ex*ex*40,lower=1.6848+ex*ex*28;
    const lid=smax(sphere(ax,y,z,EYE_X,EYE_Y,EYE_Z,EYE_R+.0016),Math.min(upper-y,y-lower),.0012);
    if(lid<d+.002){d=smin(d,lid,.003);if(lid<eye-.0003)finish=F.skin;}
    d=smax(d,-ellipsoid(ax,y,z,EYE_X+.001,1.7002,.1115,.0145,.0009,.006),.0012);
    // Brows: tapered arches over the ridge.
    const browT=clamp((ax-.011)/.05,0,1),browY=1.7125+.0042*Math.sin(browT*2.6),browH=.0052-.003*browT;
    if(browT>0&&browT<1&&Math.abs(y-browY)<browH&&z>.075&&d<.0015){
      const stroke=Math.sin((ax*.95-(y-browY)*1.6)*2400+noise3(ax*400,y*400,1)*2);
      if(stroke>-.55+Math.abs(y-browY)/browH){d-=.0003;finish=F.brow;}}
    // Hair: a tight fade on the sides and back, length on top swept to the right, shaped hairline.
    const sides=ellipsoid(x,y,z,0,1.716,-.016,.0885,.1145,.1075);
    const top=ellipsoid(x,y,z,.006,1.785,.002,.084,.052,.106);
    const hairline=Math.max(1.756-smoothstep(.02,.055,ax)*.012-smoothstep(.0,-.09,z)*.12,1.63)
      -(ax>.072&&z>-.035&&z<.028?.068:0)+(ax>.072&&z>.028?.05:0);
    let hair=smax(smin(sides,top,.024),hairline-y,.005);
    hair=smax(hair,-ear+.002,.003);
    const sweep=(x*.42+z*.9)*560+noise3(x*70,y*70,z*70)*1.6,strand=Math.sin(sweep);
    if(y>1.76)hair-=.0003*strand*smoothstep(1.76,1.79,y);
    if(detail)hair-=(y>1.76?.00018*Math.sin(sweep*3.1+noise3(x*180,y*180,z*180)*2.4):0)+.00008*noise3(x*700,y*700,z*700);
    if(hair<d+.0004){d=smin(d,hair,.003);finish=y>1.763+.005*noise3(x*90,z*90,3)||top<.004?F.hair:F.hairLight;}
    // Earpiece in the right ear with a small signal light.
    const piece=roundCone(x,y,z,V(.087,1.67,-.004),V(.096,1.671,-.003),.0068,.0076);
    if(piece<d){d=smin(d,piece,.002);finish=x>.094?F.plate:F.sole;}
    const light=sphere(x,y,z,.1015,1.6725,.0,.0022);
    if(light<d){d=light;finish=F.signal;}
    // Neck with the side muscles and the throat, into the collar.
    let neck=roundCone(x,y,z,neckLow,neckHigh,.056,.046);
    neck=smin(neck,roundCone(ax,y,z,neckMuscleTop,neckMuscleLow,.012,.0095),.014);
    neck=smin(neck,ellipsoid(x,y,z,0,1.548,.038,.0085,.012,.008),.008);
    if(neck<d){finish=F.skin;}
    d=smin(d,neck,.018);
    if(detail&&(finish===F.skin||finish===F.lip))d+=.00005*noise3(x*1100,y*1100,z*1100)+.0001*noise3(x*260,y*260,z*260);
    return {d,finish};
  }


  /**
   * 13.57 training-bot head (original design): a rounded helmet shell with a low crest, a smooth face mask
   * under it, one recessed visor band across the eye line with a lit strip, and a sensor pod in place of
   * each ear. No human features: the old bot was the agent's face painted grey.
   */
  function botHead(x:number,y:number,z:number){
    const ax=Math.abs(x);
    // Mask: forehead to chin in one smooth shell, flattened at the front.
    let mask=ellipsoid(x,y,z,0,1.668,.03,.071,.098,.094);
    mask=smin(mask,ellipsoid(x,y,z,0,1.612,.062,.05,.05,.062),.03);
    mask=smin(mask,roundCone(ax,y,z,botJaw,botChin,.02,.016),.02);
    mask=smax(mask,z-.128-.02*smoothstep(1.62,1.58,y),.02);
    // Its top stays under the helmet, which meets the visor band.
    mask=smax(mask,y-1.703,.004);
    // Helmet: a shell over the cranium, open over the face below the brow line.
    const shell=ellipsoid(x,y,z,0,1.722,-.014,.094,.12,.112);let helmet=shell;
    const brim=1.709-smoothstep(.035,.08,ax)*.03;
    helmet=smax(helmet,-Math.max(y-brim,-z-.005,ax-.08),.006);
    let d=smin(mask,helmet,.005),finish=helmet<mask?F.helmet:F.mask;
    // Crest: a low orange ridge from the brow over the crown.
    // It follows the shell (9 mm proud, 14 mm wide), so it never sinks between control points.
    const crest=smax(smax(Math.abs(x)-.007,shell-.009,.003),Math.max(z-.072,-.1-z),.004);
    if(crest<d+.002){d=smin(d,crest,.003);if(crest<shell-.002&&y>1.75)finish=F.signal;}
    // Visor band: recessed across the front at the eye line; its glass is lit along the middle.
    const band=Math.abs(y-1.692),front=smoothstep(-.01,.035,z)*smoothstep(.094,.068,ax);
    if(band<.02&&front>0){d+=.006*smoothstep(.02,.015,band)*front;
      if(front>.4)finish=band<.0145?(band<.0032&&ax<.066?F.glow:F.visor):F.helmet;}
    // Sensor pods where the ears were, each with an orange ring.
    const pod=roundCone(ax,y,z,botPodIn,botPodOut,.021,.019);
    if(pod<d+.002){d=smin(d,pod,.004);finish=ax>.098&&Math.hypot(y-1.676,z+.01)<.009?F.signal:F.helmet;}
    // Neck: a ribbed collar into the suit.
    let neck=roundCone(x,y,z,neckLow,neckHigh,.054,.046);
    neck+=.0012*Math.sin(y*260)*smoothstep(1.47,1.5,y)*smoothstep(1.6,1.56,y);
    if(neck<d)finish=F.skin;
    d=smin(d,neck,.016);
    if(detail&&(finish===F.helmet||finish===F.mask))d+=.00006*noise3(x*900,y*900,z*900);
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
    // Magazine pouch flaps and the radio pouch lid, stitched.
    if(Math.abs(x)<.09&&y>1.08&&y<1.235&&z>.1)d+=seam(y-1.188,x)*.8+seam(Math.abs(x-Math.round(x/.058)*.058)-.019,y)*.6;
    if(x<-.03&&x>-.11&&y>1.2&&y<1.34&&z<-.12)d+=seam(y-1.308,x)*.8;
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
      if(front<-.02&&y>1.09&&y<1.25&&((y-1.09)%.04)<.012){d-=.003;finish=F.webbing;}
      if(front<-.02&&y>1.28&&y<1.33&&ax<.07){d-=.003;finish=F.piping;}
    }else if(z<-.02&&back<.006){
      const t=smoothstep(.006,-.004,back);d-=.009*t;finish=back>-.012?F.bevel:F.plate;
      if(back<-.025&&y>1.12&&y<1.3&&((y-1.12)%.045)<.013){d-=.0025;finish=F.webbing;}
    }
    // Carrier shoulder straps over the yoke.
    const strap=Math.abs(ax-.115-(1.43-y)*.05);
    if(y>1.37&&strap<.028){d-=.008*smoothstep(.028,.02,strap);finish=strap>.021?F.bevel:F.plate;}
    // 13.57: three magazine pouches on the front panel (flaps, orange pull tabs) and a radio pouch on the back.
    const mx=Math.abs(x-Math.round(x/.058)*.058);
    if(Math.abs(x)<.09&&y>1.08&&y<1.235&&z>.05){
      const mag=roundBox(mx,y,z,0,1.155,.105,.0245,.06,.026,.007);
      if(mag<d+.001){d=smin(d,mag,.004);finish=y>1.19?F.bevel:F.plate;
        const tab=roundBox(mx,y,z,0,1.214,.131,.006,.012,.003,.002);if(tab<d){d=tab;finish=F.signal;}}
    }
    if(x<-.02&&x>-.13&&y>1.18&&y<1.36&&z<-.05){
      const radio=roundBox(x,y,z,-.072,1.27,-.121,.032,.058,.013,.007);
      if(radio<d+.001){d=smin(d,radio,.004);finish=y>1.31?F.bevel:F.plate;}
      const knob=roundCone(x,y,z,V(-.09,1.32,-.128),V(-.09,1.345,-.13),.006,.005);
      if(knob<d){d=smin(d,knob,.002);finish=F.sole;}
    }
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
    // Glove (13.57): gauntlet with a wrist strap, shaped palm and back, three-segment fingers with a
    // knuckle guard, and a jointed thumb. Fingers stay separate (small blends) so they read at close range.
    const gauntlet=roundCone(lx,ly,lz,V(cx,-.138,.004),V(cx-.001,-.168,.01),.0345,.029);
    const strap=torusY(lx,ly,lz,cx,-.153,.006,.031,.0055,1,1.12);
    let g=roundBox(lx,ly,lz,cx-.001,-.184,.014,.0235,.031,.0165,.011);
    g=smin(g,ellipsoid(lx,ly,lz,cx,-.182,.027,.022,.028,.0095),.008);
    g=smin(g,gauntlet,.012);
    let fingers=Infinity,knuckle=Infinity;
    for(let k=0;k<4;k++){
      const fx=cx-.0025+(k-1.5)*.0118,L=[.9,1,.97,.8][k],r=k===3?.92:1;
      const mcp=V(fx,-.211,.03),pip=V(fx,-.211-.022*L,.039),dip=V(fx,-.211-.037*L,.033),tip=V(fx,-.211-.046*L,.022);
      let finger=smin(roundCone(lx,ly,lz,mcp,pip,.0082*r,.0076*r),roundCone(lx,ly,lz,pip,dip,.0076*r,.007*r),.0022);
      finger=smin(finger,roundCone(lx,ly,lz,dip,tip,.007*r,.0062*r),.002);
      fingers=fingers===Infinity?finger:smin(fingers,finger,.0028);
      knuckle=Math.min(knuckle,ellipsoid(lx,ly,lz,fx,-.212-.01*L,.042,.0058,.0085,.0042));
    }
    g=smin(g,fingers,.007);
    const thumb=smin(smin(roundCone(lx,ly,lz,V(cx-.02,-.165,.012),V(cx-.03,-.19,.03),.0108,.0086),
      roundCone(lx,ly,lz,V(cx-.03,-.19,.03),V(cx-.028,-.207,.043),.0084,.0076),.002),
      roundCone(lx,ly,lz,V(cx-.028,-.207,.043),V(cx-.022,-.218,.05),.0076,.0066),.002);
    g=smin(g,thumb,.006);
    const guard=roundBox(lx,ly,lz,cx-.0025,-.2105,.041,.0255,.0062,.004,.003);
    g=smin(g,Math.min(guard,knuckle),.0015);
    g=smin(g,strap,.003);
    let gf=F.leather;
    if(guard<.0006||knuckle<.0006)gf=F.plate;
    if(strap<.0008)gf=F.sole;
    if(strap<.0008&&lz>.03&&Math.abs(lx-cx)<.011)gf=F.bevel;
    if(g<f){ff=gf;}
    f=smin(f,g,.008);
    if(f<d)finish=ff;
    d=smin(d,f,.035);
    if(detail){
      if(finish===F.jacket||finish===F.shoulder)d+=cloth(x,y,z);
      // Leather grain and knuckle stitching on the glove.
      if(finish===F.leather)d+=.0001*noise3(x*820,y*820,z*820)+seam(ly+.183,lx);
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
    if(s<0&&sx>.14&&y>.53&&y<.68&&Math.abs(z)<.055){d-=.006*smoothstep(.14,.155,sx);finish=F.fold;
      if(Math.abs(y-.655)<.003)d+=.002;}
    // 13.57: drop-leg holster on the right thigh: two straps, a moulded shell and the pistol grip above it.
    if(s>0&&y>.52&&y<.79&&sx>.06){
      for(const sy of [.585,.665])if(Math.abs(y-sy)<.0085){d-=.0035*smoothstep(.0085,.006,Math.abs(y-sy));finish=F.sole;}
      let holster=roundBox(sx,y,z,.2,.625,.004,.01,.068,.036,.008);
      holster=smin(holster,roundBox(sx,y,z,.209,.645,.01,.013,.058,.027,.011),.006);
      const grip=roundBox(sx,y,z,.206,.727,-.006,.011,.03,.015,.006);
      if(holster<d+.001){d=smin(d,holster,.005);finish=holster>-.0025&&sx>.218?F.bevel:F.plate;}
      if(grip<d){d=smin(d,grip,.003);finish=F.sole;}
    }
    // Knee pad and shin guard (plate) on the front.
    // 13.57: the pad stands clear of the knee (the knee showed through its middle).
    const kneePad=ellipsoid(sx,y,z,.112,.452,.068,.054,.06,.024);
    if(kneePad<d+.001){d=smin(d,kneePad,.006);finish=F.pad;}
    if(z>.02&&y>.24&&y<.39&&Math.abs(sx-.112)<.04){d-=.005;finish=F.plate;}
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
      if(s<0&&sx>.14&&y>.53&&y<.68&&Math.abs(z)<.055)d+=seam(Math.max(Math.abs(z)-.05,Math.abs(y-.605)-.072),y+z);
      if(y<.09&&z>.06)d+=seam(z-.075-(y-.04)*.4,sx);
      if(y<.022&&y>.002&&Math.sin((z+sx*.4)*780)>.35)d+=.0009;
      if(finish===F.plate||finish===F.bevel||finish===F.pad)d+=.00012*noise3(x*300,y*300,z*300);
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

