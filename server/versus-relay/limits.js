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

/**
 * 13.50: the key the per-address limits count. An IPv6 address counts by its /64 network,
 * which one home or one server is usually given whole; an IPv4 address (or an IPv4-mapped
 * one) counts by itself.
 */
export function limitKey(address){
 const a=String(address??'');
 if(isIP(a)!==6)return a;
 const mapped=/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(a);if(mapped&&isIP(mapped[1])===4)return mapped[1];
 const [head,tail='']=a.split('::'),left=head?head.split(':'):[],right=tail?tail.split(':'):[];
 const groups=a.includes('::')?[...left,...Array(Math.max(0,8-left.length-right.length)).fill('0'),...right]:left;
 return groups.slice(0,4).map(g=>(parseInt(g,16)||0).toString(16)).join(':')+'::/64';
}

/** Counts events per key in fixed one-minute windows and says whether one more is allowed. */
export class RateWindow {
 constructor(limit,{windowMs=60000,maxKeys=20000,now=()=>Date.now()}={}){this.limit=limit;this.windowMs=windowMs;this.maxKeys=maxKeys;this.now=now;this.counts=new Map();}
 allow(key){
  const window=Math.floor(this.now()/this.windowMs);let entry=this.counts.get(key);
  if(!entry||entry.window!==window){
   if(!entry&&this.counts.size>=this.maxKeys){
    for(const [k,v]of this.counts)if(v.window!==window)this.counts.delete(k);
    // 13.50: still full of addresses active this minute: forget the oldest rather than turn every
    // newcomer away, so a flood of addresses cannot lock real players out (the table stays bounded).
    if(this.counts.size>=this.maxKeys)this.counts.delete(this.counts.keys().next().value);
   }
   entry={window,count:0};this.counts.set(key,entry);
  }
  return ++entry.count<=this.limit;
 }
}
