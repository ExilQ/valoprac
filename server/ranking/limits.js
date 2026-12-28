// What the ranking service accepts, and how often one address may ask.
import {createHash,createHmac} from 'node:crypto';
import {isIP} from 'node:net';

export const MAX_FILE_BYTES=2*1024*1024;
/** Runs waiting for their check. More are turned away with 503; the page sends the same ticket again later. */
export const MAX_WAITING=20;
export const CHECK_TIMEOUT_MS=5000;
export const MAX_UPLOADS=8;
export const READS_PER_MINUTE=120;
export const WRITES_PER_MINUTE=20;
/** Started challenges a day from one address: a household or a PC room, not a farm of made-up players. */
export const ADDRESS_ATTEMPTS=30;
export const RENAMES_A_DAY=3;
/** 13.56: new players a day from one address (as many as starts, so a PC room is not turned away). */
export const NEW_PLAYERS_A_DAY=30;
/** Reports from this many addresses hide a nickname until someone looks at it. The score stays. */
export const REPORTS_TO_HIDE=3;
export const TICKET_MS=10*60_000;
/** A replay of n seconds cannot have been played in less; this much is allowed for clocks and the start click. */
export const EARLY_MS=1500;
export const SCORE_DAYS=30;
export const REPLAY_DAYS=7;
export const REPLAY_TOTAL_BYTES=300*1024*1024;
export const BOARD_SIZE=100;

/** Railway's edge sets X-Real-IP. X-Forwarded-For is never read: its first entry is whatever the client wrote. */
export function clientAddress(headers={},remoteAddress){
 const real=String(headers['x-real-ip']??'').trim();
 return network(isIP(real)?real:remoteAddress||'unknown');
}
/** One home has a whole /64 of IPv6 addresses, so those count as one. */
export function network(address){
 const mapped=/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);if(mapped)return mapped[1];
 if(isIP(address)!==6)return address;
 const [head,tail='']=address.split('%')[0].split('::'),left=head?head.split(':'):[],right=tail?tail.split(':'):[];
 const full=address.includes('::')?[...left,...Array(Math.max(0,8-left.length-right.length)).fill('0'),...right]:left;
 return full.slice(0,4).map(g=>parseInt(g,16).toString(16)).join(':')+'::/64';
}
export const sha256=text=>createHash('sha256').update(text).digest('hex');
export const hmac=(secret,text)=>createHmac('sha256',secret).update(text).digest();

/** Counts events per key in fixed one-minute windows and says whether one more is allowed. */
export class RateWindow {
 constructor(limit,{windowMs=60000,maxKeys=20000,now=()=>Date.now()}={}){this.limit=limit;this.windowMs=windowMs;this.maxKeys=maxKeys;this.now=now;this.counts=new Map();}
 allow(key){
  const window=Math.floor(this.now()/this.windowMs);let entry=this.counts.get(key);
  if(!entry||entry.window!==window){
   if(!entry&&this.counts.size>=this.maxKeys){
    for(const [k,v]of this.counts)if(v.window!==window)this.counts.delete(k);
    if(this.counts.size>=this.maxKeys)return false;
   }
   entry={window,count:0};this.counts.set(key,entry);
  }
  return ++entry.count<=this.limit;
 }
}
