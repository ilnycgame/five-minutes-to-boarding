import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFocusTrap } from '../focusTrap';
import { FG_STYLE, gateBg } from '../art/skyMask';
import type { Save, FlightResult, Destination } from '../types';
import { DESTS, RANKS, rankOf, UPGRADES, COSMETICS } from '../data';
import { ACHIEVEMENTS, RANK_REWARDS, achievementIcon, commentLines, eventsUnlocked } from '../progress';
import { prepareFlight, holdPrepared, plannedCount, plannedPaxText } from '../flightPrep';
import { missionRows, NO_MISSION_TEXT } from '../missionView';
import { splitComment, boardableNote, delayText, resultDimensions, DIMENSION_TONE_TEXT, threeStarMissHint } from '../resultView';
import { routeBests, achievementProgress } from '../recordsView';
import { Img, Glyph, StaffImg, staffKey, type StaffMood } from '../art/Sprites';
import { UNIFORMS, getUniformDef, purchaseOrEquipUniform, rankAccessoryOf, resolveUniformId } from '../uniforms';
import { buyCheckinUniform, checkinUniformCards, markCheckinSession, pickCheckinUniform, pickStaff, readCheckinSession, shouldAutoOpenCheckin, shownCheckinUniform } from '../dutyLook';
import type { ArtKey } from '../art';
import { audio } from '../audio';
import { VERSION_TEXT, CHANNEL, CHANNEL_LABEL, RELEASE_DATE, COMMIT } from '../version';
import { visibleChangelog, type ChangelogEntry } from '../changelog';
import { flightGameSeconds, fmtGameTime, fmtRealTime } from '../timing';
import { defaultFlightSelection } from '../flightSelectDefault';

/** PR #51 留下的細節：分母說明「（另有…，不計入）」換行時，把收尾的「入）」綁在一起，避免「）」單獨掉到下一行（只改顯示，文字不變） */
function keepCloseParen(text: string) {
  const i = text.lastIndexOf('不計入）');
  if (i < 0) return text;
  return <>{text.slice(0, i + 2)}<span className="nb-close">{text.slice(i + 2, i + 4)}</span>{text.slice(i + 4)}</>;
}

function Coin({ size = 24 }: { size?: number }) { return <Img k="p_coin" style={{ height: size, verticalAlign: 'middle' }} />; }
function StarImg({ on, size = 60 }: { on: boolean; size?: number }) { return <Img k="p_star" className={on ? '' : 'star-off'} style={{ height: size }} />; }

function TopBar({ save, onBack, title, extra }: { save: Save; onBack: () => void; title: string; extra?: React.ReactNode }) {
  const wallet = <div className="wallet2"><Coin /> {save.coins}</div>;
  return (
    <div className="topbar">
      <button className="back2" onClick={() => { audio.play('click'); onBack(); }}><Glyph name="back" size={22} />返回</button>
      <div className="sheet-tag big">{title}</div>
      {extra ? <div className="topbar-end">{extra}{wallet}</div> : wallet}
    </div>
  );
}


// ================= 版本號與更新紀錄 =================
function VersionTag({ version, beta }: { version: string; beta: boolean }) {
  return <span className={`ver-tag ${beta ? 'beta' : ''}`}>v{version}{beta && <i>Beta</i>}</span>;
}

/** 更新公告（mode="notice"，只顯示目前版本）或完整更新紀錄（mode="log"）。內容可捲動。 */
export function ChangelogDialog({ mode, entries, onClose }: { mode: 'notice' | 'log'; entries: ChangelogEntry[]; onClose: () => void }) {
  return (
    <div className="overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cl-card" role="dialog" aria-modal="true" aria-label={mode === 'notice' ? '更新公告' : '更新紀錄'}>
        <div className="cl-head">
          <div className="ev2-title">{mode === 'notice' ? '更新公告' : '更新紀錄'}</div>
          {mode === 'notice' && <small>{CHANNEL_LABEL[CHANNEL]}</small>}
        </div>
        <div className="cl-body">
          {entries.map((e) => (
            <section key={e.version} className="cl-entry">
              <div className="cl-meta"><VersionTag version={e.version} beta={e.channel === 'beta'} /><span>{e.date}</span></div>
              <ul>{e.items.map((t, i) => <li key={i}>{t}</li>)}</ul>
            </section>
          ))}
          {mode === 'notice' && <p className="cl-foot">之後可以在「設定 → 更新紀錄」再次查看。</p>}
        </div>
        <button className="ubtn u-blue wide cl-close" onClick={() => { audio.play('click'); onClose(); }}>{mode === 'notice' ? '知道了' : '關閉'}</button>
      </div>
    </div>
  );
}

// ================= 首頁 =================
export function Home({ save, go }: { save: Save; go: (s: string) => void }) {
  const r = rankOf(save.xp);
  const items: { id: string; label: string; cls: string; icon: 'plane' | 'badge' | 'book' | 'gear' }[] = [
    { id: 'select', label: '開始值勤', cls: 'u-start', icon: 'plane' },
    { id: 'staff', label: '我的地勤', cls: 'u-blue', icon: 'badge' },
    { id: 'records', label: '航班紀錄', cls: 'u-pink', icon: 'book' },
    { id: 'settings', label: '設定', cls: 'u-mint', icon: 'gear' },
  ];
  return (
    <div className={`screen home2 scene-${save.scene}`}>
      <Img k="bg_gate" className="home-bg" />
      {/* 窗外飛機：畫在背景與「室內前景」之間，只從窗戶的天空露出來 */}
      <div className="home-sky"><Img k="p_plane" className="home-fly" /></div>
      <Img k="bg_gate" className="home-bg bg-fg" style={FG_STYLE} />
      <div className="scene-grade" />
      <div className="home-veil" />
      <Img k="logo" className="home-logo" />
      <div className="home-grid">
        {items.map((it) => (
          <button key={it.id} className={`ubtn ${it.cls} home-btn`} onClick={() => { audio.ensure(); audio.play('click'); go(it.id); }}>
            <Glyph name={it.icon} size={34} />{it.label}
          </button>
        ))}
      </div>
      <div className="home-chars">
        <Img k="pax_family" className="hc hc1" />
        <Img k="pax_vacation" className="hc hc2" />
        <StaffImg g={save.staff} mood="happy" uniform={save.uniform} rank={rankOf(save.xp)} className="hc hc-staff" />
        <Img k="pax_business" className="hc hc3" />
      </div>
      <div className="home-bubble">每一班飛機都要準時起飛，<br />但每位旅客都有自己的故事。</div>
      <div className="home-board">
        <div className="hb-title"><Glyph name="plane" size={20} />今日航班資訊</div>
        <div className="hb-head"><span>航班</span><span>目的地</span><span>狀態</span></div>
        {DESTS.map((d) => {
          const locked = d.minRank > r; const best = save.best[d.id] || 0;
          return (<div key={d.id} className={`hb-row ${locked ? 'locked' : ''}`}>
            <span><i />{d.flightNo}</span><span>{d.city}</span>
            <span className={locked ? 'st-lock' : best ? 'st-done' : 'st-open'}>{locked ? `需${RANKS[d.minRank].name}` : best ? '★'.repeat(best) : '登機中'}</span>
          </div>);
        })}
      </div>
      <div className="home-badges">
        {/* 設計檢查 #12：職級、遊戲幣、已執勤班次合成一顆小標籤 */}
        <span className="pill home-status">
          <span>{RANKS[r].name}</span><i className="hs-sep" aria-hidden="true" />
          <span className="hs-coin"><Coin size={22} /> {save.coins}</span><i className="hs-sep" aria-hidden="true" />
          <span>已執勤 {save.flights} 班</span>
        </span>
        <span className={`pill ver-pill ${CHANNEL}`} title={COMMIT ? `建置 ${COMMIT}` : undefined}>{VERSION_TEXT}{CHANNEL === 'beta' && <b>{CHANNEL_LABEL.beta}</b>}</span>
      </div>
    </div>
  );
}

