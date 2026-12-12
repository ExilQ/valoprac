import {describe,expect,it} from 'vitest';
import {parseStoredBenchmark} from '../engine/rendering/storedBenchmark';
import {parsePrecisionSelection} from '../aim/ui/PrecisionProtocol';
const valid={refreshHz:144,targetMs:6.94,width:1920,height:1080,measuredAt:1,recommended:'high',gpu:null,
 results:[{preset:'minimum',medianMs:2,p90Ms:3,fps:400,completed:true},{preset:'ultra',medianMs:Infinity,p90Ms:Infinity,fps:0,completed:false}]};
describe('stored graphics benchmark',()=>{
 it('keeps a well-formed result',()=>{
  const out=parseStoredBenchmark(JSON.parse(JSON.stringify(valid)));
  expect(out?.recommended).toBe('high');
  expect(out?.results).toHaveLength(2);
  expect(Number.isNaN(out!.results[1].p90Ms)).toBe(true);
 });
 it('drops malformed or foreign data instead of rendering it',()=>{
  for(const bad of [{},[],'x',7,null,{...valid,results:'no'},{...valid,results:[]},{...valid,recommended:'toString'},
   {...valid,width:'1920'},{...valid,results:[{preset:'epic',fps:1,completed:true}]},{...valid,results:[null]}])
   expect(parseStoredBenchmark(bad)).toBeNull();
 });
});
describe('stored precision selection',()=>{
 it('rejects inherited object keys as a mode',()=>{
  for(const mode of ['toString','constructor','__proto__','hasOwnProperty',5,null])
   expect(parsePrecisionSelection({mode}).mode).toBe('quick');
  expect(parsePrecisionSelection({mode:'longitudinal'}).mode).toBe('longitudinal');
 });
 it('keeps only string protocol ids',()=>{
  const out=parsePrecisionSelection(JSON.parse('{"ids":{"a":"p-1","b":{"x":1},"c":3,"__proto__":"p"}}'));
  expect(out.ids.a).toBe('p-1');expect(out.ids.b).toBeUndefined();expect(out.ids.c).toBeUndefined();
  expect(Object.getPrototypeOf(out.ids)).toBe(Object.prototype);
  for(const raw of [null,'x',[],{ids:[1,2]}])expect(parsePrecisionSelection(raw)).toEqual({mode:'quick',ids:{}});
 });
});
