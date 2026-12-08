import {useEffect,useState,type RefObject} from 'react';
/** On stages narrower than 800 px per unit of HUD size (960 px wide at 1.25×, 800 px at 1×)
 *  the side docks squeeze the centre column: the control hints wrap up to the reticle and
 *  cover the weapon slots. Larger sizes are capped to what the stage width can hold (never
 *  below 1×); the saved setting is left unchanged. Height was not a constraint in testing. */
export function effectiveHudScale(setting:number,width:number,height:number):number{
 if(!(setting>1)||!(width>0)||!(height>0))return setting;
 return Math.min(setting,Math.max(1,width/800));
}
export function useEffectiveHudScale(stage:RefObject<HTMLElement|null>,setting:number):number{
 const [size,setSize]=useState<[number,number]>([0,0]);
 useEffect(()=>{const el=stage.current;if(!el||typeof ResizeObserver!=='function')return;
  const read=()=>setSize([el.clientWidth,el.clientHeight]);read();const observer=new ResizeObserver(read);observer.observe(el);return()=>observer.disconnect();},[stage]);
 return effectiveHudScale(setting,size[0],size[1]);
}
