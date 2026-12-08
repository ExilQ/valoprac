import {useEffect,type RefObject} from 'react';

/** Index Tab should move to inside a modal, or null to let the browser move it.
 * `index` is the focused item's position (-1 when focus is outside the modal). */
export function trappedTabTarget(count:number,index:number,backwards:boolean):number|null{
 if(count<=0)return null;
 if(index<0)return backwards?count-1:0;
 if(!backwards&&index===count-1)return 0;
 if(backwards&&index===0)return count-1;
 return null;
}

const FOCUSABLE='a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])';

/** The in-game shop and pause menu cover the HUD but declare aria-modal; keep
 * Tab inside them so focus never lands on HUD controls hidden underneath. */
export function useFocusTrap(root:RefObject<HTMLElement|null>){
 useEffect(()=>{
  const key=(event:KeyboardEvent)=>{
   const el=root.current;if(event.key!=='Tab'||!el)return;
   const items=[...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(item=>item.getClientRects().length>0&&!item.closest('[inert]'));
   const target=trappedTabTarget(items.length,items.indexOf(document.activeElement as HTMLElement),event.shiftKey);
   if(target!==null){event.preventDefault();items[target].focus();}
  };
  document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key);
 },[root]);
}
