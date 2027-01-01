/**
 * Real-time 1:1 match recording. A training replay runs the recorded inputs again; a match cannot, because
 * the other player's inputs never reach this computer. So this format keeps where both players were,
 * RECORDING_HZ times a second, and every shot, and playback shows exactly that.
 *
 * File: MAGIC, then gzip of [header length, JSON header, columns]. Every column is a run of whole numbers
 * written as differences. The header names the arena, the rules and the score. Nothing says who the other
 * player was: no name, address or room code is ever handed to this module.
 *
 * A file may come from anywhere, so decoding bounds the size first and then checks every value.
 */
import {parseSetup,WIRE_WEAPONS} from '../protocol';
import type {MatchSetup} from '../rules';
import type {Vec3,WeaponId} from '../../engine/types';

export const MATCH_MAGIC='VPM1';
export const RECORDING_HZ=30;
/** Longer matches keep their first half hour. */
export const MAX_SAMPLES=30*60*RECORDING_HZ;
export const MAX_SHOTS=20_000;
export const MAX_ROUNDS=99;
export const MAX_MATCH_BYTES=3_000_000;
const MAX_PLAIN_BYTES=24_000_000,MAX_HEADER_BYTES=20_000;

/** Whole-number units of the columns. */
export const UNITS={position:200,yaw:65536/(2*Math.PI),pitch:10_000,crouch:20,aim:50,zoom:20,shotTime:1000,shotPlace:100,damage:100} as const;
/** Bits of a track's `state`; the weapon's index is in the bits above. */
export const ALIVE=1,AIRBORNE=2,PLAYING=4,RELOADING=8,WEAPON_SHIFT=4;
type Column=readonly number[];
export interface Track {x:Column;y:Column;z:Column;yaw:Column;pitch:Column;crouch:Column;state:Column;}
/** This player's own screen: aim blend, scope zoom and health, which are not known of the other player. */
export interface OwnTrack extends Track {aim:Column;zoom:Column;health:Column;}
export const SHOT_ZONES=['miss','body','leg','head'] as const;
export interface MatchShot {time:number;mine:boolean;origin:Vec3;impact:Vec3;weapon:WeaponId;zone:typeof SHOT_ZONES[number];damage:number;}
export interface MatchRound {start:number;end:number;won:boolean;}
export interface MatchRecording {
  createdAt:number;setup:MatchSetup;wins:number;losses:number;
  /** Training time of the first sample: a time in the saved result minus this is a time in the recording. */
  start:number;
  count:number;me:OwnTrack;foe:Track;shots:MatchShot[];rounds:MatchRound[];
}
export class MatchFileError extends Error{}
export const matchDuration=(r:Pick<MatchRecording,'count'>)=>(r.count-1)/RECORDING_HZ;
export const isMatchFile=(bytes:Uint8Array)=>bytes.length>MATCH_MAGIC.length&&[...MATCH_MAGIC].every((c,i)=>bytes[i]===c.charCodeAt(0));

type Bounds=readonly [min:number,max:number];
const PLACE:Bounds=[-500*UNITS.position,500*UNITS.position];
const TRACK:readonly (readonly [keyof Track,Bounds])[]=[['x',PLACE],['y',PLACE],['z',PLACE],['yaw',[-32768,32767]],['pitch',[-2*UNITS.pitch,2*UNITS.pitch]],
  ['crouch',[0,UNITS.crouch]],['state',[0,(WIRE_WEAPONS.length<<WEAPON_SHIFT)-1]]];
const OWN:readonly (readonly [keyof OwnTrack,Bounds])[]=[...TRACK,['aim',[0,UNITS.aim]],['zoom',[UNITS.zoom/2,20*UNITS.zoom]],['health',[0,150]]];
const FAR:Bounds=[-1000*UNITS.shotPlace,1000*UNITS.shotPlace];
const SHOT:readonly Bounds[]=[[0,MAX_SAMPLES/RECORDING_HZ*UNITS.shotTime],[0,1],FAR,FAR,FAR,FAR,FAR,FAR,[0,WIRE_WEAPONS.length-1],[0,SHOT_ZONES.length-1],[0,400*UNITS.damage]];

const shotNumbers=(s:MatchShot)=>[s.time*UNITS.shotTime,s.mine?1:0,...[s.origin.x,s.origin.y,s.origin.z,s.impact.x,s.impact.y,s.impact.z].map(v=>v*UNITS.shotPlace),
  WIRE_WEAPONS.indexOf(s.weapon),SHOT_ZONES.indexOf(s.zone),s.damage*UNITS.damage].map((v,i)=>Math.min(SHOT[i][1],Math.max(SHOT[i][0],Math.round(v))));

