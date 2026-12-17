/**
 * 13.10 real-time 1:1: the match the next training session joins. The lobby
 * (versus/store.ts) sets it; the runtime reads it without loading the menu.
 */
import type {VersusLink} from './link';

let current:VersusLink|null=null;
export function setActiveVersus(link:VersusLink|null){current=link;}
/** The started match on `map`, if any; the runtime attaches it to a new duel session. */
export function activeVersusLink(map:string){
  const link=current;
  return link&&link.started===map&&!(['closed','error','full','left','timeout'] as const).some(s=>s===link.status)?link:null;
}
