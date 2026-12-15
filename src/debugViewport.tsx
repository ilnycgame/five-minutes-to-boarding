// Issue #24 除錯用：只在網址帶 ?debug=1 時出現的資訊框（先查原因，不修）。
// iPhone 從主畫面第一次開啟時版面沒滿版、關掉重開才正常；這個框把每次重算版面時瀏覽器回報的尺寸都記下來，
// 讓 Iris 在實機截圖或按「複製」貼回 Issue。
// - ?debug=1 開啟，並記在本機存檔，之後不帶參數開也會顯示；?debug=0 關閉
// - 一般模式（沒開 debug）：不記錄、不顯示，App 的行為完全不變
// - 2026-12-15 起為「靜默記錄」：預設只有左下角小按鈕，點開才顯示（見 ViewportDebug）
import { useEffect, useState } from 'react';

const KEY = 'fmb_debug_viewport';

function readFlag(): boolean {
  try {
    const q = new URLSearchParams(window.location.search).get('debug');
    if (q === '1') { localStorage.setItem(KEY, '1'); return true; }
    if (q === '0') { localStorage.removeItem(KEY); return false; }
    return localStorage.getItem(KEY) === '1';
  } catch {
    return new URLSearchParams(window.location.search).get('debug') === '1';
  }
}

export const DEBUG_VIEWPORT = typeof window !== 'undefined' && readFlag();

type Insets = { t: number; r: number; b: number; l: number };
export type CalcResult = { s: number; mobile: boolean; FW: number; FH: number; w: number; h: number; ins: Insets; src?: string };

/** 瀏覽器此刻回報的各種尺寸（每次重算與每 0.5 秒都量一次） */
function snapshot() {
  const vv = window.visualViewport;
  const de = document.documentElement;
  const so = (screen as any).orientation;
  let mq = '';
  try { mq = ['standalone', 'fullscreen', 'minimal-ui', 'browser'].find((m) => window.matchMedia(`(display-mode: ${m})`).matches) || ''; } catch { /* 舊瀏覽器 */ }
  return {
    iw: window.innerWidth, ih: window.innerHeight,
    cw: de.clientWidth, ch: de.clientHeight,
    vv: vv ? { w: +vv.width.toFixed(1), h: +vv.height.toFixed(1), top: +vv.offsetTop.toFixed(1), left: +vv.offsetLeft.toFixed(1), scale: +vv.scale.toFixed(3) } : null,
    screen: { w: screen.width, h: screen.height, aw: screen.availWidth, ah: screen.availHeight },
    orient: so?.type || String((window as any).orientation ?? ''),
    dpr: window.devicePixelRatio,
    standalone: (navigator as any).standalone === true, displayMode: mq,
    visibility: document.visibilityState,
  };
}

type Entry = { t: number; reason: string; changed: boolean; calc: CalcResult; snap: ReturnType<typeof snapshot> };
const log: Entry[] = [];
let listeners: (() => void)[] = [];

/** App 每次重算版面時呼叫（沒開 debug 時直接返回） */
export function logCalc(reason: string, calc: CalcResult, changed: boolean) {
  if (!DEBUG_VIEWPORT) return;
  log.push({ t: Math.round(performance.now()), reason, changed, calc, snap: snapshot() });
  if (log.length > 60) log.splice(0, log.length - 60);
  listeners.forEach((f) => f());
}

const r1 = (x: number) => Math.round(x * 10) / 10;

function frameRect() {
  const f = document.querySelector('.frame');
  if (!f) return null;
  const r = f.getBoundingClientRect();
  const W = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
  return { x: r1(r.left), y: r1(r.top), w: r1(r.width), h: r1(r.height), gapL: r1(r.left), gapR: r1(W - r.right), gapT: r1(r.top), gapB: r1(H - r.bottom) };
}