const DEST_SPRITE: Record<string, ArtKey> = { tyo: 'pax_business', sel: 'pax_lost', hkg: 'pax_hkg_transfer', bkk: 'pax_vacation', cts: 'pax_cts_winter', par: 'pax_foreign', nyc: 'pax_rush' };

// ================= 航班選擇 =================
export function FlightSelect({ save, setSave, onBack, onStart, holdCheckin = false }: { save: Save; setSave: (s: Save) => void; onBack: () => void; onStart: (d: Destination) => void; holdCheckin?: boolean }) {
  const r = rankOf(save.xp);
  // 今日執勤報到：每個工作階段第一次進入選航班時自動彈出（session 判定見 dutyLook.ts）；
  // 剛完成／跳過「第一天上班」的工作階段不彈；更新公告還開著時先不彈（holdCheckin）。之後可從右上角頭像重新打開
  const [checkin, setCheckin] = useState(() => shouldAutoOpenCheckin({ session: readCheckinSession(), noticeOpen: holdCheckin }));
  useEffect(() => {
    if (checkin) { if (!readCheckinSession()) markCheckinSession('shown'); return; }
    if (shouldAutoOpenCheckin({ session: readCheckinSession(), noticeOpen: holdCheckin })) setCheckin(true);
  }, [checkin, holdCheckin]);
  const equippedUni = resolveUniformId(save.uniform, save.owned);
  // 第一次正式值勤預選東京（Issue #11）；之後預設第一條已解鎖但還沒飛過的航線，全都飛過才選最後一條已解鎖航線（Iris 2026-12-28），玩家都可以自由選擇
  const [sel, setSel] = useState(() => defaultFlightSelection(save, r));
  const d = DESTS.find((x) => x.id === sel)!;
  // 設計檢查 #8：選好航線時就先準備這一班（旅客與任務），右欄直接顯示本班任務；按開始時 Game 沿用同一班
  const challengeOn = !!save.challenge && r >= 4;
  const prep = useMemo(() => prepareFlight(d, save), [d, r, challengeOn, save]);
  useEffect(() => { holdPrepared(prep); }, [prep]);
  const missions = missionRows(prep.missions);
  // Issue #30：詳情區下面還有沒捲到的內容時，底部顯示漸層提示
  const sdRef = useRef<HTMLDivElement>(null);
  const [sdMore, setSdMore] = useState(false);
  const sdCheck = () => {
    const el = sdRef.current; if (!el) return;
    setSdMore(el.scrollHeight - el.clientHeight > 2 && el.scrollTop + el.clientHeight < el.scrollHeight - 4);
  };
  useLayoutEffect(() => {
    const el = sdRef.current; if (!el) return;
    el.scrollTop = 0; sdCheck();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(sdCheck) : null;
    ro?.observe(el); Array.from(el.children).forEach((c) => ro?.observe(c));
    window.addEventListener('resize', sdCheck);
    return () => { ro?.disconnect(); window.removeEventListener('resize', sdCheck); };
  }, [d.id, r]);
  useLayoutEffect(sdCheck, [save.challenge]);
  return (
    <div className="screen paper sel-screen">
      <TopBar save={save} onBack={onBack} title="選擇今日航班" extra={
        // 常駐的精簡角落入口：目前造型的小頭像（重用既有立繪），點了重新打開「今日執勤報到」；放在頂列遊戲幣左邊，不佔航班表與開始按鈕
        <button type="button" className="ck-entry" data-ui="checkin-entry" aria-label={`今日執勤報到：換裝（目前${save.staff === 'm' ? '男' : '女'}地勤・${getUniformDef(equippedUni).name}）`} title="今日執勤報到・換裝"
          onClick={() => { audio.play('click'); setCheckin(true); }}>
          <span className="ck-entry-ava" aria-hidden="true"><StaffImg g={save.staff} uniform={equippedUni} rank={r} pose="welcome" /></span>
          <span className="ck-entry-label">換裝</span>
        </button>
      } />
      <div className="sel-body">
        <div className="fids-board">
          <div className="fb-head"><span>航班</span><span>目的地</span><span>登機門</span><span>狀態</span></div>
          {DESTS.map((x) => {
            const locked = x.minRank > r; const best = save.best[x.id] || 0;
            return (
              <button key={x.id} className={`fb-row ${sel === x.id ? 'on' : ''} ${locked ? 'locked' : ''}`} onClick={() => { audio.play('click'); if (!locked) setSel(x.id); }}>
                <span><i style={{ background: x.color }} />{x.flightNo}</span>
                <span>{x.city}<small>{x.cityEn}</small></span>
                <span>B16</span>
                <span className="fb-state">{locked ? `需：${RANKS[x.minRank].name}` : best ? <span className="mini-stars">{[1, 2, 3].map((n) => <StarImg key={n} on={n <= best} size={20} />)}</span> : '準備登機'}</span>
              </button>
            );
          })}
        </div>
        <div className="card sd">
          {/* Issue #30：詳情區底部的捲動漸層提示（下面還有內容時才顯示，捲到底淡出；不接收點擊） */}
          <div className="sd-scroll-wrap">
          <div className="sd-scroll" ref={sdRef} onScroll={sdCheck}>
          <div className="sd-top" style={{ background: `linear-gradient(135deg, ${d.color}, #FFF9F0)` }}>
            <Img k="p_plane" className="sd-plane2" />
            <Img k={DEST_SPRITE[d.id]} className="sd-pax" />
            <div className="sd-route">TPE ✈ {d.code}</div>
          </div>
          <div className="sd-title">{d.city} <small>{d.cityEn}</small></div>
          <div className="sd-trait" aria-label="本航線特色"><span>本航線特色</span>{d.trait}</div>
          <p className="sd-blurb">{d.blurb}</p>
          {/* 設計檢查 #10：旅客數、組別、報酬、倒數收成一行；旅客數和遊戲中「已登機 n／N」用同一個 N（預計旅客） */}
          <div className="sd-meta" aria-label="航班資訊">
            <span className="sd-meta-pax" title={plannedPaxText(plannedCount(prep))}><b>{plannedPaxText(plannedCount(prep))}</b></span>
            <span>{d.groups} 組</span>
            <span><Coin size={16} /> {d.reward}</span>
            <span title={`實際約 ${fmtRealTime(flightGameSeconds(d, save.upgrades))}；倒數結束即停止登機`}>倒數 {fmtGameTime(flightGameSeconds(d, save.upgrades))}</span>
          </div>
          {/* 設計檢查 #8：本班任務（內容、獎勵和結算畫面相同） */}
          <section className="sd-missions" aria-label="本班任務">
            <div className="sd-missions-head">本班任務{missions.length > 0 && <small>完成可得額外遊戲幣</small>}</div>
            {missions.length ? missions.map((m) => (
              <div key={m.id} className="sd-mission"><i aria-hidden="true" /><span>{m.title}</span><b>+{m.reward}</b></div>
            )) : <div className="sd-mission none"><span>{NO_MISSION_TEXT}</span></div>}
          </section>
          {/* 設計檢查 #10：難度、特殊挑戰、事件清單、主管挑戰收進「航線細節」，預設收合 */}
          <details className="sd-more">
            <summary>航線細節<small>難度 {'★'.repeat(d.minRank + 1)}{'☆'.repeat(4 - d.minRank)}</small></summary>
            <div className="sd-time">距離停止登機：遊戲時間 {fmtGameTime(flightGameSeconds(d, save.upgrades))}（實際約 {fmtRealTime(flightGameSeconds(d, save.upgrades))}）。倒數結束即停止登機。</div>
            {/* 特殊挑戰提示：巴黎的提示只講機長事件（停止登機提前 30 秒），跟著機長事件實際解鎖職級顯示（Iris 2026-12-31 由 Lv.3 提前到 Lv.2）；紐約維持 Lv.3 */}
            {d.challenge && (r >= 3 || (d.id === 'par' && eventsUnlocked(r).has('captain'))) && <div className="sd-challenge">{d.challenge}</div>}
            <div className="sd-events">目前職級會遇到的事件：{RANK_REWARDS.slice(0, r + 1).flatMap((x) => x.events).join('、')}</div>
            {r >= 4 && <label className="sd-toggle" onClick={() => { audio.play('click'); setSave({ ...save, challenge: !save.challenge }); }}><span className={`switch ${save.challenge ? 'on' : ''}`}><i /></span>主管挑戰模式（旅客 +3、異常增加、報酬 ×1.5）</label>}
          </details>
          </div>
          <div className={`sd-fade ${sdMore ? 'on' : ''}`} aria-hidden="true" />
          </div>
          <button className="ubtn u-start wide big" onClick={() => { audio.play('ok'); onStart(d); }}><Glyph name="plane" size={34} />開始登機作業</button>
        </div>
      </div>
      {checkin && <DutyCheckinDialog save={save} setSave={setSave} rank={r} onClose={() => setCheckin(false)} />}
    </div>
  );
}

