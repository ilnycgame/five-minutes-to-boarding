// V6.5 已關門・未登機名單（Issue #15，紐約）：查托運 → 沒有托運就拉掉、有托運就派機邊同事卸載
// 規則在 noShow.ts、流程在 Game.tsx；這裡只負責畫面與操作。
import React, { useRef } from 'react';
import { useFocusTrap } from '../focusTrap';
import { NO_SHOW, rowDone, delayPenalty, type CrewTask, type GateClose, type CloseRow } from '../noShow';

const STATUS: Record<CloseRow['status'], string> = { open: '待處理', queued: '排隊等卸載', offloading: '卸載中', offloaded: '行李已卸下・已拉客', pulled: '已拉掉' };

export function GateClosePanel({ close, crew, paused, msg, now, onCheck, onAct }: {
  close: GateClose; crew: CrewTask; paused: boolean; msg: { text: string; tone: 'info' | 'bad' | 'good' } | null; now: number;
  onCheck: (paxId: number) => void; onAct: (paxId: number, act: 'pull' | 'offload') => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box, 'open', '.gc-row:not(.done) .gc-who', !paused);
  const end = close.doneAt ?? now;
  const d = delayPenalty((end - close.at) / 1000);
  const graceLeft = Math.max(0, Math.ceil(NO_SHOW.DELAY_GRACE_S - (end - close.at) / 1000));
  const left = close.rows.filter((r) => !rowDone(r)).length;
  const offRow = crew.kind === 'offload' ? close.rows.find((r) => r.paxId === crew.paxId) : null;
  const queued = close.rows.filter((r) => r.status === 'queued').length;
  const offPct = crew.kind === 'offload' ? Math.min(100, Math.round((1 - (crew.until - now) / NO_SHOW.OFFLOAD_MS) * 100)) : 0;
  return (
    <>
      <div className="st-veil" aria-hidden="true" />
      <div className="gc-sheet" role="dialog" aria-modal="true" aria-labelledby="gc-title" ref={box}>
        <div className="gc-head">
          <div>
            <div className="st-kicker">已關門・停止掃證</div>
            <div className="st-title" id="gc-title">未登機名單：查托運行李</div>
          </div>
          <div className={`gc-delay ${d.penalty ? 'bad' : ''}`} role="timer" aria-label="關門後延誤">
            <small>{close.doneAt ? '延誤' : graceLeft ? `寬限 ${graceLeft} 秒` : '延誤中'}</small>
            <b>{Math.floor(d.delaySec)} 秒</b>
            <small>{d.penalty ? `−${d.penalty} 分${d.penalty >= NO_SHOW.DELAY_PENALTY_MAX ? '（上限）' : ''}` : `超過 ${NO_SHOW.DELAY_GRACE_S} 秒每秒 −${NO_SHOW.DELAY_PENALTY_PER_S}`}</small>
          </div>
        </div>
        <p className="gc-rule"><span className="gc-rule-long">點旅客查托運：<b>沒有托運</b>就從名單拉掉；<b>有托運</b>要把行李條交給機邊同事卸下來，回報後才算完成。全部處理完才能起飛。</span><span className="gc-rule-short">點旅客查托運：<b>沒托運</b>→拉掉；<b>有托運</b>→派同事卸載</span></p>
        <div className={`gc-crew ${crew.kind === 'idle' ? '' : 'busy'}`} role="status">
          <b>機邊同事</b>
          {crew.kind === 'offload' && offRow ? (<><span>卸 {offRow.name} 的行李（{crew.bags} 件）{queued ? `・還有 ${queued} 位排隊` : ''}</span><i className="gc-bar"><em style={{ width: `${offPct}%` }} /></i></>) : <span>待命</span>}
        </div>
        <ul className="gc-list">
          {close.rows.map((r) => (
            <li key={r.paxId} className={`gc-row ${rowDone(r) ? 'done' : ''} ${r.status}`}>
              <button type="button" className="gc-who" aria-expanded={r.checked} disabled={rowDone(r) || r.checked} onClick={() => onCheck(r.paxId)}>
                <b>{r.name}</b>
                <span>{r.seat}・{r.where === 'missing' ? '未抵達登機門' : '在登機門未完成登機'}</span>
                <em>{r.checked || rowDone(r) ? (r.bags.length ? `托運 ${r.bags.length} 件` : '沒有托運') : '點這裡查托運'}</em>
              </button>
              {r.checked && r.bags.length > 0 && <div className="gc-tags" aria-label="行李條號碼">{r.bags.map((b) => <span key={b} className="gc-tag">{b}</span>)}</div>}
              {r.status === 'open' && r.checked ? (
                <div className="gc-acts">
                  <button type="button" className="ubtn u-ghost gc-pull" onClick={() => onAct(r.paxId, 'pull')}>拉掉旅客</button>
                  <button type="button" className="ubtn u-board gc-off" onClick={() => onAct(r.paxId, 'offload')}>派同事卸載{r.bags.length ? ` ${r.bags.length} 件` : ''}</button>
                </div>
              ) : r.status !== 'open' ? <div className="gc-status">{STATUS[r.status]}</div> : null}
            </li>
          ))}
        </ul>
        <div className={`gc-msg ${msg?.tone ?? ''}`} aria-live="polite">{msg ? msg.text : left ? `還有 ${left} 位待處理` : ''}</div>
      </div>
    </>
  );
}
