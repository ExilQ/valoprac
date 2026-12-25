/**
 * 13.47: how a flash looks. Dark blinds exactly as much and as long as bright: only the colour differs. Display only and
 * stored apart from Settings, like the enemy highlight, so replay headers and their integrity checksums stay the same.
 */
export type FlashView='bright'|'dark';
export const FLASH_VIEW_KEY='valoprac-flash-view-v1';
export const FLASH_VIEWS:Readonly<Record<FlashView,string>>={bright:'밝게',dark:'어둡게 (눈 보호)'};
export const isFlashView=(v:unknown):v is FlashView=>v==='bright'||v==='dark';
let chosen:FlashView|null|undefined;
/** Until the player chooses, whoever asks their system for less motion gets the dark one. */
export function loadFlashView():FlashView{
 if(chosen===undefined)try{const raw=localStorage.getItem(FLASH_VIEW_KEY);chosen=isFlashView(raw)?raw:null;}catch{chosen=null;}
 return chosen??(typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches?'dark':'bright');
}
export function storeFlashView(view:FlashView){
 if(!isFlashView(view))return;
 chosen=view;
 try{localStorage.setItem(FLASH_VIEW_KEY,view);}catch{/* The current page still uses it without storage. */}
}
