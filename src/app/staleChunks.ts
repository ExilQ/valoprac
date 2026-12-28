/**
 * 13.55: a page left open across a deploy asks for code files the new build no
 * longer has (each build names them anew), and the screen it was opening fails.
 * The page then reloads once to pick up the new build, instead of showing the
 * error screen; a second failure within a minute shows it, so a real outage
 * cannot reload in a loop.
 */
export const RELOAD_KEY='valoprac:stale-chunk-reload';
const WINDOW_MS=60_000;
/** Messages browsers give when a lazily loaded file is gone or cannot be fetched. */
const STALE=/dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Unable to preload CSS/i;
export function isStaleChunkError(error:unknown){const text=error instanceof Error?`${error.name} ${error.message}`:String(error??'');return STALE.test(text);}
type Session=Pick<Storage,'getItem'|'setItem'>;
/** Reloads once a minute at most; true when it reloads. */
export function reloadForNewBuild(storage:Session|undefined=globalThis.sessionStorage,reload:()=>void=()=>window.location.reload(),now=Date.now()){
  let last=0;try{last=Number(storage?.getItem(RELOAD_KEY)??0)||0;}catch{/* storage blocked: still reload once */}
  if(now-last<WINDOW_MS)return false;
  try{storage?.setItem(RELOAD_KEY,String(now));}catch{/* the window then cannot hold, so do not loop */return false;}
  reload();return true;
}
/** Vite reports a failed preload of a lazy screen with this event; reloading replaces the old page. */
export function watchStaleChunks(target:Pick<Window,'addEventListener'>=window){
  target.addEventListener('vite:preloadError',(event:Event)=>{if(reloadForNewBuild())event.preventDefault();});
}
