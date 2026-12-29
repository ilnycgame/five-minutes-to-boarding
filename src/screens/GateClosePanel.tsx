// V6.5 已關門・未到名單（Issue #15，紐約）：查托運 → 沒有托運就拉掉、有托運就把全部行李條交給機邊同事卸載
// 規則在 noShow.ts、流程在 Game.tsx；這裡只負責畫面與操作。視覺語言（Milu 素材包 FMB-issue15-ui-kit）：
// 紫色＝可以按的動作、琥珀色＝等待中、綠色＝完成，每個狀態都有文字標籤。
// 設計檢查 #5（Iris 2026-12-16：同一時間最多注意三樣東西）：一次只處理一位（目前這位展開、只有一個主按鈕），
// 其他旅客縮成一行；進度與同事狀態合成一行，延誤縮成進度行右邊的小字（扣分只在結算顯示）。
// 顯示邏輯在 gateCloseView.ts；任何一位旅客仍然可以直接點開處理（操作與原本相同）。
import React, { useEffect, useRef, useState } from 'react';
import { useFocusTrap } from '../focusTrap';
import { Img } from '../art/Sprites';
import { rowDone, BAG_TEXT, type CrewTask, type GateClose } from '../noShow';
import { focusRowId, rowStatusText, closeProgress, delayHint, closeReportSummary } from '../gateCloseView';

