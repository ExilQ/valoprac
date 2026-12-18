import {MAP_COURSES} from './mapCourses';
import {loadArenaTone,type ArenaTone} from './arenaTone';

/**
 * VWE 7.5 per-map colour grade, applied after the filmic tone curve (Low to
 * Ultra; Minimum keeps the Neutral curve and no grade). It works like a small
 * UE post-process grade: saturation, contrast around mid grey, and a cool/warm
 * split between shadows and highlights. Every value stays close to neutral so
 * enemies read the same on every map; the guard rails live in tests.
 */
export interface ColorGrade {
 /** 1 = unchanged. */
 saturation:number;
 /** Power around display mid grey (0.18 linear); 1 = unchanged. */
 contrast:number;
 /** Multipliers for dark and bright tones, normalised to unit luminance. */
 shadows:readonly [number,number,number];highlights:readonly [number,number,number];
}
/**
 * The grade is compiled into the tone curve when a renderer starts. Low skips it:
 * on the software-rendered bench it cost about +3% a frame, and Low's budget for
 * all of VWE 7 is +5%. Minimum uses the Neutral curve and never had one.
 * A preset change mid-session takes effect on the next map load.
 */
export function gradedPreset(preset:string){return preset==='medium'||preset==='high'||preset==='ultra';}
export const NEUTRAL_GRADE:ColorGrade={saturation:1,contrast:1,shadows:[1,1,1],highlights:[1,1,1]};
const BASE_GRADE={
 warm:{saturation:1.1,contrast:1.08,shadows:[.97,.99,1.05],highlights:[1.04,1,.95]},
 cool:{saturation:1.08,contrast:1.08,shadows:[.96,1,1.06],highlights:[1.02,1,.97]},
} as const satisfies Record<string,ColorGrade>;
export const MAP_GRADES:Readonly<Record<string,ColorGrade>>={
 // Golden hour: richer colour, cool shade against amber light.
 sunset:{saturation:1.16,contrast:1.1,shadows:[.95,.98,1.09],highlights:[1.08,1,.88]},
 // Freight yard in the cold: blue-white, firm contrast, colour held back.
 icebox:{saturation:1.02,contrast:1.1,shadows:[.95,1,1.07],highlights:[.98,1,1.03]},
 // Tropical noon: the most saturated map.
 breeze:{saturation:1.18,contrast:1.08,shadows:[.96,1.02,1.04],highlights:[1.05,1.01,.92]},
 // Desert: dusty warm highlights, firm contrast.
 bind:{saturation:1.1,contrast:1.1,shadows:[.99,.98,1.05],highlights:[1.07,1,.9]},
 // Misty edge: muted and softer.
 abyss:{saturation:.98,contrast:1.03,shadows:[.96,1,1.06],highlights:[1,1,1.01]},
 // Sea-level city: teal shade.
 pearl:{saturation:1.12,contrast:1.07,shadows:[.94,1.02,1.06],highlights:[1.02,1.01,.97]},
 // Jungle temple: green shade, warm light.
 lotus:{saturation:1.14,contrast:1.07,shadows:[.96,1.04,.98],highlights:[1.04,1.01,.93]},
 // Industrial haze: muted, warm grey, hard contrast.
 corrode:{saturation:1,contrast:1.1,shadows:[1,.98,.99],highlights:[1.06,1,.92]},
 // Alpine: crisp contrast, cold shade.
 summit:{saturation:1.1,contrast:1.12,shadows:[.95,.99,1.07],highlights:[1.01,1,.99]},
 // Badlands: ochre light, violet shade.
 fracture:{saturation:1.12,contrast:1.1,shadows:[.98,.96,1.06],highlights:[1.07,1,.9]},
 split:{saturation:1.1,contrast:1.08,shadows:[.96,.98,1.07],highlights:[1.04,1,.94]},
 haven:{saturation:1.1,contrast:1.07,shadows:[.98,.98,1.04],highlights:[1.05,1.01,.92]},
 // Italian plaza: warm stone in the light, cool shade.
 ascent:{saturation:1.12,contrast:1.09,shadows:[.96,.99,1.06],highlights:[1.06,1,.92]},
};
/** Comfort tone (13.11, the default) keeps three quarters of the colour shift
 * and half of the added contrast, since comfort exists to soften it. */
export const COMFORT_GRADE_STRENGTH=.75;
export const COMFORT_CONTRAST_STRENGTH=.5;

const LUMA=[.2126,.7152,.0722] as const;
const unitLuma=(c:readonly number[])=>{const y=c[0]*LUMA[0]+c[1]*LUMA[1]+c[2]*LUMA[2];return [c[0]/y,c[1]/y,c[2]/y] as const;};
const toward=(value:number,strength:number)=>1+(value-1)*strength;
export function colorGradeFor(map:string,tone:ArenaTone=loadArenaTone()):ColorGrade {
 const style=MAP_COURSES.find(course=>course.id===map)?.style;
 const warm=['long','site','tower'].includes(map)||style==='courtyard'||style==='urban';
 const grade=Object.hasOwn(MAP_GRADES,map)?MAP_GRADES[map]:warm?BASE_GRADE.warm:BASE_GRADE.cool;
 const strength=tone==='comfort'?COMFORT_GRADE_STRENGTH:1;
 const mix=(c:readonly number[])=>unitLuma(c.map(v=>toward(v,strength)));
 const contrast=tone==='comfort'&&grade.contrast>1?toward(grade.contrast,COMFORT_CONTRAST_STRENGTH):grade.contrast;
 return {saturation:toward(grade.saturation,strength),contrast,shadows:mix(grade.shadows),highlights:mix(grade.highlights)};
}
export function isNeutralGrade(grade:ColorGrade){
 const near=(a:number,b:number)=>Math.abs(a-b)<1e-6;
 return near(grade.saturation,1)&&near(grade.contrast,1)&&[...grade.shadows,...grade.highlights].every(v=>near(v,1));
}
const smoothstep=(a:number,b:number,x:number)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
/** CPU reference of the shader grade on display-linear RGB in [0,1]; used by tests. */
export function applyColorGrade(rgb:readonly [number,number,number],grade:ColorGrade):[number,number,number] {
 const y=rgb[0]*LUMA[0]+rgb[1]*LUMA[1]+rgb[2]*LUMA[2],w=smoothstep(.02,.5,y);
 // Contrast is one power of luminance around mid grey, applied to all channels alike.
 const gain=Math.pow(Math.max(y,1e-4)/.18,grade.contrast-1);
 return rgb.map((v,i)=>{
  const tinted=Math.max(0,y+(v-y)*grade.saturation)*(grade.shadows[i]+(grade.highlights[i]-grade.shadows[i])*w);
  return Math.min(1,Math.max(0,tinted*gain));
 }) as [number,number,number];
}
