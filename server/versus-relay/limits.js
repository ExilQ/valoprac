// Security: connection limits for the 1:1 relay, kept free of the `ws`
// dependency so they can be tested on their own (limits.test.mjs).
import {isIP} from 'node:net';

/** Open sockets the whole relay holds at once (two per room). */
export const MAX_SOCKETS=4000;
/** New connections one address may open per minute (a match needs one; a reload or rejoin a few). */
export const CONNECTS_PER_MINUTE=20;

/**
 * The caller's address. Railway's edge sets X-Real-IP to the address it
 * received the connection from. X-Forwarded-For is never read: its first
 * entry is whatever the client wrote, so it let one machine pose as many
 * addresses and get around the per-address limits.
 */
export function clientAddress(headers={},remoteAddress){
 const real=String(headers['x-real-ip']??'').trim();
 if(isIP(real))return real;
 return remoteAddress||'unknown';
}

/** Counts events per key in fixed one-minute windows and says whether one more is allowed. */
export class RateWindow {
 constructor(limit,{windowMs=60000,maxKeys=20000,now=()=>Date.now()}={}){this.limit=limit;this.windowMs=windowMs;this.maxKeys=maxKeys;this.now=now;this.counts=new Map();}
 allow(key){
  const window=Math.floor(this.now()/this.windowMs);let entry=this.counts.get(key);
  if(!entry||entry.window!==window){
   if(!entry&&this.counts.size>=this.maxKeys){
    for(const [k,v]of this.counts)if(v.window!==window)this.counts.delete(k);
    // Still full of addresses active this minute: refuse new ones rather than grow without bound.
    if(this.counts.size>=this.maxKeys)return false;
   }
   entry={window,count:0};this.counts.set(key,entry);
  }
  return ++entry.count<=this.limit;
 }
}
