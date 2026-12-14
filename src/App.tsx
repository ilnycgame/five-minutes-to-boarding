import React, { useEffect, useState, useCallback } from 'react';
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

function useScale() {
  // 手機橫向（1280×720 縮放後低於 80%）改用獨立的 960×540 版面，字級與按鈕相對放大約 1.33 倍
  const calc = () => {
    const w = window.innerWidth; const h = window.innerHeight;
    const mobile = Math.min(w / 1280, h / 720) < 0.8;
    const FW = mobile ? 960 : 1280, FH = mobile ? 540 : 720;
    return { s: Math.min(w / FW, h / FH), mobile, FW, FH, portrait: h > w * 1.05 && Math.min(w, h) < 900 };
  };
  const [v, setV] = useState(calc);
  useEffect(() => {
    const f = () => setV(calc());
    const o = () => window.setTimeout(f, 200);
    window.addEventListener('resize', f); window.addEventListener('orientationchange', o);
    return () => { window.removeEventListener('resize', f); window.removeEventListener('orientationchange', o); };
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
  const { s, portrait, mobile, FW, FH } = useScale();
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
    <div className="viewport">
      <div className={`frame ${mobile ? 'm960' : ''} ${mobile && s < 0.66 ? 'tiny' : ''}`}
        style={{ width: FW, height: FH, transform: `translate(-50%, -50%) scale(${s})`,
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
