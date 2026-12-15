// V6.4 機邊托運畫面（Issue #13）：貼行李條 → 長按套大袋 → 交給機邊同事
// 狀態與規則在 stroller.ts、流程在 Game.tsx；這裡只負責畫面、觸控與鍵盤操作。
import React, { useRef } from 'react';
import type { Pax } from '../types';
import { Img, staffKey } from '../art/Sprites';
import { useFocusTrap } from '../focusTrap';
import { strollerSteps, strollerHint, strollerCoach, WRAP_PHASES, type StrollerState } from '../stroller';

// 素材座標（manifest.json）：車與袋子共用 512×548 畫布、地面基準線 y=530；行李條 224×224，掛點 (36,42)
const CANVAS_W = 512, CANVAS_H = 548;
const VIS_TOP = 50, VIS_BOTTOM = 530;               // 車／袋子可見範圍（Issue #41：套袋由下往上揭露）
const TAG = { w: 224, h: 224, ax: 36, ay: 42, scale: 0.6 };
const TAG_ON_CAR = { x: 122, y: 113 };               // 把手掛點
const TAG_ON_BAG = { x: 142, y: 112 };               // 袋口掛點
const tagStyle = (a: { x: number; y: number }): React.CSSProperties => ({
  left: `${((a.x - TAG.ax * TAG.scale) / CANVAS_W) * 100}%`,
  top: `${((a.y - TAG.ay * TAG.scale) / CANVAS_H) * 100}%`,
  width: `${((TAG.w * TAG.scale) / CANVAS_W) * 100}%`,
});
const SOFT = 0.7; // 揭露邊緣柔化（% 畫布高，約 2–4px）
const maskStyle = (g: string): React.CSSProperties => ({ maskImage: g, WebkitMaskImage: g });

