import type {GraphicsPreset} from '../types';
import type {GraphicsCapabilities} from './GraphicsCapabilities';
import type {GraphicsBenchmarkResult,PresetMeasurement} from './graphicsBenchmark';

const PRESETS:readonly string[]=['minimum','low','medium','high','ultra'];
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const isPreset=(v:unknown):v is GraphicsPreset=>typeof v==='string'&&PRESETS.includes(v);
/** Validate a benchmark result read back from storage; anything malformed or
 * from another schema is dropped so the panel never renders broken data. */
export function parseStoredBenchmark(value:unknown):GraphicsBenchmarkResult|null{
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const v=value as Record<string,unknown>;
  if(![v.refreshHz,v.targetMs,v.width,v.height,v.measuredAt].every(finite)||!isPreset(v.recommended))return null;
  if(!Array.isArray(v.results)||v.results.length===0||v.results.length>PRESETS.length)return null;
  const results:PresetMeasurement[]=[];
  for(const row of v.results as unknown[]){
    if(!row||typeof row!=='object')return null;
    const r=row as Record<string,unknown>;
    if(!isPreset(r.preset)||typeof r.completed!=='boolean'||!finite(r.fps))return null;
    const num=(x:unknown)=>finite(x)?x:Number.NaN;
    results.push({preset:r.preset,medianMs:num(r.medianMs),p90Ms:num(r.p90Ms),fps:r.fps,completed:r.completed});
  }
  const gpu=v.gpu&&typeof v.gpu==='object'&&!Array.isArray(v.gpu)?v.gpu as GraphicsCapabilities:null;
  return {refreshHz:v.refreshHz as number,targetMs:v.targetMs as number,width:v.width as number,height:v.height as number,
    gpu,results,recommended:v.recommended,measuredAt:v.measuredAt as number};
}