class Writer{
  private bytes=new Uint8Array(1<<16);private size=0;
  private room(n:number){if(this.size+n<=this.bytes.length)return;const next=new Uint8Array(Math.max(this.bytes.length*2,this.size+n));next.set(this.bytes);this.bytes=next;}
  raw(data:Uint8Array){this.room(data.length);this.bytes.set(data,this.size);this.size+=data.length;}
  /** Zigzag, seven bits to a byte. */
  int(value:number){this.room(5);let v=(value<<1^value>>31)>>>0;while(v>127){this.bytes[this.size++]=v&127|128;v>>>=7;}this.bytes[this.size++]=v;}
  column(values:Column){let last=0;for(const v of values){this.int(v-last);last=v;}}
  done(){return this.bytes.subarray(0,this.size);}
}
class Reader{
  private at=0;
  constructor(private readonly bytes:Uint8Array){}
  int(){let v=0,shift=0;for(;;){if(this.at>=this.bytes.length||shift>28)throw new MatchFileError();const b=this.bytes[this.at++];v|=(b&127)<<shift;if(b<128)break;shift+=7;}
    return v>>>1^-(v&1);}
  raw(length:number){if(length<0||length>MAX_HEADER_BYTES||this.at+length>this.bytes.length)throw new MatchFileError();return this.bytes.subarray(this.at,this.at+=length);}
  column(count:number,[min,max]:Bounds){const out:number[]=new Array(count);let v=0;for(let i=0;i<count;i++){v+=this.int();if(v<min||v>max)throw new MatchFileError();out[i]=v;}return out;}
  get ended(){return this.at===this.bytes.length;}
}

async function through(bytes:Uint8Array,transform:CompressionStream|DecompressionStream,limit:number){
  const reader=new Blob([new Uint8Array(bytes)]).stream().pipeThrough(transform).getReader(),chunks:Uint8Array[]=[];let size=0;
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();throw new MatchFileError();}chunks.push(value);}
  const out=new Uint8Array(size);let at=0;for(const c of chunks){out.set(c,at);at+=c.length;}return out;
}

export async function encodeMatch(r:MatchRecording):Promise<Uint8Array>{
  const {createdAt,setup,wins,losses,start,count,rounds}=r,w=new Writer();
  const header=new TextEncoder().encode(JSON.stringify({createdAt,setup,wins,losses,start,count,shots:r.shots.length,rounds}));
  w.int(header.length);w.raw(header);
  for(const [key] of OWN)w.column(r.me[key]);
  for(const [key] of TRACK)w.column(r.foe[key]);
  const shots=r.shots.map(shotNumbers);SHOT.forEach((_,i)=>w.column(shots.map(s=>s[i])));
  const packed=await through(w.done(),new CompressionStream('gzip'),MAX_MATCH_BYTES-MATCH_MAGIC.length),file=new Uint8Array(MATCH_MAGIC.length+packed.length);
  file.set(new TextEncoder().encode(MATCH_MAGIC));file.set(packed,MATCH_MAGIC.length);return file;
}

const number=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const whole=(v:unknown,min:number,max:number):v is number=>number(v,min,max)&&Number.isInteger(v);
/** The header rebuilt from checked values, so nothing else in it is carried along. */
function parseHeader(text:string){
  const h=JSON.parse(text) as Record<string,unknown>|null,setup=parseSetup(h?.setup);
  if(!h||!setup||!whole(h.createdAt,0,8.64e15)||!whole(h.wins,0,99)||!whole(h.losses,0,99)||!number(h.start,0,1e7)
    ||!whole(h.count,2,MAX_SAMPLES)||!whole(h.shots,0,MAX_SHOTS)||!Array.isArray(h.rounds)||!h.rounds.length||h.rounds.length>MAX_ROUNDS)throw new MatchFileError();
  const end=matchDuration({count:h.count});let last=0;
  const rounds=h.rounds.map((value:unknown):MatchRound=>{const q=(value??{}) as Record<string,unknown>;
    if(!number(q.start,last,end)||!number(q.end,q.start,end)||typeof q.won!=='boolean')throw new MatchFileError();
    last=q.end;return {start:q.start,end:q.end,won:q.won};});
  return {createdAt:h.createdAt,setup,wins:h.wins,losses:h.losses,start:h.start,count:h.count,shots:h.shots,rounds};
}

export async function decodeMatch(bytes:Uint8Array):Promise<MatchRecording>{
  try{
    if(bytes.length>MAX_MATCH_BYTES||!isMatchFile(bytes))throw new MatchFileError();
    const r=new Reader(await through(bytes.subarray(MATCH_MAGIC.length),new DecompressionStream('gzip'),MAX_PLAIN_BYTES));
    const {shots:shotCount,...header}=parseHeader(new TextDecoder('utf-8',{fatal:true}).decode(r.raw(r.int())));
    const track=<T,>(columns:readonly (readonly [keyof T,Bounds])[])=>Object.fromEntries(columns.map(([key,bounds])=>[key,r.column(header.count,bounds)])) as T;
    const me=track<OwnTrack>(OWN),foe=track<Track>(TRACK),c=SHOT.map(bounds=>r.column(shotCount,bounds));
    if(!r.ended)throw new MatchFileError();
    const place=(at:number,i:number):Vec3=>({x:c[at][i]/UNITS.shotPlace,y:c[at+1][i]/UNITS.shotPlace,z:c[at+2][i]/UNITS.shotPlace});
    const shots=c[0].map((time,i):MatchShot=>{if(i&&time<c[0][i-1])throw new MatchFileError();
      return {time:time/UNITS.shotTime,mine:c[1][i]===1,origin:place(2,i),impact:place(5,i),weapon:WIRE_WEAPONS[c[8][i]] as WeaponId,zone:SHOT_ZONES[c[9][i]],damage:c[10][i]/UNITS.damage};});
    return {...header,me,foe,shots};
  }catch{throw new MatchFileError('1:1 리플레이 파일이 손상됐거나 지원하는 형식이 아닙니다.');}
}
