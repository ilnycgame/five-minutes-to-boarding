import React, { useEffect, useState, useCallback } from 'react';
import { DEBUG_VIEWPORT, logCalc, ViewportDebug, type CalcResult } from './debugViewport';
import type { Destination, FlightResult, Save } from './types';
import { loadSave, writeSave, defaultSave, clearSave, hasStoredSave } from './save';
import { APP_VERSION, CHANNEL } from './version';
import { currentEntry, type ChangelogEntry } from './changelog';
import { decideNotice, readSeen, writeSeen } from './notice';
import { RANKS, rankOf } from './data';
import { ACHIEVEMENTS, RANK_SCENES } from './progress';
import { audio } from './audio';
import Game from './screens/Game';
import { Home, FlightSelect, Staff, Records, Settings, Result, ChangelogDialog, TutorialIntro } from './screens/Menus';
import { isNewPlayer, saveAfterTutorial, TUTORIAL_DEST_ID } from './tutorial';
import { DESTS } from './data';
import { Img } from './art/Sprites';
import { ART } from './art';
import { saveAfterStroller } from './stroller';
import { saveAfterWheelchair } from './wheelchair';

type Screen = 'home' | 'select' | 'staff' | 'records' | 'settings' | 'game' | 'result' | 'tutorial';

/** 手機長螢幕（約 19.5:9）最多把畫布加寬到這個寬度；遊戲場景的背景圖兩側延伸到這裡為止（Issue #24） */
export const MOBILE_MAX_FW = 1180; // 1170 會讓 874×402（較新的 iPhone Pro）左右各留 1.5px（874 ÷ 0.7444 ≈ 1174）
/** 讀取 iOS 安全區（瀏海、Home 指示條）：env() 只能在 CSS 用，所以量一個探針元素 */
function safeInsets() {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  document.body.appendChild(el);
  const cs = getComputedStyle(el);
  const v = { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
  el.remove();
  return v;
}

/** 是否從主畫面圖示開啟（iOS 的 navigator.standalone，或 PWA 的 display-mode: standalone） */
function isStandalone(): boolean {
  if ((navigator as any).standalone === true) return true;
  try { return window.matchMedia('(display-mode: standalone)').matches; } catch { return false; }
}

type Picked = { w: number; h: number; src: string; forceH: number | null };
let nudgedFor = '';
/** 逼 iOS 重新排版面：捲動一下、暫時改一下 viewport meta 再改回（對其他瀏覽器沒有副作用） */
function nudgeViewport() {
  try { window.scrollTo(0, 1); window.scrollTo(0, 0); } catch { /* 無 */ }
  const m = document.querySelector('meta[name="viewport"]');
  if (m) { const c = m.getAttribute('content') || ''; m.setAttribute('content', c + ', height=device-height'); requestAnimationFrame(() => m.setAttribute('content', c)); }
}
/**
 * Issue #24：iPhone 主畫面模式（standalone）的版面尺寸。
 * 實機（35adb7f，先轉橫向再冷啟動）：init inner 874×338 → mount+0 inner 874×402 但 client 是直向 402×812
 * → vv-resize 後 inner 402×402、client 874×340 → 之後全部卡在 874×340、沒有任何事件，轉一次直向才恢復。
 * 1) 方向跟螢幕對不上的尺寸不採用（Nori 2026-12-15 建議）；方向都對時取面積最大的（08:57 那次 inner 750×340、client 874×402）。
 * 2) 橫向時寬度等於螢幕長邊、高度卻比短邊少 20px 以上 → 判定 iOS 保留了直向狀態列的空間：
 *    第一次先試著逼 iOS 重排（nudgeViewport），之後還是一樣就改用螢幕尺寸，並把外層容器高度直接設成螢幕短邊。
 */
function pickStandalone(): Picked {
  const de = document.documentElement; const vv = window.visualViewport;
  const inner = { w: Math.round(vv?.width || window.innerWidth), h: Math.round(vv?.height || window.innerHeight) };
  const client = { w: de.clientWidth, h: de.clientHeight };
  const sL = Math.max(screen.width, screen.height), sS = Math.min(screen.width, screen.height);
  const otype: string | undefined = (screen as any).orientation?.type;
  const wo = (window as any).orientation;
  const land = otype ? otype.startsWith('landscape') : typeof wo === 'number' ? Math.abs(wo) === 90 : inner.w > inner.h;
  const okDir = (r: { w: number; h: number }) => r.w > 0 && r.h > 0 && (land ? r.w >= r.h : r.h >= r.w) && Math.max(r.w, r.h) <= sL + 2;
  // 方向正確的候選裡取面積最大的（實機三次的數據都選得對：08:57 選 client 874×402、10:23 mount+0 選 inner 874×402）
  const cands = [{ ...inner, src: 'inner' }, { ...client, src: 'client' }].filter(okDir).sort((x, y) => y.w * y.h - x.w * x.h);
  const pick = cands[0] ?? { ...inner, src: 'inner?' };
  if (land && Math.abs(pick.w - sL) <= 2 && pick.h < sS - 20) {
    const key = `${sL}x${sS}`;
    if (nudgedFor !== key) { nudgedFor = key; nudgeViewport(); return { ...pick, src: pick.src + '+nudge', forceH: null }; }
    return { w: sL, h: sS, src: 'screen', forceH: sS };
  }
  return { ...pick, forceH: null };
}

function useScale() {
  // 手機橫向（1280×720 縮放後低於 80%）改用獨立的 960×540 版面，字級與按鈕相對放大約 1.33 倍。
  // Issue #24：比 16:9 長的手機螢幕（iPhone 約 19.5:9）不再鎖在 16:9 框裡左右留白：
  // 高度填滿 540，畫布寬度依螢幕比例加寬（最多 MOBILE_MAX_FW），遊戲場景往兩側延伸；
  // viewport-fit=cover 後畫面會畫到瀏海下面，所以把安全區換算成畫布座標（--safe-*），只讓 UI 避開。
  const calc = (reason = 'calc') => {
    const vv = window.visualViewport;
    // Issue #24：iPhone 從主畫面圖示（standalone）冷啟動的頭幾十毫秒，innerWidth／visualViewport 還是舊值
    // （實測 750×340，約等於扣掉左右瀏海安全區、viewport-fit=cover 還沒生效的尺寸），
    // documentElement.clientWidth/Height 則已經是正確的 874×402。所以主畫面模式改用 client 尺寸；
    // 遊戲禁止縮放，用不到 visualViewport。一般 Safari 與電腦版照舊；分次重算保留當備援。
    // 主畫面模式交給 pickStandalone（見上方說明）；一般 Safari 與電腦版照舊用 visualViewport／innerWidth
    const sa = isStandalone() ? pickStandalone() : null;
    const w = sa ? sa.w : Math.round(vv?.width || window.innerWidth);
    const h = sa ? sa.h : Math.round(vv?.height || window.innerHeight);
    const mobile = Math.min(w / 1280, h / 720) < 0.8;
    const FH = mobile ? 540 : 720;
    let FW = mobile ? 960 : 1280;
    let s = Math.min(w / FW, h / FH);
    if (mobile && w / h > 960 / 540) { s = h / FH; FW = Math.min(MOBILE_MAX_FW, Math.floor(w / s)); s = Math.min(s, w / FW); }
    const ins = mobile ? safeInsets() : { t: 0, r: 0, b: 0, l: 0 };
    // 畫布比螢幕窄時，左右已經有留白，安全區只需要扣掉超出留白的部分
    const sideGap = Math.max(0, (w - FW * s) / 2);
    const safe = { l: Math.max(0, ins.l - sideGap) / s, r: Math.max(0, ins.r - sideGap) / s, b: Math.max(0, ins.b - Math.max(0, (h - FH * s) / 2)) / s };
    const out = { s, mobile, FW, FH, safe, forceH: sa?.forceH ?? null, portrait: h > w * 1.05 && Math.min(w, h) < 900 };
    if (DEBUG_VIEWPORT) lastCalc = { reason, res: { s, mobile, FW, FH, w, h, ins: mobile ? ins : safeInsets(), src: sa ? sa.src : 'inner/vv' } };
    return out;
  };
  let lastCalc: { reason: string; res: CalcResult } | null = null;
  const [v, setV] = useState(() => { const n = calc('init'); if (lastCalc) logCalc(lastCalc.reason, lastCalc.res, true); return n; });
  useEffect(() => {
    // Issue #24：iPhone 從主畫面第一次開啟（或剛旋轉）時，viewport 還沒穩定就先算了版面，之後若沒有再觸發 resize
    // 就一直停在錯的尺寸（關掉重開才正常）。所以除了監聽事件，啟動、旋轉、回到前景後都再分幾次重算；
    // 尺寸沒變就不更新，不會多重繪。
    let timers: number[] = [];
    // reason 只給 ?debug=1 的資訊框記錄用，不影響計算
    const f = (reason: string) => setV((old) => {
      const n = calc(reason); const same = JSON.stringify(n) === JSON.stringify(old);
      if (lastCalc) logCalc(lastCalc.reason, lastCalc.res, !same);
      return same ? old : n;
    });
    const settle = (why: string) => { timers.forEach(clearTimeout); timers = [0, 120, 300, 600, 1000, 1600].map((ms) => window.setTimeout(() => f(`${why}+${ms}`), ms)); };
    const onResize = () => f('resize'), onVV = () => f('vv-resize');
    const onOrient = () => settle('orient'), onShow = () => settle('pageshow'), onLoad = () => settle('load'), onScrOrient = () => settle('scr-orient');
    const vis = () => { if (document.visibilityState === 'visible') settle('visible'); };
    settle('mount');
    window.addEventListener('resize', onResize); window.addEventListener('orientationchange', onOrient);
    window.addEventListener('pageshow', onShow); window.addEventListener('load', onLoad);
    document.addEventListener('visibilitychange', vis);
    window.visualViewport?.addEventListener('resize', onVV);
    screen.orientation?.addEventListener?.('change', onScrOrient);
    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener('resize', onResize); window.removeEventListener('orientationchange', onOrient);
      window.removeEventListener('pageshow', onShow); window.removeEventListener('load', onLoad);
      document.removeEventListener('visibilitychange', vis);
      window.visualViewport?.removeEventListener('resize', onVV);
      screen.orientation?.removeEventListener?.('change', onScrOrient);
    };
  }, []);
  return v;
}

