// V6.5 已關門・未到名單（Issue #15，紐約）：查托運 → 沒有托運就拉掉、有托運就把全部行李條交給機邊同事卸載
// 規則在 noShow.ts、流程在 Game.tsx；這裡只負責畫面與操作。視覺語言（Milu 素材包 FMB-issue15-ui-kit）：
// 紫色＝可以按的動作、琥珀色＝等待中、綠色＝完成，每個狀態都有文字標籤。
import React, { useEffect, useRef, useState } from 'react';
import { useFocusTrap } from '../focusTrap';
import { Img } from '../art/Sprites';
import { NO_SHOW, rowDone, delayPenalty, bagProgress, CREW_STATUS, BAG_TEXT, type CrewTask, type GateClose, type CloseRow } from '../noShow';

const STATUS: Record<CloseRow['status'], string> = { open: '待處理', queued: '排隊等卸載', offloading: '卸載中', offloaded: '已卸載・完成拉客', pulled: '已從名單拉掉' };

export function GateClosePanel({ close, crew, paused, msg, now, onCheck, onAct, overtimeSec = 0 }: {
  close: GateClose; crew: CrewTask; paused: boolean; msg: { text: string; tone: 'info' | 'bad' | 'good' } | null; now: number;
  /** Issue #40：關門前已經延長登機的實際秒數（延誤合併計算） */
  overtimeSec?: number;
  onCheck: (paxId: number) => void; onAct: (paxId: number, act: 'pull' | 'offload') => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  // 一次只展開一位旅客（點開別人就收起這位）；處理完會收起，畫面上只留這位該做的下一步
  const [openId, setOpenId] = useState<number | null>(null);
  useFocusTrap(box, 'open', '.gc-row:not(.done) .gc-who, .gc-row:not(.done) .gc-go', !paused);
  const end = close.doneAt ?? now;
  const d = delayPenalty((end - close.at) / 1000 + overtimeSec);
  const graceLeft = Math.max(0, Math.ceil(NO_SHOW.DELAY_GRACE_S - (end - close.at) / 1000 - overtimeSec));
  const left = close.rows.filter((r) => !rowDone(r)).length;
  const offRow = crew.kind === 'offload' ? close.rows.find((r) => r.paxId === crew.paxId) : null;
  const queued = close.rows.filter((r) => r.status === 'queued').length;
  const prog = bagProgress(close);
  const waiting = prog.total > 0 && prog.done < prog.total;
  const others = close.rows.filter((r) => r.status === 'open').length; // 還沒派卸載、也還沒拉掉的旅客
  // 按下的按鈕處理完會消失（例如「通知卸載」）：焦點移到下一個還能操作的地方，鍵盤使用者不會掉到背景
  useEffect(() => {
    const el = box.current; if (!el || paused) return;
    if (el.contains(document.activeElement)) return;
    const next = el.querySelector<HTMLElement>('.gc-row:not(.done) .gc-go, .gc-row:not(.done) .gc-who:not([disabled])');
    (next ?? el).focus();
  });
  return (
    <>
      <div className="st-veil" aria-hidden="true" />
      <div className="gc-sheet" role="dialog" aria-modal="true" aria-labelledby="gc-title" ref={box} tabIndex={-1}>
        <div className="gc-head">
          <div className="gc-title-wrap">
            <Img k="fc_bag_tag" className="gc-ic lg" />
            <div>
              <div className="st-kicker">停止掃證・查托運行李</div>
              <div className="st-title" id="gc-title">已關門｜未到名單</div>
            </div>
          </div>
          <div className={`gc-delay ${d.penalty ? 'bad' : ''}`} role="timer" aria-label={overtimeSec ? '延誤（含延長登機）' : '關門後延誤'}>
            <small>{close.doneAt ? '延誤' : graceLeft ? `寬限 ${graceLeft} 秒` : '延誤中'}</small>
            <b>{Math.floor(d.delaySec)} 秒</b>
            <small>{d.penalty ? `−${d.penalty} 分${d.penalty >= NO_SHOW.DELAY_PENALTY_MAX ? '（上限）' : ''}` : `超過 ${NO_SHOW.DELAY_GRACE_S} 秒每秒 −${NO_SHOW.DELAY_PENALTY_PER_S}`}</small>
          </div>
        </div>
        <p className="gc-rule"><span className="gc-rule-long">點旅客查托運：<b>沒有托運</b>就從名單拉掉；<b>有托運</b>要把行李條全部交給機邊同事，每件都回報卸下才算完成。</span><span className="gc-rule-short">點旅客查托運：<b>沒托運</b>→拉掉；<b>有托運</b>→通知卸載</span></p>
        <div className={`gc-crew k-${crew.kind}`} role="status">
          <Img k="fc_staff_busy" className="gc-ic" />
          <b>機邊同事：{CREW_STATUS[crew.kind]}</b>
          {crew.kind === 'offload' && offRow ? <span>卸 {offRow.name} 的行李{queued ? `・還有 ${queued} 位排隊` : ''}</span> : <span>{left ? '待命，可以派去卸行李' : ''}</span>}
        </div>
        <ul className="gc-list">
          {close.rows.map((r) => (
            <li key={r.paxId} className={`gc-row ${rowDone(r) ? 'done' : ''} ${r.status}`}>
              <div className="gc-line">
                <button type="button" className="gc-who" aria-expanded={openId === r.paxId} disabled={rowDone(r)}
                  onClick={() => { if (!r.checked) onCheck(r.paxId); setOpenId((o) => (o === r.paxId && r.checked ? null : r.paxId)); }}>
                  <b>{r.name}</b>
                  <span>{r.seat}・{r.where === 'missing' ? '未抵達登機門' : '在登機門未完成登機'}</span>
                  {!r.checked && !rowDone(r) && <em>點這裡查托運</em>}
                </button>
                {(r.checked || rowDone(r)) && <span className="gc-pill amber">托運 {r.bags.length} 件</span>}
                {openId !== r.paxId && (r.status === 'offloading' || r.status === 'queued') && <span className="gc-pill amber">{r.status === 'queued' ? '排隊中' : `已卸載 ${r.bagState.filter((b) => b === 'done').length}／${r.bags.length}`}</span>}
              </div>
              {openId === r.paxId && r.checked && r.bags.length === 0 && r.status === 'open' && (
                <div className="gc-none"><b>沒有托運行李</b><span>不必派機邊同事卸載，可直接拉客。</span></div>
              )}
              {openId === r.paxId && r.checked && r.bags.length > 0 && (
                <ul className="gc-bags" aria-label={`${r.name} 的托運行李`}>
                  {r.bags.map((b, i) => {
                    const bs = r.status === 'queued' ? 'pending' : r.bagState[i];
                    return (
                      <li key={b} className={`gc-bag ${bs}`}>
                        <Img k={bs === 'done' ? 'fc_offload_done' : 'fc_bag_tag'} className="gc-ic" />
                        <span className="gc-tagno">行李條 {b}</span>
                        <span className={`gc-pill ${bs === 'done' ? 'green' : 'amber'}`}>{r.status === 'queued' ? '排隊中' : BAG_TEXT[bs]}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
              {openId === r.paxId && r.status === 'open' && r.checked ? (
                <div className="gc-acts">
                  {r.bags.length === 0
                    ? <button type="button" className="gc-go gc-pull" onClick={() => onAct(r.paxId, 'pull')}>從名單拉掉</button>
                    : <button type="button" className="gc-go gc-off" onClick={() => onAct(r.paxId, 'offload')}>通知卸載 {r.bags.length} 件</button>}
                </div>
              ) : r.status === 'pulled' || r.status === 'offloaded' ? <div className="gc-status">{STATUS[r.status]}</div> : null}
            </li>
          ))}
        </ul>
        {waiting && (
          <div className="gc-wait" role="status"><b>已關門・等待卸載</b><span>已回報 {prog.done}／{prog.total} 件</span><em>{others ? `還有 ${others} 位待處理，全部處理完才結算` : '卸完自動結算，不用再按'}</em></div>
        )}
        <div className={`gc-msg ${msg?.tone ?? ''}`} aria-live="polite">{msg ? `${msg.text}${others && msg.tone !== 'bad' ? `還有 ${others} 位待處理。` : ''}` : others ? `還有 ${others} 位待處理，全部處理完才結算` : left ? '等待卸載回報' : ''}</div>
      </div>
    </>
  );
}
