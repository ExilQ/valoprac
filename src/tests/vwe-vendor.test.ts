import {createHash} from 'node:crypto';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {join,relative} from 'node:path';
import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {Movement} from '../engine/movement/Movement';

// 13.13: packages/vwe-physics is VWE-physics vendored by scripts/sync-vwe-physics.mjs.
// Edits go to the VWE-physics repository and come back through the script.
const root='packages/vwe-physics';
const source=JSON.parse(readFileSync(join(root,'SOURCE.json'),'utf8')) as {repository:string;commit:string;files:Record<string,string>};

describe('vendored VWE-physics',()=>{
 it('matches SOURCE.json file for file (no hand edits)',()=>{
  const found:Record<string,string>={};
  const walk=(dir:string)=>{for(const name of readdirSync(dir).sort()){const p=join(dir,name);
   if(statSync(p).isDirectory())walk(p);else if(name!=='SOURCE.json')found[relative(root,p).split('\\').join('/')]=createHash('sha256').update(readFileSync(p)).digest('hex');}};
  walk(root);
  expect(source.repository).toBe('ExilQ/VWE-physics');expect(source.commit).toMatch(/^[0-9a-f]{40}$/);
  expect(found).toEqual(source.files);
 });
 it('movement keeps three.js vectors on the valoprac side',()=>{
  const m=new Movement();
  for(const v of [m.position,m.previous,m.velocity,m.previousVelocity,m.acceleration,m.desiredDirection,m.airAcceleration,m.groundNormal])expect(v).toBeInstanceOf(Vector3);
  expect(m.position.toArray()).toEqual([0,0,5]);
 });
});
