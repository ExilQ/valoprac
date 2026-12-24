import {useSyncExternalStore} from 'react';

/**
 * Training needs a mouse, whatever the size of the screen. A phone or tablet starts without one and gains it with the
 * first movement of a real mouse: some phones with a pen claim a precise pointer they do not have.
 */
const PRECISE='(pointer: fine)';
let mouse=true;
const listeners=new Set<()=>void>();
/** Once there, a mouse counts as there: unplugging it must not close a running training. */
function found(){if(mouse)return;mouse=true;for(const listener of listeners)listener();}
/** Looks at the device again; called once below and by tests. */
export function detectMouse(){
 mouse=true;
 if(typeof window==='undefined'||typeof window.matchMedia!=='function')return;
 const precise=window.matchMedia(PRECISE);mouse=precise.matches;if(mouse)return;
 precise.addEventListener?.('change',()=>{if(precise.matches)found();});
 const moved=(event:PointerEvent)=>{if(event.pointerType!=='mouse')return;window.removeEventListener('pointermove',moved);found();};
 window.addEventListener('pointermove',moved,{passive:true});
}
detectMouse();
const subscribe=(listener:()=>void)=>{listeners.add(listener);return()=>{listeners.delete(listener);};};
export const hasMouse=()=>mouse;
export const useHasMouse=()=>useSyncExternalStore(subscribe,hasMouse,hasMouse);
