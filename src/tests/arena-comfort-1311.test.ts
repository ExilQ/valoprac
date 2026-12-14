import {afterEach,describe,expect,it} from 'vitest';
import {MAP_COURSES} from '../config/mapCourses';
import {COMFORT_BANDS,COMFORT_LIGHT,arenaLight,arenaPalette} from '../config/arenaAppearance';
import {hexToOklch,loadArenaTone,relativeLuminance,resetArenaToneCache,storeArenaTone} from '../config/arenaTone';

/** 13.11 comfort background: quieter walls and sky, targets keep their contrast. */
const MAPS=['range','tactical','long','garage','site','mid','tower','multi','complex','bunny','wallbang',...MAP_COURSES.map(course=>course.id)];
const ROLES=Object.keys(COMFORT_BANDS) as (keyof typeof COMFORT_BANDS)[];
const BOT_SUIT=0x22262c;
const contrast=(a:number,b:number)=>{const x=relativeLuminance(a),y=relativeLuminance(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
const hueGap=(a:number,b:number)=>{const d=Math.abs(a-b)%360;return Math.min(d,360-d);};

afterEach(()=>{resetArenaToneCache();});
describe('13.11 comfort background tone',()=>{
 it('keeps every surface inside its lightness band and under its chroma cap',()=>{
  for(const map of MAPS){const palette=arenaPalette(map,undefined,'comfort');
   for(const role of ROLES){const {l,c}=hexToOklch(palette[role]),band=COMFORT_BANDS[role];
    expect(l,`${map} ${role}`).toBeGreaterThanOrEqual(band.lightness[0]-.005);
    expect(l,`${map} ${role}`).toBeLessThanOrEqual(band.lightness[1]+.005);
    expect(c,`${map} ${role}`).toBeLessThanOrEqual(band.chroma+.006);
   }}
 });
 it('keeps each map recognisable: hue kept and map-to-map wall order kept',()=>{
  for(const map of MAPS){const vivid=arenaPalette(map,undefined,'vivid'),comfort=arenaPalette(map,undefined,'comfort');
   for(const role of ROLES){const before=hexToOklch(vivid[role]),after=hexToOklch(comfort[role]);
    if(before.c>.03&&after.c>.02)expect(hueGap(before.h,after.h),`${map} ${role}`).toBeLessThan(12);}}
  const walls=MAPS.map(map=>[hexToOklch(arenaPalette(map,undefined,'vivid').wall).l,hexToOklch(arenaPalette(map,undefined,'comfort').wall).l]);
  for(const [a0,a1] of walls)for(const [b0,b1] of walls)if(a0>b0+.01)expect(a1).toBeGreaterThanOrEqual(b1);
 });
 it('takes the glare off the brightest walls and narrows the wall-to-band stripe',()=>{
  const brightest=Math.max(...MAPS.map(map=>hexToOklch(arenaPalette(map,undefined,'comfort').wall).l));
  const before=Math.max(...MAPS.map(map=>hexToOklch(arenaPalette(map,undefined,'vivid').wall).l));
  expect(brightest).toBeLessThan(before-.05);
  for(const map of MAPS){const vivid=arenaPalette(map,undefined,'vivid'),comfort=arenaPalette(map,undefined,'comfort');
   const stripe=(p:typeof vivid)=>hexToOklch(p.wall).l-hexToOklch(p.skirt).l;
   expect(stripe(comfort),map).toBeLessThanOrEqual(Math.max(.21,stripe(vivid)+.001));}
 });
 it('leaves the dark training bot well readable against every wall and floor',()=>{
  for(const map of MAPS){const palette=arenaPalette(map,undefined,'comfort');
   expect(contrast(BOT_SUIT,palette.wall),map).toBeGreaterThan(7);
   expect(contrast(BOT_SUIT,palette.floor),map).toBeGreaterThan(5);
   expect(contrast(BOT_SUIT,palette.cover),map).toBeGreaterThan(4);}
 });
 it('mutes the sky and softens the sun without darkening the room',()=>{
  for(const map of MAPS){const vivid=arenaLight(map,'vivid'),comfort=arenaLight(map,'comfort');
   expect(hexToOklch(comfort.horizon).l,map).toBeLessThanOrEqual(COMFORT_LIGHT.horizonLightness+.005);
   expect(hexToOklch(comfort.zenith).c,map).toBeLessThanOrEqual(hexToOklch(vivid.zenith).c*COMFORT_LIGHT.skyChroma+.006);
   expect(hexToOklch(comfort.horizon).c,map).toBeLessThanOrEqual(hexToOklch(vivid.horizon).c*COMFORT_LIGHT.skyChroma+.006);
   expect(comfort.sunIntensity).toBeLessThanOrEqual(vivid.sunIntensity);
   expect(comfort.sunIntensity).toBeGreaterThanOrEqual(COMFORT_LIGHT.minSun);
   expect(comfort.sunIntensity+comfort.ambientIntensity).toBeGreaterThan((vivid.sunIntensity+vivid.ambientIntensity)*.85);}
 });
 it('keeps the earlier look available unchanged as "vivid"',()=>{
  expect(arenaPalette('garage',undefined,'vivid')).toBe(arenaPalette('garage',undefined,'vivid'));
  expect(arenaPalette('garage',undefined,'vivid').wall).not.toBe(arenaPalette('garage',undefined,'comfort').wall);
  expect(arenaLight('ascent','vivid').sunIntensity).toBeGreaterThan(arenaLight('ascent','comfort').sunIntensity);
 });
 it('defaults to comfort and remembers the choice',()=>{
  const store=new Map<string,string>();
  Object.assign(globalThis,{localStorage:{getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>{store.set(k,v);}}});
  try{
   expect(loadArenaTone()).toBe('comfort');
   expect(storeArenaTone('vivid')).toBe(true);resetArenaToneCache();
   expect(loadArenaTone()).toBe('vivid');
   store.set('valoprac-arena-tone-v1','neon');resetArenaToneCache();
   expect(loadArenaTone()).toBe('comfort');
  }finally{delete (globalThis as {localStorage?:unknown}).localStorage;}
 });
});