export default function App() {
  const [save, setSaveState] = useState<Save>(loadSave);
  const [screen, setScreen] = useState<Screen>('home');
  const [dest, setDest] = useState<Destination | null>(null);
  const [result, setResult] = useState<FlightResult | null>(null);
  const [rankUp, setRankUp] = useState<string | null>(null);
  const [gameKey, setGameKey] = useState(0);
  const [intro, setIntro] = useState(false); // 「第一天上班」入口
  const { s, portrait, mobile, FW, FH, safe, forceH } = useScale();
  // 加寬的部分：右側最多延伸到背景圖右緣（約 46 場景 px），其餘往左延伸（場景座標 = 畫布 px ÷ 0.75）
  const extra = Math.max(0, FW - 960);
  const extR = mobile ? Math.min(extra / 2, 34) : 0, extL = mobile ? extra - extR : 0;
  // 更新公告：只在啟動時判斷一次（見 notice.ts 的策略說明）
  const [notice, setNotice] = useState<ChangelogEntry | null>(() => {
    const entry = currentEntry();
    const d = decideNotice({ hadSave: hasStoredSave(), save: loadSave(), seen: readSeen(CHANNEL), version: APP_VERSION, hasEntry: !!entry });
    if (d === 'mark') writeSeen(CHANNEL, APP_VERSION);
    return d === 'show' ? entry : null;
  });
  const closeNotice = () => { writeSeen(CHANNEL, APP_VERSION); setNotice(null); };

  const setSave = useCallback((n: Save) => { setSaveState(n); writeSave(n); }, []);
  useEffect(() => { audio.sfxOn = save.settings.sfx; audio.ambOn = save.settings.ambient; if (!save.settings.ambient) audio.stopAmbient(); }, [save.settings]);
  useEffect(() => { const u = () => audio.ensure(); window.addEventListener('pointerdown', u, { once: true }); return () => window.removeEventListener('pointerdown', u); }, []);
  // iOS Safari 需要 touchstart 監聽，按鈕的 :active 按壓效果才會出現
  useEffect(() => { const f = () => {}; document.addEventListener('touchstart', f, { passive: true }); return () => document.removeEventListener('touchstart', f); }, []);
  // 預先載入所有角色與介面素材，避免第一次出現時閃爍
  useEffect(() => { Object.values(ART).forEach((src) => { const im = new Image(); im.src = src as string; }); }, []);

  const start = (d: Destination) => { setDest(d); setGameKey((k) => k + 1); setScreen('game'); };
  const tokyo = DESTS.find((d) => d.id === TUTORIAL_DEST_ID)!;
  // 「第一天上班」（Issue #11）：教學不會寫入航班紀錄、班數、遊戲幣、經驗值、任務或成就
  const startTutorial = () => { setIntro(false); setDest(tokyo); setGameKey((k) => k + 1); setScreen('tutorial'); };
  const skipTutorial = () => { setIntro(false); setSave(saveAfterTutorial(save, 'skipped')); start(tokyo); };
  const tutorialComplete = () => setSave(saveAfterTutorial(save, 'done')); // 5 位完成的當下記錄
  const tutorialDone = (next: 'start' | 'home') => { if (next === 'start') start(tokyo); else setScreen('home'); };
  // 首頁「開始值勤」：真正的新玩家先進入「第一天上班」入口，舊玩家照原本流程
  const goHome = (x: string) => { if (x === 'select' && isNewPlayer(save)) { setIntro(true); return; } setScreen(x as Screen); };
  const onEnd = (r: FlightResult) => {
    const before = rankOf(save.xp);
    const xp = save.xp + r.xp;
    const after = rankOf(xp);
    const stats = {
      assisted: (save.stats?.assisted || 0) + r.referred,
      stories: (save.stats?.stories || 0) + r.stories.filter((x) => x.good).length,
      routes: Array.from(new Set([...(save.stats?.routes || []), r.dest.id])),
    };
    // 升職獎勵：解鎖新的機場場景
    const owned = [...save.owned];
    for (let k = before + 1; k <= after; k++) { const sc = RANK_SCENES[k]; if (sc && !owned.includes(sc)) owned.push(sc); }
    let ns: Save = {
      ...save, coins: save.coins + r.coins, xp, flights: save.flights + 1, tutorialSeen: true, stats, owned,
      best: { ...save.best, [r.dest.id]: Math.max(save.best[r.dest.id] || 0, r.stars) },
      records: [...save.records, { dest: r.dest.city, flightNo: r.dest.flightNo, stars: r.stars, score: r.score, boarded: r.boarded, total: r.total, sat: r.sat, coins: r.coins, date: Date.now() }].slice(-60),
    };
    // 成就
    const have = new Set(save.achievements || []);
    const newAch = ACHIEVEMENTS.filter((a) => !have.has(a.id) && a.check(r, ns)).map((a) => a.id);
    ns = { ...ns, achievements: [...have, ...newAch] };
    // 航班中途已寫入存檔的成就（第一次交接娃娃車）也在結算畫面列為本班新成就；不會重複加入存檔
    r = { ...r, newAch: Array.from(new Set([...(r.midAch || []), ...newAch])) };
    setSave(ns);
    setRankUp(after > before ? RANKS[after].name : null);
    try { if (location.search.includes('speed=')) (window as any).__fmb_result = r; } catch { /* */ }
    setResult(r); setScreen('result');
  };

  let body: React.ReactNode = null;
  switch (screen) {
    case 'home': body = <>
      <Home save={save} go={goHome} />
      {intro && <TutorialIntro save={save} onStart={startTutorial} onSkip={skipTutorial} onBack={() => setIntro(false)} />}
    </>; break;
    case 'select': body = <FlightSelect save={save} setSave={setSave} onBack={() => setScreen('home')} onStart={start} />; break;
    case 'staff': body = <Staff save={save} setSave={setSave} onBack={() => setScreen(result ? 'home' : 'home')} />; break;
    case 'records': body = <Records save={save} onBack={() => setScreen('home')} />; break;
    case 'settings': body = <Settings save={save} setSave={setSave} onBack={() => setScreen('home')} onReset={() => { clearSave(); setSave(defaultSave()); setScreen('home'); }} onReplayTutorial={startTutorial} />; break;
    case 'tutorial': body = dest && <Game key={gameKey} dest={dest} save={save} tutorialMode
      onEnd={() => { /* 教學不會走一般結算 */ }} onQuit={() => setScreen('home')} onTutorialDone={tutorialDone} onTutorialComplete={tutorialComplete}
      onToggleSfx={() => setSave({ ...save, settings: { ...save.settings, sfx: !save.settings.sfx } })} />; break;
    case 'game': body = dest && <Game key={gameKey} dest={dest} save={save}
      onEnd={onEnd} onStrollerHandover={() => setSave(saveAfterStroller(save))} onWheelchairHandover={() => setSave(saveAfterWheelchair(save))} onQuit={() => { setSave({ ...save, tutorialSeen: true }); setScreen('home'); }}
      onToggleSfx={() => setSave({ ...save, settings: { ...save.settings, sfx: !save.settings.sfx } })} />; break;
    case 'result': body = result && <Result r={result} save={save} rankUp={rankUp} onAgain={() => setScreen('select')} onHome={() => setScreen('home')} onUpgrade={() => setScreen('staff')} />; break;
  }

  return (
    <div className="viewport" style={forceH ? { height: forceH, bottom: 'auto' } : undefined}>
      {DEBUG_VIEWPORT && <ViewportDebug />}
      <div className={`frame ${mobile ? 'm960' : ''} ${mobile && s < 0.66 ? 'tiny' : ''} ${mobile && extra > 0 ? 'wide' : ''}`}
        style={{ width: FW, height: FH, transform: `translate(-50%, -50%) scale(${s})`,
          ['--fw' as any]: `${FW}px`, ['--wxl' as any]: `${(extL / 0.75).toFixed(1)}px`, ['--wxr' as any]: `${(extR / 0.75).toFixed(1)}px`,
          ['--safe-l' as any]: `${safe.l.toFixed(1)}px`, ['--safe-r' as any]: `${safe.r.toFixed(1)}px`, ['--safe-b' as any]: `${safe.b.toFixed(1)}px`,
          // 手機：依實際縮放換算，讓觸控範圍 ≥ 44 CSS px、最小文字 ≥ 12 CSS px
          ['--tap' as any]: `${Math.ceil(46 / s)}px`, ['--fmin' as any]: `${Math.ceil(12.5 / s)}px`, ['--fbody' as any]: `${Math.ceil(14 / s)}px` }}>
        {body}
        {screen === 'home' && notice && !intro && <ChangelogDialog mode="notice" entries={[notice]} onClose={closeNotice} />}
      </div>
      {portrait && (
        <div className="rotate">
          <div className="rot-phone"><div className="rot-screen"><Img k={save.staff === 'm' ? 'staff_male' : 'staff_female'} style={{ height: 120 }} /></div></div>
          <div className="rot-title">請將手機轉為橫向</div>
          <div className="rot-sub">Rotate your phone to start boarding</div>
        </div>
      )}
    </div>
  );
}