export function StrollerSheet({ st, pax, staff, paused, slipped, wobble, onTap, onHoldStart, onHoldEnd, onHandover, crewAwaySec = null, crewAwayLabel = '找人中' }: {
  st: StrollerState; pax: Pax; staff: 'f' | 'm'; paused: boolean; slipped: boolean; /** 套到一半晃一下：每次都是新的 uiId（Issue #38），空字串＝不晃 */ wobble: string;
  onTap: () => void; onHoldStart: (src: 'pointer' | 'key') => void; onHoldEnd: (by?: 'pointer' | 'any') => void; onHandover: () => void;
  /** V6.5：機邊同事去找人了（共用人力），還要幾秒回來；null＝在場 */
  crewAwaySec?: number | null;
  /** 同事忙碌的原因（找人中等），與秒數一起顯示 */
  crewAwayLabel?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  // 開啟時焦點在娃娃車；不在階段切換時自動移到同事（避免按住空白鍵套袋、放開時直接觸發交接）
  useFocusTrap(box, 'open', '.st-cart', !paused);
  const steps = strollerSteps(st);
  const bagged = st.stage === 'handover' || st.stage === 'leaving';
  const cut = ((VIS_BOTTOM - st.wrap * (VIS_BOTTOM - VIS_TOP)) / CANVAS_H) * 100; // 袋子的上緣：從地面往上升
  const pct = Math.round((bagged ? 1 : st.wrap) * 100);
  const senpai: 'f' | 'm' = staff === 'm' ? 'f' : 'm';
  const isKey = (e: React.KeyboardEvent) => e.key === ' ' || e.key === 'Enter';
  // 觸控按下時瀏覽器會把手指「鎖」在按下的按鈕上（implicit pointer capture），手指滑出去也不會觸發 pointerleave，
  // 所以每次移動都自己檢查是否還在娃娃車按鈕範圍內；滑出就歸零（行李條保留），滑回來要重新按才會開始。
  const outside = (e: React.PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  const cartLabel = st.stage === 'tag' ? '娃娃車：按一下貼上行李條'
    : st.stage === 'wrap' ? `娃娃車：按住約 3 秒套上大袋（可按住空白鍵或 Enter），目前 ${pct}%`
    : '娃娃車已套好大袋';

  return (
    <>
      <div className="st-veil" aria-hidden="true" />
      <div className={`st-sheet ${st.teach ? 'teach' : ''}`} role="dialog" aria-modal="true" aria-labelledby="st-title" ref={box}>
        <div className="st-head">
          <div>
            <div className="st-kicker">登機門作業・{pax.name}的娃娃車</div>
            <div className="st-title" id="st-title">機邊托運</div>
          </div>
          <span className={`st-badge ${st.teach ? 'teach' : 'live'}`}>{st.teach ? '教學・倒數暫停' : '倒數進行中'}</span>
        </div>
        <ol className="st-steps">
          {steps.map((s, i) => <li key={i} className={`${s.done ? 'done' : ''} ${s.cur ? 'cur' : ''}`} aria-current={s.cur ? 'step' : undefined}><i>{s.done ? '✓' : i + 1}</i>{s.label}</li>)}
        </ol>
        <div className="st-stage">
          <div className="st-main">
            <div className={`st-prog ${st.stage === 'tag' ? 'idle' : ''} ${bagged ? 'full' : ''}`} role="progressbar" aria-label="套袋進度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
              <i style={{ width: `${pct}%` }} />
            </div>
            {st.stage === 'wrap' && (
              <div className="st-phases" aria-hidden="true">
                {WRAP_PHASES.map((ph, i) => { const from = i === 0 ? 0 : WRAP_PHASES[i - 1].until; return <span key={ph.label} className={st.wrap >= ph.until ? 'done' : st.wrap > from ? 'cur' : ''}>{ph.label}</span>; })}
              </div>
            )}
            <button type="button" className={`st-cart stage-${st.stage} ${st.stage === 'tag' || st.stage === 'wrap' ? 'st-target' : ''}`}
              aria-label={cartLabel} aria-disabled={bagged}
              onClick={() => { if (st.stage === 'tag') onTap(); }}
              onPointerDown={(e) => { if (st.stage === 'wrap' && e.button === 0) { e.preventDefault(); onHoldStart('pointer'); } }}
              // 滑鼠／觸控事件只結束由滑鼠／觸控開始的長按（鍵盤按住時滑鼠飄走不會中斷）
              onPointerMove={(e) => { if (st.stage === 'wrap' && outside(e)) onHoldEnd('pointer'); }}
              onPointerUp={() => onHoldEnd('pointer')} onPointerLeave={() => onHoldEnd('pointer')}
              onPointerCancel={() => onHoldEnd('pointer')} onLostPointerCapture={() => onHoldEnd('pointer')}
              onKeyDown={(e) => {
                if (isKey(e) && st.stage === 'wrap') { e.preventDefault(); if (!e.repeat) onHoldStart('key'); }
                else if (e.key === 'Escape') onHoldEnd('any');
              }}
              onKeyUp={(e) => { if (isKey(e) && st.stage === 'wrap') { e.preventDefault(); onHoldEnd('any'); } }}
              onBlur={() => onHoldEnd('any')}
              onContextMenu={(e) => e.preventDefault()}>
              <span key={wobble || 'wobble-0'} className={`st-cartbox ${wobble ? 'st-wobble' : ''} ${st.stage === 'leaving' ? 'st-go' : ''}`}>
                {!bagged && <Img k="stroller_empty" className="st-car" style={st.wrap > 0 ? maskStyle(`linear-gradient(to bottom, #000 ${cut - SOFT}%, transparent ${cut + SOFT}%)`) : undefined} />}
                {(bagged || st.wrap > 0) && <Img k="stroller_bagged" className="st-bag" style={bagged ? undefined : maskStyle(`linear-gradient(to bottom, transparent ${cut - SOFT}%, #000 ${cut + SOFT}%)`)} />}
                {st.tagged && <Img k="stroller_bag_tag" className="st-tag" style={tagStyle(bagged ? TAG_ON_BAG : TAG_ON_CAR)} />}
              </span>
              {st.stage === 'tag' && <span className="st-tap">點一下</span>}
              {st.stage === 'wrap' && <span className="st-tap hold">{st.wrap > 0 ? '按住中…' : '按住'}</span>}
              {bagged && <span className="st-done-chip">✓ 已套袋</span>}
            </button>
            <div className="st-hint" aria-live="polite">
              {slipped && st.stage === 'wrap' ? <b className="st-slip">手放開了，進度歸零（行李條還在），再按住一次</b> : strollerHint(st)}
              {st.stage === 'leaving' && <span className="st-thanks">{pax.name}：「謝謝！」</span>}
            </div>
          </div>
          <div className="st-side">
            <button type="button" className={`st-staff ${st.stage === 'handover' && crewAwaySec === null ? 'ready st-target' : ''} ${st.stage === 'leaving' ? 'st-take' : ''} ${crewAwaySec !== null && st.stage !== 'leaving' ? 'away' : ''}`}
              disabled={st.stage !== 'handover' || crewAwaySec !== null} onClick={onHandover}
              aria-label={crewAwaySec !== null && st.stage !== 'leaving' ? `機邊同事${crewAwayLabel}，約 ${crewAwaySec} 秒後回來` : st.stage === 'handover' ? '交給機邊同事：接收娃娃車' : '機邊同事（套好袋後才能交接）'}>
              <span className="st-staff-fig">
                <Img k="stroller_ramp_staff" className="st-staff-img" />
                {st.stage === 'handover' && crewAwaySec === null && <span className="st-staff-say" aria-hidden="true">我來接收娃娃車！</span>}
              </span>
              <span className="st-give">{st.stage === 'leaving' ? '已交接' : crewAwaySec !== null ? `同事${crewAwayLabel}・約 ${crewAwaySec} 秒` : '交給機邊同事'}</span>
            </button>
          </div>
        </div>
        {st.teach && (
          <div className={`st-coach ${slipped && st.stage === 'wrap' ? 'bad' : ''}`} role="status">
            <Img k={staffKey(senpai)} className="st-coach-ava" />
            <p><b>前輩：</b>{strollerCoach(st, slipped && st.stage === 'wrap')}</p>
          </div>
        )}
      </div>
    </>
  );
}
