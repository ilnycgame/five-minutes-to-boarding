import { useCallback, useEffect, useRef } from 'react';
import type { Save } from './types';

/**
 * 12/31 Iris：手機橫向精簡最後登機小卡片（PR #94「最後登機・1／14 ▾」）的首次提示。
 * 玩家有史以來第一次進入最後登機時，小卡片自動展開約 3 秒再收起；之後永遠不再自動展開。
 * 「已看過」存在存檔的 fcChipHint（和 strollerTutorial／wheelchairTutorial 同一種一次性標記；重置進度時一起清除）。
 */
export const FC_CHIP_HINT_MS = 3000;

/** 這個存檔是否還需要首次提示（舊存檔沒有這個欄位＝需要） */
export const fcChipHintPending = (s: Pick<Save, 'fcChipHint'>) => s.fcChipHint !== 'done';

/** 記錄已看過（只改這一個欄位；已記錄時回傳同一個物件，不會多寫一次存檔） */
export function saveAfterFcChipHint(s: Save): Save {
  return s.fcChipHint === 'done' ? s : { ...s, fcChipHint: 'done' };
}

/**
 * 首次提示的狀態機（per 航班；存檔標記決定是否還要提示）。
 * - active：精簡小卡片正在畫面上（手機橫向、最後登機中）。桌面永遠 false，不會消耗標記。
 * - blocked：事件卡、對話、托運／輪椅畫面、協尋面板或暫停選單開著。被擋時先不展開也不寫入標記，淨空且仍在最後登機時才展開；
 *   這一班最後登機結束還沒展開，就留到下一次。
 * - 自動展開期間：玩家點了標籤或詳情 → 取消自動收起，之後由玩家的操作決定開或關（點標籤＝收起並保持收起；點詳情＝保持開啟）；
 *   突然出現事件卡等（blocked）或卡片消失 → 立刻收起，不再跳回來。
 * - 自動展開前玩家自己點過標籤 → 視為已發現，記錄已看過，不再自動展開。
 * 回傳的 onCardClick 要掛在小卡片的 onClickCapture（玩家操作先記下，再交給按鈕本身的 onClick）。
 */
export function useFcChipFirstHint(o: { pending: boolean; active: boolean; blocked: boolean; setOpen: (open: boolean) => void; onSeen?: () => void }) {
  const phase = useRef<'idle' | 'auto' | 'done'>(o.pending ? 'idle' : 'done');
  const timer = useRef<number>();
  const setOpenRef = useRef(o.setOpen); setOpenRef.current = o.setOpen;
  const onSeenRef = useRef(o.onSeen); onSeenRef.current = o.onSeen;
  const finish = useCallback((collapse: boolean) => {
    if (phase.current === 'auto' && collapse) setOpenRef.current(false);
    window.clearTimeout(timer.current); phase.current = 'done';
  }, []);
  useEffect(() => {
    if (phase.current === 'idle' && o.pending && o.active && !o.blocked) {
      phase.current = 'auto'; setOpenRef.current(true); onSeenRef.current?.();
      timer.current = window.setTimeout(() => finish(true), FC_CHIP_HINT_MS);
    } else if (phase.current === 'auto' && (!o.active || o.blocked)) finish(true);
  }, [o.pending, o.active, o.blocked, finish]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const onCardClick = useCallback((e: { target: EventTarget | null }) => {
    // 只算「最後登機・…▾」標籤（打開／收合）與展開後的詳情（保持開啟）；喇叭、協尋線索、輪椅交接鈕照常運作，不影響自動收起
    const t = e.target instanceof Element ? e.target : null;
    if (!t || !t.closest('.fc-head, .fc-body')) return;
    if (phase.current === 'idle') onSeenRef.current?.();
    finish(false);
  }, [finish]);
  return { onCardClick };
}