export function GateClosePanel({ close, crew, paused, msg, now, onCheck, onAct, onReport, overtimeSec = 0, overtimeEntered = overtimeSec > 0 }: {
  close: GateClose; crew: CrewTask; paused: boolean; msg: { text: string; tone: 'info' | 'bad' | 'good' } | null; now: number;
  /** Issue #40：關門前已經延長登機的實際秒數（延誤合併計算） */
  overtimeSec?: number;
  /** 本班是否進入過延長登機（決定延誤寬限 10／5 秒，須與計分相同，見 noShow.ts delayGraceS） */
  overtimeEntered?: boolean;
  onCheck: (paxId: number) => void; onAct: (paxId: number, act: 'pull' | 'offload') => void;
  /** Issue #65：名單全部處理完後，按「通報…並關艙」才進結算 */
  onReport: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  // 玩家點開的旅客；處理完（拉掉、通知卸載）就交回自動挑下一位
  const [openId, setOpenId] = useState<number | null>(null);
  // 說明句：還沒查過任何一位時顯示，之後收進「？」
  const [help, setHelp] = useState(false);
  useFocusTrap(box, 'open', '.gc-row:not(.done) .gc-who, .gc-row:not(.done) .gc-go, .gc-report:not([disabled])', !paused);
  const focus = focusRowId(close.rows, openId);
  const prog = closeProgress(close, crew);
  const delay = delayHint(close, now, overtimeSec, overtimeEntered);
  const showRule = help || !close.rows.some((r) => r.checked);
  // Issue #65 輕量版關艙通報：全部處理完（延誤已在 doneAt 鎖定）→ 一行摘要＋單一主按鈕；按下後顯示無線電確認，約 550ms 進結算
  const report = closeReportSummary(close);
  const reported = close.reportedAt !== undefined;
  // 按下的按鈕處理完會消失（例如「通知卸載」）：焦點移到下一個還能操作的地方，鍵盤使用者不會掉到背景
  useEffect(() => {
    const el = box.current; if (!el || paused) return;
    if (el.contains(document.activeElement)) return;
    const next = el.querySelector<HTMLElement>('.gc-report:not([disabled]), .gc-row.focus .gc-go, .gc-row.focus .gc-who:not([disabled]), .gc-row:not(.done) .gc-go, .gc-row:not(.done) .gc-who:not([disabled])');
    (next ?? el).focus();
  });
  const act = (paxId: number, a: 'pull' | 'offload') => { onAct(paxId, a); setOpenId(null); };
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
          {close.rows.some((r) => r.checked) && (
            <button type="button" className="gc-help" aria-expanded={help} aria-label="怎麼處理未到名單" onClick={() => setHelp((h) => !h)}>？</button>
          )}
        </div>
        {showRule && <p className="gc-rule"><span className="gc-rule-long">點旅客查托運：<b>沒有托運</b>就從名單拉掉；<b>有托運</b>要把行李條全部交給機邊同事，每件都回報卸下才算完成。</span><span className="gc-rule-short">點旅客查托運：<b>沒托運</b>→拉掉；<b>有托運</b>→通知卸載</span></p>}
        <ul className="gc-list">
          {close.rows.map((r) => {
            const isFocus = r.paxId === focus;
            const done = rowDone(r);
            const doneBags = r.bagState.filter((b) => b === 'done').length;
            return (
              <li key={r.paxId} className={`gc-row ${done ? 'done' : ''} ${r.status} ${isFocus ? 'focus' : 'mini'}`}>
                <div className="gc-line">
                  <button type="button" className="gc-who" aria-expanded={isFocus && r.checked} disabled={done}
                    onClick={() => { if (!r.checked) onCheck(r.paxId); setOpenId(r.paxId); }}>
                    <b>{r.name}</b>
                    <span>{r.seat}・{isFocus ? (r.where === 'missing' ? '未抵達登機門' : '在登機門未完成登機') : (r.where === 'missing' ? '未抵達' : '在登機門')}</span>
                    {isFocus && !r.checked && !done && <em>點這裡查托運</em>}
                    {!isFocus && <i className="gc-st">{rowStatusText(r)}</i>}
                  </button>
                  {isFocus && r.checked && <span className="gc-pill amber">托運 {r.bags.length} 件</span>}
                </div>
                {isFocus && r.checked && r.bags.length === 0 && r.status === 'open' && (
                  <div className="gc-none"><b>沒有托運行李</b><span>不必派機邊同事卸載，可直接拉客。</span></div>
                )}
                {isFocus && r.checked && r.bags.length > 0 && (
                  <div className="gc-bagline">
                    <ul className="gc-bags" aria-label={`${r.name} 的托運行李`}>
                      {r.bags.map((b, i) => {
                        const bs = r.status === 'queued' ? 'pending' : r.bagState[i];
                        return (
                          <li key={b} className={`gc-bag ${bs}`} aria-label={`行李條 ${b}：${r.status === 'queued' ? '排隊中' : BAG_TEXT[bs]}`}>
                            <Img k={bs === 'done' ? 'fc_offload_done' : 'fc_bag_tag'} className="gc-ic" />
                            <span className="gc-tagno">{b}</span>
                          </li>
                        );
                      })}
                    </ul>
                    <span className="gc-bagst">{r.status === 'open' ? '待卸載' : r.status === 'queued' ? '排隊等卸載' : `卸載中・已卸載 ${doneBags}／${r.bags.length}`}</span>
                  </div>
                )}
                {isFocus && r.status === 'open' && r.checked && (
                  <div className="gc-acts">
                    {r.bags.length === 0
                      ? <button type="button" className="gc-go gc-pull" onClick={() => act(r.paxId, 'pull')}>從名單拉掉</button>
                      : <button type="button" className="gc-go gc-off" onClick={() => act(r.paxId, 'offload')}>通知卸載 {r.bags.length} 件</button>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <div className="gc-prog" role="status">
          <b className="gc-left">{prog.main}</b>
          {prog.crew && <span className="gc-crew">{prog.crew}</span>}
          <span className={`gc-delay ${delay.over ? 'over' : ''}`} role="timer" aria-label={delay.label}>{delay.text}</span>
        </div>
        {report.ready ? (
          <div className={`gc-report-bar${reported ? ' sent' : ''}`} data-ui="gc-report-bar">
            {reported
              ? <span className="gc-report-ok" role="status" data-ui="gc-report-confirm"><Img k="fc_offload_done" className="gc-ic" />{report.confirmText}</span>
              : <span className="gc-report-sum" role="status" data-ui="gc-report-summary">{report.summaryText}</span>}
            <button type="button" className="gc-go gc-report" data-ui="gc-report" disabled={reported || paused}
              onClick={() => { if (!reported) onReport(); }}>{report.buttonLabel}</button>
          </div>
        ) : <div className={`gc-msg ${msg?.tone ?? ''}`} aria-live="polite">{msg?.text ?? ''}</div>}
      </div>
    </>
  );
}
