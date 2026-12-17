import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {renderToStaticMarkup} from 'react-dom/server';
import {TracerField,tracerStreak,TRACER_STYLE} from '../engine/rendering/Tracers';
import {ViewmodelRecoil,ADS_MOTION} from '../engine/rendering/ViewmodelRecoil';
import {synthesizeFeedback} from '../engine/audio/synthesis';
import {lowAmmoRemaining,lowAmmoWindow} from '../engine/audio/Audio';
import {incomingCue,NEAR_MISS_RADIUS} from '../engine/audio/incoming';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {emptyInput} from '../engine/types';
import {levelFor,visibleBetween} from '../engine/tactical/levels';
import {DUEL_COURSES,TACTICAL_COURSES} from '../config/mapCourses';
import {aimError,analyzeDuel,DUEL_ROUND_PAUSE} from '../training/duel/duel';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
import {DuelReport} from '../ui/DuelReport';

const peak=(pcm:Float32Array)=>pcm.reduce((m,v)=>Math.max(m,Math.abs(v)),0);
/** Zero-crossing estimate of the dominant pitch over the first 0.2 s. */
const crossings=(pcm:Float32Array,rate:number)=>{let n=0;const end=Math.min(pcm.length,Math.round(rate*.2));for(let i=1;i<end;i++)if(pcm[i-1]<=0&&pcm[i]>0)n++;return n/.2;};

describe('12.53 tracers',()=>{
  it('draws long streaks that travel to the impact and finish quickly',()=>{
    expect(tracerStreak('player',15)).toBeCloseTo(10.5);expect(tracerStreak('player',2)).toBe(TRACER_STYLE.player.streak.min);
    expect(tracerStreak('enemy',100)).toBe(TRACER_STYLE.enemy.streak.max);
    // A 20 m shot is on screen for well under a tenth of a second.
    expect(TracerField.lifetime('player',20)).toBeLessThan(.07);expect(TracerField.lifetime('enemy',20)).toBeLessThan(.1);
    const field=new TracerField(4);field.fire({x:0,y:1.5,z:0},{x:0,y:1.5,z:-20},1,'enemy');
    expect(field.update(1.02,1920,1080)).toBe(true);expect(field.mesh.visible).toBe(true);
    expect(field.update(1.5,1920,1080)).toBe(false);expect(field.mesh.visible).toBe(false);
    field.dispose();
  });
});

describe('12.53 spray recoil animation',()=>{
  const run=(shots:number,ads=0)=>{
    const v=new ViewmodelRecoil();let maxBack=0,maxPitch=0;const recoil={pitch:0,yaw:0};
    for(let i=0;i<shots;i++){v.shot('rifleA',i,i);recoil.pitch+=.6;recoil.yaw+=i>6?.35:0;for(let f=0;f<12;f++){const o=v.update(1/120,recoil,ads);maxBack=Math.max(maxBack,o.z);maxPitch=Math.max(maxPitch,o.pitch);}}
    return {v,maxBack,maxPitch,recoil};
  };
  it('kicks back and flips up on each shot, and climbs with the spray',()=>{
    const one=run(1),spray=run(12);
    expect(one.maxBack).toBeGreaterThan(.008);expect(one.maxBack).toBeLessThan(.05);
    expect(spray.maxPitch).toBeGreaterThan(one.maxPitch*1.5);
    // The muzzle leans with the horizontal pattern late in the spray.
    expect(Math.abs(spray.v.offset.yaw)).toBeGreaterThan(.005);
  });
  it('settles after firing stops and moves less when aiming down sights',()=>{
    const {v}=run(8);for(let f=0;f<240;f++)v.update(1/120,{pitch:0,yaw:0},0);
    expect(v.settling).toBe(false);
    expect(run(6,1).maxBack).toBeCloseTo(run(6,0).maxBack*ADS_MOTION,3);
  });
});

