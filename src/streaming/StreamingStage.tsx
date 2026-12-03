import {NativeClientPanel} from '../ui/NativeClientPanel';
import {useEffect,useRef,useState} from 'react';
import {ArrowRight,Monitor,PlugZap,Download,RefreshCw} from 'lucide-react';
import {useApp} from '../app/store';
import {WEAPONS,WEAPON_ORDER,isGun} from '../config/weapons';
import {validateStreamingConfig,type StreamingConfig} from './config';
import {EMPTY_METRICS,type StreamMetrics} from './diagnostics';
import type {EngineState} from './protocol';
import type {EpicSession} from './EpicSession';
import type {SessionData,ShotEvent} from '../engine/types';
import {CaptureGate,requestStreamPointerLock} from './PointerCapture';
import {Crosshair} from '../components/Crosshair';
import {SettingsPanel} from '../ui/SettingsPanel';
import {RecoilReadout} from '../ui/LiveRecoil';
export function StreamingStage(){
 const host=useRef<HTMLDivElement>(null),session=useRef<EpicSession|null>(null),abort=useRef<AbortController|null>(null),capture=useRef<CaptureGate|null>(null);
 const [config,setConfig]=useState<StreamingConfig|null>(null),[status,setStatus]=useState('GPU 실행 환경 미연결'),[error,setError]=useState(''),[busy,setBusy]=useState(false),[state,setState]=useState<EngineState|null>(null),[metrics,setMetrics]=useState<StreamMetrics>({...EMPTY_METRICS}),[connected,setConnected]=useState(false),[ready,setReady]=useState(false),[menuOpen,setMenuOpen]=useState(true),[capturing,setCapturing]=useState(false),[saving,setSaving]=useState(false),[recent,setRecent]=useState<ShotEvent[]>([]);
 const settings=useApp(s=>s.settings),weapon=useApp(s=>s.weapon),mode=useApp(s=>s.mode),choose=useApp(s=>s.setWeapon),setTab=useApp(s=>s.setTab),start=useApp(s=>s.start),finish=useApp(s=>s.finish);
 useEffect(()=>{const controller=new AbortController();
   void fetch('/streaming-config.json',{signal:controller.signal,cache:'no-store'}).then(r=>{if(!r.ok)throw new Error('설정 응답 오류');
   return r.json();}).then(validateStreamingConfig).then(setConfig).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:'엔진 설정을 읽지 못했습니다.');});
  const element=host.current;if(element)capture.current=new CaptureGate(signal=>requestStreamPointerLock(element,signal),()=>document.pointerLockElement===element,()=>document.exitPointerLock());
  return()=>{controller.abort();abort.current?.abort();capture.current?.dispose();session.current?.dispose();session.current=null;};
 },[]);
 useEffect(()=>{session.current?.configure(settings,mode);},[settings,mode]);
 // The streamed Unreal staging build has no knife: stream the primary instead.
 useEffect(()=>{session.current?.selectWeapon(isGun(weapon)?weapon:useApp.getState().primaryWeapon);},[weapon]);
 useEffect(()=>{const pause=()=>{capture.current?.cancel();
   session.current?.pause();
   setMenuOpen(true);
   setCapturing(false);};
   const unlock=()=>{if(document.pointerLockElement!==host.current)pause();};
   const blur=()=>{pause();
   if(document.pointerLockElement===host.current)document.exitPointerLock();};
   const fail=()=>{pause();
   setError('마우스 잠금을 허용하지 않았습니다. 다시 시작하거나 브라우저 훈련을 선택하세요.');};
   document.addEventListener('pointerlockchange',unlock);
   document.addEventListener('pointerlockerror',fail);
   window.addEventListener('blur',blur);
   return()=>{document.removeEventListener('pointerlockchange',unlock);
   document.removeEventListener('pointerlockerror',fail);
   window.removeEventListener('blur',blur);};},[]);
 const close=()=>{capture.current?.dispose();
   abort.current?.abort();
   session.current?.dispose();
   session.current=null;
   host.current?.replaceChildren();
   setConnected(false);
   setReady(false);
   setState(null);
   setBusy(false);
   setCapturing(false);
   setSaving(false);
   setMenuOpen(true);
   setRecent([]);
   setStatus('연결 종료');};
 const save=(data:SessionData)=>{setSaving(false);capture.current?.dispose();void finish(data);};
 const connect=async()=>{if(!config||!host.current||busy)return;
   abort.current?.abort();
   session.current?.dispose();
   session.current=null;
   host.current.replaceChildren();
   const controller=new AbortController();
   abort.current=controller;
   setBusy(true);
   setConnected(false);
   setReady(false);
   setSaving(false);
   setMenuOpen(true);
   setError('');
   setState(null);
   setRecent([]);
   setMetrics({...EMPTY_METRICS});
   setStatus('독립 GPU 세션 준비 중…');
  try{const {EpicSession}=await import('./EpicSession');if(controller.signal.aborted)return;
   const current=useApp.getState();
   const s=await EpicSession.connect(config,host.current,{settings:current.settings,mode:current.mode,weapon:isGun(current.weapon)?current.weapon:current.primaryWeapon},{
    state:state=>{if(controller.signal.aborted)return;
      setState(state);
      setRecent(session.current?.controller.recorder.recentShots()??[]);
      if(state.paused||state.finished){capture.current?.dispose();
      setMenuOpen(true);}},
    status:text=>{if(!controller.signal.aborted)setStatus(text);},ready:value=>{if(controller.signal.aborted)return;setReady(value);if(!value){setMenuOpen(true);capture.current?.dispose();}},
    metrics:value=>{if(!controller.signal.aborted)setMetrics(value);},error:text=>{if(!controller.signal.aborted){setError(text);
      setSaving(false);}},finished:data=>{if(!controller.signal.aborted)save(data);}
   },controller.signal);if(controller.signal.aborted){s.dispose();return;}session.current=s;setConnected(true);
  }catch(e){if(!controller.signal.aborted){setError(e instanceof Error?e.message:'연결 오류');setStatus('연결 실패');}}finally{if(!controller.signal.aborted)setBusy(false);}
 };
 const resume=async()=>{if(!ready||!capture.current||!session.current||capturing)return;
   setError('');
   setCapturing(true);
   try{const captured=await capture.current.acquire();
   if(captured&&session.current?.resume(document.pointerLockElement===host.current))setMenuOpen(false);}catch(e){session.current?.pause();
   setError(e instanceof Error?e.message:'마우스 잠금에 실패했습니다.');}finally{setCapturing(false);}};
 const value=(v:number|null,unit:string)=>v===null?'미측정':`${v.toFixed(1)} ${unit}`;
 const last=recent.at(-1),canSave=!!state?.analytics;
 return <section className="stream-page"><header className="view-title"><p className="eyebrow">렌더링 환경과 마이그레이션</p><h1>엔진 연결 상태</h1><p>현재 기본 훈련은 브라우저에서 실행됩니다. 발소리 누적·코너 맵은 브라우저에 적용되어 있으며, 언리얼 이식은 미완료입니다. 언리얼 엔진은 높음·최고 품질용 네이티브 클라이언트로 준비하고 있으며, 클라우드 GPU 스트리밍은 입력 지연 때문에 체험용으로만 검토합니다.</p></header><NativeClientPanel/><section className="stream-panel"><h2><Monitor size={19}/> 브라우저 훈련</h2><p>밴달·팬텀·셰리프, 120Hz 이동·사격 연산, 자유 훈련과 시간제 훈련을 바로 사용할 수 있습니다.</p><button className="primary-button" onClick={()=>{setTab('training');
   start();}}>브라우저 훈련 시작 <ArrowRight size={16}/></button></section>
 <section className="stream-panel"><h2><PlugZap size={19}/> 언리얼 엔진 5.7 · 별도 GPU 스트리밍</h2><span className="stream-status" role="status">{status}</span><p>UE 소스와 공식 스트리밍 클라이언트에 사격 기록·반동 분석 연결을 추가했습니다. 실제 UE 빌드·GPU 실행과 입력 지연은 아직 검증하지 않아 운영 전환을 보류하고 있습니다.</p>
 <div className="stream-viewport"><div ref={host} className="stream-video" aria-label="언리얼 게임 영상"/>{ready&&state&&!menuOpen&&<Crosshair settings={settings} hit={!!last&&state.time-last.timestamp<.16&&['head','torso','arm','leg'].includes(last.hit)}/>}<div className="stream-overlay">{ready&&state&&!menuOpen&&settings.recoilAnalysis&&canSave&&<RecoilReadout shots={recent} spread={last?.spread.total??0} recoil={state.recoilPitch}/>}</div></div>
 {state&&<div className="stream-hud"><span>{WEAPONS[state.weapon].name} · 탄약 {state.ammo} / {state.reserve<0?'∞':state.reserve}</span><span>발사 {state.shots} · 명중 {state.hits} · 헤드샷 {state.heads} · 제거 {state.eliminations}</span><span>경과 {Math.floor(state.time)}초</span>{state.reloading&&<span>재장전 중</span>}{settings.practiceHud&&<span>명중률 {(state.hits/Math.max(1,state.shots)*100).toFixed(1)}%</span>}</div>}
 {error&&<p className="stream-error" role="alert">{error}</p>}
 <div className="stream-actions">{!connected?<button className="primary-button" disabled={!config?.enabled||busy} aria-busy={busy} onClick={()=>void connect()}>{busy?'GPU 준비 중…':config?.enabled?'독립 GPU 세션 연결':'GPU 서버 연결 필요'}</button>:<><button className="primary-button" disabled={!ready||capturing||saving||state?.finished} aria-busy={capturing} onClick={()=>void resume()}>{capturing?'마우스 잠금 확인 중…':'훈련 계속하기 · 마우스 잠금'}</button><button className="secondary-button" onClick={()=>{capture.current?.dispose();
   session.current?.pause();
   setMenuOpen(true);}}>훈련 일시정지</button><button className="secondary-button" onClick={()=>{capture.current?.dispose();
   session.current?.reconnect();}}><RefreshCw size={14}/> 다시 연결</button><button className="secondary-button" onClick={close}>저장 없이 연결 종료</button></>}{busy&&<button onClick={close}>연결 취소</button>}</div>
 {connected&&menuOpen&&<div className="stream-actions">{WEAPON_ORDER.map(id=><button className="secondary-button" disabled={!ready||saving} aria-pressed={state?.weapon===id} key={id} onClick={()=>choose(id)}>{WEAPONS[id].name}{state?.weapon===id?' · 장착 확인':''}</button>)}<button className="secondary-button" disabled={!ready||saving||state?.finished} onClick={()=>session.current?.command('resetTargets')}>표적 초기화</button><button className="secondary-button" disabled={!ready||saving||state?.finished} onClick={()=>session.current?.command('resetStats')}>통계 초기화</button><button className="primary-button" disabled={!ready||!canSave||saving} aria-busy={saving} onClick={()=>{setSaving(true);
   if(session.current?.finish()===null)setSaving(false);}}>{saving?'사격 기록 수신 중…':'훈련 종료 · 기록 저장'}</button>{!ready&&canSave&&<button className="secondary-button" onClick={()=>{const data=session.current?.partial();
   if(data)save(data);}}>연결 중단 시점의 기록 저장</button>}<details className="stream-settings"><summary>감도·그래픽·훈련 설정</summary><SettingsPanel/></details></div>}
 {connected&&!canSave&&<p className="field-note">엔진의 상세 기록 응답을 기다리고 있습니다. 이전 버전 엔진은 기록 저장·반동 분석을 지원하지 않습니다.</p>}
 <dl className="stream-diagnostics"><div><dt>네트워크 왕복</dt><dd>{value(metrics.rttMs,'밀리초')}</dd></div><div><dt>수신 지터</dt><dd>{value(metrics.jitterMs,'밀리초')}</dd></div><div><dt>패킷 손실</dt><dd>{value(metrics.packetLossPercent,'%')}</dd></div><div><dt>프레임 인코딩</dt><dd>{value(metrics.encodeMs,'밀리초')}</dd></div><div><dt>프레임 디코딩</dt><dd>{value(metrics.decodeMs,'밀리초')}</dd></div><div><dt>스트림 프레임</dt><dd>{value(metrics.fps,'프레임/초')}</dd></div></dl><p>마우스부터 실제 화면까지의 지연은 고속 촬영·센서 측정이 필요합니다. 네트워크 왕복이나 인코딩 시간으로 전체 입력 지연을 대신 표시하지 않습니다. 현재 전체 지연은 미측정입니다.</p>
 <div className="stream-actions"><button className="secondary-button" disabled={!ready} onClick={()=>session.current?.latencyTest()}>인코딩 진단 요청</button><button className="secondary-button" disabled={!connected} onClick={()=>{const b=new Blob([JSON.stringify({recordedAt:new Date().toISOString(),engine:'UE5.7',metrics,fullInputToPhotonMs:null,state},null,2)],{type:'application/json'}),u=URL.createObjectURL(b),a=document.createElement('a');
   a.href=u;
   a.download='valoprac-stream-diagnostics.json';
   a.click();
   setTimeout(()=>URL.revokeObjectURL(u),1000);}}><Download size={14}/> 진단 기록 받기</button><a href="/downloads/valoprac-unreal-source.zip">언리얼 프로젝트·서버 설정 받기</a></div>
 </section></section>;
}
