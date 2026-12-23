import React, { useEffect, useRef } from 'react';
import { Img } from '../art/Sprites';
import {
  CREW_STATUS,
  NO_SHOW,
  SEARCH_METHODS,
  crewEta,
  crewIdle,
  formatClueText,
  type Clue,
  type CrewTask,
  type SearchMethodId,
} from '../noShow';
import { FINAL_CALL } from '../finalCall';
import { useFocusTrap } from '../focusTrap';

export interface SearchPanelProps {
  clue: Clue;
  paxName: string;
  paxSeat: string;
  crew: CrewTask;
  t: number;
  rpg: number;
  remainSec: number;
  canDispatchOk: boolean;
  dispatchBlockText?: string;
  canReannounceOk: boolean;
  reannounceLeft: number;
  reannounceReason?: string;
  reannounceWaitSec?: number;
  paused: boolean;
  onSelectMethod: (method: SearchMethodId) => void;
  onReannounce: () => void;
  onClose: () => void;
}

export function SearchPanel(p: SearchPanelProps) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, 0, '[data-autofocus]', !p.paused);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !p.paused) {
        e.preventDefault();
        p.onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [p.paused, p.onClose]);

  const idle = crewIdle(p.crew);
  const busyEta = idle ? 0 : crewEta(p.crew, p.t, p.rpg);
  const tight = p.remainSec < NO_SHOW.DISPATCH_COST + NO_SHOW.OPTIMAL_SEARCH_SEC + FINAL_CALL.ARRIVE_CUTOFF;
  const odds =
    `選對：${NO_SHOW.DISPATCH_COST + NO_SHOW.OPTIMAL_SEARCH_SEC} 秒・找到率 ${Math.round(NO_SHOW.OPTIMAL_FOUND_RATE * 100)}%` +
    `｜選錯：${NO_SHOW.DISPATCH_COST + NO_SHOW.NON_OPTIMAL_SEARCH_SEC} 秒・找到率 ${Math.round(NO_SHOW.NON_OPTIMAL_FOUND_RATE * 100)}%`;

  return (
    <>
      <div className="sp-veil" onClick={p.onClose} aria-hidden="true" />
      <div className="sp-sheet" ref={ref} role="dialog" aria-modal="true" aria-label="協尋未到旅客">
        <div className="sp-head">
          <div className="sp-title-wrap">
            <Img k="fc_clue" className="sp-ic" />
            <h2 className="sp-title">協尋未到旅客</h2>
            <span className="sp-pax">{p.paxName}・{p.paxSeat}</span>
          </div>
          <span className={`sp-crew ${idle ? 'idle' : 'busy'}`} role="status">
            <Img k="fc_staff_busy" className="sp-ic sm" />
            {idle ? '機邊同事：可派遣' : `同事${CREW_STATUS[p.crew.kind]}・約 ${busyEta} 秒`}
          </span>
          <button type="button" className="sp-close" onClick={p.onClose} aria-label="關閉協尋面板">×</button>
        </div>

        <div className="sp-clue">
          <div className="sp-clue-row">
            <b className="sp-badge">協尋線索</b>
            <span className="sp-clue-txt">{formatClueText(p.clue.text, p.paxName)}</span>
          </div>
          <div className="sp-clue-sub">
            {tight
              ? <><span className="sp-odds">剩餘時間緊迫｜{odds}。</span><span className="sp-note">找到後仍要掃證。</span></>
              : <><span className="sp-odds">{odds}。</span><span className="sp-note">每班限選 1 次協尋，倒數繼續。</span></>}
          </div>
        </div>

        <div className="sp-methods" role="group" aria-label="選擇協尋方法">
          <div className="sp-grid">
            {SEARCH_METHODS.map((m, idx) => (
              <button
                key={m.id}
                type="button"
                className="sp-opt"
                data-method={m.id}
                data-autofocus={idx === 0 && p.canDispatchOk ? '' : undefined}
                disabled={!p.canDispatchOk}
                onClick={() => p.onSelectMethod(m.id)}
              >
                <span className="sp-opt-name">{m.label}</span>
                <span className="sp-opt-hint">{m.hint}</span>
                <span className="sp-opt-meta">
                  {p.canDispatchOk
                    ? `耗時 ${NO_SHOW.DISPATCH_COST + NO_SHOW.OPTIMAL_SEARCH_SEC}～${NO_SHOW.DISPATCH_COST + NO_SHOW.NON_OPTIMAL_SEARCH_SEC} 秒・機邊同事`
                    : (p.dispatchBlockText ?? `同事${CREW_STATUS[p.crew.kind]}`)}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="sp-foot">
          <div className="sp-foot-info">
            <b>第 5 種方式：再次廣播</b>
            <span>
              {p.canReannounceOk
                ? `剩 ${p.reannounceLeft} 次・耗時 ${FINAL_CALL.COST} 秒・同事忙碌時仍可用`
                : `${p.reannounceReason ?? '目前無法廣播'}${p.reannounceWaitSec ? `（${p.reannounceWaitSec} 秒）` : ''}`}
            </span>
          </div>
          <button
            type="button"
            className="sp-call"
            data-autofocus={!p.canDispatchOk && p.canReannounceOk ? '' : undefined}
            disabled={!p.canReannounceOk}
            onClick={p.onReannounce}
          >
            再次廣播<small>剩 {p.reannounceLeft} 次</small>
          </button>
        </div>
      </div>
    </>
  );
}
