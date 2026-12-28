import {existsSync,readFileSync,statSync} from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';
import {describe,expect,it} from 'vitest';
import {LEVEL_IDS} from '../config/tactical';
import {MAP_COURSES} from '../config/mapCourses';
import {arenaCapturePosition} from '../engine/rendering/UnrealLook';
import {levelFor} from '../engine/tactical/levels';
import {shipped} from './liteAssets';
import {hasMapPicture,mapPicturePath,MapPicture} from '../ui/MapPicture';

const read=(path:string)=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');
const maps=['range','complex','bunny','wallbang',...LEVEL_IDS,...MAP_COURSES.map(course=>course.id)];

describe('map pictures',()=>{
 it.skipIf(!shipped('public/map-pictures'))('exist in both sizes for every map that shows one, and stay light',()=>{
  for(const map of maps)if(hasMapPicture(map))for(const [small,limit] of [[false,260_000],[true,45_000]] as const){
   const file=new URL('../../public'+mapPicturePath(map,small),import.meta.url);
   expect(existsSync(file),file.pathname).toBe(true);expect(statSync(file).size,file.pathname).toBeLessThan(limit);
  }
 });
 it('give no layout away in the hearing room, and leave a plain field there',()=>{
  expect(renderToStaticMarkup(<MapPicture map="listen"/>)).not.toContain('<img');
  expect(renderToStaticMarkup(<MapPicture map="ascent"/>)).toContain('src="/map-pictures/ascent-small.webp"');
 });
});

describe('reflection capture',()=>{
 it('never stands exactly in a centre plane of the map, where edge-on faces shade to NaN',()=>{
  const [x,z,width,depth]=levelFor('complex')!.bounds,position=arenaCapturePosition([x,z,width,depth]);
  expect(Math.abs(position.x-(x+width/2))).toBeGreaterThan(.05);
  expect(Math.abs(position.z-(z+depth/2))).toBeGreaterThan(.05);
  expect(position.x).toBeGreaterThan(x);expect(position.x).toBeLessThan(x+width);
 });
});

describe('fonts',()=>{
 it.skipIf(!shipped('public/fonts'))('come from this site as files, because the content policy allows no other source',()=>{
  const css=read('src/ui/fonts/fonts.css'),files=[...css.matchAll(/url\(([^)]+)\)/g)].map(match=>match[1]);
  expect(files.length).toBeGreaterThan(90);
  for(const file of files){
   expect(file.startsWith('/fonts/')).toBe(true);
   expect(existsSync(new URL('../../public'+file,import.meta.url)),file).toBe(true);
  }
  for(const licence of ['Pretendard','BarlowCondensed'])expect(existsSync(new URL(`../../public/licenses/${licence}-OFL.txt`,import.meta.url))).toBe(true);
 });
});

describe('text over a picture',()=>{
 it('is light in both themes, on a dark scrim',()=>{
  const css=read('src/ui/gameLook.css');
  expect(css).toMatch(/\.map-hero \.training-brief-title\{[^}]*color:var\(--hero-ink\)/);
  expect(css).toMatch(/\.map-hero \.training-brief-description\{[^}]*color:var\(--hero-muted\)/);
 });
});