/** 小鎖頭（灰階鎖頭用，純 SVG，不新增圖檔） */
function LockIcon({ size = 16 }: { size?: number }) {
  return (
    <svg className="ck-lock" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7.5 10.5 V7.5 a4.5 4.5 0 0 1 9 0 v3" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
      <path d="M7.5 10.5 V7.5 a4.5 4.5 0 0 1 9 0 v3" fill="none" stroke="#6B7280" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="4.5" y="10" width="15" height="11" rx="3" fill="#8A93A3" stroke="#fff" strokeWidth="1.6" />
      <circle cx="12" cy="15" r="1.6" fill="#fff" />
    </svg>
  );
}

/**
 * 「今日執勤報到」換裝視窗（取代 PR #78 的執勤形象快選列）
 * 三個視覺焦點：左＝地勤立繪預覽＋女／男切換；右＝可捲動的制服格（試穿中的未解鎖款下方出現購買列）；下＝唯一的確認按鈕。
 * 已解鎖制服點了立刻穿上；未解鎖只試穿（不扣幣），按「購買」才扣幣。沒買就確認或關閉 → 試穿丟掉，維持原本穿著的款式。
 */
function DutyCheckinDialog({ save, setSave, rank, onClose }: { save: Save; setSave: (s: Save) => void; rank: number; onClose: () => void }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box);
  const cards = checkinUniformCards(save, preview);
  const shown = shownCheckinUniform(save, preview);
  const shownDef = getUniformDef(shown);
  const trying = cards.find((c) => c.trying) || null;
  // 試穿一律只存在這個元件的狀態裡；關閉時整個丟掉，存檔裡的制服不變（＝還原成原本穿著的款式）
  const close = () => { setPreview(null); onClose(); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const chooseStaff = (g: 'f' | 'm') => {
    audio.play('click');
    const ns = pickStaff(save, g);
    if (ns !== save) setSave(ns);
  };
  const chooseUniform = (id: string) => {
    const res = pickCheckinUniform(save, id);
    setMsg('');
    if (res.status === 'equipped') { audio.play('pop'); setSave(res.save); }
    else audio.play('click');
    setPreview(res.preview);
  };
  const buy = () => {
    if (!trying) return;
    const res = buyCheckinUniform(save, trying.id);
    if (res.status === 'insufficient_coins') { audio.play('err'); setMsg('遊戲幣不足，再飛幾班吧！'); return; }
    if (res.status !== 'purchased' && res.status !== 'equipped') return;
    audio.play('coin'); setSave(res.save); setPreview(null);
    setMsg(`購買並換穿「${res.uniform!.name}」！`);
  };
  return (
    <div className="overlay ck-overlay" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="ck-card" role="dialog" aria-modal="true" aria-labelledby="ck-title" ref={box} data-ui="checkin-dialog">
        <div className="ck-head">
          <div className="ev2-title" id="ck-title">今日執勤報到</div>
          <span className="ck-sub">換好制服就出發吧！</span>
          <span className="ck-wallet" aria-label={`遊戲幣 ${save.coins}`}><Coin size={20} /> {save.coins}</span>
        </div>
        <div className="ck-main">
          <section className="ck-left" aria-label="地勤預覽">
            <div className={`ck-stage ${trying ? 'trying' : ''}`}>
              <StaffImg g={save.staff} uniform={shown} rank={rank} pose="welcome" className="ck-figure" />
              <span className="ck-tag" role="status" data-ui="checkin-shown" data-uniform={shown}><small>{trying ? '試穿中・未購買' : '穿著中'}</small><b>{shownDef.name}</b></span>
            </div>
            <div className="ck-staff" role="group" aria-label="執勤地勤">
              {(['f', 'm'] as const).map((g) => (
                <button key={g} type="button" className={`ck-g ${save.staff === g ? 'on' : ''}`} aria-pressed={save.staff === g} data-ck-staff={g} onClick={() => chooseStaff(g)}>
                  {g === 'f' ? '女地勤' : '男地勤'}
                </button>
              ))}
            </div>
          </section>
          <section className="ck-right" aria-label="制服">
            <div className="ck-unis" role="group" aria-label="制服">
              {cards.map((c) => (
                <button key={c.id} type="button" data-ck-uniform={c.id}
                  className={`ck-uni ${c.equipped ? 'on' : ''} ${c.trying ? 'trying' : ''} ${c.owned ? '' : 'locked'}`}
                  aria-pressed={c.equipped || c.trying}
                  aria-label={c.owned ? `${c.equipped ? '穿戴中：' : '換穿'}${c.name}` : `試穿${c.name}（未解鎖，${c.cost} 遊戲幣）`}
                  onClick={() => chooseUniform(c.id)}>
                  <span className="ck-uni-ava" style={{ ['--sw' as any]: c.color }}><StaffImg g={save.staff} uniform={c.id} pose="welcome" /></span>
                  <span className="ck-uni-name">{c.name}</span>
                  <span className={`ck-uni-state ${c.owned ? '' : 'price'}`}>{c.equipped ? '穿戴中' : c.trying ? '試穿中' : c.owned ? '已擁有' : <><Coin size={16} /> {c.cost}</>}</span>
                  {!c.owned && <LockIcon size={20} />}
                </button>
              ))}
            </div>
            {trying ? (
              <div className={`ck-buy ${trying.affordable ? '' : 'poor'}`} data-ui="checkin-buybar">
                <span className="ck-buy-text">{trying.affordable ? <>試穿中・喜歡就買下來</> : <>遊戲幣不足，還差 <b>{trying.cost - save.coins}</b></>}</span>
                <button type="button" className="ubtn u-buy ck-buy-btn" data-ui="checkin-buy" disabled={!trying.affordable} onClick={buy}
                  aria-label={trying.affordable ? `花 ${trying.cost} 遊戲幣購買並穿上${trying.name}` : `遊戲幣不足，無法購買${trying.name}`}>
                  <Coin size={20} /> {trying.cost} 購買
                </button>
              </div>
            ) : (
              <div className="ck-note" role="status">{msg || '點已擁有的制服立刻換穿；未解鎖的可以先試穿'}</div>
            )}
          </section>
        </div>
        <button type="button" className="ubtn u-start wide ck-confirm" data-autofocus data-ui="checkin-confirm" onClick={() => { audio.play('ok'); close(); }}>
          <Glyph name="plane" size={28} />確認報到，去選航班
        </button>
      </div>
    </div>
  );
}
// ================= 我的地勤 =================
const UP_ICON: Record<string, ArtKey> = { scanner: 'p_pass', monitor: 'p_passport', seats: 'p_seat', mic: 'p_headphones' };
const LOUNGE_ICON: Record<string, ArtKey> = { l_plant: 'p_heart', l_coffee: 'p_coffee', l_poster: 'p_plane', l_sofa: 'p_seat' };

