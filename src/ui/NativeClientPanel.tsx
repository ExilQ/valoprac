import {Download,Cpu,ArrowUpRight} from 'lucide-react';
import {useApp} from '../app/store';
import {downloadNativeProfile,nativeProfile} from '../config/nativeProfile';
import {entries} from './patchNotesData';

/**
 * 12.50 Unreal Engine tier for High/Ultra users. The native Windows client
 * renders locally, so it adds no streaming latency; the browser hands over the
 * training profile (map, weapon, sensitivity, quality). The client is not
 * distributed until it has been built and verified — this panel says so.
 */
export const NATIVE_CLIENT_STATUS='build-pending' as const;
export function NativeClientPanel({compact=false}:{compact?:boolean}){
  const settings=useApp(x=>x.settings),weapon=useApp(x=>x.weapon),setTab=useApp(x=>x.setTab);
  const exportProfile=()=>downloadNativeProfile(nativeProfile(settings,weapon,entries[0]?.version??'unknown'));
  return <section className={`settings-card native-client${compact?' compact':''}`} aria-label="언리얼 엔진 네이티브 클라이언트">
    {/* Level 2 on the Unreal page (directly under its h1), 3 inside graphics settings; the h3 tag keeps the card styling. */}
    <h3 aria-level={compact?3:2}><Cpu size={18} aria-hidden="true"/> 언리얼 엔진 5 · 네이티브 클라이언트 <span className="status-badge">빌드 준비 중</span></h3>
    <p>높음·최고 품질을 위한 Windows용 언리얼 엔진 클라이언트입니다. 내 컴퓨터의 그래픽카드로 직접 그리므로 스트리밍 지연이 없고, 브라우저와 같은 맵·무기 값·감도로 훈련합니다. 높음은 TSR과 고해상도 그림자, 최고는 루멘 전역 조명과 가상 그림자 맵을 사용합니다.</p>
    <p className="field-note">아직 실제 언리얼 빌드와 하드웨어 검증을 마치지 않아 다운로드는 열려 있지 않습니다. 지금은 훈련 프로필만 미리 내보낼 수 있으며, 브라우저 훈련은 그대로 사용할 수 있습니다.</p>
    <div className="native-client-actions">
      <button type="button" className="secondary-button" onClick={exportProfile}><Download size={16} aria-hidden="true"/> 훈련 프로필 내보내기</button>
      {compact&&<button type="button" className="text-button" onClick={()=>setTab('stream')}>렌더링 환경 자세히 <ArrowUpRight size={14} aria-hidden="true"/></button>}
    </div>
  </section>;
}
