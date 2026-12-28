// 13.57 lighter and faster: a finished training joins the history in memory instead of reading all of it again.
import {describe,expect,it} from 'vitest';
import type {SessionData} from '../engine/types';
import {withSession} from '../storage/history';

const session=(id:string,createdAt:number,shots=1)=>({id,createdAt,shots:Array.from({length:shots},()=>({})),kills:[],reactions:[],replay:shots?{}:undefined}) as unknown as SessionData;

describe('13.57 history in memory',()=>{
 it('puts the new result where loadHistory would, keeps each id once and keeps the limits',()=>{
  const old=[session('c',30),session('b',20),session('a',10)];
  const next=withSession(old,session('d',40),{sessions:3,detailed:2});
  expect(next.map(s=>s.id)).toEqual(['d','c','b']);
  // Only the two newest keep their shots and replay, as prune leaves them in the database.
  expect(next.map(s=>s.shots.length)).toEqual([1,1,0]);expect(next[2].replay).toBeUndefined();
  expect(withSession(next,session('c',30,2)).filter(s=>s.id==='c')).toHaveLength(1);
  expect(old.map(s=>s.shots.length)).toEqual([1,1,1]);
 });
});
