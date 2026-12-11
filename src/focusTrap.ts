import { useEffect, useLayoutEffect, useRef } from 'react';

/**
 * 對話框鍵盤焦點（Issue #11 審查修正）
 * - 開啟時把焦點移進對話框（優先 [data-autofocus]，否則第一個可聚焦元素）。
 * - Tab／Shift+Tab 只在對話框內循環；焦點若跑到外面會被拉回。
 * - 關閉時把焦點還給開啟前的元素（仍在畫面上才還）。
 * `stepKey` 改變時（例如切到「確認跳過」畫面）重新設定焦點；
 * 可用 `focusOnStep` 指定該步驟要聚焦的元素選擇器。
 * `enabled` 為 false 時（例如遊戲暫停、暫停選單蓋在上面）暫時不攔焦點；恢復時把焦點放回對話框。
 */
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement);
}

export function useFocusTrap(ref: React.RefObject<HTMLElement>, stepKey: unknown = 0, focusOnStep?: string, enabled = true) {
  const opener = useRef<Element | null>(null);
  const active = useRef(true);
  const on = useRef(enabled); on.current = enabled;

  // 開啟：記住原本的焦點；關閉：還回去
  useLayoutEffect(() => {
    opener.current = document.activeElement;
    active.current = true;
    return () => {
      active.current = false;
      const el = opener.current as HTMLElement | null;
      if (el && el.isConnected && typeof el.focus === 'function') el.focus();
    };
  }, []);

  // 每一步：把焦點放進對話框
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root || !enabled) return;
    const target = (focusOnStep && root.querySelector<HTMLElement>(focusOnStep))
      || root.querySelector<HTMLElement>('[data-autofocus]')
      || focusables(root)[0];
    target?.focus();
  }, [stepKey, enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tab 循環＋焦點不得離開
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const root = ref.current;
      if (!active.current || !on.current || !root || !root.isConnected || e.key !== 'Tab') return;
      const list = focusables(root);
      if (!list.length) { e.preventDefault(); return; }
      const first = list[0], last = list[list.length - 1];
      const cur = document.activeElement as HTMLElement | null;
      const inside = !!cur && root.contains(cur);
      if (e.shiftKey && (!inside || cur === first)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (!inside || cur === last)) { e.preventDefault(); first.focus(); }
    };
    const onFocusIn = (e: FocusEvent) => {
      const root = ref.current;
      if (active.current && on.current && root && root.isConnected && e.target instanceof Node && !root.contains(e.target)) (focusables(root)[0] ?? root).focus();
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('focusin', onFocusIn, true);
    return () => { document.removeEventListener('keydown', onKey, true); document.removeEventListener('focusin', onFocusIn, true); };
  }, [ref]);
}
