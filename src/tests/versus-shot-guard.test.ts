import {describe,expect,it} from 'vitest';
import {ALL_WEAPONS,KNIFE_ATTACKS} from '../config/weapons';
import {WIRE_WEAPONS,type ShotMessage} from '../versus/protocol';
import {HIT_REACH,KNIFE_REACH,RATE_SLACK,ShotGuard,shotLimit} from '../versus/shotGuard';
import type {WeaponId} from '../engine/types';

const eye:[number,number,number]=[0,1.6,0];
const shot=(w:WeaponId,h:ShotMessage['h'],d:number,o:[number,number,number]=[0,1.6,-10],i:[number,number,number]=[0,1.6,-.3]):ShotMessage=>
  ({t:'f',o,i,w,h,d:h==='miss'?0:d,l:1});
const clock=()=>{let t=0;return {now:()=>t,advance:(s:number)=>{t+=s;}};};

describe('1:1 shot guard', () => {
  it('knows a one-shot limit and a fire rate for every weapon on the wire', () => {
    for(const id of WIRE_WEAPONS as WeaponId[]){const l=shotLimit(id);
      expect(l.rate).toBeGreaterThan(0);expect(l.head).toBeGreaterThanOrEqual(l.body);expect(l.body).toBeGreaterThanOrEqual(l.leg);}
    expect(shotLimit('rifleA').head).toBe(Math.max(...ALL_WEAPONS.rifleA.damage.map(d=>d.head)));
  });

  it('accepts real damage and refuses more than the weapon can deal', () => {
    const c=clock(),guard=new ShotGuard(c.now),vandal=shotLimit('rifleA');
    expect(guard.admit(shot('rifleA','head',vandal.head),eye)).toBe(true);c.advance(1);
    expect(guard.admit(shot('rifleA','body',vandal.head),eye)).toBe(false);c.advance(1);
    expect(guard.admit(shot('rifleA','leg',vandal.leg),eye)).toBe(true);c.advance(1);
    expect(guard.admit(shot('knife','body',KNIFE_ATTACKS.stab.damage,[0,1.6,-1.5]),eye)).toBe(true);
    expect(guard.refused).toBe(1);
  });

  it('refuses shots that come faster than the weapon fires', () => {
    const c=clock(),guard=new ShotGuard(c.now),sheriff=shotLimit('sheriff'),gap=RATE_SLACK/sheriff.rate;
    let passed=0;for(let i=0;i<40;i++){if(guard.admit(shot('sheriff','body',shotLimit('sheriff').body),eye))passed++;c.advance(gap/4);}
    expect(passed).toBeLessThan(20);
    const steady=new ShotGuard(c.now);let all=0;for(let i=0;i<40;i++){if(steady.admit(shot('sheriff','body',1),eye))all++;c.advance(1/sheriff.rate);}
    expect(all).toBe(40);
  });

  it('lets the slowest weapon fire at its own pace', () => {
    const c=clock(),guard=new ShotGuard(c.now),op=shotLimit('operator');
    for(let i=0;i<5;i++){expect(guard.admit(shot('operator','body',op.body),eye)).toBe(true);c.advance(1/op.rate);}
  });

  it('refuses hits far from this player and knife hits from out of reach', () => {
    const c=clock(),guard=new ShotGuard(c.now);
    expect(guard.admit(shot('rifleA','body',10,[0,1.6,-30],[0,1.6,-(HIT_REACH+5)]),eye)).toBe(false);c.advance(1);
    expect(guard.admit(shot('knife','body',50,[0,1.6,-(KNIFE_REACH+3)],[0,1.6,-.3]),eye)).toBe(false);c.advance(1);
    expect(guard.admit(shot('rifleA','miss',0,[0,1.6,-30],[0,1.6,-60]),eye)).toBe(true);
  });
});
