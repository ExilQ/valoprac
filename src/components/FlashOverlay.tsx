import {useEffect,useRef} from 'react';
import type {Runtime} from '../engine/Runtime';
import {loadFlashView,type FlashView} from '../config/flashView';
import './flashOverlay.css';

/** Never quite opaque: the edges of the picture stay to be guessed at. */
export const FLASH_COVER=.97;
/** What a flash puts over the picture at this blindness (0-1). Both ways of showing it cover the same share. */
export const flashStyle=(view:FlashView,blind:number)=>({background:view==='dark'?'#07090c':'#e9e6da',opacity:Math.max(0,Math.min(1,blind))*FLASH_COVER});

/** 13.47: how blind the player is after a flash, over the picture and under the readouts. The simulation says how much; this only draws it. */
export function FlashOverlay({runtime}:{runtime:Pick<Runtime,'simulation'>|null}){
  const cover=useRef<HTMLDivElement>(null),flashes=runtime?.simulation.smoke?.options.task==='flash';
  useEffect(()=>{
    if(!runtime||!flashes)return;
    let frame=0,shown=0,view=loadFlashView();
    const draw=()=>{
      frame=requestAnimationFrame(draw);
      const {smoke,time}=runtime.simulation,blind=smoke?.blindAt(time)??0;if(!blind&&!shown||!cover.current)return;
      // The choice holds for a whole flash, so changing it cannot itself make the picture flicker.
      if(!shown)view=loadFlashView();
      shown=blind;const {background,opacity}=flashStyle(view,blind);cover.current.style.background=background;cover.current.style.opacity=opacity.toFixed(3);
    };
    frame=requestAnimationFrame(draw);
    return()=>cancelAnimationFrame(frame);
  },[runtime,flashes]);
  return flashes?<div ref={cover} className="flash-cover" aria-hidden="true"/>:null;
}
