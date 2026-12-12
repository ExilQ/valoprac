import {afterEach,describe,expect,it,vi} from 'vitest';
import {TrainingAudio} from '../engine/audio/Audio';
class WorkerMock{static live=new Set<WorkerMock>();onmessage:((e:MessageEvent)=>void)|null=null;onerror:(()=>void)|null=null;terminated=false;
 constructor(){WorkerMock.live.add(this);}postMessage(){}terminate(){this.terminated=true;WorkerMock.live.delete(this);}}
afterEach(()=>{vi.unstubAllGlobals();WorkerMock.live.clear();});
describe('sound rendering workers',()=>{
 it('are all terminated when the training audio is disposed mid-render',()=>{
  vi.stubGlobal('Worker',WorkerMock);
  const audio=new TrainingAudio();
  audio.prefetch('rifleA','indoor' as never);audio.prefetchGun('classic');audio.prefetchGun('odin');
  expect(WorkerMock.live.size).toBe(3);
  audio.dispose();
  expect(WorkerMock.live.size).toBe(0);
  audio.prefetchGun('sheriff');
  expect(WorkerMock.live.size).toBe(0);
 });
 it('forget a gun worker once it reports done',()=>{
  vi.stubGlobal('Worker',WorkerMock);
  const audio=new TrainingAudio();audio.prefetchGun('classic');
  const [w]=[...WorkerMock.live];w.onmessage?.({data:{done:true}} as MessageEvent);
  expect(WorkerMock.live.size).toBe(0);
  audio.prefetchGun('classic');expect(WorkerMock.live.size).toBe(1);audio.dispose();expect(WorkerMock.live.size).toBe(0);
 });
});