describe('12.53 sounds',()=>{
  const rate=48000;
  it('synthesizes the kill confirm, near-miss, damage-taken and low-ammo sounds',()=>{
    for(const [kind,step] of [['kill',0],['kill',4],['whiz',0],['hurt',0],['hurt',1],['lowammo',0]] as const){
      const pcm=synthesizeFeedback(kind,rate,step);expect(pcm.length,kind).toBeGreaterThan(rate*.04);
      expect(pcm.every(Number.isFinite),kind).toBe(true);expect(peak(pcm),kind).toBeGreaterThan(.3);expect(peak(pcm),kind).toBeLessThanOrEqual(1);
    }
    // Consecutive kills rise in pitch.
    expect(crossings(synthesizeFeedback('kill',rate,4),rate)).toBeGreaterThan(crossings(synthesizeFeedback('kill',rate,0),rate));
  });
  it('ticks only in the last 20% of the magazine (at least three rounds)',()=>{
    expect(lowAmmoWindow('rifleA')).toBe(5);expect(lowAmmoWindow('sheriff')).toBe(3);
    expect(lowAmmoRemaining('rifleA',18)).toBeNull();expect(lowAmmoRemaining('rifleA',20)).toBe(4);expect(lowAmmoRemaining('rifleA',24)).toBe(0);
    expect(lowAmmoRemaining('operator',3)).toBeNull();
  });
  it('plays a whiz where a round passes the head and damage sounds on hits',()=>{
    const head={x:0,y:1.6,z:0};
    expect(incomingCue({x:0,y:1.6,z:-20},{x:0,y:1.6,z:0},head,'head')).toEqual({kind:'hurt',head:true});
    const whiz=incomingCue({x:-10,y:1.6,z:-20},{x:10,y:1.6,z:20},{x:.5,y:1.6,z:0},'miss');
    expect(whiz?.kind).toBe('whiz');if(whiz?.kind==='whiz'){expect(whiz.distance).toBeLessThan(NEAR_MISS_RADIUS);}
    // Stopped by a wall before reaching the player, or far away: no cue.
    expect(incomingCue({x:0,y:1.6,z:-20},{x:0,y:1.6,z:-8},head,'miss')).toBeNull();
    expect(incomingCue({x:-10,y:1.6,z:-20},{x:-10,y:1.6,z:20},head,'miss')).toBeNull();
  });
});

