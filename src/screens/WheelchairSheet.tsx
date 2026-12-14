// V6.6 輪椅機邊交接畫面（Issue #16）：貼行李條 → 換乘航空公司輪椅（推往空橋＝登機）→ 交接自有輪椅
// 狀態與規則在 wheelchair.ts、流程在 Game.tsx；這裡只負責畫面與操作。
// 素材：Milu FMB-issue16-wheelchair（自有輪椅空／貼條、航空公司輪椅、推往空橋、機邊同事接手）＋ v5 阿公與協助人員。
// 版型沿用娃娃車機邊托運（st-*），按鈕文字都在介面裡、不做進圖檔。
import React, { useRef } from 'react';
import type { Pax } from '../types';
import { Img, staffKey } from '../art/Sprites';
import { useFocusTrap } from '../focusTrap';
import { wheelchairSteps, wheelchairHint, wheelchairCoach, type WheelchairState } from '../wheelchair';

export function WheelchairSheet({ st, pax, staff, paused, crewBusy, crewEta, onTag, onTransfer, onReceive }: {
  st: WheelchairState; pax: Pax; staff: 'f' | 'm'; paused: boolean;
  /** 機邊同事忙碌的原因（找人中等）；null＝有空 */
  crewBusy: string | null; crewEta: number;
  onTag: () => void; onTransfer: () => void; onReceive: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box, 'open', '.wc-target', !paused);
  const steps = wheelchairSteps(st);
  const senpai: 'f' | 'm' = staff === 'm' ? 'f' : 'm';
  const pushing = st.anim === 'push';
  const receiving = st.stage === 'receive' || st.stage === 'done';
  const busy = crewBusy !== null && !st.teach;
  return (
    <>
      <div className="st-veil" aria-hidden="true" />
      <div className={`st-sheet wc-sheet ${st.teach ? 'teach' : ''}`} role="dialog" aria-modal="true" aria-labelledby="wc-title" ref={box}>
        <div className="st-head">
          <div>
            <div className="st-kicker">登機門作業・{pax.name}</div>
            <div className="st-title" id="wc-title">機邊托運｜輪椅協助</div>
          </div>
          <span className={`st-badge ${st.teach ? 'teach' : 'live'}`}>{st.teach ? '教學・倒數暫停' : '倒數進行中'}</span>
        </div>
        <ol className="st-steps">
          {steps.map((s, i) => <li key={i} className={`${s.done ? 'done' : ''} ${s.cur ? 'cur' : ''}`} aria-current={s.cur ? 'step' : undefined}><i>{s.done ? '✓' : i + 1}</i>{s.label}</li>)}
        </ol>
        <div className="st-stage wc-stage">
          {/* 左：旅客（換乘時點這裡）。換乘後顯示協助人員推往空橋 */}
          <button type="button" className={`wc-pane wc-pax ${st.stage === 'transfer' ? 'wc-target ready' : ''}`}
            disabled={st.stage !== 'transfer'} onClick={onTransfer}
            aria-label={st.stage === 'transfer' ? `${pax.name}：點一下換乘航空公司輪椅` : st.boarded ? `${pax.name}已由協助人員推往空橋（已登機）` : `${pax.name}坐在自己的輪椅上等候（先貼行李條）`}>
            <span className="wc-fig">
              {st.boarded
                ? <Img k="wc_to_bridge" className={`wc-img wc-bridge ${pushing ? 'wc-go' : ''}`} />
                : <Img k="v5_pax_accessibility" className="wc-img" />}
              {st.stage === 'transfer' && <Img k="wc_airline_empty" className="wc-airline" />}
            </span>
            <span className="wc-cap">{st.boarded ? '✓ 已推往空橋・已登機' : st.stage === 'transfer' ? '點旅客換乘' : '旅客在自己的輪椅上等候'}</span>
          </button>
          {/* 右：自有輪椅（貼條時點這裡）；教學中換乘後換成機邊同事「交接輪椅」 */}
          {!receiving ? (
            <button type="button" className={`wc-pane wc-chair ${st.stage === 'tag' ? 'wc-target ready' : ''}`}
              disabled={st.stage !== 'tag'} onClick={onTag}
              aria-label={st.stage === 'tag' ? '旅客自己的輪椅：點一下貼上行李條' : '旅客自己的輪椅：已貼行李條，等候托運'}>
              <span className="wc-fig"><Img k={st.tagged ? 'wc_personal_tagged' : 'wc_personal_empty'} className="wc-img" /></span>
              <span className="wc-cap">{st.tagged ? '✓ 已貼行李條' : '點輪椅貼行李條'}</span>
            </button>
          ) : (
            <button type="button" className={`wc-pane wc-crew ${!st.chairDone && !busy ? 'wc-target ready' : ''} ${busy && !st.chairDone ? 'away' : ''}`}
              disabled={st.chairDone || busy || pushing} onClick={onReceive}
              aria-label={st.chairDone ? '輪椅交接完成' : busy ? `機邊同事${crewBusy}，約 ${crewEta} 秒後回來` : '交接輪椅：請機邊同事接收旅客自己的輪椅'}>
              <span className="wc-fig">
                {st.chairDone ? <Img k="wc_ramp_handoff" className="wc-img wc-go" /> : (<>
                  <Img k="wc_personal_tagged" className="wc-img wc-chair-wait" />
                  <Img k="stroller_ramp_staff" className="wc-staff" />
                </>)}
              </span>
              <span className="wc-cap">{st.chairDone ? '✓ 輪椅交接完成' : busy ? `同事${crewBusy}・約 ${crewEta} 秒` : '交接輪椅'}</span>
            </button>
          )}
        </div>
        <div className="st-hint wc-hint" aria-live="polite">{wheelchairHint(st, busy ? crewBusy : null)}</div>
        {st.teach && (
          <div className="st-coach" role="status">
            <Img k={staffKey(senpai)} className="st-coach-ava" />
            <p><b>前輩：</b>{wheelchairCoach(st)}</p>
          </div>
        )}
      </div>
    </>
  );
}
