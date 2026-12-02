import type {AspectFit,AspectRatio} from '../engine/types';

/**
 * 12.58 fixed aspect ratios. Competitive players often play 4:3: VALORANT
 * shows it with black bars, CS players often stretch it to full width so
 * models look wider. FOV follows VALORANT's rule: the vertical view of 16:9
 * at the chosen FOV is kept and the sides are trimmed (4:3 sees less to the
 * sides), so switching never changes how tall targets look.
 */
export const ASPECT_VALUES:Readonly<Record<Exclude<AspectRatio,'native'>,number>>={'16:9':16/9,'4:3':4/3};
/** The reference aspect the FOV setting is defined at for fixed ratios. */
export const FOV_REFERENCE_ASPECT=16/9;

export interface AspectChoice {aspectRatio:AspectRatio;aspectFit:AspectFit}
export function aspectValue(ratio:AspectRatio){return ratio==='native'?null:ASPECT_VALUES[ratio];}

/** Aspect the 3D camera renders at for a stage of `width`×`height` CSS px. */
export function cameraAspect(width:number,height:number,choice:AspectChoice){
  const fixed=aspectValue(choice.aspectRatio);
  // Letterboxed, the stage itself already has the fixed shape; stretched, the
  // picture is drawn at the fixed aspect and spread across the whole window.
  return fixed&&choice.aspectFit==='stretch'?fixed:width/Math.max(1,height);
}
/** Aspect the FOV setting is converted at (native keeps today's behaviour). */
export function fovAspect(cameraAspectValue:number,choice:AspectChoice){
  return choice.aspectRatio==='native'?cameraAspectValue:FOV_REFERENCE_ASPECT;
}
/** The letterboxed stage box (CSS px) inside a window. */
export function letterboxBox(windowWidth:number,windowHeight:number,ratio:number){
  const width=Math.min(windowWidth,windowHeight*ratio),height=Math.min(windowHeight,windowWidth/ratio);
  return {width,height,left:(windowWidth-width)/2,top:(windowHeight-height)/2};
}
