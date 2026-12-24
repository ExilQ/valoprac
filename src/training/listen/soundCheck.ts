/** 13.38: before the hearing drill the player says from which side four sounds came. It catches earphones worn the wrong
 * way round, and speakers or mono sound, with which the drill cannot be answered fairly. */
export type Side='left'|'right';
export type HeardSide=Side|'unsure';
export type SoundCheckVerdict='passed'|'swapped'|'unclear';
export const SOUND_CHECK_KEY='valoprac-sound-check-v1';
/** Headphones and outputs change, so a pass holds for a week. */
export const SOUND_CHECK_DAYS=7;

/** Two sounds from each side, in any order. */
export function soundCheckOrder(random:()=>number=Math.random):Side[]{
  const order:Side[]=['left','left','right','right'];
  for(let i=order.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[order[i],order[j]]=[order[j],order[i]];}
  return order;
}
export function judgeSoundCheck(order:readonly Side[],heard:readonly HeardSide[]):SoundCheckVerdict{
  if(order.every((side,i)=>heard[i]===side))return 'passed';
  return order.every((side,i)=>heard[i]!=='unsure'&&heard[i]!==side)?'swapped':'unclear';
}
type Store=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
const storage=():Store|null=>{try{return typeof localStorage==='undefined'?null:localStorage;}catch{return null;}};
/** The result belongs to this computer and its headphones, so it is not synced. */
export function storeSoundCheck(passed:boolean,now=Date.now(),store=storage()){
  try{if(passed)store?.setItem(SOUND_CHECK_KEY,JSON.stringify({version:1,at:now}));else store?.removeItem(SOUND_CHECK_KEY);}catch{/* Without storage the check is asked again next time. */}
}
export function soundCheckPassed(now=Date.now(),store=storage()):boolean{
  try{const saved=JSON.parse(store?.getItem(SOUND_CHECK_KEY)??'null') as {version?:unknown;at?:unknown}|null;
    return saved?.version===1&&typeof saved.at==='number'&&saved.at<=now&&now-saved.at<SOUND_CHECK_DAYS*86_400_000;}
  catch{return false;}
}