describe('12.53 1:1 duel',()=>{
  it('keeps the duel arena out of the tactical course list and both sides hidden at the start',()=>{
    // 13.07: a close arena joined the first one.
    expect(DUEL_COURSES.map(c=>c.id)).toEqual(['duel','duel-close','duel-mid','duel-high','duel-long']);expect(TACTICAL_COURSES.some(c=>'duel' in c)).toBe(false);
    const level=levelFor('duel')!,a=level.angles[0].position,s=level.spawn;
    expect(level.angles).toHaveLength(1);
    const see=(bot:number,player:number)=>visibleBetween(level.obstacles,{x:a.x+bot,y:1.6,z:a.z},{x:s.x+player,y:1.6,z:s.z});
    expect(see(0,0)).toBe(false);
    // A short peek from each side starts the fight.
    expect([-1.6,-1.2,-.8,.8,1.2,1.6].some(bot=>[-2,-1.6,-1.2,1.2,1.6,2].some(player=>see(bot,player)))).toBe(true);
  });
  it('measures crosshair error with signs (positive pitch: the head is above the crosshair)',()=>{
    const e=aimError({x:0,y:1.6,z:0},{x:0,y:0,z:-1},{x:0,y:1.95,z:-10});
    expect(e.pitch).toBeGreaterThan(1.9);expect(Math.abs(e.yaw)).toBeLessThan(.01);
    expect(aimError({x:0,y:1.6,z:0},{x:0,y:0,z:-1},{x:-1,y:1.6,z:-10}).yaw).toBeGreaterThan(5);
  });

  /** Plays a scripted duel: `bad` aims low and off, strafes while firing and sprays. */
  const duel=(bad:boolean,seconds=75)=>{
    const settings=sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'duel',botMovement:'random',targetCount:1,eliminationRule:'damage',exposureEnabled:true});
    const sim=new Simulation('free','rifleA',settings);sim.running=true;
    const recorder=new ReplayRecorder(sim),spawn=sim.level!.spawn,head=new Vector3();let rounds=0;sim.onDuelRound=()=>rounds++;
    for(let i=0;i<120*seconds;i++){
      const m=sim.movement,input=emptyInput(),dx=(spawn.x-1.6)-m.position.x;
      if(Math.abs(dx)>.1)input.strafe=dx>0?1:-1;else if(bad)input.strafe=Math.floor(i/50)%2?1:-1;
      const t=sim.targets[0];
      if(t?.active){t.headPosition(head);const d=head.clone().sub(new Vector3(m.position.x,m.position.y+m.eyeHeight,m.position.z));
        sim.yaw=Math.atan2(-d.x,-d.z)+(bad?.03:0);sim.pitch=Math.atan2(d.y,Math.hypot(d.x,d.z))-(bad?.06:0);
        const sees=visibleBetween(sim.obstacles,{x:m.position.x,y:m.position.y+m.eyeHeight,z:m.position.z},head);
        if(sees&&(bad?Math.abs(dx)<1.2:Math.abs(dx)<.3&&i%10===0))input.fire=true;}
      sim.step(1/120,input);
    }
    return {sim,recorder,rounds};
  };
  it('plays continuous rounds and reports strengths for a clean player',()=>{
    const {sim,rounds}=duel(false);const record=sim.snapshot().duel!;
    expect(sim.running).toBe(true);expect(rounds).toBeGreaterThanOrEqual(8);expect(record.rounds.length).toBeGreaterThanOrEqual(8);
    // Rounds restart after the pause; the bot's style is recorded per round.
    for(let i=1;i<record.rounds.length;i++)expect(record.rounds[i].start-record.rounds[i-1].end).toBeGreaterThanOrEqual(DUEL_ROUND_PAUSE-1e-6);
    expect(record.rounds.every(r=>r.style!==null)).toBe(true);
    const a=analyzeDuel(record);
    expect(a.metrics.winRate).toBeGreaterThan(.7);expect(a.problems.find(p=>p.id==='moving'||p.id==='placement'||p.id==='height')).toBeUndefined();
    expect(a.strengths.map(s=>s.id)).toEqual(expect.arrayContaining(['placement','moving']));
  },60000);
  it('finds the habits of a poor player and turns them into drills',()=>{
    const {sim}=duel(true,150);const record=sim.snapshot().duel!,a=analyzeDuel(record),ids=a.problems.map(p=>p.id);
    expect(record.rounds.length).toBeGreaterThanOrEqual(3);
    expect(ids).toEqual(expect.arrayContaining(['moving','height']));
    expect(a.plan.length).toBeGreaterThan(0);expect(a.plan.every(p=>p.drill)).toBe(true);
    expect(a.problems.find(p=>p.id==='height')!.title).toContain('낮음');
  },120000);
  it('replays a duel session with automatic rounds exactly',async()=>{
    // Inputs only (aim is part of the recorded state, so it is not set directly): strafe out and fire.
    const settings=sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'duel',botMovement:'random',targetCount:1,eliminationRule:'damage',exposureEnabled:true});
    const sim=new Simulation('free','rifleA',settings);sim.running=true;
    const recorder=new ReplayRecorder(sim);
    // 70 s: long enough for at least one round with either gait (12.58 changed the bot pose).
    for(let i=0;i<120*70;i++){const input=emptyInput();input.strafe=Math.floor(i/90)%3===0?1:-1;input.fire=i%25<6;sim.step(1/120,input);}
    const record=sim.snapshot().duel!,recording=recorder.finish()!;
    expect(record.rounds.length).toBeGreaterThan(0);expect(recording.header.map).toBe('duel');
    expect((await new ReplayPlayer(recording).verify()).passed).toBe(true);
  },150000);
  it('renders the report with traits, problems and the plan',()=>{
    const {sim}=duel(true,60);const html=renderToStaticMarkup(<DuelReport record={sim.snapshot().duel!}/>);
    for(const text of ['1:1 결투 분석','나의 교전 스타일','문제점','개선 방향','교전 시작 조준 오차'])expect(html).toContain(text);
  },60000);
});