export function ViewportDebug() {
  // 靜默記錄（2026-12-15）：上一版每 0.5 秒量一次尺寸並重繪資訊框，可能剛好讓 iOS 提早更新版面、把第一次算錯的問題蓋掉。
  // 現在一開始只在左下角放一個小按鈕，不讀版面、不重繪；只有 App 重算版面時才記一筆。
  // 點小按鈕才打開資訊框，並在「打開的那一刻」量一次現在的尺寸和畫布位置。
  const [, setN] = useState(0);
  const [open, setOpen] = useState(false);
  const [atOpen, setAtOpen] = useState<{ t: number; live: ReturnType<typeof snapshot>; fr: ReturnType<typeof frameRect> } | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!open) return; // 收起時不訂閱，重算時連小按鈕都不重繪
    const f = () => setN((n) => n + 1);
    listeners.push(f);
    return () => { listeners = listeners.filter((x) => x !== f); };
  }, [open]);
  const doOpen = () => { setAtOpen({ t: Math.round(performance.now()), live: snapshot(), fr: frameRect() }); setOpen(true); };
  const fr = atOpen?.fr ?? null;
  const last = log[log.length - 1];
  const copy = () => {
    const text = JSON.stringify({ ua: navigator.userAgent, url: location.href, now: Math.round(performance.now()), mode: 'silent', openedAt: atOpen?.t, liveAtOpen: atOpen?.live, frameAtOpen: fr, log }, null, 1);
    const done = () => { setCopied(true); window.setTimeout(() => setCopied(false), 1500); };
    try { navigator.clipboard.writeText(text).then(done, () => { (window as any).prompt?.('複製這段文字', text); }); } catch { /* 無剪貼簿權限 */ }
  };
  const box: React.CSSProperties = {
    position: 'fixed', left: 'max(4px, env(safe-area-inset-left))', top: 'max(4px, env(safe-area-inset-top))', zIndex: 100000,
    background: 'rgba(20,20,30,.82)', color: '#fff', font: '10px/1.35 ui-monospace, Menlo, monospace',
    padding: '6px 8px', borderRadius: 8, maxWidth: '94vw', maxHeight: '72vh', overflow: 'auto', whiteSpace: 'pre', pointerEvents: 'auto',
  };
  const btn: React.CSSProperties = { font: 'bold 11px sans-serif', marginRight: 6, padding: '3px 8px', borderRadius: 6, border: 0, background: '#fff', color: '#223' };
  if (!open) {
    // 左下角的小按鈕：不讀版面、不隨重算重繪
    const pill: React.CSSProperties = { position: 'fixed', left: 'max(4px, env(safe-area-inset-left))', bottom: 'max(4px, env(safe-area-inset-bottom))', zIndex: 100000,
      font: 'bold 10px sans-serif', padding: '4px 8px', borderRadius: 999, border: 0, background: 'rgba(20,20,30,.55)', color: '#fff', pointerEvents: 'auto' };
    return <button style={pill} className="viewport-debug viewport-debug-pill" aria-label="打開版面除錯紀錄" onClick={doOpen}>dbg</button>;
  }
  const live = atOpen ? atOpen.live : snapshot();
  const vvS = (v: Entry['snap']['vv']) => (v ? `${v.w}×${v.h} top${v.top} left${v.left} ×${v.scale}` : '—');
  const lines = [
    `#24 debug（靜默記錄）打開於 ${atOpen?.t ?? '?'}ms  ${live.displayMode || '?'}${live.standalone ? ' (navigator.standalone)' : ''}  ${live.orient}  dpr${live.dpr}`,
    `打開時 inner ${live.iw}×${live.ih}  client ${live.cw}×${live.ch}  vv ${vvS(live.vv)}`,
    `     screen ${live.screen.w}×${live.screen.h} avail ${live.screen.aw}×${live.screen.ah}`,
    fr ? `     畫布實際（打開時） ${fr.w}×${fr.h} @(${fr.x},${fr.y})  留白 左${fr.gapL} 右${fr.gapR} 上${fr.gapT} 下${fr.gapB}` : '     （畫布還沒出現）',
    last ? `最後一次重算 ${last.reason} @${last.t}ms：用 ${last.calc.src ?? ''} ${last.calc.w}×${last.calc.h} → canvas ${last.calc.FW}×${last.calc.FH} ×${last.calc.s.toFixed(4)} = ${r1(last.calc.FW * last.calc.s)}×${r1(last.calc.FH * last.calc.s)}` : '',
    last ? `     safe-area 上${last.calc.ins.t} 右${last.calc.ins.r} 下${last.calc.ins.b} 左${last.calc.ins.l}  mobile=${last.calc.mobile}` : '',
    '── 重算紀錄（新→舊；* = 版面有變）── i=inner c=client v=visualViewport(+offsetTop) s=screen → [主畫面模式採用的來源：inner／client／+nudge＝先逼 iOS 重排／screen＝改用螢幕尺寸] 畫布寬×縮放 安全區上/右/下/左',
    ...log.slice().reverse().slice(0, 24).map((e) => {
      const v = e.snap.vv; const o = e.snap.orient.replace('landscape-', 'L').replace('portrait-', 'P');
      return `${e.changed ? '*' : ' '}${String(e.t).padStart(6)} ${e.reason.padEnd(13)} i${e.snap.iw}×${e.snap.ih} c${e.snap.cw}×${e.snap.ch} v${v ? `${v.w}×${v.h}+${v.top}` : '—'} s${e.snap.screen.w}×${e.snap.screen.h} ${o}${e.snap.visibility === 'visible' ? '' : ' (' + e.snap.visibility + ')'} → ${e.calc.src && e.calc.src !== 'inner/vv' ? '[' + e.calc.src + '] ' : ''}${e.calc.FW}×${e.calc.s.toFixed(4)} sf${e.calc.ins.t}/${e.calc.ins.r}/${e.calc.ins.b}/${e.calc.ins.l}`;
    }),
  ];
  return (
    <div style={box} className="viewport-debug" aria-hidden="true">
      <div style={{ marginBottom: 4 }}>
        <button style={btn} onClick={copy}>{copied ? '已複製' : '複製'}</button>
        <button style={btn} onClick={() => { setOpen(false); setAtOpen(null); }}>收合</button>
      </div>
      {lines.filter(Boolean).join('\n')}
    </div>
  );
}