export function Staff({ save, setSave, onBack }: { save: Save; setSave: (s: Save) => void; onBack: () => void }) {
  const [tab, setTab] = useState<'equip' | 'uniform' | 'scene' | 'lounge' | 'rank' | 'ach'>('equip');
  const [previewUni, setPreviewUni] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const r = rankOf(save.xp); const next = RANKS[r + 1];
  const acc = rankAccessoryOf(r);
  const equippedUni = resolveUniformId(save.uniform, save.owned);
  const shownUni = tab === 'uniform' && previewUni ? previewUni : equippedUni;
  const shownDef = getUniformDef(shownUni);
  const isPreviewing = tab === 'uniform' && previewUni !== null && previewUni !== equippedUni;
  const prog = next ? (save.xp - RANKS[r].xp) / (next.xp - RANKS[r].xp) : 1;
  const flash = (m: string) => { setMsg(m); window.setTimeout(() => setMsg(''), 1800); };
  const buyUp = (id: string) => {
    const u = UPGRADES.find((x) => x.id === id)!; const lv = save.upgrades[id] || 0;
    if (lv >= u.max) return; const cost = u.cost[lv];
    if (save.coins < cost) { audio.play('err'); flash('遊戲幣不足，再飛幾班吧！'); return; }
    audio.play('coin'); setSave({ ...save, coins: save.coins - cost, upgrades: { ...save.upgrades, [id]: lv + 1 } }); flash(`${u.name} 升級完成！`);
  };
  const buyCos = (id: string) => {
    const c = COSMETICS.find((x) => x.id === id)!;
    if (save.owned.includes(id)) { if (c.type === 'scene') { audio.play('pop'); setSave({ ...save, scene: id }); flash(`下一班將在「${c.name}」值勤`); } return; }
    if (save.coins < c.cost) { audio.play('err'); flash('遊戲幣不足'); return; }
    audio.play('coin');
    const ns = { ...save, coins: save.coins - c.cost, owned: [...save.owned, id] };
    if (c.type === 'scene') ns.scene = id;
    setSave(ns); flash(`購買 ${c.name}！`);
  };
  const buyUni = (id: string) => {
    const res = purchaseOrEquipUniform(save, id);
    if (res.status === 'insufficient_coins') { audio.play('err'); flash('遊戲幣不足，再飛幾班吧！'); return; }
    if (res.status === 'already_equipped' || res.status === 'invalid') return;
    if (res.status === 'equipped') {
      audio.play('pop'); setSave(res.save); setPreviewUni(null);
      flash(`已換穿「${res.uniform!.name}」`);
      return;
    }
    audio.play('coin'); setSave(res.save); setPreviewUni(null);
    flash(`購買並換穿「${res.uniform!.name}」！`);
  };
  return (
    <div className="screen paper">
      <TopBar save={save} onBack={onBack} title="我的地勤" />
      <div className="staff-body">
        <div className="card staff-left2">
          <div className="sheet-tag">選擇地勤主角</div>
          <div className="turn">
            {(['f', 'm'] as const).map((gk) => (
              <button key={gk} className={`pick ${save.staff === gk ? 'on' : ''}`} onClick={() => { audio.play('pop'); setSave({ ...save, staff: gk }); }}>
                <StaffImg g={gk} uniform={shownUni} rank={r} pose="welcome" className="pick-staff" />
                <span>{gk === 'f' ? '女地勤' : '男地勤'}</span>
              </button>
            ))}
          </div>
          {tab === 'uniform' && (
            <div className="uni-preview-bar" role="status">
              <span className="upb-name">{isPreviewing ? '試穿預覽：' : '目前穿著：'}<b>{shownDef.name}</b></span>
              <span className="upb-acc">職級配件：{acc.label}</span>
            </div>
          )}
          <div className="sl-rank">{RANKS[r].name}<small>{RANKS[r].en}</small></div>
          <div className="xpbar"><div style={{ width: `${prog * 100}%` }} /></div>
          <div className="muted small">{next ? `經驗 ${save.xp} / ${next.xp}　下一階：${next.name}` : '已達最高職級！'}</div>
          <div className="rank-path">{RANKS.map((k, i) => <span key={k.name} className={i <= r ? 'on' : ''}>{k.name}</span>)}</div>
        </div>
        <div className="staff-right">
          <div className="tabs2">
            {([['equip', '設備升級'], ['uniform', '制服'], ['scene', '機場場景'], ['lounge', '休息室'], ['rank', '升職獎勵'], ['ach', '成就']] as const).map(([k, l]) => (
              <button key={k} className={tab === k ? 'on' : ''} onClick={() => { audio.play('click'); setTab(k); if (k !== 'uniform') setPreviewUni(null); }}>{l}</button>
            ))}
          </div>
          {tab === 'equip' && (
            <div className="grid2">
              {UPGRADES.map((u) => {
                const lv = save.upgrades[u.id] || 0; const maxed = lv >= u.max;
                return (
                  <div key={u.id} className="ucard2">
                    <div className="uc-icon"><Img k={UP_ICON[u.id]} /></div>
                    <div className="uc-body">
                      <div className="uc-name">{u.name} <span className="lv">Lv.{lv}</span></div>
                      <div className="uc-now">{u.desc[lv]}</div>
                      {!maxed && <div className="uc-next">下一級：{u.desc[lv + 1]}</div>}
                    </div>
                    <button className="ubtn u-buy" disabled={maxed} onClick={() => buyUp(u.id)}>{maxed ? '已滿級' : <><Coin size={20} /> {u.cost[lv]}</>}</button>
                  </div>
                );
              })}
            </div>
          )}
          {tab === 'uniform' && (
            <div className="uni-panel">
              <div className="uni-rank-banner">
                <span className="urb-tag">免費升職配件</span>
                <span className="urb-text"><b>{RANKS[r].name}</b>：{acc.detail}（換穿任何款式都會保留）</span>
              </div>
              <div className="grid2">
                {UNIFORMS.map((u) => {
                  const own = u.cost === 0 || save.owned.includes(u.id);
                  const using = equippedUni === u.id;
                  const trying = shownUni === u.id && !using;
                  return (
                    <div
                      key={u.id}
                      className={`ucard2 uni-card${using ? ' uni-using' : ''}${trying ? ' uni-trying' : ''}`}
                      data-uniform-card={u.id}
                      onClick={() => { audio.play('click'); setPreviewUni(u.id === equippedUni ? null : u.id); }}
                    >
                      <div className="uc-uni">
                        <StaffImg g={save.staff} uniform={u.id} rank={r} pose="welcome" className="uc-uni-img" />
                      </div>
                      <div className="uc-body">
                        <div className="uc-name">
                          {u.name}
                          {using && <span className="uni-pill on">穿戴中</span>}
                          {!using && trying && <span className="uni-pill try">試穿中</span>}
                        </div>
                        <div className="uc-now">{u.desc}</div>
                      </div>
                      <button
                        className="ubtn u-buy"
                        disabled={using}
                        data-uniform-btn={u.id}
                        onClick={(e) => { e.stopPropagation(); buyUni(u.id); }}
                      >
                        {using ? '穿戴中' : own ? '換穿' : <><Coin size={20} /> {u.cost}</>}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {tab === 'scene' && (
            <div className="grid2">
              {COSMETICS.filter((c) => c.type === 'scene').map((c) => {
                const own = save.owned.includes(c.id); const using = save.scene === c.id;
                return (
                  <div key={c.id} className="ucard2">
                    <div className={`uc-scene scene-${c.id}`}><Img k="bg_gate" /><div className="scene-grade" /></div>
                    <div className="uc-body"><div className="uc-name">{c.name}</div><div className="uc-now">{c.desc}</div></div>
                    <button className="ubtn u-buy" disabled={using} onClick={() => buyCos(c.id)}>{using ? '使用中' : own ? '使用' : <><Coin size={20} /> {c.cost}</>}</button>
                  </div>
                );
              })}
            </div>
          )}
          {tab === 'rank' && (
            <div className="rank-list">
              {RANKS.map((k, i) => {
                const rw = RANK_REWARDS[i];
                const items = [...rw.routes.map((x) => `航線：${x}`), ...rw.events.map((x) => `事件：${x}`), ...rw.scenes.map((x) => `場景：${x}`), ...rw.features];
                return (<div key={k.name} className={`rank-item ${i <= r ? 'on' : ''}`}>
                  <div className="ri-name">{i <= r ? '✓ ' : ''}{k.name}<small>{k.xp} EXP</small></div>
                  <div className="ri-items">{items.map((x) => <span key={x}>{x}</span>)}</div>
                </div>);
              })}
            </div>
          )}
          {tab === 'ach' && (
            <div className="grid2">
              {ACHIEVEMENTS.map((a) => {
                const got = (save.achievements || []).includes(a.id);
                return (<div key={a.id} className={`ucard2 ${got ? '' : 'locked-ach'}`}>
                  <div className={`uc-icon${a.icon ? ' uc-icon-badge' : ''}`}><Img k={achievementIcon(a)} className={got ? '' : 'star-off'} /></div>
                  <div className="uc-body"><div className="uc-name">{a.title}</div><div className="uc-now">{a.desc}</div></div>
                </div>);
              })}
            </div>
          )}
          {tab === 'lounge' && (
            <div className="grid2">
              {COSMETICS.filter((c) => c.type === 'lounge').map((c) => {
                const own = save.owned.includes(c.id);
                return (
                  <div key={c.id} className="ucard2">
                    <div className="uc-icon"><Img k={LOUNGE_ICON[c.id]} /></div>
                    <div className="uc-body"><div className="uc-name">{c.name}</div><div className="uc-now">{c.desc}</div></div>
                    <button className="ubtn u-buy" disabled={own} onClick={() => buyCos(c.id)}>{own ? '已擺放' : <><Coin size={20} /> {c.cost}</>}</button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
      {msg && <div className="toast">{msg}</div>}
    </div>
  );
}

// ================= 航班紀錄 =================
export function Records({ save, onBack }: { save: Save; onBack: () => void }) {
  const recs = [...save.records].reverse();
  const total = save.records.reduce((s, r) => s + r.boarded, 0);
  // 設計檢查 #11：每條航線的最佳星等與最佳分數、成就進度（只顯示，不改成就條件）
  const bests = routeBests(save);
  const ach = achievementProgress(save);
  return (
    <div className="screen paper">
      <TopBar save={save} onBack={onBack} title="航班紀錄" />
      <div className="rec-body">
        <div className="rec-sum rec-sum2">
          <div className="card rec-totals">
            <div><label>總執勤班次</label><b>{save.flights}</b></div>
            <div><label>累計登機旅客</label><b>{total}</b></div>
            <div><label>三星航班</label><b>{save.records.filter((r) => r.stars === 3).length}</b></div>
          </div>
          <div className="card rec-best">
            <div className="rb-head"><label>各航線最佳</label><span className="muted">星等・最高分</span></div>
            {bests.map((b) => (
              <div key={b.id} className={`rb-row ${b.played ? '' : 'none'}`}>
                <span className="rb-city">{b.city}</span>
                <span className="rb-stars" aria-label={`最佳 ${b.stars} 星`}>{[1, 2, 3].map((n) => <StarImg key={n} on={n <= b.stars} size={18} />)}</span>
                <span className="rb-score">{b.bestScore !== null ? b.bestScore : b.played ? '—' : '未值勤'}</span>
              </div>
            ))}
          </div>
          <div className="card rec-achp">
            <div className="ra-head"><label>成就進度</label><b>{ach.done}<small> / {ach.total}</small></b></div>
            <div className="ra-bar" role="progressbar" aria-label="成就進度" aria-valuemin={0} aria-valuemax={ach.total} aria-valuenow={ach.done}><i style={{ width: `${ach.total ? (ach.done / ach.total) * 100 : 0}%` }} /></div>
            <div className="muted small">成就清單在「我的地勤 → 成就」</div>
          </div>
        </div>
        <div className="card rec-list">
          {recs.length === 0 && <div className="empty"><StaffImg g={save.staff} uniform={save.uniform} rank={rankOf(save.xp)} pose="welcome" style={{ height: 110 }} /><br />還沒有任何航班紀錄，快去值勤第一班吧！</div>}
          {recs.slice(0, 30).map((r, i) => (
            <div key={i} className="rec-row">
              <span className="rr-fl">{r.flightNo}</span><span className="rr-city">{r.dest}</span>
              <span className="mini-stars">{[1, 2, 3].map((n) => <StarImg key={n} on={n <= r.stars} size={20} />)}</span>
              <span>{r.boarded}/{r.total} 位</span><span>服務滿意度 {r.sat}%</span><span><Coin size={18} /> {r.coins}</span>
              <span className="muted">{new Date(r.date).toLocaleDateString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ================= 設定 =================
export function Settings({ save, setSave, onBack, onReset, onReplayTutorial }: { save: Save; setSave: (s: Save) => void; onBack: () => void; onReset: () => void; onReplayTutorial: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const [log, setLog] = useState(false);
  const tog = (k: keyof Save['settings']) => { audio.play('click'); setSave({ ...save, settings: { ...save.settings, [k]: !save.settings[k] } }); };
  const rows: [keyof Save['settings'], string, string][] = [
    ['sfx', '音效', '掃描聲、提示音、廣播鈴聲'], ['ambient', '機場環境音', '航廈背景環境聲'], ['hints', '設備提示', '已購買櫃檯設備時顯示核對提示'],
  ];
  return (
    <div className="screen paper">
      <TopBar save={save} onBack={onBack} title="設定" />
      <div className="set-body">
        {rows.map(([k, l, d]) => (
          <div key={k} className="card set-row" onClick={() => tog(k)}>
            <div><b>{l}</b><small>{d}</small></div>
            <div className={`switch ${save.settings[k] ? 'on' : ''}`}><i /></div>
          </div>
        ))}
        <button className="card set-row set-btn" onClick={() => { audio.play('click'); onReplayTutorial(); }}>
          <div><b>重新體驗第一天上班</b><small>東京航線・5 位教學旅客，不計時、不影響存檔與紀錄</small></div>
          <span className="muted">開始 ›</span>
        </button>
        <div className="card set-row ver-row">
          <div><b>版本資訊</b><small>{RELEASE_DATE} 發布{COMMIT ? `・建置 ${COMMIT}` : ''}</small></div>
          <span className={`ver-pill ${CHANNEL}`}>{VERSION_TEXT}<b>{CHANNEL_LABEL[CHANNEL]}</b></span>
        </div>
        <div className="card set-row" onClick={() => { audio.play('click'); setLog(true); }}>
          <div><b>更新紀錄</b><small>查看最近幾個版本的更新內容</small></div>
          <span className="muted">查看</span>
        </div>
        <div className="card set-row danger" onClick={() => setConfirm(true)}><div><b>重置遊戲進度</b><small>清除遊戲幣、升級與紀錄（無法復原）</small></div></div>
        <p className="muted small center">進度只儲存在這台裝置的瀏覽器中，不需要登入。</p>
      </div>
      {log && <ChangelogDialog mode="log" entries={visibleChangelog()} onClose={() => setLog(false)} />}
      {confirm && (
        <div className="overlay"><div className="pause2">
          <StaffImg g={save.staff} uniform={save.uniform} rank={rankOf(save.xp)} pose="welcome" style={{ height: 110 }} />
          <div className="ev2-title">確定要重置嗎？</div>
          <p className="muted">所有遊戲幣、升級與航班紀錄都會被清除。</p>
          <button className="ubtn u-hold wide" onClick={() => setConfirm(false)}>取消</button>
          <button className="ubtn u-pink wide" onClick={() => { setConfirm(false); onReset(); }}>確定重置</button>
        </div></div>
      )}
    </div>
  );
}

// ================= 航班結算 =================
export function Result({ r, save, rankUp, onAgain, onHome, onUpgrade }: { r: FlightResult; save: Save; rankUp: string | null; onAgain: () => void; onHome: () => void; onUpgrade: () => void }) {
  const [shown, setShown] = useState(0);
  const [count, setCount] = useState(0);
  const [comment] = useState(() => splitComment(commentLines(r)));
  const detailRef = useRef<HTMLDetailsElement>(null);
  // 總分旁的「延誤 −N」：打開細節看延誤明細與公式
  const openDetail = () => { const d = detailRef.current; if (!d) return; audio.play('click'); d.open = true; d.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
  const delay = delayText(r);
  // Issue #65：三維評分明細（只拆開說明，不改總分與星等）
  const dims = resultDimensions(r);
  useEffect(() => {
    audio.play('pa');
    const ts: number[] = [];
    for (let i = 1; i <= 3; i++) ts.push(window.setTimeout(() => { setShown(i); if (i <= r.stars) audio.play('star'); }, 900 + i * 400));
    ts.push(window.setTimeout(() => audio.play('coin'), 2400));
    let n = 0; const iv = window.setInterval(() => { n = Math.min(r.coins, n + Math.ceil(r.coins / 25)); setCount(n); if (n >= r.coins) window.clearInterval(iv); }, 50);
    return () => { ts.forEach(clearTimeout); clearInterval(iv); };
  }, [r]);
  const rate = r.decisions ? Math.round(r.correct / r.decisions * 100) : 100;
  const mood: StaffMood = r.stars === 3 ? 'thankful' : r.violations ? 'nervous' : r.stars === 2 ? 'happy' : 'focus';
  const newRank = rankOf(save.xp);
  const reward = rankUp ? RANK_REWARDS[newRank] : null;
  const recap = r.recap.filter((x, i, arr) => arr.findIndex((y) => y.name === x.name && y.ev === x.ev && y.good === x.good) === i).slice(-5);
  const achDefs = r.newAch.map((id) => ACHIEVEMENTS.find((a) => a.id === id)!).filter(Boolean);
  // 星等門檻更新（Iris 2026-12-23）：comp 達 3 星水準卻沒拿到 3 星時，星等下方一行小字說明原因
  const starMiss = threeStarMissHint(r);
  const grade = r.stars === 3 ? '優秀' : r.stars === 2 ? '良好' : '待加強';
  const doneMissions = r.missions.filter((m) => m.done);
  return (
    <div className={`screen result2 scene-${save.scene}`}>
      <Img k={gateBg(r.dest.id, save.scene)} className="home-bg blur" />
      <div className="scene-grade" />
      <div className="card res4">
        <div className="res4-scroll">
          {/* 設計檢查 #6（Iris 2026-12-16）：成績 → 收穫 → 細節。第一層：星等＋評價、總分、一句評語 */}
          <section className="r4-top">
            <div className="res-staff"><StaffImg g={save.staff} mood={mood} pose="welcome" uniform={save.uniform} rank={newRank} /></div>
            <div className="r4-title">
              <div className="sheet-tag">{r.dest.flightNo} 臺北 → {r.dest.city} · {r.early ? '旅客皆已處理完畢' : '已停止登機'}{r.challenge ? ' · 主管挑戰' : ''}</div>
              <div className="ev2-title">本次登機作業結束！</div>
              <p className="res-comment r4-headline">{comment.headline}</p>
            </div>
            <div className="r4-grade">
              <div className="res-stars">{[1, 2, 3].map((n) => <div key={n} className={`rstar ${shown >= n ? 'pop' : ''}`}><StarImg on={shown >= n && n <= r.stars} size={n === 2 ? 72 : 58} /></div>)}</div>
              <div className={`r4-gradetxt g${r.stars}`}>本班評價：{grade}</div>
            </div>
            <div className="r4-score">
              <label>總分</label>
              <b>{r.score}</b>
              {delay?.hint && <button type="button" className="r4-delayhint" onClick={openDetail} aria-label={`${delay.hint} 分，看延誤明細`}>{delay.hint}</button>}
            </div>
          </section>
          {starMiss && <div className="r4-starmiss" data-ui="result-star-miss">{starMiss}</div>}
          {/* 第二層：收穫（遊戲幣、EXP、升職、新成就） */}
          <section className="r4-reward">
            <div className="rw-coins"><Coin size={36} /><b>+{count}</b><small>遊戲幣{[doneMissions.length > 0 ? `任務 +${doneMissions.reduce((a, m) => a + m.reward, 0)}` : '', r.strollerCoins ? `機邊托運 +${r.strollerCoins}` : '', r.wheelchairCoins ? `輪椅交接 +${r.wheelchairCoins}` : ''].filter(Boolean).map((x, i, a) => (i === 0 ? '（含' : '') + x + (i === a.length - 1 ? '）' : '、')).join('')}</small></div>
            <div className="rw-xp"><b>EXP +{r.xp}</b>{rankUp && <span className="rankup2">升職！{rankUp}</span>}</div>
            <div className="rw-ach">
              {achDefs.length ? <><span className="rw-ach-label">新成就</span>{achDefs.map((a) => <span key={a.id} className="ach-chip"><Img k={achievementIcon(a)} className={a.icon ? 'ach-badge' : undefined} style={{ height: 22 }} />{a.title}</span>)}</> : <span className="muted small">這班沒有新成就，下一班再挑戰看看！</span>}
            </div>
          </section>
          {reward && (<section className="r4-rank">
            <div className="col-title pink">升職獎勵</div>
            <div className="rank-unlocks">{[...reward.routes.map((x) => `新航線：${x}`), ...reward.events.map((x) => `新事件：${x}`), ...reward.scenes.map((x) => `新場景：${x}`), ...reward.features].map((x) => <span key={x}>{x}</span>)}</div>
          </section>)}
          {/* 第三層：細節（預設收合）：成績卡、分類人數、延誤明細與公式、其餘評語 */}
          <details className="r4-more r4-detail" ref={detailRef}>
            <summary>本班細節<small>成功登機 {r.boarded}／應登機 {r.boardable} 位・正確處理率 {rate}%・滿意度 {r.sat}%</small></summary>
            <section className="r4-dims" aria-label="三維評分明細" data-ui="result-dims">
              {dims.map((d) => (
                <div key={d.id} className={`r4-dim t-${d.tone}`} data-ui={`result-dim-${d.id}`}>
                  <div className="r4-dim-head"><label>{d.title}</label><i className={`r4-dim-tag t-${d.tone}`}>{DIMENSION_TONE_TEXT[d.tone]}</i></div>
                  <b className="r4-dim-headline">{d.headline}</b>
                  {d.items.length > 0 && <ul className="r4-dim-items">{d.items.map((x) => <li key={x}>{x}</li>)}</ul>}
                </div>
              ))}
            </section>
            <section className="r4-main">
              <div className="big"><label>成功登機</label><b>{r.boarded}<small> / {r.boardable} 位</small></b><em>{keepCloseParen(boardableNote(r))}{r.referred > 0 ? `・含協助登機 ${r.referred} 位` : ''}</em></div>
              <div className="big"><label>正確處理率</label><b>{rate}<small>%</small></b><em>{r.decisions} 次判斷</em></div>
              <div className="big"><label>旅客服務滿意度</label><b>{r.sat}<small>%</small></b><em>{r.sat >= 85 ? '旅客都很滿意' : r.sat >= 65 ? '大致滿意' : '有些旅客不太滿意'}</em></div>
            </section>
            <section className="r4-sub">
              <span title="停止登機時仍在排隊、等候、待確認，或尚未抵達登機門">未完成登機 <b>{r.waitingLeft}</b>{r.noShow ? <small className="noshow">（其中未抵達登機門 {r.noShow}）</small> : null}</span>
              {r.unreachable ? <span title="一直聯絡不上、沒有到登機門的旅客（廣播也叫不來），只在關門時核對托運；不計入本班登機表現">聯絡不上 <b>{r.unreachable}</b><small>（已核對托運，不計入應登機）</small></span> : null}
              <span title="證件或登機資格問題，依規定無法登機">證件問題無法登機 <b>{r.validDenied}</b></span>
              <span className={r.playerDenied ? 'bad' : ''} title="處理不當而未能登機">處理失誤未登機 <b>{r.playerDenied}</b></span>
              <span title="走錯登機門，已引導前往正確登機門">非本航班旅客 <b>{r.redirected}</b></span>
              <span className={r.violations ? 'bad' : ''}>規範遵循 <b>{r.violations ? `${r.violations} 次缺失` : '零缺失'}</b></span>
              {r.wheelchairPending ? <span className="bad" title="旅客已由協助人員推往空橋（已登機），自己的輪椅還沒交給機邊同事">自有輪椅未交接 <b>{r.wheelchairPending} 位</b></span> : null}
              {delay && <span className="r4-delay" title="停止登機時間到之後的延誤：延長登機讓在場旅客登機，加上關門後查托運、拉掉未到旅客或卸行李">{delay.label}{delay.detail ? <small>（{delay.detail}）</small> : null}{delay.extra ? <small>・{delay.extra}</small> : null}</span>}
            </section>
            {delay && <p className="r4-formula">延誤扣分：{delay.formula}</p>}
            {comment.more.length > 0 && <div className="r4-notes">{comment.more.map((c, i) => <p key={i}>{c}</p>)}</div>}
          </details>
          {r.missions.length > 0 && (
            <details className="r4-more">
              <summary>每班任務（完成 {doneMissions.length} / {r.missions.length}）</summary>
              {r.missions.map((m) => <div key={m.id} className={`ms-row ${m.done ? 'done' : ''}`}><i>{m.done ? '✓' : '✕'}</i><span>{m.title}</span><b>{m.done ? `+${m.reward}` : ''}</b></div>)}
            </details>
          )}
          <details className="r4-more">
            <summary>本班特殊事件回顧（今日故事 {r.stories.length} 則・事件 {recap.length} 件）</summary>
            {r.stories.map((st, i) => <div key={'s' + i} className={`rc-row story ${st.good ? 'g' : 'b'}`}><span className="rc-ic">★</span><span><b>{st.title}</b>{st.text}</span></div>)}
            {recap.map((x, i) => (
              <div key={i} className={`rc-row r-${x.good}`}>
                <Img k={`ev_${x.ev}` as ArtKey} className="rc-img" />
                <span><b>{x.name}・{x.title}</b>{x.text}</span>
                <i className="rc-tag">{{ best: '妥善處理', ok: '尚可', bad: '不佳', violation: '違規' }[x.good]}</i>
              </div>
            ))}
            {r.stories.length === 0 && recap.length === 0 && <div className="muted small">這班沒有發生特殊事件，平安順利的一天。</div>}
          </details>
        </div>
        <div className="r4-actions">
          <button className="ubtn u-ghost" onClick={() => { audio.play('click'); onHome(); }}>回到首頁</button>
          <button className="ubtn u-ghost" onClick={() => { audio.play('click'); onUpgrade(); }}>升級設備</button>
          <button className="ubtn u-start big r4-again" onClick={() => { audio.play('ok'); onAgain(); }}><Glyph name="plane" size={32} />再飛一班</button>
        </div>
      </div>
    </div>
  );
}

export const uniformColor = (_s: Save) => '#45556C';

/** V6.3「第一天上班」入口：新玩家第一次按「開始值勤」時顯示（Issue #11） */
export function TutorialIntro({ save, onStart, onSkip, onBack, onPickStaff }: { save: Save; onStart: () => void; onSkip: () => void; onBack: () => void; onPickStaff: (staff: 'f' | 'm') => void }) {
  const [confirm, setConfirm] = useState(false);
  const [backFromConfirm, setBackFromConfirm] = useState(false);
  const senpai = save.staff === 'm' ? 'staff_female' : 'staff_male';
  const box = useRef<HTMLDivElement>(null);
  // 開啟→「開始第一天上班」；確認畫面→「返回」；取消跳過→回到「跳過教學」；關閉→還給首頁「開始值勤」
  useFocusTrap(box, confirm ? 'confirm' : backFromConfirm ? 'back' : 'intro', confirm ? '.tut-cancel' : backFromConfirm ? '.tut-skip' : undefined);
  return (
    <div className="overlay">
      <div className="tut2 tut-intro" role="dialog" aria-modal="true" aria-labelledby="tut-intro-title" ref={box}>
        <Img k={senpai} className="tut2-img" />
        <div className="tut2-body">
          <div className="sheet-tag">教學模式・5 位旅客</div>
          <div className="ev2-title" id="tut-intro-title">第一天上班</div>
          <div className="tut-sub">東京航線｜5 位教學旅客</div>
          {!confirm ? (<>
            <p>歡迎加入登機門團隊！我是帶你的地勤前輩。今天先在東京 FM 102 登機門，陪你一位一位處理旅客。<b>教學不計時</b>，按錯也沒關係，我會告訴你原因。</p>
            {/* 方案 A（Iris 2026-12-23）：全新存檔第一次上班前，直接在這個彈窗選女／男地勤，不另外跳彈窗 */}
            <div className="tut-staff" role="group" aria-label="選擇執勤地勤">
              <span className="tut-staff-label">選擇執勤地勤</span>
              {(['f', 'm'] as const).map((g) => (
                <button key={g} type="button" className={`tut-staff-btn ${save.staff === g ? "on" : ""}`} aria-pressed={save.staff === g} data-tut-staff={g}
                  onClick={() => { audio.play('click'); if (save.staff !== g) onPickStaff(g); }}>
                  <span className="tut-staff-ava"><StaffImg g={g} uniform={save.uniform} pose="welcome" /></span>
                  <span>{g === 'f' ? '女地勤' : '男地勤'}</span>
                </button>
              ))}
            </div>
            <div className="row gap">
              <button className="ubtn u-ghost tut-skip" onClick={() => { audio.play('click'); setConfirm(true); }}>跳過教學</button>
              <button className="ubtn u-start" data-autofocus onClick={() => { audio.play('click'); onStart(); }}>開始第一天上班</button>
            </div>
            <button className="tut-back" onClick={() => { audio.play('click'); onBack(); }}>回到首頁</button>
          </>) : (<>
            <p role="alert"><b>跳過教學將直接開始正常的東京航班</b>（有倒數計時）。之後可以在「設定」重新體驗第一天上班。</p>
            <div className="row gap">
              <button className="ubtn u-ghost tut-cancel" onClick={() => { audio.play('click'); setBackFromConfirm(true); setConfirm(false); }}>返回</button>
              <button className="ubtn u-hold tut-confirm-skip" onClick={() => { audio.play('click'); onSkip(); }}>確定跳過，開始正常航班</button>
            </div>
          </>)}
        </div>
      </div>
    </div>
  );
}

