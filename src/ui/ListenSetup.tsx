import {useEffect,useRef,useState} from 'react';
import {Check,Ear,Play,Volume2} from 'lucide-react';
import {Button,Panel} from '../components/utility/Controls';
import {useApp} from '../app/store';
import type {TrainingAudio} from '../engine/audio/Audio';
import {LISTEN_QUESTIONS,LISTEN_STAGES,STAGE_NAMES,STAGE_NOTES,type ListenOptions,type ListenStage} from '../training/listen/listenTypes';
import {judgeSoundCheck,soundCheckOrder,soundCheckPassed,storeSoundCheck,type HeardSide,type Side,type SoundCheckVerdict} from '../training/listen/soundCheck';
import './listen.css';

const VERDICTS:Readonly<Record<SoundCheckVerdict,string>>={
  passed:'왼쪽과 오른쪽이 맞게 들립니다. 훈련을 시작할 수 있습니다.',
  swapped:'왼쪽과 오른쪽이 반대로 들립니다. 이어폰이나 헤드폰을 바꿔 낀 뒤 다시 확인하세요.',
  unclear:'왼쪽과 오른쪽이 구분되지 않습니다. 스피커 대신 이어폰이나 헤드폰을 쓰고, 컴퓨터의 모노 소리 설정을 끈 뒤 다시 확인하세요.',
};
/** Three footsteps five metres to one side, through the same path as every footstep in training. */
function playSide(audio:TrainingAudio,side:Side,id:number){
  audio.sync(0);audio.listener({x:0,y:1.64,z:0},0);
  for(let i=0;i<3;i++)audio.botFootstep(0,{id:id*3+i+1,timestamp:.08+i*.3,position:{x:side==='left'?-5:5,y:0,z:0},material:'concrete',radius:0,speed:0});
}

/** Four sounds, each answered with a side. */
function SoundCheck({onVerdict}:{onVerdict:(verdict:SoundCheckVerdict)=>void}){
  const settings=useApp(s=>s.settings),audio=useRef<TrainingAudio|null>(null);
  const [order,setOrder]=useState<Side[]|null>(null),[heard,setHeard]=useState<HeardSide[]>([]),[state,setState]=useState<'idle'|'busy'|'failed'>('idle');
  const live=useRef(true);
  useEffect(()=>{live.current=true;return()=>{live.current=false;audio.current?.dispose();audio.current=null;};},[]);
  const silent=settings.volume===0||settings.footstepVolume===0;
  const begin=async()=>{setState('busy');
    try{const {TrainingAudio}=await import('../engine/audio/Audio');if(!live.current)return;
      const player=audio.current??=new TrainingAudio();await player.unlock();if(!live.current)return;
      player.levels(settings);const next=soundCheckOrder();player.resetSession();setOrder(next);setHeard([]);setState('idle');playSide(player,next[0],0);}
    catch{if(live.current)setState('failed');}};
  const again=()=>{const player=audio.current;if(!player||!order)return;player.resetSession();playSide(player,order[heard.length],0);};
  const answer=(side:HeardSide)=>{const player=audio.current;if(!order||!player)return;
    const next=[...heard,side];
    if(next.length<order.length){setHeard(next);player.resetSession();playSide(player,order[next.length],0);return;}
    player.stop();player.idle();setOrder(null);setHeard([]);onVerdict(judgeSoundCheck(order,next));};
  if(!order)return <>
    <Button onClick={()=>{void begin();}} disabled={silent||state==='busy'}><Volume2 size={16} aria-hidden="true"/> <span>소리 확인 시작</span></Button>
    {silent&&<p className="field-note" role="alert">전체 음량이나 발소리 음량이 0입니다. 설정의 사운드에서 올린 뒤 확인하세요.</p>}
    {state==='failed'&&<p className="field-note" role="alert">소리를 재생하지 못했습니다. 다시 눌러 주세요.</p>}</>;
  return <div className="listen-check" role="group" aria-label="왼쪽과 오른쪽 소리 확인">
    <p aria-live="polite"><span>어느 쪽에서 들렸나요?</span> <b>{heard.length+1} / {order.length}</b></p>
    <div className="listen-check-sides"><button type="button" className="secondary-button" onClick={()=>answer('left')}>왼쪽</button>
      <button type="button" className="secondary-button" onClick={()=>answer('right')}>오른쪽</button>
      <button type="button" className="secondary-button" onClick={()=>answer('unsure')}>구분이 안 됨</button>
      <button type="button" className="listen-check-again" onClick={again}>다시 듣기</button></div>
  </div>;
}

/** 13.38 hearing drill: sound check first, then the stage. */
export function ListenSetup({onStart}:{onStart:(options:ListenOptions)=>void}){
  const [stage,setStage]=useState<ListenStage|0>(0),[passed,setPassed]=useState(()=>soundCheckPassed()),[verdict,setVerdict]=useState<SoundCheckVerdict|null>(null);
  const settle=(next:SoundCheckVerdict)=>{storeSoundCheck(next==='passed');setVerdict(next);setPassed(next==='passed');};
  return <Panel className="exercise-setup listen-setup"><h2>소리로 위치 맞히기</h2>
    <p>벽 너머에서 나는 발소리, 착지, 재장전 소리를 듣고 상대가 어디에 있는지 맞힙니다. 소리가 난 쪽을 조준해 쏘고, 숫자 키로 거리와 층을 고르세요.</p>
    <label className="practice-select">단계<select aria-label="소리 훈련 단계" value={stage} onChange={e=>setStage(Number(e.target.value) as ListenStage|0)}>
      <option value={0}>1단계부터 5단계까지 차례로</option>
      {LISTEN_STAGES.map(n=><option key={n} value={n}>{`${n}단계 · ${STAGE_NAMES[n]}`}</option>)}</select></label>
    <p className="field-note">{stage?STAGE_NOTES[stage]:'다섯 단계를 네 문제씩 풉니다. 뒤로 갈수록 어려워집니다.'}</p>
    <section className="listen-check-card" aria-label="왼쪽과 오른쪽 소리 확인">
      <h3><Ear size={17} aria-hidden="true"/> <span>시작 전 소리 확인</span>{passed&&<span className="listen-check-ok"><Check size={14} aria-hidden="true"/> <span>확인됨</span></span>}</h3>
      {verdict?<p role="status">{VERDICTS[verdict]}</p>
        :<p>{passed?'이 컴퓨터에서 일주일 안에 확인을 마쳤습니다. 이어폰을 바꿨다면 다시 확인하세요.':'이어폰이나 헤드폰을 끼고 확인하세요. 소리를 네 번 들려드리면 왼쪽인지 오른쪽인지 고르면 됩니다.'}</p>}
      <SoundCheck onVerdict={settle}/>
    </section>
    <Button onClick={()=>onStart({version:1,...(stage?{stage}:{})})} disabled={!passed}><Play size={16} fill="currentColor" aria-hidden="true"/> <span>{`${LISTEN_QUESTIONS}문제 시작`}</span></Button>
    {!passed&&<p className="field-note">소리 확인을 마치면 시작할 수 있습니다.</p>}
    <p className="field-note">앞뒤 구분은 귀 모양과 헤드폰에 따라 달라집니다. 그래서 앞뒤를 바꿔 들은 횟수는 총점에 넣지 않고 따로 보여 드립니다.</p>
  </Panel>;
}
