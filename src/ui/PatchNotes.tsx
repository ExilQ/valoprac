// 13.67: the button stays on every screen; the notes themselves (PatchNotesContent) load when opened.
import {lazy,Suspense,useEffect,useId,useRef,useState} from 'react';
import {History} from 'lucide-react';

const PatchNotesContent=lazy(()=>import('./PatchNotesContent'));
const SEEN_KEY='valoprac-patch-seen';
const latestVersion=()=>import('./patchNotesData').then(m=>m.entries[0].version);

export function PatchNotes(){
 const dialog=useRef<HTMLDialogElement>(null),id=useId();
 const [unread,setUnread]=useState(false),[shown,setShown]=useState(false);
 // The dot for a new patch waits until the page is idle, so the notes stay off the first screen's load.
 useEffect(()=>{
  let live=true;
  const check=()=>{void latestVersion().then(version=>{if(!live)return;try{setUnread(localStorage.getItem(SEEN_KEY)!==version);}catch{setUnread(true);}}).catch(()=>{});};
  if(typeof requestIdleCallback==='function'){const handle=requestIdleCallback(check,{timeout:4000});return()=>{live=false;cancelIdleCallback(handle);};}
  const handle=setTimeout(check,1500);return()=>{live=false;clearTimeout(handle);};
 },[]);
 const open=()=>{
  if(document.pointerLockElement)document.exitPointerLock();
  setShown(true);dialog.current?.showModal();setUnread(false);
  void latestVersion().then(version=>{try{localStorage.setItem(SEEN_KEY,version);}catch{/* Reading updates also works without local storage. */}}).catch(()=>{});
 };
 return <>
  <button className="patch-button" aria-label="패치노트 열기" aria-haspopup="dialog" title="패치노트" onClick={open}>
   <History size={19} aria-hidden="true"/>{unread&&<i aria-hidden="true"/>}
  </button>
  <dialog ref={dialog} className="patch-dialog patch-notes-dialog" aria-labelledby={`${id}-title`}>
   {shown&&<Suspense fallback={<p className="patch-notes-count" role="status">패치노트를 불러옵니다…</p>}>
    <PatchNotesContent titleId={`${id}-title`} onClose={()=>dialog.current?.close()}/>
   </Suspense>}
  </dialog>
 </>;
}
