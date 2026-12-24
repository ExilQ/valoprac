/** Remembers in this browser that a Google account is linked, so nothing asks the server while none is. Its own small
 * module: the first page reads it without loading the account code. */
export const LINK_HINT='valoprac-replay-account';
export const accountHint={
 get(){try{return localStorage.getItem(LINK_HINT)==='1';}catch{return false;}},
 set(on:boolean){try{if(on)localStorage.setItem(LINK_HINT,'1');else localStorage.removeItem(LINK_HINT);}catch{/* the panel still asks the server */}},
};
