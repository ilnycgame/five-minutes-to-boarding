import React, { useEffect, useRef, useState, useCallback } from 'react';
import { uiId } from '../uiId';
import { OVERTIME, needOvertime, startOvertime, overtimeStep, canArriveNow, scenePending, enRoute, overtimeSec, type Overtime } from '../overtime';
import type { Destination, Pax, Save, FlightResult, EventOption, EventId, GlobalEventId } from '../types';
import { EVENTS, ISSUE_LINE, hasNeedText, paxSay, rankOf } from '../data';
import { getDialog, type TalkOption } from '../dialogs';
import { eventsUnlocked, MISSIONS } from '../progress';
import { prepareFlight, takePrepared } from '../flightPrep';
import { liveMissions, missionBadgeText, newlyDone } from '../missionView';
import { FEATURED, PERSONAS } from '../personas';
import { TRANSFER_RUSH, rollTransferUrge, transferRushChoice, isTransferRushHandled, isTransferRushSnubbed } from '../transferRush';
import { WINTER_CARRY, planWinterBounce, applyWinterBounce, isWinterPassed, isCtsCarryHandled } from '../winterCarry';
import { computeStars, clamp, rnd, pick, summarizePax, classifyPax } from '../engine';
import { Img, Emote, StaffImg, staffKey, Glyph, type StaffMood } from '../art/Sprites';
import { paxArt, paxScale } from '../art/expressions';
import type { ArtKey } from '../art';
import { audio } from '../audio';
import { FINAL_CALL as FC, planLateArrival, canReannounce, applyReannounce, classifyContacted, etaSeconds, finalCallSummary, missingPassengers, emptySceneAction, canStopBoarding, type CallState } from '../finalCall';
import { REAL_PER_GAME_SEC, AUTO_FINAL_CALL, flightGameSeconds, fmtGameTime } from '../timing';
import { talkRequired, needsTalk } from '../talk';
import { useFocusTrap } from '../focusTrap';
import { COUNTER_LED_MARQUEE_MS, FINAL_CALL_BUBBLE_MS, finalCallLine, counterLedMarquee, counterLedText, hudCards, stepTag, speakerId, showFinalCallCard, showStandaloneWcRow, boardingPassNote } from '../mainHud';
import { FG_STYLE, gateBg } from '../art/skyMask';
import { isStrollerRoute, strollerTeachPending, canOpenStroller, openStroller, tapStroller, holdWrap, releaseWrap, holdEndsBy, canHandover, handover, strollerCoins, handoverToast, STROLLER_BONUS, STROLLER_ACH, HANDOVER_ANIM_MS, type StrollerState } from '../stroller';
import { StrollerSheet } from './StrollerSheet';
import { WheelchairSheet } from './WheelchairSheet';
import { wheelchairTeachPending, canOpenWheelchair, chairPending, openWheelchair, keepSheetAfterPush, pendingLine, tagChair, canTransfer, transfer, canReceive, receive, wheelchairCoins, wheelchairToast, WHEELCHAIR_BONUS, WHEELCHAIR_ACH, WHEELCHAIR_CARRY_SEC, PUSH_ANIM_MS, RECEIVE_ANIM_MS, WC_EXIT_MS, type WheelchairState } from '../wheelchair';
import { GateClosePanel } from './GateClosePanel';
import { closeReportSummary } from '../gateCloseView';
import { SearchPanel } from './SearchPanel';
import { fcChipHintPending, useFcChipFirstHint } from '../fcChipHint';
import { isNoShowRoute, isGateCheckRoute, NEVER, NO_SHOW, makeClue, canDispatch, dispatchSearch, resolveSearch, searchMethodInfo, searchFeedbackText, formatClueText, closeRows, canAct, requestOffload, tickOffload, allDone, delayPenalty, crewIdle, crewEta, CREW_STATUS, carryStroller, carryWheelchair, resolveCarry, shiftCrew, BAG_TEXT, type CrewTask, type Clue, type GateClose, type SearchMethodId } from '../noShow';
import { readNoShowFixture, applyNoShowFixture, fixtureClue, type NoShowFixture } from '../noShowFixture';
import { makeTutorialPax, tutorialExpected, coachText, wrongDecisionText, wrongChoiceText, TUTORIAL_PAX_N, TUTORIAL_LEARNED, type TutorialAction } from '../tutorial';
import { planJfkSecCheck, shouldStartSecCheck, startSecCheck, isSecCheckActive, secCheckRemainSec, scanDurationForSecCheck, jfkLastMinReminderStep, isJfkUrgentLastMin, isBagDutyEvent, type JfkSecCheckState } from '../wave1';

type Modal =
  | { kind: 'pax'; ev: EventId; paxId: number; phase: 'choose' | 'result'; opts: EventOption[]; opt?: EventOption; outcome?: string }
  | { kind: 'global'; ev: GlobalEventId; phase: 'choose' | 'result'; opts: EventOption[]; opt?: EventOption }
  | { kind: 'talk'; paxId: number; phase: 'choose' | 'result'; line: string; opts: TalkOption[]; opt?: TalkOption }
  | null;

interface Popup { id: number; text: string; good: boolean; }
// fc：最後登機廣播本身的泡泡（自動廣播、再次廣播結果，class dlg-fc）。手機橫向最後登機期間，地勤平常的對話放在地勤旁邊，廣播泡泡維持在卡片旁（見 styles.css）
interface Feedback { id: string; text: string; tone: 'good' | 'bad' | 'info'; who: 'staff' | 'pax'; fc?: boolean; }

interface G {
  t: number; total: number; baseTotal: number; rpg: number; flightSec: number;
  pax: Pax[]; late: (Pax & { spawnAt: number })[]; order: Map<number, number>; nextOrder: number;
  scanning: { id: number; prog: number; dur: number } | null; scanOk: boolean | null;
  modal: Modal; score: number; violations: number; correct: number; decisions: number;
  eventsGood: number; eventsTotal: number; globalSat: number;
  globals: { id: GlobalEventId; at: number; fired: boolean }[];
  gate: string; log: string[]; ended: boolean; warned: boolean; served: Set<number>;
  finalCalled?: boolean; fcReason?: 'time' | 'early'; fcAt?: number; // 最後登機廣播：觸發原因（時間到／場內已清空）與時間
  manualCalls: number; lastManualAt: number | null;
  bounceSay?: { id: number; until: number }; // 札幌冬旅新手剛被退回：退回泡泡暫時優先顯示到 until（performance.now 毫秒）
  pendingFb?: { text: string; tone: 'good' | 'info' }; // 廣播結果在事件視窗開啟時暫存，關閉後再顯示 // Final Call Phase 1：手動再次廣播次數與時間（每班一次性，不寫入存檔）
  talkGood: number; talkTotal: number; recap: FlightResult['recap']; missions: string[]; rank: number; challenge: boolean;
  // V6.3「第一天上班」教學：目前第幾位（0 起算）、已開放到第幾組、下一位出現的時間、是否完成
  tut?: { idx: number; open: number; spawnAt: number | null; done: boolean };
  // V6.4 機邊托運娃娃車（Issue #13）：目前開著的托運畫面、這班是否要首次教學、完成交接數、本班是否解鎖成就
  stroller: StrollerState | null; strollerTeach: boolean; strollerDone: number; strollerAch: boolean;
  // V6.6 輪椅機邊交接（Issue #16，?wc=1）：目前開著的交接畫面、這班是否要首次教學、完成交接數、本班是否解鎖成就
  wc: WheelchairState | null; wcTeach: boolean; wcDone: number; wcAch: boolean;
  // V6.5 未到旅客處理（Issue #15，首版只有紐約）：機邊同事（共用人力）、找人線索、關門後的未登機名單
  /** noShow＝紐約的協尋（線索、派人找、同事推娃娃車）；gateCheck＝停止登機後的關艙行李核對（Issue #45：所有航線） */
  noShow: boolean; gateCheck: boolean; crew: CrewTask; clue: Clue | null; gateClose: GateClose | null;
  closeDelay?: number; delayPenalty?: number;
  /** Issue #40：倒數歸零後的延長登機（所有航線）；結束時記下延長登機秒數 */
  ot: Overtime | null; otSec?: number; pendingCloseMsg?: string;
  /** QA 固定情境（只在 VITE_FMB_QA 建置） */
  fx?: NoShowFixture | null;
  /** 設計檢查第 9 項：已用橫幅公告到第幾組（只影響畫面，不影響組別開放時間） */
  bannerGroup?: number;
  /** 第一波輕量版：紐約二次抽檢、最後 1 分鐘加速提醒進度、免稅品／行李處理數 */
  secCheck: JfkSecCheckState | null; jfkUrgentStep: number; bagDutyHandled: number;
  /** 香港商務哥：妥善處理（督導優先通道／現場核對）次數、選「安撫，請他照常排隊」次數 */
  transferRushHandled: number; transferRushQueued: number; ctsCarryHandled: number;
}

/** Issue #65：按下「通報…並關艙」後，無線電確認訊息停留多久才進結算（實際毫秒；處理完不再自動結算） */
const REPORT_CONFIRM_MS = 550;
const SPEED = (() => { try { return Number(new URLSearchParams(location.search).get('speed')) || 1; } catch { return 1; } })();
const shuffle = <T,>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const SCAN_DUR = [1.4, 1.0, 0.6, 0.35];
const RETRY_OK = [0.5, 0.65, 0.8, 0.95];
const SPRITE_W = 108;
const SPRITE_H = SPRITE_W * 170 / 130;
const FLOOR_Y = 386 - SPRITE_H;


export default function Game({ dest, save, tutorialMode = false, onEnd, onQuit, onToggleSfx, onTutorialDone, onTutorialComplete, onStrollerHandover, onWheelchairHandover, onFcChipHintSeen }: {
  dest: Destination; save: Save; tutorialMode?: boolean;
  onEnd: (r: FlightResult) => void; onQuit: () => void; onToggleSfx: () => void;
  /** 教學完成（只在 tutorialMode）：start＝接著開始正式東京航班、home＝回首頁 */
  onTutorialDone?: (next: 'start' | 'home') => void;
  /** 教學：第 5 位旅客完成的當下呼叫一次（記錄「已完成教學」，即使之後直接關閉頁面也算完成） */
  onTutorialComplete?: () => void;
  /** 娃娃車交接成功的當下呼叫：記錄首次教學完成與成就「小車也登機」（只寫這兩項，遊戲幣在結算才加） */
  onStrollerHandover?: () => void;
  /** V6.6：輪椅交接完成（寫入教學完成與成就） */
  onWheelchairHandover?: () => void;
  /** 12/31：手機橫向精簡最後登機小卡片首次自動展開（或玩家自己點過）時呼叫一次，寫入存檔 fcChipHint */
  onFcChipHintSeen?: () => void;
}) {
  const up = save.upgrades;
  const hintsOn = save.settings.hints;
  const gRef = useRef<G>(null as any);
  const [, setFrame] = useState(0);
  const [paused, setPaused] = useState(false);
  const [tutDone, setTutDone] = useState(false); // 教學：5 位旅客都完成
  const [nudge, setNudge] = useState<{ text: string; id: string } | null>(null); // 教學：前輩對錯誤操作的說明
  const nudgeTimer = useRef<number>();
  const [popups, setPopups] = useState<Popup[]>([]);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [closing, setClosing] = useState(false);
  const [fcOpen, setFcOpen] = useState(false);
  const [msOpen, setMsOpen] = useState(false); // 設計檢查 #8：值勤中的任務小標籤展開／收合
  const [msToast, setMsToast] = useState<{ id: string; text: string } | null>(null); // 設計檢查 #8：任務確定完成時的 1 秒提示
  const [clueOpen, setClueOpen] = useState(false); // V6.5 手機：協尋線索薄卡（選完自動收回）
  const fcNote = useRef<{ text: string; until: number } | null>(null); // V6.5 手機：最近一次廣播結果（顯示在狀態列）
  const fbTimer = useRef<number>();
  const pid = useRef(1);
  // 使用最新的 onEnd（避免遊戲中切換音效等設定後，結算時寫回舊的存檔內容）
  const onEndRef = useRef(onEnd); onEndRef.current = onEnd;
  const onTutCompleteRef = useRef(onTutorialComplete); onTutCompleteRef.current = onTutorialComplete;
  const onStrollerRef = useRef(onStrollerHandover); onStrollerRef.current = onStrollerHandover;
  const onWheelchairRef = useRef(onWheelchairHandover); onWheelchairRef.current = onWheelchairHandover;
  const mounted = useRef(true);
  const lastAct = useRef(0);
  const endTimer = useRef<number>();
  useEffect(() => () => { mounted.current = false; window.clearTimeout(endTimer.current); window.clearTimeout(fbTimer.current); }, []);

  // ===== 初始化航班 =====
  if (!gRef.current && tutorialMode) {
    // 教學：固定 5 位旅客，一次只出現一位；不計時（沒有停止登機）、沒有遲到旅客、Final Call、航班事件與任務
    const first = makeTutorialPax(dest, 0);
    gRef.current = {
      t: 0, total: 1e9, baseTotal: 1e9, rpg: REAL_PER_GAME_SEC, flightSec: 0, pax: [first], late: [], order: new Map([[first.id, 0]]), nextOrder: 1,
      scanning: null, scanOk: null, modal: null, score: 0, violations: 0, correct: 0, decisions: 0,
      eventsGood: 0, eventsTotal: 0, globalSat: 0, globals: [], gate: 'B16', log: [], ended: false, warned: true,
      served: new Set(), manualCalls: 0, lastManualAt: null,
      talkGood: 0, talkTotal: 0, recap: [], missions: [], rank: 0, challenge: false,
      tut: { idx: 0, open: 1, spawnAt: null, done: false },
      stroller: null, strollerTeach: false, strollerDone: 0, strollerAch: false,
      wc: null, wcTeach: false, wcDone: 0, wcAch: false,
      noShow: false, gateCheck: false, crew: { kind: 'idle' }, clue: null, gateClose: null, ot: null,
      secCheck: null, jfkUrgentStep: 0, bagDutyHandled: 0, transferRushHandled: 0, transferRushQueued: 0, ctsCarryHandled: 0,
    };
  }
  if (!gRef.current) {
    const rank = rankOf(save.xp);
    const challenge = !!save.challenge && rank >= 4;
    const unlocked = eventsUnlocked(rank);
    // QA 固定情境（Issue #15）：只在 VITE_FMB_QA=1 的建置中存在；正式版這段會被移除
    const FX = import.meta.env.VITE_FMB_QA === '1' ? readNoShowFixture(dest.id) : null;
    // 設計檢查 #8：選航班畫面已經先準備好這一班（旅客、輪椅流程、任務），這裡直接沿用，讓選航班看到的任務就是這班的任務；
    // 沒有預先準備時（教學後直接開始、測試直接進入）照原本方式產生。
    const prep = takePrepared(dest, save) ?? prepareFlight(dest, save);
    const { pax, late } = prep;
    const WC = prep.wc;
    const flightSec = flightGameSeconds(dest, save.upgrades); // 依航線設定，設備每升一級少 2 秒（方案 A，見 timing.ts）
    const total = flightSec * REAL_PER_GAME_SEC;
    const order = new Map<number, number>();
    pax.forEach((p, i) => order.set(p.id, i));
    const globals: G['globals'] = [];
    dest.globals.filter((gid) => unlocked.has(gid)).forEach((gid) => {
      const chance = dest.id === 'tyo' ? 0.75 : 0.85;
      if (Math.random() < chance) globals.push({ id: gid, at: gid === 'gateChange' ? rnd(0.18, 0.32) * total : rnd(0.42, 0.58) * total, fired: false });
    });
    gRef.current = {
      t: 0, total, baseTotal: total, rpg: REAL_PER_GAME_SEC, flightSec, pax, late: late.map((p) => ({ ...p, ...planLateArrival(total, Math.random), ...(p.unreachable ? { spawnAt: NEVER, respondOnCall: 0 as const } : {}) })), order, nextOrder: pax.length + 1,
      scanning: null, scanOk: null, modal: null, score: 0, violations: 0, correct: 0, decisions: 0,
      eventsGood: 0, eventsTotal: 0, globalSat: 0, globals, gate: 'B16', log: [], ended: false, warned: false,
      served: new Set(), manualCalls: 0, lastManualAt: null,
      talkGood: 0, talkTotal: 0, recap: [], missions: prep.missions, rank, challenge,
      stroller: null, strollerTeach: isStrollerRoute(dest.id) && strollerTeachPending(save), strollerDone: 0, strollerAch: false,
      wc: null, wcTeach: WC && wheelchairTeachPending(save), wcDone: 0, wcAch: false,
      noShow: isNoShowRoute(dest.id), gateCheck: isGateCheckRoute(dest.id), crew: { kind: 'idle' }, clue: null, gateClose: null, ot: null, fx: FX,
      secCheck: planJfkSecCheck(dest.id, total), jfkUrgentStep: 0, bagDutyHandled: 0, transferRushHandled: 0, transferRushQueued: 0, ctsCarryHandled: 0,
    };
    if (FX && gRef.current.late.length) applyNoShowFixture(gRef.current, FX);
  }
  const g = gRef.current;
  // 設計檢查 #8：任務在值勤中確定完成時，跳出 1 秒提示（每個任務只提示一次）
  const msAnnounced = useRef<Set<string>>(new Set());
  const msKey = gRef.current && !gRef.current.tut ? liveMissions(gRef.current.missions, { talkGood: gRef.current.talkGood, referred: [...gRef.current.pax, ...gRef.current.late].filter((p) => p.boarded && p.status === 'referred').length, violations: gRef.current.violations }).filter((m) => m.state === 'done').map((m) => m.id).join(',') : '';
  useEffect(() => {
    const gg = gRef.current; if (!gg || gg.tut) return;
    const list = liveMissions(gg.missions, { talkGood: gg.talkGood, referred: [...gg.pax, ...gg.late].filter((p) => p.boarded && p.status === 'referred').length, violations: gg.violations });
    const fresh = newlyDone(list, msAnnounced.current);
    if (!fresh.length) return;
    fresh.forEach((m) => msAnnounced.current.add(m.id));
    setMsToast({ id: uiId('ms'), text: '任務完成：' + fresh.map((m) => m.title).join('、') });
    const t = window.setTimeout(() => setMsToast(null), 1000);
    return () => window.clearTimeout(t);
  }, [msKey]); // eslint-disable-line react-hooks/exhaustive-deps
  if (SPEED !== 1) (window as any).__fmb = g; // 僅在測試加速模式下開放檢查用
  const RPG = g.rpg; // 每 1 秒遊戲時間 = RPG 秒真實時間（固定 0.6，見 timing.ts）

  const redraw = useCallback(() => setFrame((f) => (f + 1) % 1e9), []);
  const showFb = (text: string, tone: Feedback['tone'], who: Feedback['who'] = 'staff', ms = 2400, fc = false) => {
    window.clearTimeout(fbTimer.current);
    setFeedback({ id: uiId('fb'), text, tone, who, fc });
    fbTimer.current = window.setTimeout(() => setFeedback(null), ms);
  };
  // 櫃檯正面 LED：換組／最後登機時跑一次跑馬燈（約 2.5 秒），之後停回常駐靜態文字（取代舊的 1 秒浮動橫幅）
  const [ledFx, setLedFx] = useState<{ text: string; id: string } | null>(null);
  const ledTimer = useRef<number>();
  // 札幌冬旅新手被退回的 LED 提示（靜態、不捲動，優先於換組／最後登機等跑馬燈）：
  // 提示期間其他跑馬燈依序排隊，提示結束後再各跑一次（不遺失）；被提示打斷的跑馬燈也會重跑
  const [ledAlert, setLedAlert] = useState<{ text: string; id: string } | null>(null);
  const alertUntil = useRef(0);
  const alertTimer = useRef<number>();
  const ledQueue = useRef<string[]>([]);
  const ledCur = useRef<{ text: string; until: number } | null>(null);
  const runLed = (text: string) => {
    window.clearTimeout(ledTimer.current); setLedFx({ text, id: uiId('led') }); ledCur.current = { text, until: performance.now() + COUNTER_LED_MARQUEE_MS };
    ledTimer.current = window.setTimeout(() => { setLedFx(null); ledCur.current = null; const next = ledQueue.current.shift(); if (next !== undefined) runLed(next); }, COUNTER_LED_MARQUEE_MS);
  };
  const playLed = (text: string) => {
    if (alertUntil.current > performance.now() || (ledCur.current && ledQueue.current.length)) { if (!ledQueue.current.includes(text)) ledQueue.current.push(text); return; }
    ledQueue.current = []; runLed(text);
  };
  const playLedAlert = (text: string) => {
    const cur = ledCur.current;
    if (cur && cur.until > performance.now() && !ledQueue.current.includes(cur.text)) ledQueue.current.unshift(cur.text);
    window.clearTimeout(ledTimer.current); setLedFx(null); ledCur.current = null;
    window.clearTimeout(alertTimer.current);
    alertUntil.current = performance.now() + WINTER_CARRY.BOUNCE_ALERT_MS;
    setLedAlert({ text, id: uiId('ledA') });
    alertTimer.current = window.setTimeout(() => { setLedAlert(null); alertUntil.current = 0; const next = ledQueue.current.shift(); if (next !== undefined) runLed(next); }, WINTER_CARRY.BOUNCE_ALERT_MS);
  };
  useEffect(() => () => { window.clearTimeout(ledTimer.current); window.clearTimeout(alertTimer.current); }, []);
  const [act, setAct] = useState<{ mood: StaffMood; id: string } | null>(null);
  const actTimer = useRef<number>();
  const staffAct = (mood: StaffMood, ms = 1400) => { window.clearTimeout(actTimer.current); setAct({ mood, id: uiId('act') }); actTimer.current = window.setTimeout(() => setAct(null), ms); };
  const [scanTip, setScanTip] = useState<{ id: string; ok: boolean } | null>(null);
  const flashScan = (ok: boolean) => { const id = uiId('scan'); setScanTip({ id, ok }); window.setTimeout(() => setScanTip((t) => (t && t.id === id ? null : t)), 1300); };
  const [inspectId, setInspectId] = useState<number | null>(null);
  const popup = (text: string, good: boolean) => {
    const id = pid.current++;
    setPopups((p) => [...p, { id, text, good }]);
    window.setTimeout(() => setPopups((p) => p.filter((x) => x.id !== id)), 1300);
  };
  const addScore = (n: number) => { g.score += n; popup((n >= 0 ? '+' : '') + n, n >= 0); }; // 分數可為負，確保錯誤操作確實扣分
  const showNudge = (text: string) => { window.clearTimeout(nudgeTimer.current); setNudge({ text, id: uiId('nudge') }); nudgeTimer.current = window.setTimeout(() => setNudge(null), 4200); };
  useEffect(() => () => window.clearTimeout(nudgeTimer.current), []);

  // ===== 規則 =====
  // 登機節奏（P2-8）：優先登機與第 1 組一開始就開放；其餘組別在前 60% 時間內依序開放；
  // 60% 時間（或場內提早清空、仍有旅客尚未抵達時）發布「最後登機廣播」，候機區旅客全部請回櫃檯；
  // 最後 1 分鐘提醒尚未登機人數。
  const groupOpenAt = (grp: number) => grp <= 1 ? 0 : g.tut ? (grp <= g.tut.open ? 0 : Infinity) : ((grp - 1) / dest.groups) * 0.6 * g.baseTotal; // 教學：組別由前輩引導開放
  const FINAL_CALL = AUTO_FINAL_CALL;
  const groupOpen = (grp: number) => grp === 0 || g.t >= groupOpenAt(grp);
  const allGroupsOpen = () => g.t >= groupOpenAt(dest.groups);
  const finalCall = () => g.t >= FINAL_CALL * g.baseTotal;
  // ===== Final Call Phase 1：再次廣播 =====
  const callState = (): CallState => ({
    t: g.t, total: g.total, rpg: RPG, finalCalled: !!g.finalCalled, ended: g.ended,
    busy: pausedRef.current || !!g.modal || !!g.scanning || !!g.stroller || !!g.wc || !!g.gateClose,
    manualCalls: g.manualCalls, lastManualAt: g.lastManualAt, late: g.late, overtimeSec: OVERTIME.MAX_SEC,
  });
  const reannounce = () => {
    const st = callState();
    const ok = canReannounce(st);
    if (!ok.ok) { showFb(ok.text, 'info'); redraw(); return; }
    const r = applyReannounce({ ...st, late: g.late });
    g.manualCalls = r.callNo; g.lastManualAt = g.t;
    audio.play('pa'); staffAct('focus', 1600);
    g.log.push(`再次廣播（第 ${r.callNo} 次）`);
    const gate = g.gate;
    step(FC.COST * RPG); // 廣播花費的時間推進同一個邏輯時鐘（倒數、耐心、抵達排程、航班事件一起前進）
    // 推進後才分類：以實際的最終抵達時間與當下的停止登機時間判斷（期間可能發生機長事件提前停止登機）
    const { onTheWay, tooLate } = classifyContacted(r.contacted, g.total, RPG, OVERTIME.MAX_SEC);
    const head = `最後登機通知：搭乘 ${dest.flightNo} 飛往${dest.city}的旅客，請立即前往 ${gate} 登機門。`;
    const parts: string[] = [];
    if (onTheWay.length) parts.push(`已聯繫：${onTheWay.map((p) => `${p.name}（約 ${etaSeconds(p, g.t, RPG)} 秒後抵達）`).join('、')}，正在趕往登機門。`);
    if (tooLate.length) parts.push(`${tooLate.map((p) => p.name).join('、')} 已回應，但恐怕連延長登機也趕不上。`);
    if (!r.contacted.length) parts.push('已完成廣播，目前未收到回應。');
    const msg = { text: `${head}${parts.join('')}`, tone: (onTheWay.length ? 'good' : 'info') as 'good' | 'info' };
    // V6.5 手機（紐約）：廣播結果只用一句話放在最後登機狀態列，不另外跳對話框
    fcNote.current = { text: `第 ${r.callNo} 次廣播：${onTheWay.length ? onTheWay.map((p) => `${p.name} 約 ${etaSeconds(p, g.t, RPG)} 秒後到`).join('、') : tooLate.length ? '有回應，但恐怕趕不上' : '沒有回應'}`, until: performance.now() + 6000 };
    setClueOpen(false);
    // 廣播推進時間時若觸發了航班事件視窗（對話泡泡在視窗開啟時不顯示），等視窗關閉後再顯示結果
    if (!g.ended) { if (g.modal) g.pendingFb = msg; else showFb(msg.text, msg.tone, 'staff', 3600, true); }
    redraw();
  };
  const currentGroup = () => { let c = 1; for (let i = 1; i <= dest.groups; i++) if (g.t >= groupOpenAt(i)) c = i; return c; };
  const counterPax = () => g.pax.find((p) => p.state === 'counter');
  // 場內已沒有待處理的旅客（排隊、櫃檯、會回到櫃檯或待判定的候機旅客都沒有）
  const sceneEmpty = () => !g.pax.some((p) => p.state === 'queue' || p.state === 'counter' || (p.state === 'waiting' && (p.returnAt !== undefined || p.denyAt !== undefined)));
  // 玩家自行停止登機（最後登機期間、場內已清空、只剩尚未抵達的旅客）
  const stopBoarding = () => {
    if (!canStopBoarding(callState(), sceneEmpty())) return;
    audio.play('click');
    g.log.push(`提早停止登機（尚未抵達 ${missingPassengers(g.late).length} 位）`);
    closeOrEnd(true); // 有旅客未抵達時 endFlight 不會算提前完成
  };
  const queue = () => g.pax.filter((p) => p.state === 'queue' || p.state === 'counter').sort((a, b) => (g.order.get(a.id)! - g.order.get(b.id)!));
  // 教學：前輩引導「廣播：第 2 組開始登機」，在候機區等候的這組旅客照遊戲原本的流程回到櫃檯
  const tutOpenGroup = () => {
    const T = g.tut; if (!T || g.modal || g.ended) return;
    const w = g.pax.find((p) => p.state === 'waiting' && p.group > T.open);
    if (!w) return;
    T.open = w.group; audio.play('pa');
    g.pax.forEach((p) => { if (p.state === 'waiting' && p.group <= T.open && p.returnAt !== undefined) p.returnAt = g.t + 1.2 * RPG; });
    g.log.push(`第 ${T.open} 組開始登機`); setNudge(null); redraw();
  };

  const promote = () => {
    if (counterPax()) return;
    const q = queue();
    if (q[0]) { q[0].state = 'counter'; q[0].line = q[0].line && (q[0].wasResolved || q[0].line === WINTER_CARRY.BOUNCE_LINE) ? q[0].line : q[0].stroller && !q[0].strollerDone ? '我們有一台娃娃車要在登機門托運。' : q[0].issue ? ISSUE_LINE[q[0].issue].replace('{dest}', q[0].dest) : q[0].need ? (q[0].need === 'language' ? 'Excuse me, could you help me?' : '不好意思，可以協助我嗎？') : pick(['您好～', '麻煩了！', '這是我的登機證。', '輪到我了嗎？']); g.scanOk = null; }
  };
  const finishPax = (p: Pax) => { g.served.add(p.id); };
  // 完成登機：boarded（一般）或 referred（由協助人員陪同登機）
  const boardPax = (p: Pax, thank = false, referred = false) => {
    if (isSecCheckActive(g.secCheck, g.t)) g.secCheck!.boarded++;
    p.state = 'boarding'; p.boarded = true; p.status = referred ? 'referred' : 'boarded';
    p.expr = thank ? 'thankful' : 'happy'; p.line = thank ? '謝謝你！' : undefined; finishPax(p); g.scanOk = null;
    p.note = referred ? '已由協助人員陪同登機' : '已完成登機';
    staffAct(referred ? 'thankful' : 'success');
  };
  // 離開登機門：redirected（非本航班，引導至正確登機門）或 denied（無法登機）
  const awayPax = (p: Pax, status: 'redirected' | 'denied', validDenial: boolean) => {
    p.state = 'leaving'; p.status = status; p.validDenial = validDenial;
    finishPax(p); g.scanOk = null;
  };
  // 請旅客稍候：waiting
  const holdPax = (p: Pax, returnAt: number | undefined) => {
    p.state = 'waiting'; p.status = 'waiting'; p.returnAt = returnAt; p.scanned = false; p.holdCount++; g.scanOk = null;
    // 走向候機區時說一句話（2.5 秒後消失），與登機旅客的「謝謝你！」做出區別
    p.line = pick(['好的，我到旁邊等。', '了解，我先去坐一下。', '好，等你們叫我！']); p.lineUntil = performance.now() + 2500;
  };
  // 問題已解決：resolved，旅客留在櫃檯，玩家仍需確認登機
  const resolvePax = (p: Pax) => {
    p.issue = null; p.status = 'resolved'; p.wasResolved = true; p.scanned = true; g.scanOk = true;
  };

  // ===== V6.4 機邊托運娃娃車（Issue #13）=====
  // 規則在 stroller.ts：貼行李條 → 長按約 3 秒套大袋（放開歸零、行李條保留）→ 點機邊同事交接＝完成登機。
  const holdRef = useRef<{ start: number; raf: number; src: 'pointer' | 'key' } | null>(null);
  const [slipped, setSlipped] = useState(false);   // 手滑放開（顯示「行李條還在，再按住一次」）
  const [wobble, setWobble] = useState('');         // 套到一半微微晃一下
  const [toast, setToast] = useState<{ id: string; title: string; sub: string } | null>(null);
  // Issue #23：計時版輪椅交接完成時，「同事推走輪椅」在場景左下角短暫滑過（教學版在交接畫面裡已經看得到）
  const [wcExit, setWcExit] = useState<string | null>(null);
  const wcExitTimer = useRef(0);
  /** 機邊同事推著輪椅從左下角離開（Issue #23）；每次都是新的 key（Issue #38），連續觸發也會重播並準時移除 */
  const playWcExit = () => { window.clearTimeout(wcExitTimer.current); setWcExit(uiId('wc-exit')); wcExitTimer.current = window.setTimeout(() => setWcExit(null), WC_EXIT_MS); };
  // Issue #38 測試用：只在加速測試模式（?speed=）開放，讓 Playwright 在同一毫秒連續觸發短暫出現的元素
  if (SPEED !== 1) (window as any).__fmbUi = { flashScan, staffAct, showNudge, playWcExit };
  const toastTimer = useRef<number>();
  useEffect(() => () => { window.clearTimeout(toastTimer.current); if (holdRef.current) cancelAnimationFrame(holdRef.current.raf); }, []);
  const startStroller = (p: Pax) => {
    if (g.stroller || g.wc || g.ended || !canOpenStroller(p)) return;
    g.stroller = openStroller(p.id, g.strollerTeach); setSlipped(false);
    p.line = undefined; // 旅客退到左側等候，對話泡泡改由托運畫面說明
    g.log.push(`${p.name}：開始機邊托運娃娃車${g.strollerTeach ? '（首次教學，倒數暫停）' : ''}`);
  };
  /** 1. 點娃娃車：貼行李條 */
  const strTap = () => {
    const st = g.stroller; if (!st || st.stage !== 'tag' || g.ended || pausedRef.current) return;
    g.stroller = tapStroller(st); audio.play('pop'); redraw();
  };
  /** 2. 開始長按：以真實時間計算（不受測試加速影響），約 3 秒套好（WRAP_HOLD_MS） */
  const startHold = (src: 'pointer' | 'key') => {
    const st = g.stroller; if (!st || st.stage !== 'wrap' || g.ended || pausedRef.current || holdRef.current) return;
    setSlipped(false); audio.play('click');
    const tick = () => {
      const h = holdRef.current; const s2 = g.stroller;
      if (!h || !s2 || s2.stage !== 'wrap' || g.ended) { holdRef.current = null; return; }
      const before = s2.wrap;
      g.stroller = holdWrap(s2, performance.now() - h.start);
      if (before < 0.5 && g.stroller.wrap >= 0.5) setWobble(uiId('wobble'));
      if (g.stroller.stage === 'handover') { holdRef.current = null; audio.play('ok'); redraw(); return; }
      redraw(); h.raf = requestAnimationFrame(tick);
    };
    holdRef.current = { start: performance.now(), raf: requestAnimationFrame(tick), src };
  };
  /** 放開／離開範圍／觸控取消／切走頁面／暫停：進度歸零，行李條保留。
   * by='pointer'（滑鼠／觸控事件）只結束由滑鼠／觸控開始的長按；鍵盤按住時滑鼠飄出娃娃車不會中斷（holdEndsBy） */
  function endHold(by: 'pointer' | 'any' = 'any') {
    const h = holdRef.current;
    if (h && !holdEndsBy(h.src, by)) return;
    if (h) { cancelAnimationFrame(h.raf); holdRef.current = null; }
    const st = g?.stroller;
    if (st && st.stage === 'wrap' && st.wrap > 0) { g.stroller = releaseWrap(st); setSlipped(true); audio.play('err'); redraw(); }
  }
  /** 3. 交給機邊同事：同一個動作完成登機、加分、成就與提示；連點只會成功一次 */
  const strHandover = () => {
    const st = g.stroller; if (!st || !canHandover(st) || g.ended || pausedRef.current) return;
    // V6.5：機邊同事是共用人力，去找人時要等他回來才能交接（首次教學不受影響，避免倒數暫停時卡住）
    if (!st.teach && !crewIdle(g.crew)) { showFb(`機邊同事${CREW_STATUS[g.crew.kind]}，約 ${crewEta(g.crew, g.t, RPG)} 秒後回來。`, 'info'); redraw(); return; }
    const p = g.pax.find((x) => x.id === st.paxId); if (!p || p.boarded) return;
    g.stroller = handover(st);
    p.strollerDone = true;
    g.decisions++; g.correct++; audio.play('ok');
    addScore(100 + Math.round(p.patience / 100 * 30));   // 與一般「確認登機」相同的得分
    g.score += STROLLER_BONUS.score; window.setTimeout(() => popup(`+${STROLLER_BONUS.score} 機邊托運`, true), 260);
    p.sat += 14; g.strollerDone++;
    boardPax(p, true); p.line = '謝謝！'; p.note = '娃娃車已交機邊托運・完成登機';
    g.log.push(`${p.name}：娃娃車交給機邊同事，完成登機`);
    // V6.5（紐約）：同事把娃娃車推到機邊，這段時間不能派去找人或卸行李（共用人力）
    if (g.noShow) g.crew = carryStroller(p.id, g.t, RPG);
    const first = !g.strollerAch && !(save.achievements || []).includes(STROLLER_ACH.id);
    if (first) g.strollerAch = true;
    g.strollerTeach = false;
    onStrollerRef.current?.();
    window.clearTimeout(toastTimer.current);
    setToast({ id: uiId('toast'), ...handoverToast(g.strollerDone, first) });
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
    // 推走動畫結束才關掉托運畫面、叫下一位（狀態在點下的當下就已完成）
    window.setTimeout(() => { if (g.stroller && g.stroller.paxId === p.id) { g.stroller = null; if (!g.ended) promote(); redraw(); } }, HANDOVER_ANIM_MS);
    redraw();
  };
  // ===== V6.6 輪椅機邊交接（Issue #16，?wc=1）=====
  // 規則在 wheelchair.ts：貼行李條 → 點旅客換乘航空公司輪椅（協助人員推往空橋＝登機 +1）→ 機邊同事接收自有輪椅（另外判定）。
  // 計時中推往空橋後收合畫面、叫下一位，輪椅交接留在左上狀態列；首次教學畫面留著帶到交接完成。
  const wcPaxOf = (id: number) => g.pax.find((x) => x.id === id);
  const startWheelchair = (p: Pax) => {
    if (g.wc || g.stroller || g.ended || !canOpenWheelchair(p)) return;
    g.wc = openWheelchair(p.id, g.wcTeach);
    p.line = undefined;
    g.log.push(`${p.name}：開始輪椅機邊交接${g.wcTeach ? '（首次教學，倒數暫停）' : ''}`);
  };
  /** 1. 點自有輪椅：貼行李條 */
  const wcTag = () => {
    const st = g.wc; if (!st || st.stage !== 'tag' || g.ended || pausedRef.current) return;
    g.wc = tagChair(st); audio.play('pop'); g.log.push(`${wcPaxOf(st.paxId)?.name}：自有輪椅貼上行李條`); redraw();
  };
  /** 2. 點旅客：換乘航空公司輪椅，協助人員推往空橋＝登機 +1（只會成功一次；連點不重複） */
  const wcTransfer = () => {
    const st = g.wc; if (!st || !canTransfer(st) || g.ended || pausedRef.current) return;
    const p = wcPaxOf(st.paxId); if (!p || p.boarded || p.wcBoarded) return;
    g.wc = transfer(st);
    p.wcBoarded = true;
    g.decisions++; g.correct++; audio.play('ok');
    addScore(100 + Math.round(p.patience / 100 * 30));   // 與一般「確認登機」相同的得分（交接獎勵另計）
    p.sat += 14;
    boardPax(p, true, true); p.line = '謝謝你們！'; p.note = '已換乘航空公司輪椅・協助人員陪同前往空橋';
    g.log.push(`${p.name}：換乘航空公司輪椅，由協助人員推往空橋（完成登機）；自有輪椅待交接`);
    g.eventsTotal++; g.eventsGood++; g.recap.push({ ev: 'wheelchair', title: EVENTS.wheelchair.title, name: p.name, good: 'best', text: '貼條托運自有輪椅、換乘航空公司輪椅，由協助人員陪同登機' });
    // 計時中：推走動畫結束就收合畫面、叫下一位（輪椅交接改在狀態列）；教學中留著帶到交接
    if (!keepSheetAfterPush(st)) window.setTimeout(() => { if (g.wc && g.wc.paxId === p.id) { g.wc = null; if (!g.ended && !g.gateClose) promote(); redraw(); } }, PUSH_ANIM_MS);
    else window.setTimeout(() => { if (g.wc && g.wc.paxId === p.id) { g.wc = { ...g.wc, anim: undefined }; redraw(); } }, PUSH_ANIM_MS);
    redraw();
  };
  /** 3. 機邊同事接收自有輪椅：同事要有空（教學除外）；加分、成就、提示只發一次 */
  const wcReceive = (paxId: number) => {
    if (g.ended || g.gateClose || pausedRef.current) return;
    const p = wcPaxOf(paxId); if (!p) return;
    const teach = !!(g.wc && g.wc.paxId === paxId && g.wc.teach);
    if (!canReceive(p, crewIdle(g.crew), teach)) {
      if (chairPending(p) && !crewIdle(g.crew)) showFb(`機邊同事${CREW_STATUS[g.crew.kind]}，約 ${crewEta(g.crew, g.t, RPG)} 秒後回來。`, 'info');
      redraw(); return;
    }
    p.wcChairDone = true; g.wcDone++;
    if (g.wc && g.wc.paxId === paxId) g.wc = receive(g.wc);
    audio.play('ok');
    g.score += WHEELCHAIR_BONUS.score; window.setTimeout(() => popup(`+${WHEELCHAIR_BONUS.score} 輪椅交接`, true), 260);
    g.crew = carryWheelchair(p.id, g.t, RPG, WHEELCHAIR_CARRY_SEC); // 同事把輪椅推到機邊：這段時間不能派去找人
    g.log.push(`${p.name}：自有輪椅交給機邊同事托運（輪椅交接完成）`);
    const first = !g.wcAch && !(save.achievements || []).includes(WHEELCHAIR_ACH.id);
    if (first) g.wcAch = true;
    g.wcTeach = false;
    if (!teach) playWcExit();
    onWheelchairRef.current?.();
    window.clearTimeout(toastTimer.current);
    setToast({ id: uiId('toast'), ...wheelchairToast(g.wcDone + g.strollerDone, first) });
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
    if (g.wc && g.wc.paxId === paxId) window.setTimeout(() => { if (g.wc && g.wc.paxId === paxId) { g.wc = null; if (!g.ended && !g.gateClose) promote(); redraw(); } }, RECEIVE_ANIM_MS);
    redraw();
  };

  // 暫停（含切走頁面）時：長按中斷、進度歸零
  useEffect(() => { if (paused) endHold(); }, [paused]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const b = () => endHold(); window.addEventListener('blur', b); return () => window.removeEventListener('blur', b); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ===== V6.5 未到旅客處理（Issue #15，紐約）=====
  const [closeMsg, setCloseMsg] = useState<{ text: string; tone: 'info' | 'bad' | 'good' } | null>(null);
  // 線索的旅客：還沒到（g.late），或找到後已回到登機門（g.pax）
  const clueLate = () => (g.clue ? g.late.find((l) => l.id === g.clue!.paxId && l.state === 'waiting') ?? null : null);
  const clueTarget = () => (g.clue ? clueLate() ?? g.pax.find((p) => p.id === g.clue!.paxId) ?? null : null);
  const dispatchState = () => canDispatch({ clue: g.clue, crew: g.crew, finalCalled: !!g.finalCalled, ended: g.ended || !!g.gateClose || !!g.ot,
    busy: pausedRef.current || !!g.modal || !!g.scanning || !!g.stroller || !!g.wc, target: clueLate() });
  /** Phase 2 協尋：依所選方法交代同事／執行協尋（交代花 DISPATCH_COST，依是否符合線索決定回報時間與找到率） */
  function dispatch(method: SearchMethodId) {
    const ok = dispatchState();
    if (!ok.ok || !g.clue) { if (!ok.ok) showFb(ok.text, 'info'); redraw(); return; }
    audio.play('click'); staffAct('focus', 1200);
    const who = clueTarget()?.name ?? '旅客';
    step(NO_SHOW.DISPATCH_COST * RPG); // 交代同事也要時間（與廣播相同，推進同一個邏輯時鐘）
    if (g.ended || g.gateClose || !g.clue) { setClueOpen(false); redraw(); return; }
    const d = dispatchSearch(g.clue, g.t, RPG, method);
    const mInfo = searchMethodInfo(method);
    g.clue = d.clue; g.crew = d.crew; setClueOpen(false);
    g.log.push(`以「${mInfo.shortLabel}」協尋 ${who}`);
    showFb(`已採「${mInfo.label}」協尋 ${who}，約 ${d.searchSec} 秒後回報。你可以繼續處理其他旅客。`, 'info', 'staff', 3200);
    redraw();
  }
  /**
   * 停止登機（倒數歸零、提早停止、場內清空）：有未登機旅客時先「關門」核對托運，不立刻結算（Issue #45：所有航線；V6.5 原本只有紐約）。
   * 關門後停止掃證、取消找人並釋放同事；名單上每位未登機旅客要查托運：0 件直接拉掉，有托運就派同事卸載，全部處理完才結算。
   * 沒有未登機旅客就直接結算。
   */
  /** Issue #40：倒數歸零時場內還有旅客（或已聯繫的旅客正在趕來）→ 延長登機，照常處理，最多 OVERTIME.MAX_SEC 實際秒 */
  function beginOvertime() {
    if (g.ot || g.ended || g.gateClose) return;
    g.ot = startOvertime(g.total);
    const n = scenePending(g.pax).length, m = enRoute(g.late, g.ot.cap).length;
    g.log.push(`停止登機時間到：場內 ${n} 位${m ? `、正在趕來 ${m} 位` : ''}，延長登機`);
    audio.play('warn');
    showFb(`停止登機時間到了。${n ? `場內還有 ${n} 位旅客` : ''}${n && m ? '、' : ''}${m ? `${m} 位已聯繫上的旅客正在趕來` : ''}，延長登機讓他們登機（最多 ${OVERTIME.MAX_SEC} 秒，延誤會扣分）。`, 'info', 'staff', 3400);
    redraw();
  }
  /** 延長登機結束：都處理完了（done），或到上限（cap：還沒登機的在場旅客改搭下一班；有托運行李一樣要卸） */
  function endOvertime(cap: boolean) {
    if (!g.ot || g.ended || g.gateClose) return;
    g.otSec = overtimeSec(g.t, g.ot);
    if (cap) {
      const left = scenePending(g.pax);
      left.forEach((p) => { p.rebooked = true; });
      g.log.push(`延長登機 ${OVERTIME.MAX_SEC} 秒到${left.length ? `：${left.map((p) => p.name).join('、')} 改搭下一班` : ''}`);
      if (left.length) g.pendingCloseMsg = `延長登機時間到，${left.map((p) => p.name).join('、')} 改搭下一班${g.gateCheck ? '，有托運行李的要請同事卸下' : ''}。`;
    } else g.log.push(`延長登機 ${Math.round(g.otSec)} 秒，在場旅客都處理完了`);
    closeOrEnd(false);
  }
  function closeOrEnd(early: boolean) {
    if (g.ended || g.gateClose) return;
    if (!g.gateCheck) { endFlight(early); return; }
    const rows = closeRows(g.pax.map((p) => ({ ...p, outcome: classifyPax(p) })), missingPassengers(g.late));
    if (!rows.length) { endFlight(early); return; }
    if (g.crew.kind === 'search') g.log.push('關門：取消找人，機邊同事回到登機門');
    g.crew = { kind: 'idle' }; g.scanning = null; g.modal = null; g.stroller = null; g.wc = null; endHold(); setInspectId(null);
    g.gateClose = { at: performance.now(), rows, early };
    g.log.push(`關門：未登機 ${rows.length} 位，查托運行李`);
    audio.play('warn'); setCloseMsg(g.pendingCloseMsg ? { text: g.pendingCloseMsg, tone: 'info' } : null); g.pendingCloseMsg = undefined;
    redraw();
  }
  function closeCheck(paxId: number) {
    const c = g.gateClose; if (!c || g.ended || pausedRef.current) return;
    c.rows = c.rows.map((r) => (r.paxId === paxId ? { ...r, checked: true } : r)); audio.play('click'); setCloseMsg(null); redraw();
  }
  function closeAct(paxId: number, act: 'pull' | 'offload') {
    const c = g.gateClose; if (!c || g.ended || c.doneAt || pausedRef.current) return;
    const r = c.rows.find((x) => x.paxId === paxId); if (!r) return;
    const ok = canAct(r, act, g.crew);
    if (!ok.ok) { audio.play('err'); setCloseMsg({ text: ok.text, tone: 'bad' }); redraw(); return; }
    if (act === 'pull') {
      c.rows = c.rows.map((x) => (x.paxId === paxId ? { ...x, status: 'pulled' } : x));
      g.log.push(`${r.name}：沒有托運行李，從登機名單拉掉`); audio.play('click');
      setCloseMsg({ text: `${r.name} 沒有托運行李，已從登機名單拉掉。`, tone: 'info' });
    } else {
      const s = requestOffload(c, g.crew, paxId, performance.now());
      g.gateClose = s.close; g.crew = s.crew;
      g.log.push(`${r.name}：通知機邊同事卸載 ${r.bags.length} 件（${r.bags.join('、')}）${s.queued ? '，排隊中' : ''}`); audio.play('pa');
      setCloseMsg({ text: s.queued ? `${r.name} 的 ${r.bags.length} 件行李條已交給機邊同事，他卸完目前這位就接著處理。` : `已把 ${r.name} 的 ${r.bags.length} 件行李條交給機邊同事，每件卸下都會回報。`, tone: 'info' });
    }
    finishCloseIfDone(); redraw();
  }
  /** 關門後每一幀：卸載回報、全部完成後結算（暫停時延誤與卸載時間一起暫停） */
  function tickClose(realMs: number) {
    const c = g.gateClose; if (!c || g.ended) return;
    if (pausedRef.current) { c.at += realMs; if (c.doneAt) c.doneAt += realMs; if (c.reportedAt !== undefined) c.reportedAt += realMs; g.crew = shiftCrew(g.crew, realMs); return; }
    // Issue #65：全部處理完後延誤已鎖定（doneAt），停在「通報…並關艙」按鈕等玩家按；
    // 按下後顯示無線電確認約 550ms 才結算（暫停時 reportedAt 跟著往後延，不會跳到結算）
    if (c.doneAt) { if (c.reportedAt !== undefined && performance.now() - c.reportedAt >= REPORT_CONFIRM_MS) endFlight(c.early, true); return; }
    const r = tickOffload(c, g.crew, performance.now());
    if (r) {
      g.gateClose = r.close; g.crew = r.crew;
      for (const a of r.acked) g.log.push(`${a.row.name}：行李條 ${a.row.bags[a.idx]} 已卸載`);
      if (r.reported) { audio.play('ok'); g.log.push(`${r.reported.name}：托運行李 ${r.reported.bags.length} 件全部卸下，完成拉客`); setCloseMsg({ text: `機邊同事回報：${r.reported.name} 的行李 ${r.reported.bags.length} 件全部卸下，完成拉客。`, tone: 'good' }); }
      else if (r.acked.length) { audio.play('click'); const a = r.acked[r.acked.length - 1]; setCloseMsg({ text: `機邊同事回報：行李條 ${a.row.bags[a.idx]} 已卸下。`, tone: 'info' }); }
      finishCloseIfDone();
    }
  }
  function finishCloseIfDone() {
    const c = g.gateClose; if (!c || c.doneAt || !allDone(c)) return;
    c.doneAt = performance.now();
    // Issue #40：延誤＝延長登機＋關門後卸行李，合併計算
    // Iris 2026-12-28：寬限依本班是否進入過延長登機（!!g.ot，與結果的 overtimeEntered 相同）決定——
    // 沒進延長登機、準時關門 → 10 秒；進入過延長登機 → 維持 5 秒（延長登機計分不變）。關艙面板 delayHint 傳同一個旗標
    const d = delayPenalty((c.doneAt - c.at) / 1000 + (g.otSec ?? 0), !!g.ot);
    g.closeDelay = d.delaySec; g.delayPenalty = d.penalty;
    g.score = Math.max(0, g.score - d.penalty);
    g.log.push(`未登機旅客處理完成，延誤 ${d.delaySec} 秒${g.otSec ? `（延長登機 ${Math.round(g.otSec)} 秒）` : ''}${d.penalty ? `（−${d.penalty} 分）` : ''}`);
    setCloseMsg({ text: '全部處理完成，請通報後關艙。', tone: 'good' });
  }
  /** Issue #65 輕量版關艙通報：名單全部處理完（延誤已鎖定）後，玩家按一次才結算；連點只算一次 */
  function closeReport() {
    const c = g.gateClose; if (!c || g.ended || !c.doneAt || c.reportedAt !== undefined || pausedRef.current) return;
    c.reportedAt = performance.now();
    const rs = closeReportSummary(c);
    g.log.push(`${rs.buttonLabel}：${rs.summaryText}`);
    audio.play('pa');
    redraw();
  }

  // ===== 結束 =====
  // quick（Issue #65）：關艙通報確認後直接進結算，不再播 1.7 秒「停止登機」轉場（玩家剛看過確認訊息）
  const endFlight = useCallback((earlyReq: boolean, quick = false) => {
    if (g.ended) return;
    g.ended = true; g.scanning = null; g.modal = null;
    // Issue #40：沒有關門流程（其他航線，或紐約沒有要拉的旅客）時，延長登機的延誤在這裡扣分
    if (g.otSec && g.closeDelay === undefined) {
      const d = delayPenalty(g.otSec, true); // 這裡一定進入過延長登機 → 寬限維持 5 秒（Iris 2026-12-28 只放寬準時關門）
      g.closeDelay = d.delaySec; g.delayPenalty = d.penalty; g.score = Math.max(0, g.score - d.penalty);
      g.log.push(`延長登機延誤 ${d.delaySec} 秒${d.penalty ? `（−${d.penalty} 分）` : ''}`);
    }
    g.stroller = null; g.wc = null; endHold(); // 停止登機時托運畫面一起關閉；尚未交接的娃娃車旅客列為未登機（輪椅旅客：已推往空橋的保留登機）
    const appeared = g.pax;
    // Final Call Phase 1：停止登機時仍未抵達登機門的本班旅客（只在 g.late，不會與 g.pax 重複）
    // 列入本班應登機人數與「未完成登機」，避免不處理 Final Call 反而得分較高；另外單列人數
    // Issue #45 方案 B：叫不來的未到旅客玩家無法改變（不會到、廣播不回應），只在關艙面板核對托運、計入延誤；
    // 不列入本班登機表現（應登機人數、未完成登機、提前完成），單獨記在 unreachable（Iris 2026-12-16 定案）。
    const missingAll = missingPassengers(g.late);
    const ghosts = missingAll.filter((p) => p.unreachable);
    const noShows = missingAll.filter((p) => !p.unreachable);
    const early = earlyReq && noShows.length === 0; // 還有旅客沒抵達時，不算「提前完成」、沒有提前完成獎勵
    // 統一的旅客分類（engine.ts classifyPax），結算、任務、成就都使用同一份結果
    const sum = summarizePax([...appeared, ...noShows]);
    const done = appeared.filter((p) => p.boarded);
    const boarded = sum.boardedAll;
    const referred = sum.counts.referred;
    const boardable = sum.boardable;
    const denied = sum.counts.deniedDocs + sum.counts.deniedByPlayer;
    const redirected = sum.counts.otherFlight;
    const waitingLeft = sum.counts.notBoarded;
    const playerDenied = sum.counts.deniedByPlayer;
    let satSum = 0; let satN = 0;
    appeared.forEach((p) => {
      if (g.served.has(p.id)) { satSum += clamp(p.sat - (100 - p.patience) * 0.25); }
      else if (classifyPax(p) === 'notBoarded') { satSum += 30; } // 沒被處理到的本班旅客
      else return;
      satN++;
    });
    const lounge = (save.owned.includes('l_plant') ? 2 : 0) + (save.owned.includes('l_coffee') ? 3 : 0);
    const sat = Math.round(clamp((satN ? satSum / satN : 60) + g.globalSat * 0.5 + lounge + (early ? 4 : 0)));
    const timeLeft = Math.max(0, Math.round((g.total - g.t) / RPG));
    if (early) g.score += timeLeft * 3;
    const faces = done.map((p) => p.sprite);
    const validDenied = sum.counts.deniedDocs;
    // 今日故事回顧：妥善處理＝沒有違規、旅客完成登機（或被正確引導），且需要特別處理的故事選了最佳處理
    const stories = [...appeared, ...g.late].filter((p) => p.featured).map((p) => {
      const st = FEATURED.find((f) => f.id === p.featured)!;
      const needBest = p.featured === 'couple' || p.featured === 'lost_foreigner';
      // 香港商務哥：選了「安撫，請他照常排隊」不算妥善處理（Iris 2026-12-24 拍板）
      const good = !p.violated && (p.boarded || p.status === 'redirected') && (!needBest || p.bestEv === true) && (p.featured !== 'grandma' || p.status === 'referred') && !isTransferRushSnubbed(p) && !isWinterPassed(p);
      return { id: st.id, title: st.title, text: good ? st.goodEnd : st.badEnd, good };
    });
    const base0 = { dest, faces, score: g.score, boarded, referred, boardable, denied, redirected, waitingLeft, noShow: noShows.length, unreachable: ghosts.length, manualCalls: g.manualCalls, total: appeared.length + noShows.length, correct: Math.round(g.correct), decisions: g.decisions, sat, eventsGood: g.eventsGood, eventsTotal: g.eventsTotal, violations: g.violations, early, timeLeft, log: g.log,
      validDenied, playerDenied, talkGood: g.talkGood, talkTotal: g.talkTotal, stories, recap: g.recap, missions: [] as FlightResult['missions'], newAch: [] as string[], rankBefore: g.rank, challenge: g.challenge,
      strollers: g.strollerDone, strollerCoins: strollerCoins(g.strollerDone), midAch: [...(g.strollerAch ? [STROLLER_ACH.id] : []), ...(g.wcAch ? [WHEELCHAIR_ACH.id] : [])],
      wheelchairs: g.wcDone, wheelchairCoins: wheelchairCoins(g.wcDone), wheelchairPending: g.pax.filter(chairPending).length,
      search: g.clue?.used ? (g.clue.result ?? null) : null, closeDelay: g.closeDelay, delayPenalty: g.delayPenalty,
      offloadedBags: g.gateClose ? g.gateClose.rows.reduce((a, r) => a + r.bagState.filter((b) => b === 'done').length, 0) : 0,
      pulledPax: g.gateClose ? g.gateClose.rows.length : 0,
      overtimeSec: g.otSec ? Math.round(g.otSec * 10) / 10 : undefined, overtimeEntered: !!g.ot, rebooked: g.pax.filter((p) => p.rebooked).length,
      gateCloseReported: g.gateClose ? g.gateClose.reportedAt !== undefined : undefined,
      bagDutyHandled: g.bagDutyHandled,
      transferRushHandled: g.transferRushHandled, transferRushQueued: g.transferRushQueued, ctsCarryHandled: g.ctsCarryHandled,
      lostPassHelped: appeared.filter((p) => p.origIssue === 'lostPass' && p.boarded).length,
      jfkSecCheckBoarded: g.secCheck?.boarded || 0,
      jfkSecCheckMistakes: g.secCheck?.mistakes || 0 };
    const { stars } = computeStars(base0);
    const forCheck = { ...base0, stars, coins: 0, xp: 0 } as FlightResult;
    const missions = g.missions.map((id) => { const m = MISSIONS.find((x) => x.id === id)!; return { id, title: m.title, reward: m.reward, done: m.check(forCheck) }; });
    const base = { ...base0, missions };
    const coinMul = 1 + (save.owned.includes('l_poster') ? 0.05 : 0) + (save.owned.includes('l_sofa') ? 0.08 : 0);
    // 娃娃車機邊托運的額外遊戲幣：每台固定 +10，不乘家具加成與挑戰倍率（數值集中在 stroller.ts，待確認）
    const coins = Math.round(((dest.reward * (0.45 + 0.3 * stars) + boarded * 3) * coinMul + missions.filter((m) => m.done).reduce((a, m) => a + m.reward, 0)) * (g.challenge ? 1.5 : 1)) + strollerCoins(g.strollerDone) + wheelchairCoins(g.wcDone);
    const xp = Math.max(0, Math.round(g.score / 12 + stars * 25));
    audio.stopAmbient();
    if (!quick) setClosing(true);
    redraw();
    endTimer.current = window.setTimeout(() => { if (mounted.current) onEndRef.current({ ...base, stars, coins, xp }); }, quick ? 0 : 1700);
  }, [dest, save, redraw]);

  // ===== 主迴圈 =====
  const pausedRef = useRef(false);
  pausedRef.current = paused || tutDone;
  useEffect(() => {
    audio.startAmbient();
    audio.play('pa');
    let raf = 0; let last = performance.now(); let acc = 0;
    const loop = (now: number) => {
      const realMs = Math.min(100, now - last);
      const dt = Math.min(0.1, (now - last) / 1000) * SPEED; last = now;
      if (g.gateClose) tickClose(realMs); // V6.5：已關門，倒數停止，只處理卸載回報與結算
      else if (!g.ended && !pausedRef.current && !g.modal && !g.stroller?.teach && !g.wc?.teach) step(dt); // 娃娃車／輪椅首次教學：倒數暫停
      acc += dt;
      if (acc > 0.05) { acc = 0; redraw(); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const vis = () => { if (document.hidden) { endHold(); setPaused(true); } };
    document.addEventListener('visibilitychange', vis);
    return () => { cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', vis); audio.stopAmbient(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 最後登機廣播（自動，每班只有一次；finalCalled 旗標保證時間門檻與場內清空不會重複觸發）
  function startFinalCall(reason: 'time' | 'early') {
    if (g.finalCalled) return;
    g.finalCalled = true; g.fcReason = reason; g.fcAt = g.t; audio.play('pa'); playLed(counterLedMarquee({ kind: 'final' }));
    g.pax.forEach((p) => { if (p.state === 'waiting' && p.returnAt !== undefined && p.returnAt > g.t) p.returnAt = g.t + rnd(0.5, 3) * RPG; });
    // 設計檢查第 4 項：「最後登機」的細節（未抵達、場內人數、再次廣播）只放在廣播卡；地勤泡泡縮成一句話，2 秒後收起
    showFb(finalCallLine(reason), 'info', 'staff', FINAL_CALL_BUBBLE_MS, true);
    g.log.push(reason === 'early' ? '最後登機廣播（場內已清空）' : '最後登機廣播');
    // V6.5（紐約）：第一次廣播後仍有旅客沒到 → 同事提供線索，玩家可以派機邊同事去找（每班最多一位）
    if (g.noShow && !g.clue) {
      g.clue = makeClue(missingPassengers(g.late));
      if (g.clue && g.fx) g.clue = fixtureClue(g.clue, g.fx);
      if (g.clue) g.log.push(`線索：${g.clue.text}`);
    }
    // 提早進入時在桌面展開卡片，讓玩家看到尚未抵達的旅客；手機畫面空間小，維持收合（收合時仍顯示人數與「再次廣播」）
    if (reason === 'early' && !document.querySelector('.frame.m960')) setFcOpen(true);
  }

  function step(dt: number) {
    if (g.pendingFb && !g.modal) { const f = g.pendingFb; g.pendingFb = undefined; showFb(f.text, f.tone, 'staff', 3600, true); }
    // V6.5：派去找人的機邊同事回報（找到的旅客改在現在抵達登機門，仍要照常掃證）
    if (g.crew.kind === 'search' && g.clue) {
      const res = resolveSearch(g.crew, g.clue, g.late, g.t + dt);
      if (res) {
        const who = g.late.find((l) => l.id === g.clue!.paxId)?.name ?? '旅客';
        g.crew = res.crew; g.clue = res.clue;
        const late = g.t + dt >= g.total - FC.ARRIVE_CUTOFF * RPG;
        const mName = searchMethodInfo(res.clue.method ?? res.clue.bestMethod).shortLabel;
        g.log.push(res.arrivedSoon ? `${mName}找到 ${who}` : `${mName}未找到 ${who}`);
        showFb(searchFeedbackText(res.clue, who, !!res.arrivedSoon, late), res.arrivedSoon && !late ? 'good' : 'info', 'staff', 3600);
      }
    }
    { const c = resolveCarry(g.crew, g.t + dt); if (c) { g.crew = c; g.log.push('機邊同事推完娃娃車，回到登機門'); } }
    g.t += dt;
    const decay = 1.05 * [1, 0.7, 0.45][up.seats || 0];
    for (const p of g.pax) {
      if (g.tut) { /* 教學：旅客耐心不會下降 */ }
      else if (p.state === 'queue' || p.state === 'counter') p.patience = clamp(p.patience - dt * decay * (p.kind === 'rush' ? 1.4 : 1));
      else if (p.state === 'waiting') p.patience = clamp(p.patience - dt * 0.35);
      if (p.state === 'queue' || p.state === 'counter' || p.state === 'waiting') {
        // V6：已查出異常尚未解決、或在候機區等候時，表情至少是「焦急」（耐心耗盡仍為「生氣」）
        // 札幌冬旅新手被空服員退回、尚未重新處理（未掃描也算）：保持焦急，處理後（issue 清除）恢復
        const troubled = (p.scanned && !!p.issue && p.status === 'pending') || p.state === 'waiting' || (!!p.bounced && !!p.issue && p.status === 'pending');
        if (p.expr !== 'thankful' && p.expr !== 'confused') p.expr = p.patience < 30 ? 'angry' : p.patience < 58 || p.kind === 'rush' || troubled ? 'anxious' : 'neutral';
        if (p.state === 'queue' && p.patience < 30 && !p.line) p.line = '還要排多久啊……';
      }
      // 找不到護照：依規定不得登機
      if (p.state === 'waiting' && p.denyAt !== undefined && g.t >= p.denyAt) {
        p.denyAt = undefined;
        awayPax(p, 'denied', true);
        showFb(`${p.name} 無法提出有效的旅行證件，依規定不得登機。已協助旅客聯繫航空公司櫃檯後續處理。`, 'info', 'staff', 3200);
        g.log.push(`${p.name}：無有效證件，不得登機`);
      }
      // 香港商務哥被請回隊伍後再次催促（25%，只一次；用現有對話泡泡，不加新卡）
      if (p.state === 'waiting' && p.urgeAt !== undefined && g.t >= p.urgeAt) {
        p.urgeAt = undefined; p.sat += TRANSFER_RUSH.URGE_SAT; p.patience = clamp(p.patience + TRANSFER_RUSH.URGE_PATIENCE); p.expr = 'anxious';
        p.line = TRANSFER_RUSH.URGE_LINE; p.lineUntil = performance.now() + 2500;
        g.log.push(`${p.name}：再次催促`);
      }
      // 札幌冬旅新手：直接放行後在空橋口被空服員退回 → 回到隊伍最前面（櫃檯旅客之後），掃描後事件卡重開
      // 延長登機中仍會退回（延長登機因此拉長）；停止登機進入關艙流程或已結算則不再退回（見 winterCarry.ts）
      if (p.bounceAt !== undefined && applyWinterBounce(p, { t: g.t, ended: g.ended, closed: !!g.gateClose, order: g.order, pax: g.pax, served: g.served })) {
        // 退回台詞一直保留到他上櫃檯（排隊／櫃檯泡泡不看 lineUntil）
        p.line = WINTER_CARRY.BOUNCE_LINE;
        g.log.push(`${p.name}：置物櫃塞不下，空服員從空橋口請回登機門`);
        // 立刻提示：櫃檯正面 LED 跑一次「被空服員請回」（固定位置，所有尺寸都看得到、不蓋任何東西）；
        // 並讓他的退回泡泡暫時優先於櫃檯旅客的台詞（畫面仍只有一個旅客泡泡）
        playLedAlert(WINTER_CARRY.BOUNCE_ALERT);
        g.bounceSay = { id: p.id, until: performance.now() + WINTER_CARRY.BOUNCE_SAY_MS };
      }
      if (p.state === 'waiting' && p.returnAt !== undefined && g.t >= p.returnAt) {
        p.state = 'queue'; p.returnAt = undefined; g.order.set(p.id, g.nextOrder++);
        p.status = !p.issue && p.wasResolved ? 'resolved' : 'pending';
        p.lineUntil = undefined;
        p.line = p.issue ? undefined : p.wasResolved ? '問題處理好了，謝謝！' : '輪到我們這組了！';
      }
    }
    // 趕到登機門的旅客
    for (const lp of g.late) {
      if (canArriveNow(lp, g.t, g.total, RPG, g.ot)) { // Issue #40：已聯繫上的旅客在延長登機期間趕到仍可登機
        lp.state = 'queue'; lp.status = 'pending'; const c = counterPax();
        const co = c ? g.order.get(c.id)! : 0; g.order.set(lp.id, co + 0.5); lp.line = ISSUE_LINE.late;
        g.pax.push(lp); g.log.push(`${lp.name} 趕到登機門`);
      }
    }
    g.late = g.late.filter((l) => l.state === 'waiting');
    // 航班事件
    for (const ge of g.globals) {
      if (!ge.fired && g.t >= ge.at && g.t < g.total && !g.ot && !g.stroller && !g.wc) { // 托運畫面開著時先不觸發航班事件，關閉後再觸發；延長登機期間不再有航班事件
        ge.fired = true; audio.play('pa');
        if (ge.id === 'captain') g.total = Math.max(g.t + 20 * RPG, g.total - 30 * RPG); // 已確認的時間調整，與玩家選項無關
        g.modal = { kind: 'global', ev: ge.id, phase: 'choose', opts: shuffle(EVENTS[ge.id].options()) }; g.scanning = null; return;
      }
    }
    // 掃描
    if (g.scanning) {
      g.scanning.prog += dt / g.scanning.dur;
      if (g.scanning.prog >= 1) finishScan();
    }
    promote();
    // 設計檢查第 9 項：地勤不再自動打招呼（「請出示登機證」和大按鈕「掃描登機證」重複），地勤台詞只在對話與處理結果時出現
    if (g.tut) { tutorialStep(); return; } // 教學：沒有倒數、最後登機與結束判定，由教學進度推進
    // 倒數警示
    const remainGame = (g.total - g.t) / RPG;
    if (!g.finalCalled && finalCall() && !g.stroller && !g.wc) startFinalCall('time');
    // 新組別開放時櫃檯 LED 跑一次跑馬燈（最後登機之後不再公告組別）；托運／輪椅畫面關閉後才發布，不和它們搶畫面
    { const cg = currentGroup(); if (cg > (g.bannerGroup ?? 1) && !g.stroller && !g.wc) { g.bannerGroup = cg; if (!g.finalCalled) playLed(counterLedMarquee({ kind: 'group', n: cg, allOpen: cg >= dest.groups })); } }
    // 第一波輕量版：紐約 JFK 登機中段 30 秒二次抽檢（沿用現有 LED 跑馬燈與地勤廣播，不加新卡）
    if (shouldStartSecCheck(g.secCheck, g.t, g.total, !!g.ot || !!g.stroller || !!g.wc || !!g.modal)) {
      g.secCheck = startSecCheck(g.secCheck!, g.t, RPG);
      audio.play('pa');
      playLed('JFK 二次抽檢・隨身行李加強查驗 30 秒');
      showFb('廣播：JFK 航線加強隨身行李二次抽檢（30 秒），查驗略慢請謹慎核對！', 'info', 'staff', 4200);
      g.log.push('JFK 二次抽檢廣播啟動（30 秒）');
    }
    if (g.secCheck && g.secCheck.endsAt !== null && !g.secCheck.endedLogged && g.t >= g.secCheck.endsAt) {
      g.secCheck.endedLogged = true;
      g.log.push(`JFK 二次抽檢結束（通關 ${g.secCheck.boarded} 位、失誤 ${g.secCheck.mistakes} 次）`);
    }
    if (!g.warned && remainGame <= 60 && !g.stroller && !g.wc) {
      g.warned = true; audio.play('warn');
      const inScene = g.pax.filter((p) => classifyPax(p) === 'notBoarded').length;
      const miss = missingPassengers(g.late).length;
      showFb(`最後一分鐘！場內尚未登機 ${inScene} 位${miss ? `、尚未抵達登機門 ${miss} 位` : ''}，即將停止登機。`, 'info', 'staff', 3000);
    }
    // 紐約最後 1 分鐘加速提醒（沿用現有廣播與提示，不新增卡片）
    if (!g.ot && !g.stroller && !g.wc && !g.modal) {
      const missN = missingPassengers(g.late).length;
      const stepN = jfkLastMinReminderStep(dest.id, remainGame, missN, g.jfkUrgentStep);
      if (stepN) {
        g.jfkUrgentStep = stepN;
        audio.play('warn');
        const msg = `JFK 最後 ${Math.max(1, Math.ceil(remainGame))} 秒！還有 ${missN} 位旅客未抵達，快再次廣播或看線索協尋！`;
        if (calm) fcNote.current = { text: `剩 ${Math.max(1, Math.ceil(remainGame))} 秒・尚有 ${missN} 位未到`, until: performance.now() + 4500 };
        else showFb(msg, 'info', 'staff', 3400);
      }
    }
    // 結束判定：倒數歸零＝停止登機。Issue #40：場內還有旅客、或已聯繫的旅客正在趕來 → 延長登機（最多 30 實際秒）
    if (g.ot) {
      const st = overtimeStep({ t: g.t, ot: g.ot, pax: g.pax, late: g.late });
      if (st !== 'continue') endOvertime(st === 'cap');
      return;
    }
    if (g.t >= g.total) {
      if (needOvertime(g.pax, g.late, g.total)) beginOvertime();
      else closeOrEnd(false);
      return;
    }
    if (sceneEmpty()) {
      // Final Call Phase 1：場內清空但仍有旅客未抵達 → 提早進入最後登機（不再讓遲到旅客瞬間出現）；
      // 已在最後登機則等待或結束（見 finalCall.ts emptySceneAction）
      const act = emptySceneAction(callState());
      if (act === 'finalCall') startFinalCall('early');
      else if (act === 'end') closeOrEnd(true);
    }
  }

  // 教學進度：目前這位旅客完成（登機或離開）後，稍等一下再請下一位旅客過來；第 5 位完成即教學完成
  function tutorialStep() {
    const T = g.tut!; if (T.done) return;
    const cur = g.pax[T.idx];
    if (!cur || (cur.state !== 'boarding' && cur.state !== 'leaving')) return;
    if (T.spawnAt === null) { T.spawnAt = g.t + 1.8; return; }
    if (g.t < T.spawnAt) return;
    T.spawnAt = null;
    if (T.idx + 1 < TUTORIAL_PAX_N) {
      T.idx++; const np = makeTutorialPax(dest, T.idx);
      g.order.set(np.id, g.nextOrder++); g.pax.push(np); g.log.push(`教學旅客 ${T.idx + 1}：${np.name}`);
    } else { T.done = true; audio.play('ok'); setTutDone(true); onTutCompleteRef.current?.(); }
  }

  function finishScan() {
    const p = g.pax.find((x) => x.id === g.scanning!.id);
    g.scanning = null;
    if (!p) return;
    p.scanned = true;
    // V6.6（?wc=1）：輪椅旅客查驗通過 → 不跳「需要特殊登機協助」選項，改開輪椅機邊交接（旅客先不計入已登機）
    if (p.wcFlow && p.issue === 'wheelchair') {
      p.issue = null; p.hadIssue = true; g.scanOk = true; audio.play('scan'); flashScan(true);
      p.note = '登機資格已確認・自有輪椅要在登機門托運'; startWheelchair(p); return;
    }
    if (p.issue) { p.hadIssue = true; staffAct('confused', 1800);
      g.scanOk = p.issue === 'scanFail' ? false : null;
      if (p.issue === 'scanFail') { audio.play('err'); flashScan(false); } else audio.play('scan');
      g.modal = { kind: 'pax', ev: p.issue, paxId: p.id, phase: 'choose', opts: shuffle(EVENTS[p.issue].options(p)) };
      p.expr = p.issue === 'wrongGate' ? 'confused' : p.issue === 'passport' || p.issue === 'late' || p.issue === 'transferRush' ? 'anxious' : p.expr;
    } else {
      g.scanOk = true; audio.play('scan'); flashScan(true); p.note = p.wasResolved ? p.note : '登機證確認完成，請核對登機組別';
      // V6.4：娃娃車旅客查驗通過 → 開啟機邊托運（旅客先不計入已登機）
      if (canOpenStroller(p)) { p.note = '登機資格已確認・娃娃車要在登機門托運'; startStroller(p); }
    }
  }

  // ===== 玩家操作 =====
  // 玩家操作前檢查：已結束、已關門就不能操作。倒數已歸零時照主迴圈的規則決定（Issue #40：在場有人就延長登機，照常操作）
  const timeUp = () => {
    if (g.ended || g.gateClose) return true;
    if (g.ot) { if (g.t >= g.ot.cap) { endOvertime(true); return true; } return false; }
    if (g.t >= g.total) { if (needOvertime(g.pax, g.late, g.total)) { beginOvertime(); return false; } closeOrEnd(false); return true; }
    return false;
  };
  const doScan = () => {
    if (timeUp()) return;
    const p = counterPax();
    if (!p || p.scanned || g.scanning || g.modal || g.ended || g.stroller || g.wc) return;
    if (needsTalk(p)) return; // 有話想說的旅客要先完成對話才能掃描（Issue #9）
    audio.play('click');
    g.scanning = { id: p.id, prog: 0, dur: scanDurationForSecCheck(SCAN_DUR[up.scanner || 0], g.secCheck, g.t) };
    redraw();
  };

  // 與旅客對話：依情境出現台詞與三個回應（5.1）
  const talk = () => {
    if (timeUp()) return;
    const p = counterPax();
    if (!p || g.modal || g.ended || g.scanning || g.stroller || g.wc) return;
    if (!needsTalk(p)) return; // 一般旅客不需要對話；同一位旅客對話過就不再重做（Issue #9）
    audio.play('pop');
    const d = getDialog(p, { groupOpen: groupOpen(p.group), group: p.group });
    g.modal = { kind: 'talk', paxId: p.id, phase: 'choose', line: d.line, opts: shuffle(d.options) };
    redraw();
  };
  const chooseTalk = (o: TalkOption) => {
    const m = g.modal; if (!m || m.kind !== 'talk' || m.phase !== 'choose') return;
    const p = g.pax.find((x) => x.id === m.paxId)!;
    if (g.tut && o.good !== 'best') { audio.play('err'); showNudge(wrongChoiceText('talk', o.good, o.reply)); redraw(); return; }
    p.talked = true;
    g.t += o.time * RPG;
    g.talkTotal++; g.decisions++;
    if (o.good === 'best') { g.talkGood++; g.correct++; p.talkGood = true; audio.play('ok'); addScore(20); }
    else if (o.good === 'ok') { g.correct += 0.5; audio.play('pop'); }
    else { audio.play('err'); addScore(-15); if (isSecCheckActive(g.secCheck, g.t)) g.secCheck!.mistakes++; }
    p.patience = clamp(p.patience + o.patience); p.sat += o.sat;
    p.expr = o.good === 'best' ? 'happy' : o.good === 'bad' ? 'confused' : 'neutral';
    staffAct(o.good === 'best' ? 'happy' : o.good === 'bad' ? 'nervous' : 'happy', 1200);
    g.modal = { ...m, phase: 'result', opt: o };
    redraw();
  };
  const closeTalk = () => {
    const m = g.modal; if (!m || m.kind !== 'talk' || m.phase !== 'result') return;
    const p = g.pax.find((x) => x.id === m.paxId)!; const o = m.opt!;
    g.modal = null;
    if (o.action === 'prep') { p.prepped = true; p.note = '已事先向旅客確認狀況，處理會更順利'; }
    if (o.action === 'reveal') { p.note = p.need === 'language' ? '需要多語服務人員協助' : '需要人員陪同登機'; }
    if (o.action === 'hold' && p.state === 'counter') { holdPax(p, groupOpenAt(p.group) + rnd(1, 4)); p.note = `等候第 ${p.group} 組開始登機`; promote(); }
    if (o.action === 'scan' && p.state === 'counter' && !p.scanned) { doScan(); }
    audio.play('click'); redraw();
  };

  // 三個主要操作：確認登機／請旅客稍候／安排登機協助
  const decide = (action: 'board' | 'hold' | 'assist') => {
    if (timeUp()) return;
    const p = counterPax();
    if (!p || !p.scanned || g.modal || g.ended || g.stroller || g.wc) return;
    if (p.wcFlow && !p.wcBoarded) { showFb('這位旅客要在登機門完成輪椅交接：貼行李條、換乘航空公司輪椅。', 'info'); if (canOpenWheelchair(p)) startWheelchair(p); redraw(); return; }
    if (p.stroller && !p.strollerDone) { showFb('這位旅客的娃娃車要先在登機門托運，交給機邊同事後才算登機。', 'info'); if (canOpenStroller(p)) startStroller(p); redraw(); return; }
    const nowMs = performance.now(); if (nowMs - lastAct.current < 250) return; lastAct.current = nowMs;
    const right: 'board' | 'hold' | 'assist' = p.need ? 'assist' : !groupOpen(p.group) ? 'hold' : 'board';
    if (g.tut && action !== right) { audio.play('err'); showNudge(wrongDecisionText(right, action)); redraw(); return; } // 教學：先說明，再重選（不改變狀態、不扣分）
    const ok = action === right;
    g.decisions++;
    if (ok) {
      g.correct++; audio.play('ok');
      addScore(100 + Math.round(p.patience / 100 * 30));
      p.sat += action === 'assist' ? 14 : 6;
    } else { audio.play('err'); addScore(-40); p.sat -= 15; if (isSecCheckActive(g.secCheck, g.t)) g.secCheck!.mistakes++; }

    if (action === 'board') {
      if (ok) { showFb(`${p.name} 完成登機！`, 'good'); boardPax(p); }
      else if (p.need) { showFb('這位旅客需要協助，請先「安排登機協助」，不能直接登機。', 'bad'); } // 留在櫃檯
      else { showFb(`第 ${p.group} 組尚未開始登機，已請旅客稍候。`, 'bad'); g.globalSat -= 4; holdPax(p, groupOpenAt(p.group) + rnd(1, 4)); }
    } else if (action === 'hold') {
      if (ok) { showFb(`已請 ${p.name} 稍候，第 ${p.group} 組開始登機時再回來。`, 'good'); holdPax(p, groupOpenAt(p.group) + rnd(1, 4)); }
      else { showFb(p.need ? '需要協助的旅客不該被晾在一旁。' : '這位旅客的組別已經開始登機，不需要等候。', 'bad'); holdPax(p, g.t + 8 * RPG); p.patience -= 15; }
    } else {
      if (ok) { showFb(p.need === 'language' ? '已請多語服務人員陪同說明，旅客由協助人員帶領登機。' : '已安排服務人員陪同，旅客優先登機。', 'good'); boardPax(p, true, true); }
      else { showFb('這位旅客不需要特別協助，耽誤了一點時間。', 'bad'); g.t += 6 * RPG; }
    }
    g.log.push(`${p.name}：${ok ? '處理正確' : '處理失誤'}`);
    promote(); redraw();
  };

  const evCost = (o: EventOption, p?: Pax) => Math.round(o.time * 1.6 * [1, 0.85, 0.7][up.mic || 0] * (p?.prepped && o.good === 'best' ? 0.5 : 1)); // 花費的遊戲秒數（事先對話確認可減半）

  const chooseOption = (o: EventOption) => {
    const m = g.modal; if (!m || m.kind === 'talk' || m.phase !== 'choose') return;
    const mp = m.kind === 'pax' ? g.pax.find((x) => x.id === m.paxId) : undefined;
    if (g.tut && o.good !== 'best') { audio.play('err'); showNudge(wrongChoiceText('event', o.good, o.result)); redraw(); return; }
    g.t += evCost(o, mp) * RPG;
    g.eventsTotal++; g.decisions++;
    let opt = { ...o };
    let outcome: string = o.outcome;
    if (o.outcome === 'repack') {
      // 重新整理行李：約六成可以符合尺寸；否則問題仍未解決，需改用其他方式
      if (Math.random() < 0.6) { opt = { ...o, result: '旅客把外套和伴手禮分裝到隨身小包，重新量測後符合尺寸規定，問題已解決。' }; outcome = 'resolve'; }
      else { opt = { ...o, result: '整理後還是超過尺寸……請改用其他方式處理。' }; outcome = 'stay'; }
    }
    if (o.outcome === 'retry') {
      const p = g.pax.find((x) => x.id === (m as any).paxId)!;
      if (Math.random() < RETRY_OK[up.scanner || 0]) { opt = { ...o, good: 'best', result: '嗶！這次掃描成功了，登機資格已確認。' }; outcome = 'resolve'; audio.play('scan'); }
      else { opt = { ...o, good: 'ok', result: '還是讀不到……換個方法吧。' }; outcome = 'stay'; p.scanFailedOnce = true; audio.play('err'); }
    }
    const pts = { best: 150, ok: 40, bad: -30, violation: -100 }[opt.good];
    if (opt.good === 'best') { g.eventsGood++; g.correct++; }
    else if (opt.good === 'ok') { g.eventsGood += 0.5; g.correct += 0.5; }
    if ((opt.good === 'bad' || opt.good === 'violation') && isSecCheckActive(g.secCheck, g.t)) g.secCheck!.mistakes++;
    if (m.kind === 'pax' && m.ev === 'transferRush') {
      // 香港商務哥：督導優先通道／現場核對才算妥善處理；「安撫，請他照常排隊」另計，不計入妥善處理
      const choice = transferRushChoice(o);
      if (isTransferRushHandled(choice)) g.transferRushHandled++;
      else if (choice === 'queue') g.transferRushQueued++;
    }
    if (m.kind === 'pax' && isBagDutyEvent(m.ev) && outcome !== 'stay' && opt.good !== 'bad' && opt.good !== 'violation') g.bagDutyHandled++;
    // 札幌【冬旅收運達人】：行李超規／免稅品／冬旅新手，同一套判定；直接放行（pass，bad）不計入，被退回後再選最佳解或合併那一次計入（規格第 89、127 行）
    if (m.kind === 'pax' && dest.id === WINTER_CARRY.ROUTE && isCtsCarryHandled(m.ev, outcome, opt.good)) g.ctsCarryHandled++;
    if (opt.good === 'violation') { g.violations++; if (mp) mp.violated = true; staffAct('nervous', 1800); }
    else if (opt.good === 'best') staffAct('happy', 1200);
    if (mp && outcome !== 'stay') mp.bestEv = opt.good === 'best';
    // 札幌冬旅新手：曾被直接放行就記住（不清除）；被退回後再妥善處理，今日故事仍記為處理不當（規格第 89 行，Iris 2026-12-29）
    if (mp && m.ev === 'winterCarry' && outcome === 'pass') mp.winterPassed = true;
    if (!(o.outcome === 'retry' && outcome === 'stay')) g.recap.push({ ev: m.ev, title: EVENTS[m.ev].title, name: mp ? mp.name : '航班', good: opt.good, text: o.label });
    if (o.outcome !== 'retry') audio.play(opt.good === 'best' ? 'ok' : opt.good === 'ok' ? 'pop' : 'err');
    addScore(o.outcome === 'retry' && opt.good === 'ok' ? 0 : pts); // 重新掃描失敗不扣分
    if (m.kind === 'pax') {
      const p = g.pax.find((x) => x.id === m.paxId)!;
      p.sat += opt.sat;
      p.expr = opt.good === 'best' ? 'thankful' : opt.good === 'violation' || opt.good === 'bad' ? 'angry' : 'confused';
      g.modal = { ...m, phase: 'result', opt, outcome };
      g.log.push(`${EVENTS[m.ev].title}：${o.label}`);
    } else {
      g.globalSat += opt.sat;
      if (m.ev === 'gateChange') {
        g.gate = 'B18';
        if (opt.good !== 'best') {
          const q = queue().filter((p) => p.state === 'queue').slice(-(opt.good === 'ok' ? 2 : 3));
          q.forEach((p) => { holdPax(p, g.t + (opt.good === 'ok' ? 20 : 36) * RPG); p.patience -= 20; p.expr = 'confused'; p.line = '咦，登機門換了？'; p.holdCount--; });
        }
      }
      if (m.ev === 'captain') {
        // 時間調整已在事件觸發時套用；選項只影響現場效率與滿意度
        if (o.label.startsWith('立即廣播')) g.pax.forEach((p) => { if (p.state === 'queue' || p.state === 'counter') p.patience = clamp(p.patience + 15); });
        if (o.label.startsWith('請督導')) g.pax.forEach((p) => { if (p.state === 'waiting' && p.returnAt !== undefined && (p.group === 0 || groupOpen(p.group))) p.returnAt = g.t; });
      }
      g.modal = { ...m, phase: 'result', opt };
      g.log.push(`${EVENTS[m.ev].title}：${o.label}`);
    }
    redraw();
  };

  const closeResult = () => {
    const m = g.modal; if (!m || m.kind === 'talk' || m.phase !== 'result') return;
    audio.play('click');
    if (m.kind === 'global') { g.modal = null; promote(); redraw(); return; }
    const p = g.pax.find((x) => x.id === m.paxId)!;
    const ev = m.ev; const good = m.opt!.good;
    switch (m.outcome) {
      case 'resolve':
        resolvePax(p);
        p.note = ({ scanFail: '人工核對完成，登機資格已確認', dupSeat: `座位已調整為 ${p.seat}`, bigBag: '行李問題已處理，符合規定', seatChange: '座位已依系統處理', late: '查驗完成，仍在登機時間內', transferRush: '第二段登機證與轉機時間已核對', lostPass: '電子登機證已核對完成', dutyFree: '免稅品攜帶已確認符合規定', winterCarry: '手提件數已處理，符合規定' } as Record<string, string>)[ev] || '異常已解決';
        if (ev === 'dupSeat' || (ev === 'seatChange' && good === 'best')) p.seat = `${Math.floor(rnd(3, 42))}${'ABCDEFGHJK'[Math.floor(rnd(0, 10))]}`;
        if (ev === 'dupSeat') p.note = `座位已調整為 ${p.seat}`;
        showFb('問題已解決。請再確認登機組別，完成登機流程。', 'info', 'staff', 2600);
        break;
      case 'refer':
        p.issue = null; boardPax(p, true, true);
        break;
      case 'pass':
        // 札幌冬旅新手「直接放行上機」：先算登機；65% 在 10～16 遊戲秒後被空服員從空橋口退回（每次直接放行各自判定）
        p.issue = null; boardPax(p); p.bounceAt = planWinterBounce(g.t, RPG);
        break;
      case 'redirect':
        awayPax(p, 'redirected', true); p.note = '已引導至正確登機門';
        break;
      case 'deny':
        awayPax(p, 'denied', false); p.note = '旅客改搭下一班';
        break;
      case 'hold':
        if (ev === 'passport') {
          // 找回護照 → 回櫃檯重新查驗；仍在尋找 → 繼續等候；無法提出有效證件 → 不得登機
          const r = Math.random();
          const [pFound, pSearch] = good === 'best' ? [0.5, 0.25] : [0.3, 0.35];
          holdPax(p, undefined); p.note = '協助尋找護照中';
          if (r < pFound) { p.returnAt = g.t + rnd(28, 46) * RPG; p.issue = null; p.wasResolved = true; p.line = '找到護照了！謝謝你！'; }
          else if (r < pFound + pSearch) { p.validDenial = true; p.line = undefined; } // 仍在尋找，未能登機
          else { p.denyAt = g.t + rnd(24, 36) * RPG; }
        } else if (ev === 'lostPass') {
          holdPax(p, g.t + rnd(14, 22) * RPG); p.issue = null; p.wasResolved = true; p.note = '找到登機證後將回到隊伍';
        } else if (ev === 'dupSeat') {
          holdPax(p, g.t + rnd(16, 24) * RPG); p.issue = null; p.wasResolved = true; p.seat = `${Math.floor(rnd(3, 42))}${'ABCDEFGHJK'[Math.floor(rnd(0, 10))]}`;
        } else if (ev === 'transferRush') {
          // 安撫，請他照常排隊：問題不再開事件卡、不算妥善處理；25% 機率在候機區再次催促一次
          holdPax(p, g.t + rnd(16, 24) * RPG); p.issue = null; p.transferSnub = true; p.note = '已請旅客依組別排隊';
          if (rollTransferUrge()) p.urgeAt = g.t + rnd(TRANSFER_RUSH.URGE_DELAY[0], TRANSFER_RUSH.URGE_DELAY[1]) * RPG;
        } else holdPax(p, g.t + rnd(16, 24) * RPG);
        break;
      case 'stay':
        g.modal = { kind: 'pax', ev, paxId: p.id, phase: 'choose', opts: shuffle(EVENTS[ev].options(p)) }; redraw(); return;
    }
    g.modal = null; promote(); redraw();
  };

  // ===== 介面計算 =====
  const remain = Math.max(0, g.total - g.t);
  const gameSec = Math.min(g.flightSec, Math.ceil(remain / RPG));
  const tColor = gameSec > 120 ? 'blue' : gameSec > 60 ? 'yellow' : 'red';
  const mm = String(Math.floor(gameSec / 60)).padStart(2, '0'); const ss = String(gameSec % 60).padStart(2, '0');
  // Issue #40：延長登機中改顯示已延誤的實際秒數（+0:12），上限 OVERTIME.MAX_SEC
  const otNow = g.ot ? Math.floor(overtimeSec(g.t, g.ot)) : 0;
  const cp = counterPax();
  // V6.5 手機橫向（紐約最後登機）：同一時間只留一個要處理的提示。
  // 地勤的一般訊息（廣播、找人結果）收進最後登機狀態列；排隊旅客的對話泡泡先隱藏，只留櫃檯這位
  const phoneFc = !!document.querySelector('.frame.m960');
  const calm = !!g.noShow && !!g.finalCalled && phoneFc;
  // 12/31 Iris：精簡小卡片第一次出現時自動展開約 3 秒（見 fcChipHint.ts）；事件卡、對話、托運／輪椅、協尋面板、暫停時先不展開
  const fcHint = useFcChipFirstHint({ pending: fcChipHintPending(save), active: phoneFc && !tutorialMode && !g.ended && showFinalCallCard({ finalCalled: !!g.finalCalled, overtime: !!g.ot, closing, gateClose: !!g.gateClose }),
    blocked: paused || !!g.modal || !!g.stroller || !!g.wc || clueOpen, setOpen: setFcOpen, onSeen: onFcChipHintSeen });
  // V6.6：已推往空橋、自有輪椅待交接的旅客（計時中收合畫面後，交接留在左上狀態列；最後登機時併進最後登機卡）
  const wcPend = g.wc ? null : g.pax.find(chairPending) ?? null;
  const wcRow = wcPend ? (() => {
    const busy = crewIdle(g.crew) ? null : CREW_STATUS[g.crew.kind];
    const ln = pendingLine(busy, crewEta(g.crew, g.t, RPG));
    return (
      <div className={`wc-row ${ln.canGo ? 'go' : 'wait'}`} role="status" aria-label="輪椅待交接">
        <Img k="wc_personal_tagged" className="wc-row-ic" />
        <span className="wc-row-txt">{ln.status}</span>
        {ln.canGo && <button type="button" className="wc-row-btn" onClick={() => { audio.play('click'); wcReceive(wcPend.id); }}>交接輪椅</button>}
      </div>
    );
  })() : null;
  const ip = inspectId != null ? g.pax.find((x) => x.id === inspectId) : undefined;
  const vp = ip && (ip.state === 'queue' || ip.state === 'waiting') ? ip : cp;
  const boardedN = g.pax.filter((p) => p.boarded).length;
  const msLive = g.tut ? [] : liveMissions(g.missions, { talkGood: g.talkGood, referred: [...g.pax, ...g.late].filter((p) => p.boarded && p.status === 'referred').length, violations: g.violations });
  const totalPlanned = g.pax.length + g.late.length;
  const hint1 = hintsOn && (up.monitor || 0) >= 1;
  const hint2 = hintsOn && (up.monitor || 0) >= 2;
  const modal = g.modal;
  const modalPax = modal && (modal.kind === 'pax' || modal.kind === 'talk') ? g.pax.find((x) => x.id === modal.paxId) : undefined;
  const flightMismatch = !!cp && cp.flightNo !== dest.flightNo;
  const groupMismatch = !!cp && cp.group > 0 && !groupOpen(cp.group);

  // 地勤表情與動作（3.2）：微笑歡迎／專心查驗／困惑思考／緊張處理／成功完成登機／感謝旅客
  let mood: StaffMood = 'happy';
  if (act) mood = act.mood;
  else if (modal && modal.kind !== 'talk' && modal.phase === 'choose') mood = modal.kind === 'global' ? 'surprised' : 'confused';
  else if (modal && modal.kind !== 'talk' && modal.phase === 'result') mood = modal.opt!.good === 'best' ? 'thankful' : modal.opt!.good === 'ok' ? 'happy' : 'nervous';
  else if (modal && modal.kind === 'talk') mood = 'happy';
  else if (g.scanning) mood = 'scan';
  else if (g.scanOk === false) mood = 'surprised';
  else if (feedback?.tone === 'bad') mood = 'nervous';
  else if (closing) mood = 'thankful';
  else if (cp && !cp.scanned) mood = 'happy';
  else if (cp && cp.scanned) mood = 'scan';
  const lastMinute = gameSec <= 60 && !closing;
  const cpTalk = !!cp && talkRequired(cp);
  const steps = cp ? [
    ...(cpTalk ? [{ t: '與旅客對話', done: !!cp.talked, cur: !cp.talked }] : []),
    { t: '掃描登機證', done: cp.scanned, cur: !cp.scanned && (!cpTalk || !!cp.talked) },
    ...(cp.hadIssue ? [{ t: '處理異常狀況', done: !cp.issue, cur: cp.scanned && !!cp.issue }] : []),
    { t: cp.need ? '安排登機協助' : '確認組別・完成登機', done: false, cur: cp.scanned && !cp.issue },
  ] : [];
  const stepNo = stepTag(steps);

  // 場景座標（背景圖放大倍率 S，與設定稿背景對齊）
  const S = 520 / 256, OX = 200, OY = 0;
  // 櫃檯 LED（場景座標）：放在櫃檯正面、檯面下緣與飛機圖案之間的桃粉色帶上
  // 正面範圍：圖 x 7–163（x 164 起為右側轉角接縫與 3D 側面）；左右各留約 6 圖 px → 圖 x 13–157
  // 上下：檯面下緣約圖 y 46.5，飛機圖案頂端約圖 y 66；LED 高 34 → 自圖 y 47.5 起，底緣約在場景 383，飛機完整露出
  const LED = { x: Math.round((514 + 13) * S - OX), y: Math.round((124 + 47.5) * S - OY), w: Math.round(144 * S) };
  const FEET = 506;
  const q = queue();
  const waiting = g.pax.filter((p) => p.state === 'waiting');
  // 排隊配置：櫃檯 1 位＋場景內最多 3 位，間距足以讓每位旅客的頭與身體清楚可見；
  // 其餘旅客在畫面外的排隊區等候，以「還有 N 位排隊中」提示。請旅客稍候者移到左側候機區座位。
  const COUNTER_X = 702, GAP = 172, VISIBLE_Q = 3;
  const posOf = (p: Pax): { x: number; y: number; s: number; op: number; z: number } => {
    // 機邊托運中：親子旅客抱著孩子站到左側等候（托運畫面不擋住旅客，看得出還在同一個登機門）
    if (p.state === 'counter' && ((g.stroller && g.stroller.paxId === p.id) || (g.wc && g.wc.paxId === p.id))) return { x: 34, y: FEET, s: 1, op: 1, z: 35 };
    if (p.state === 'counter') return { x: COUNTER_X, y: FEET, s: 1, op: 1, z: 35 };
    if (p.state === 'queue') {
      const i = q.indexOf(p);
      if (i > VISIBLE_Q) return { x: -260, y: FEET, s: 1, op: 0, z: 1 };
      return { x: COUNTER_X - i * GAP, y: FEET, s: 1, op: 1, z: 30 - i };
    }
    if (p.state === 'boarding') return { x: 1010, y: FEET - 36, s: 0.9, op: 0, z: 10 }; // 走到櫃檯後方的登機通道
    if (p.state === 'leaving') return { x: -280, y: FEET, s: 1, op: 0, z: 3 };
    const wi = waiting.indexOf(p);
    return { x: 4 + (wi % 3) * 58, y: 452 - Math.floor(wi / 3) * 38, s: 0.5, op: 1, z: 6 - Math.floor(wi / 3) };
  };
  const overflowQ = Math.max(0, q.length - 1 - VISIBLE_Q);
  const bubbleId = q.slice(1, 6).find((p) => p.line)?.id;
  // 設計檢查第 9 項：同時最多一個「需要你做事」的旅客泡泡（櫃檯這位優先）
  // 札幌冬旅新手剛被退回：他的退回泡泡暫時優先（極小螢幕排隊位置放不下泡泡，不搶櫃檯泡泡，只靠 LED 提示）
  const bs = g.bounceSay && g.bounceSay.until > performance.now() && !document.querySelector('.frame.tiny') ? g.pax.find((x) => x.id === g.bounceSay!.id && x.state === 'queue' && x.line === WINTER_CARRY.BOUNCE_LINE) : undefined;
  const sayId = bs ? bs.id : speakerId({ counter: cp, waiting, queueSpeaker: bubbleId, now: performance.now(), counterOnly: calm });

  // ===== 教學：目前應該做的操作（依遊戲實際狀態推導）與前輩提示 =====
  const T = g.tut;
  const ledText = counterLedText({ tutorialOpen: T?.open, finalCall: finalCall(), allOpen: allGroupsOpen(), current: currentGroup(), overtime: !!g.ot, closing, gateClose: !!g.gateClose });
  const ledAlertOn = ledAlert && !closing && !g.gateClose ? ledAlert : null;
  const ledRun = ledFx && !ledAlertOn && !closing && !g.gateClose ? ledFx : null;
  const tutCur = T ? g.pax[T.idx] : undefined;
  const tutFinished = !!tutCur && (tutCur.state === 'boarding' || tutCur.state === 'leaving');
  const tx: TutorialAction | null = T && tutCur && !tutFinished ? tutorialExpected({
    modal: modal ? { kind: modal.kind, phase: modal.phase } : null,
    counter: cp ? { needsTalk: needsTalk(cp), scanned: cp.scanned, scanning: !!g.scanning, right: cp.need ? 'assist' : !groupOpen(cp.group) ? 'hold' : 'board' } : null,
    heldWaiting: tutCur.state === 'waiting', groupOpen: groupOpen(tutCur.group),
  }) : null;
  const tutFree = !!T && T.idx === TUTORIAL_PAX_N - 1; // 第 5 位：不逐步提示、不高亮
  const coachMsg = !T ? '' : nudge ? nudge.text : tutFinished ? coachText(T.idx, 'done') : tx ? coachText(T.idx, tx === 'scan' && tutCur!.holdCount > 0 ? 'scanAgain' : tx) : '';
  // 只突出一個主要按鈕，其他相關按鈕淡化（仍可點，點錯時前輩會說明）
  const tcls = (a: TutorialAction) => (!T || tutFree || !tx ? '' : tx === a ? ' tut-target' : ' tut-dim');
  const senpai: 'f' | 'm' = save.staff === 'm' ? 'f' : 'm';
  // 教學：做對、進到下一步時，前輩對錯誤操作的說明立刻換成下一步的提示
  const tutKey = T ? `${T.idx}-${tx || 'x'}-${tutFinished}` : '';
  const lastTutKey = useRef('');
  if (T && tutKey !== lastTutKey.current) { lastTutKey.current = tutKey; if (nudge) window.setTimeout(() => setNudge(null), 0); }

  const bgKey = gateBg(dest.id, save.scene);
  return (
    <div className={`game2 scene-${save.scene} route-${dest.id}`}>
      {/* ===== 場景層 ===== */}
      <div className="world">
        {/* Issue #24：手機長螢幕加寬時，整個場景往右平移（--wxl），背景圖兩側露出更多；桌面與 16:9 不變 */}
        <div className="world-in">
        <Img k={bgKey} className="bg-img" style={{ left: -OX, top: -OY, width: 751 * S }} />
        {/* 窗外飛機：畫在背景與「室內前景」之間，只從窗戶的天空露出來 */}
        <div className="sky-box" style={{ left: -OX, top: -OY, width: 751 * S, height: 256 * S }}><Img k="p_plane" className="sky-plane" /></div>
        <Img k={bgKey} className="bg-img bg-fg" style={{ left: -OX, top: -OY, width: 751 * S, ...FG_STYLE }} />
        {/* 告示牌登機門號碼：背景圖上畫的是 B16，換登機門後以同色牌面覆蓋並顯示實際登機門 */}
        {g.gate !== 'B16' && <div key={g.gate} className="gate-patch" style={{ left: 556 * S - OX, top: 33 * S - OY, width: 62 * S, height: 31 * S }}>{g.gate}</div>}
        <div className="scene-grade" />
        <div className="top-veil" />
        {/* 地勤（玩家角色，依狀態切換表情） */}
        <StaffImg key={act?.id || 'act-0'} g={save.staff} mood={mood} uniform={save.uniform} rank={rankOf(save.xp)} className="staff3" style={{ left: 1016, top: 150 }} />
        <Img k="fg_counter" className="counter2" style={{ left: 514 * S - OX, top: 124 * S - OY, width: 182 * S }} />
        {/* 櫃檯正面 LED 燈箱：常駐顯示目前組別（靜態），換組／最後登機時跑一次跑馬燈。放在正面上半段，手機也在下方操作列之上 */}
        <div className={`counter-led${ledRun ? ' fx' : ''}${ledAlertOn ? ' alert' : ''}`} style={{ left: LED.x, top: LED.y, width: LED.w, ['--led-w' as any]: `${LED.w}px` }}>
          <div className="cled-screen" role="status" aria-live="polite">
            {ledRun && <span key={`${ledRun.id}-run`} className="cled-run" aria-hidden="true">{ledRun.text}</span>}
            {ledAlertOn ? <span key={ledAlertOn.id} className="cled-text cled-alert">{ledAlertOn.text}</span> : <span key={ledRun ? ledRun.id : 'still'} className="cled-text">{(() => { const [lab, val] = ledText.includes(' · ') ? ledText.split(' · ') : ['', ledText]; return <>{lab && <span className="cled-lab">{lab} ·</span>}<span>{val}</span></>; })()}</span>}
          </div>
        </div>
        <Img k="p_scanner" className={`scanner3 ${g.scanning ? 'on' : ''} ${g.scanOk === true ? 'ok' : g.scanOk === false ? 'bad' : ''}`} style={{ left: 870, top: 262 }} />
        {scanTip && <div key={scanTip.id} className={`scan-tip ${scanTip.ok ? '' : 'fail'}`}>{scanTip.ok ? '✓ 登機證確認' : '✕ 無法讀取，請改用其他方式核對'}</div>}
        <div className={`wait-zone ${waiting.length ? 'on' : ''}`}><span>候機區{waiting.length ? ` ${waiting.length} 位` : ''}</span></div>
        {cp && <div className="spot" style={{ left: COUNTER_X - 30, top: FEET - 34 }} />}
        {overflowQ > 0 && <div className="q-more">還有 <b>{overflowQ}</b> 位旅客排隊中</div>}
        {g.pax.map((p) => (
          <PaxSprite key={p.id} p={p} pos={posOf(p)} active={p.state === 'counter'} showLine={p.state === 'boarding' || p.id === sayId} onTap={() => { if (p.state === 'counter') { setInspectId(null); doScan(); } else if (!T && (p.state === 'queue' || p.state === 'waiting')) { audio.play('pop'); setInspectId(p.id); } }} inspected={vp === p && p.state !== 'counter'} />
        ))}
        {!T && <div className="popups">{popups.map((pp) => <div key={pp.id} className={`popup ${pp.good ? 'pg' : 'pb'}`}>{pp.text}</div>)}</div>}
        {lastMinute && !T && <div className="lastmin" />}
        {closing && <div className="closing"><div><Img k="p_plane" style={{ height: 40 }} /> 停止登機 · Boarding Closed</div></div>}
        </div>
      </div>

      {/* key 加前綴，和成就提示、對話框的 key（Issue #32 起用 uiId）分開 */}
      {wcExit && <Img key={wcExit} k="wc_ramp_handoff" className="wc-exit" alt="" />}

      {/* ===== HUD ===== */}
      <div className={`hud2${T ? ' tut' : g.ot && !g.gateClose ? ' ot' : ''}${g.gateClose ? ' closed' : ''}`}>
        {/* 設計檢查第 3 項：航班資訊縮成左上一行小字（開場看一次就夠），不再是一張和倒數一樣重的卡 */}
        {/* 設計檢查 #8：值勤中在左上航班小字下方放一顆任務小標籤，點開才看清單（不常駐展開） */}
        <div className="hud-left">
        <div className="hcard flight" aria-label="航班資訊">
          <div className="hflight">
            <b>{dest.flightNo}</b>
            <span className="hcity">臺北</span>
            <span className="harrow">✈</span>
            <span className="hcity">{dest.city}</span>
            <span className="hgate">{g.gate}</span>
            <span className={`hstate${g.ot && !g.gateClose && !closing ? ' warn' : ''}`}>{closing ? '停止登機' : g.gateClose ? '已關門' : g.ot ? '延長登機' : '登機中'}</span>
          </div>
        </div>
        {!T && msLive.length > 0 && !g.gateClose && (
          <button type="button" className={`ms-chip ${msOpen ? 'on' : ''}`} aria-expanded={msOpen} aria-label="本班任務" onClick={() => { audio.play('click'); setMsOpen((o) => !o); }}>
            {missionBadgeText(msLive)}<i aria-hidden="true">{msOpen ? '▴' : '▾'}</i>
          </button>
        )}
        {msOpen && !T && msLive.length > 0 && !g.gateClose && (
          <div className="ms-pop" role="dialog" aria-label="本班任務清單">
            <div className="ms-pop-head">本班任務</div>
            {msLive.map((m) => <div key={m.id} className={`ms-row ${m.state === 'done' ? 'done' : ''} ${m.state === 'failed' ? 'failed' : ''}`}><i>{m.state === 'done' ? '✓' : m.state === 'failed' ? '✕' : ''}</i><span>{m.title}<small>{m.note}</small></span><b>+{m.reward}</b></div>)}
            <div className="ms-pop-foot">最終結果以結算畫面為準</div>
          </div>
        )}
        </div>
        {hudCards({ tutorial: !!T, overtime: !!g.ot && !g.gateClose }).map((k) => {
          if (k === 'boarded') return (
            <div key={k} className="hcard small secondary">
              <div className="htag navy">已登機</div>
              <div className="hval" title={"預計旅客 " + totalPlanned + " 位（含可能遲到的旅客）"}>{boardedN}<small> / {totalPlanned} 位</small></div>
              <div className="hprog"><i style={{ width: `${totalPlanned ? boardedN / totalPlanned * 100 : 0}%` }} /></div>
            </div>
          );
          if (k === 'tutorial') return (
            <div key={k} className="hcard score tut-prog">
              <div className="htag yellow">第一天上班</div>
              <div className="hval">{Math.min(TUTORIAL_PAX_N, T!.idx + (tutFinished || T!.done ? 1 : 0))}<small> / {TUTORIAL_PAX_N} 位</small></div>
            </div>
          );
          if (T) return (
            <div key={k} className="hcard timer t-blue tut-clock">
              <div className="htag pink"><Img k="ic_timer" style={{ height: 20 }} />教學中</div>
              <div className="htime">不計時</div>
            </div>
          );
          if (g.ot && !g.gateClose) return (
            <div key={k} className="hcard timer t-red overtime primary" role="timer" aria-label={`延長登機，已延誤 ${otNow} 秒，最多 ${OVERTIME.MAX_SEC} 秒`}>
              {/* 設計檢查第 7 項：標籤只寫「延長登機」，上限放在時間旁的小字，標籤不會被旁邊的卡蓋住 */}
              <div className="htag pink"><Img k="ic_timer" style={{ height: 20 }} />延長登機</div>
              <div className="htime">+0:{String(otNow).padStart(2, '0')}<small className="hcap">／0:{String(OVERTIME.MAX_SEC).padStart(2, '0')}</small></div>
            </div>
          );
          // 設計檢查 #5：關門後倒數已經沒有意義，不再顯示紅色 00:00，只寫「已關門」（整列也一起調暗）
          if (g.gateClose) return (
            <div key={k} className="hcard timer primary t-closed">
              <div className="htag pink"><Img k="ic_timer" style={{ height: 20 }} />停止登機</div>
              <div className="htime">已關門</div>
            </div>
          );
          return (
            // 評分不在值勤中顯示（計分不變，結算才出現）
            (() => {
              const secOn = isSecCheckActive(g.secCheck, g.t);
              const secLeft = secCheckRemainSec(g.secCheck, g.t, RPG);
              return (
                <div key={k} className={`hcard timer primary t-${tColor} ${g.stroller?.teach || g.wc?.teach ? 'st-paused' : ''} ${secOn ? 'sec-check' : ''}`}>
                  <div className="htag pink"><Img k="ic_timer" style={{ height: 20 }} />{g.stroller?.teach || g.wc?.teach ? '教學中・倒數暫停' : secOn ? `二次抽檢 ${secLeft}s` : '距離停止登機'}</div>
                  <div className="htime">{mm}:{ss}</div>
                </div>
              );
            })()
          );
        })}
        <button className="hpause" disabled={closing} onClick={() => { if (g.ended) return; audio.play('click'); setPaused(true); }} aria-label="暫停"><Glyph name="pause" size={26} /></button>
      </div>
      {/* 設計檢查第 9 項：組別開放時 1 秒橫幅 */}

      {/* ===== Final Call Phase 1：最後登機卡片（只在進入最後登機後出現；延長登機時收起，見 mainHud.showFinalCallCard） ===== */}
      {showFinalCallCard({ finalCalled: !!g.finalCalled, overtime: !!g.ot, closing, gateClose: !!g.gateClose }) && (() => {
        const sum = finalCallSummary(g.pax, g.late);
        const can = canReannounce(callState());
        const left = FC.MAX_MANUAL - g.manualCalls;
        const miss = missingPassengers(g.late);
        const jfkUrgent = isJfkUrgentLastMin(dest.id, remain / RPG, miss.length, !!g.ot);
        // 12/30 Iris（最多三個焦點）：手機橫向的最後登機卡片縮成精簡標籤「最後登機・未抵達／場內」＋喇叭按鈕（再次廣播）。
        // 規則、冷卻與文案不變；完整資訊（人數說明、名單、停用原因、協尋狀態）在 ▾ 詳情裡。輪椅待交接列與紐約 calm 的通知保留為一小行，協尋線索是喇叭旁的放大鏡按鈕。桌面不走這裡。
        if (phoneFc) {
          const tg = calm ? clueTarget() : null; const lateTg = calm ? clueLate() : null;
          const pending = calm && !!g.clue && !g.clue.used && !!lateTg && !lateTg.contacted;
          const k = g.crew.kind;
          const note = calm && fcNote.current && fcNote.current.until > performance.now() ? fcNote.current.text : null;
          const why = can.ok ? '' : `${g.ot ? '延長登機中' : can.text}${can.waitSec ? `（${can.waitSec} 秒）` : ''}`;
          const leftN = Math.max(0, left);
          const callLabel = can.ok ? `再次廣播（剩 ${leftN} 次）` : `再次廣播（無法使用：${why}；剩 ${leftN} 次）`;
          const status = !calm ? null : k === 'search' ? `${searchMethodInfo(g.crew.method).shortLabel} ${crewEta(g.crew, g.t, RPG)}秒`
            : g.clue?.result === 'found' && tg ? (tg.boarded ? `${tg.name} 已登機` : `已找到 ${tg.name}，請掃證`)
            : g.clue?.result === 'notFound' && tg ? `沒找到 ${tg.name}`
            : note ? note
            : k === 'stroller' ? `同事交接娃娃車 ${crewEta(g.crew, g.t, RPG)}秒`
            : k === 'wheelchair' ? `同事交接輪椅 ${crewEta(g.crew, g.t, RPG)}秒`
            : pending ? '有協尋線索' : null;
          const counts = `未抵達 ${sum.missing} 位・場內 ${sum.inScene} 位`;
          return (
            <div className={`fc-card mini ${calm ? 'calm' : ''} ${fcOpen ? 'open' : ''} ${jfkUrgent ? 'jfk-urgent' : ''}`} aria-label="最後登機" onClickCapture={fcHint.onCardClick}>
              <button className="fc-head fc-tag" aria-expanded={fcOpen} aria-label={`最後登機：${counts}${wcRow ? '；有輪椅待交接' : ''}${pending ? '；有協尋線索' : ''}。${fcOpen ? '收合' : '展開'}詳情`} title={counts} onClick={() => { audio.play('click'); setFcOpen((o) => !o); setClueOpen(false); }}>
                <b>最後登機</b><span className="fc-num">・<em>{sum.missing}</em>／{sum.inScene}</span><i aria-hidden="true">{fcOpen ? '▴' : '▾'}</i>
              </button>
              <div className="fc-foot">
                {pending && <button type="button" className="fc-cluebtn fc-icbtn" aria-label={`協尋線索：選擇協尋方式${tg ? `（${tg.name}）` : ''}`} title="協尋線索" onClick={() => { audio.play('click'); setFcOpen(false); setClueOpen(true); }}><Img k="fc_clue" className="fc-ic sm" /></button>}
                <button type="button" className="fc-call fc-spk fc-icbtn" disabled={!can.ok} aria-label={callLabel} title={callLabel} onClick={reannounce}>
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M3 9.5v5h4l5 4.5v-14L7 9.5H3z" fill="currentColor" /><path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                </button>
              </div>
              {status && <div className={`fc-line fc-status ${pending && !note && k === 'idle' && !g.clue?.result ? 's-clue' : ''}`} role="status">{status}</div>}
              {wcRow}
              {fcOpen && (
                <div className="fc-body">
                  <div className="fc-flight">{dest.flightNo} 飛往{dest.city}・登機門 {g.gate}</div>
                  <div className="fc-cnt">{counts}</div>
                  <div className="fc-callst">{can.ok ? `可以再次廣播：剩 ${leftN} 次` : `再次廣播：${why}（剩 ${leftN} 次）`}</div>
                  {miss.length ? miss.map((p) => (
                    <div key={p.id} className={`fc-pax ${p.contacted ? 'go' : ''}`}><b>{p.name}</b><span>{p.contacted ? (p.spawnAt < g.total - FC.ARRIVE_CUTOFF * RPG ? `已聯繫，約 ${etaSeconds(p, g.t, RPG)} 秒後抵達` : '已聯繫，恐怕趕不上') : '尚未抵達登機門'}</span></div>
                  )) : <div className="fc-pax none">目前沒有尚未抵達登機門的旅客</div>}
                  <div className="fc-note">場內待處理＝排隊與櫃檯查驗 {sum.queue} 位＋候機區 {sum.waiting} 位；不含已登機、不得登機與非本航班旅客。</div>
                </div>
              )}
            </div>
          );
        }
        if (calm) {
          // ===== Phase 2 手機橫向（巴黎／紐約）：緊湊狀態列＋2 顆鈕；點「協尋線索」開啟 5 種方法面板 =====
          const tg = clueTarget(); const lateTg = clueLate();
          const pending = !!g.clue && !g.clue.used && !!lateTg && !lateTg.contacted;
          const ds = dispatchState();
          const k = g.crew.kind;
          const note = fcNote.current && fcNote.current.until > performance.now() ? fcNote.current.text : null;
          const busyCounter = !!cp;
          const remainSec = (g.total - g.t) / RPG;
          const suggest: 'send' | 'call' | null = busyCounter || k === 'search' || g.clue?.result === 'found' ? null
            : pending && ds.ok && remainSec >= NO_SHOW.DISPATCH_COST + NO_SHOW.OPTIMAL_SEARCH_SEC + FC.ARRIVE_CUTOFF ? 'send'
            : can.ok ? 'call' : null;
          const counts = `未抵達 ${sum.missing} 位・場內 ${sum.inScene} 位`;
          const status = k === 'search' ? `${searchMethodInfo(g.crew.method).shortLabel} ${crewEta(g.crew, g.t, RPG)}秒`
            : g.clue?.result === 'found' && tg ? (tg.boarded ? `${tg.name} 已登機` : `已找到 ${tg.name}，請掃證`)
            : g.clue?.result === 'notFound' && tg ? `沒找到 ${tg.name}`
            : note ? note
            : suggest === 'send' ? '可看線索協尋'
            : suggest === 'call' ? '可再次廣播'
            : k === 'stroller' ? `同事交接娃娃車 ${crewEta(g.crew, g.t, RPG)}秒`
            : k === 'wheelchair' ? `同事交接輪椅 ${crewEta(g.crew, g.t, RPG)}秒`
            : pending ? '有協尋線索'
            : counts;
          return (
            <div className={`fc-card calm ${fcOpen ? 'open' : ''} ${busyCounter ? 'secondary' : ''} ${jfkUrgent ? 'jfk-urgent' : ''}`} aria-label="最後登機">
              <div className={`fc-bar s-${suggest ? 'suggest' : k !== 'idle' ? 'busy' : g.clue?.result ?? (pending ? 'clue' : 'none')}`}>
                <b className="fc-chip">最後登機</b>
                <span className="fc-status" role="status">{status}</span>
                {status !== counts && <span className="fc-cnt">{counts}</span>}
                <button className="fc-more" aria-expanded={fcOpen} onClick={() => { audio.play('click'); setFcOpen((o) => !o); setClueOpen(false); }}>{fcOpen ? '收合' : '詳情'}</button>
              </div>
              {wcRow}
              {fcOpen && (
                <div className="fc-body">
                  {miss.length ? miss.map((p) => (
                    <div key={p.id} className={`fc-pax ${p.contacted ? 'go' : ''}`}><b>{p.name}</b><span>{p.contacted ? (p.spawnAt < g.total - FC.ARRIVE_CUTOFF * RPG ? `已聯繫，約 ${etaSeconds(p, g.t, RPG)} 秒後抵達` : '已聯繫，恐怕趕不上') : '尚未抵達登機門'}</span></div>
                  )) : <div className="fc-pax none">目前沒有尚未抵達登機門的旅客</div>}
                </div>
              )}
              <div className="fc-foot">
                {pending && <button className={`fc-cluebtn ${suggest === 'send' ? 'suggest' : ''}`} onClick={() => { audio.play('click'); setFcOpen(false); setClueOpen(true); }}><Img k="fc_clue" className="fc-ic sm" /><span>協尋線索</span></button>}
                <button className={`fc-call ${suggest === 'call' ? 'suggest' : ''}`} disabled={!can.ok} onClick={reannounce}><span>再次廣播</span><small>剩 {left} 次</small></button>
              </div>
            </div>
          );
        }
        return (
          <div className={`fc-card ${fcOpen ? 'open' : ''} ${jfkUrgent ? 'jfk-urgent' : ''}`} aria-label="最後登機">
            <button className="fc-head" aria-expanded={fcOpen} onClick={() => { audio.play('click'); setFcOpen((o) => !o); }}>
              <b>最後登機</b>
              <span><span className="fc-long">尚未抵達</span><span className="fc-short">未抵達</span> <em>{sum.missing}</em> 位</span>
              <span><span className="fc-long">場內待處理</span><span className="fc-short">場內</span> <em>{sum.inScene}</em> 位</span>
              <i>{fcOpen ? '收合' : '詳情'}</i>
            </button>
            {wcRow}
            {fcOpen && (
              <div className="fc-body">
                <div className="fc-flight">{dest.flightNo} 飛往{dest.city}・登機門 {g.gate}</div>
                {miss.length ? miss.map((p) => (
                  <div key={p.id} className={`fc-pax ${p.contacted ? 'go' : ''}`}><b>{p.name}</b><span>{p.contacted ? (p.spawnAt < g.total - FC.ARRIVE_CUTOFF * RPG ? `已聯繫，約 ${etaSeconds(p, g.t, RPG)} 秒後抵達` : '已聯繫，恐怕趕不上') : '尚未抵達登機門'}</span></div>
                )) : <div className="fc-pax none">目前沒有尚未抵達登機門的旅客</div>}
                <div className="fc-note">場內待處理＝排隊與櫃檯查驗 {sum.queue} 位＋候機區 {sum.waiting} 位；不含已登機、不得登機與非本航班旅客。</div>
              </div>
            )}
            {g.clue && (() => {
              // V6.5（紐約）：協尋線索與機邊同事狀態。卡片不是視窗，派人後可以繼續掃證；同事忙時仍可再次廣播
              const tg = clueTarget();
              if (!tg) return null;
              const searching = g.crew.kind === 'search';
              if (!searching && !g.clue.used && (!clueLate() || tg.contacted)) return null;
              const ds = dispatchState();
              const remain = Math.round((g.total - g.t) / RPG);
              const tight = remain < NO_SHOW.OPTIMAL_SEARCH_SEC + NO_SHOW.DISPATCH_COST + FC.ARRIVE_CUTOFF;
              const kind = g.crew.kind;
              const usedName = g.clue.method ? searchMethodInfo(g.clue.method).shortLabel : '協尋';
              const crewLine = g.clue.result
                ? (g.clue.result === 'found' ? `${usedName}找到 ${tg.name}，正帶他回登機門` : `${usedName}未找到 ${tg.name}，他可能還在路上`)
                : searching ? `${usedName}中，約 ${crewEta(g.crew, g.t, RPG)} 秒後回報`
                : kind !== 'idle' ? `約 ${crewEta(g.crew, g.t, RPG)} 秒後回來`
                : g.clue.used ? '' : <>依線索選方法：約 {NO_SHOW.DISPATCH_COST + NO_SHOW.OPTIMAL_SEARCH_SEC}～{NO_SHOW.DISPATCH_COST + NO_SHOW.NON_OPTIMAL_SEARCH_SEC} 秒</>;
              return (
                <div className={`fc-clue ${kind !== 'idle' ? 'busy' : ''} ${g.clue.result ?? ''}`} role="group" aria-label="協尋線索">
                  <div className="fc-clue-head"><Img k="fc_clue" className="fc-ic" /><b>協尋線索</b><span className="fc-clue-txt">{formatClueText(g.clue.text, tg.name)}</span></div>
                  <div className="fc-clue-sub">{g.clue.result === 'found' ? '回到登機門後仍要掃證才算登機。' : '依線索選對方法更快且找到率更高；倒數繼續，不延長登機時間。'}</div>
                  <div className={`fc-crew k-${g.clue.result ? g.clue.result : kind}`} role="status">
                    <Img k="fc_staff_busy" className="fc-ic sm" />
                    <b>機邊同事：{g.clue.result ? '已回報' : CREW_STATUS[kind]}</b>
                    {crewLine && <span>{crewLine}</span>}
                    {!g.clue.used && kind !== 'idle' && <span className="fc-crew-hint">忙碌時仍可再次廣播</span>}
                  </div>
                  {!g.clue.used && !ds.ok && ds.reason !== 'busy' && <div className="fc-why">{ds.text}</div>}
                  {!g.clue.used && ds.ok && tight && <div className="fc-why warn">剩 {fmtGameTime(Math.max(0, remain))}，選對方法找到也可能趕不上</div>}
                </div>
              );
            })()}
            <div className="fc-foot">
              <button className="fc-call" disabled={!can.ok} onClick={reannounce}>再次廣播<small className="fc-left">剩 {left} 次</small>{!can.ok && <small className="fc-why-in">{g.ot ? '延長登機中' : can.text}{can.waitSec ? `（${can.waitSec} 秒）` : ''}</small>}</button>
              {g.clue && !g.clue.used && clueLate() && !clueLate()!.contacted && (() => {
                const ds = dispatchState();
                return <button className="fc-send" disabled={!ds.ok} onClick={() => { audio.play('click'); setClueOpen(true); }} aria-describedby="fc-send-why">{ds.ok ? '選擇協尋方式' : '目前無法派遣'}<small id="fc-send-why">{ds.ok ? '看線索選方法' : ds.reason === 'busy' ? `同事${CREW_STATUS[g.crew.kind]}` : ds.text}</small></button>;
              })()}
              {!can.ok && <span className="fc-why">{g.ot ? '延長登機中，不再廣播' : can.text}{can.waitSec ? `（${can.waitSec} 秒）` : ''}</span>}
            </div>
          </div>
        );
      })()}

      {/* ===== Issue #5 Phase 2：看線索選方法協尋面板（巴黎／紐約，完整 5 種方法） ===== */}
      {clueOpen && showFinalCallCard({ finalCalled: !!g.finalCalled, overtime: !!g.ot, closing, gateClose: !!g.gateClose }) && g.clue && !g.clue.used && clueLate() && !clueLate()!.contacted && (() => {
        const tg = clueLate()!;
        const ds = dispatchState();
        const can = canReannounce(callState());
        const left = FC.MAX_MANUAL - g.manualCalls;
        return (
          <SearchPanel
            clue={g.clue}
            paxName={tg.name}
            paxSeat={tg.seat}
            crew={g.crew}
            t={g.t}
            rpg={RPG}
            remainSec={(g.total - g.t) / RPG}
            canDispatchOk={ds.ok}
            dispatchBlockText={ds.ok ? undefined : ds.text}
            canReannounceOk={can.ok}
            reannounceLeft={left}
            reannounceReason={can.ok ? undefined : (g.ot ? '延長登機中' : can.text)}
            reannounceWaitSec={can.ok ? undefined : can.waitSec}
            paused={paused}
            onSelectMethod={dispatch}
            onReannounce={reannounce}
            onClose={() => { audio.play('click'); setClueOpen(false); }}
          />
        );
      })()}

      {/* ===== V6.5 已關門：未登機名單（全航線） ===== */}
      {g.gateClose && (!g.ended || g.gateClose.reportedAt !== undefined) && (
        <GateClosePanel close={g.gateClose} crew={g.crew} paused={paused} msg={closeMsg} now={performance.now()}
          onCheck={closeCheck} onAct={closeAct} onReport={closeReport} overtimeSec={g.otSec ?? 0} overtimeEntered={!!g.ot} />
      )}

      {/* ===== V6.4 機邊托運娃娃車 ===== */}
      {g.stroller && !closing && (() => {
        const sp = g.pax.find((x) => x.id === g.stroller!.paxId);
        return sp ? <StrollerSheet st={g.stroller} pax={sp} staff={save.staff} paused={paused} slipped={slipped} wobble={wobble}
          onTap={strTap} onHoldStart={startHold} onHoldEnd={(by) => endHold(by)} onHandover={strHandover}
          crewAwaySec={!g.stroller.teach && !crewIdle(g.crew) ? crewEta(g.crew, g.t, RPG) : null} crewAwayLabel={CREW_STATUS[g.crew.kind]} /> : null;
      })()}
      {/* ===== V6.6 輪椅機邊交接 ===== */}
      {g.wc && !closing && (() => {
        const wp = g.pax.find((x) => x.id === g.wc!.paxId);
        return wp ? <WheelchairSheet st={g.wc} pax={wp} staff={save.staff} paused={paused}
          crewBusy={crewIdle(g.crew) ? null : CREW_STATUS[g.crew.kind]} crewEta={crewEta(g.crew, g.t, RPG)}
          onTag={wcTag} onTransfer={wcTransfer} onReceive={() => wcReceive(wp.id)} /> : null;
      })()}
      {showStandaloneWcRow({ pending: !!wcPend, finalCalled: !!g.finalCalled, overtime: !!g.ot, closing, gateClose: !!g.gateClose }) && <div className="wc-row-wrap">{wcRow}</div>}
      {wcPend && !g.gateClose && <Img k="wc_personal_tagged" className="wc-scene-chair" alt="已貼行李條的自有輪椅，等機邊同事交接" />}
      {toast && <div key={toast.id} className="st-toast" role="status"><b>{toast.title}</b><span>{toast.sub}</span></div>}

      {/* ===== 對話框（設定稿對話框樣式） ===== */}
      {T && !modal && coachMsg && !tutDone && (
        <div key={(nudge?.id || 'nudge-0') + '-' + T.idx + '-' + (tx || 'x')} className={`dlg ${nudge ? 'dlg-bad' : 'dlg-info'} who-staff coach`} role="status">
          <div className="dlg-ava"><Img k={staffKey(senpai)} className="ava-staff" /></div>
          <div className="dlg-body">
            <div className="dlg-tag">地勤前輩・第 {Math.min(TUTORIAL_PAX_N, T.idx + 1)}/{TUTORIAL_PAX_N} 位</div>
            <div className="dlg-text">{coachMsg}</div>
          </div>
        </div>
      )}
      {feedback && !modal && !T && !g.stroller && !g.wc && !g.gateClose && !(calm && feedback.who === 'staff' && feedback.tone !== 'bad') && (
        <div key={feedback.id} className={`dlg dlg-${feedback.tone} who-${feedback.who === 'pax' && cp ? 'pax' : 'staff'}${feedback.fc ? ' dlg-fc' : ''}${feedback.text.length > 28 ? ' dlg-long' : ''}`}>
          <div className="dlg-ava">{feedback.who === 'staff' ? <Img k={staffKey(save.staff, 'welcome', save.uniform)} className="ava-staff" /> : cp ? <Img k={paxArt(cp)} className="ava-pax" /> : <Img k={staffKey(save.staff, 'welcome', save.uniform)} className="ava-staff" />}</div>
          <div className="dlg-body">
            <div className="dlg-tag">{feedback.who === 'pax' && cp ? cp.name : save.staff === 'm' ? '地勤（你）' : '地勤（你）'}</div>
            <div className="dlg-text">{feedback.text}</div>
          </div>
        </div>
      )}

      {/* 設計檢查第 9 項：步驟列只在教學時顯示；值勤中改成大按鈕上的小字（例如「1/2」） */}
      {T && steps.length > 0 && !modal && !g.stroller && !g.wc && (
        <div className="stepper">{steps.map((st, i) => <span key={i} className={`step ${st.done ? 'done' : ''} ${st.cur ? 'cur' : ''}`}><i>{st.done ? '✓' : i + 1}</i>{st.t}</span>)}</div>
      )}
      {/* ===== 下方操作區 ===== */}
      <div className="panel2">
        {vp ? (<>
          <div className={`pcard2 ${vp === cp ? 'serving' : ''}`}>
            <span className="pc-serving">{vp === cp ? '目前服務旅客' : vp.state === 'waiting' ? '候機區旅客' : '排隊中旅客'}</span>
            <div className="pc-ava"><Img k={paxArt(vp)} /></div>
            <div className="pc-info">
              <div className="pc-chips"><KindChip label={PERSONAS[vp.sprite]?.label || '旅客'} short={PERSONAS[vp.sprite]?.short} />{vp.featuredTitle && <span className="pc-story has-short" title="今日故事"><span className="pk-full">★ 今日故事</span><span className="pk-short" aria-hidden="true">★ 故事</span></span>}</div>
              <div className="pc-name">{vp.name}</div>
              <div className={`pc-need ${vp.need || vp.issue === 'wheelchair' ? 'on' : ''}`}>特殊需求：{vp.issue === 'wheelchair' ? '輪椅協助' : hasNeedText(vp!)}</div>
              <div className="pc-pat"><Img k="p_heart" style={{ height: 20 }} /><div className="pc-bar"><div style={{ width: `${vp.patience}%`, background: vp.patience < 30 ? '#F08A8A' : vp.patience < 58 ? '#F5C451' : '#8CCFB8' }} /></div></div>
            </div>
          </div>
          <div className={`pass2 ${vp !== cp ? 'peek' : ''} ${vp.scanned ? 'scanned' : ''} ${vp === cp && g.scanOk === false ? 'fail' : ''}`}>
            <div className="ps-head"><span>BOARDING PASS</span><span>登機證</span></div>
            <div className="ps-grid">
              <div className={hint1 && vp === cp && flightMismatch ? 'warnf' : ''}><label>航班</label><b>{vp.flightNo}</b></div>
              <div className={hint1 && vp === cp && flightMismatch ? 'warnf' : ''}><label>目的<span className="lf">地</span></label><b>{vp.dest}</b></div>
              <div><label>座位</label><b>{vp.seat}</b></div>
              <div className={hint1 && vp === cp && groupMismatch && vp.scanned ? 'warnf' : ''}><label><span className="lf">登機</span>組別</label><b>{vp.group === 0 ? '優先' : `第 ${vp.group} 組`}</b></div>
            </div>
            <div className="ps-foot">
              <span className={`stamp ${!vp.scanned ? 'wait' : g.scanOk === false ? 'bad' : 'ok'}`}>{vp !== cp ? (vp.state === 'waiting' ? '等候中' : '排隊中') : g.scanning ? (isSecCheckActive(g.secCheck, g.t) ? '二次抽檢核對中…' : '掃描中…') : !vp.scanned ? '尚未掃描' : g.scanOk === false ? '掃描失敗' : vp.status === 'resolved' ? '問題已解決・待確認登機' : '掃描完成'}</span>
              <span className="ps-note">{boardingPassNote({ note: vp.note, isCounter: vp === cp, scanned: vp.scanned, needsTalk: needsTalk(vp) })}</span>
            </div>
            {g.scanning && <div className="scan-prog"><div style={{ width: `${Math.min(100, g.scanning.prog * 100)}%` }} /></div>}
          </div>
          <div className="act2">
            {calm && cp && vp === cp && <div className="next-tag" role="note">先處理眼前旅客</div>}
            {!T && !calm && vp === cp && stepNo && <div className="step-tag" aria-label={`步驟 ${stepNo}`}>步驟 {stepNo}</div>}
            {vp !== cp ? (<>
              <div className="peek-note">{vp.state === 'waiting' ? '這位旅客正在候機區等待，回到櫃檯後再處理。' : `這位旅客還在排隊（第 ${q.indexOf(vp)} 位），輪到他時才能處理。`}</div>
              <button className="ubtn u-blue" onClick={() => setInspectId(null)}><Glyph name="back" />回到櫃檯旅客</button>
            </>) : !vp.scanned ? (needsTalk(vp) ? (
              // 有話想說的旅客：先對話，掃描暫時不出現（Issue #9）
              <button className={`ubtn u-talk big talk-first${tcls('talk')}`} onClick={talk}><Glyph name="chat" size={34} /><span className="tf-main">與旅客對話</span><small>旅客有話想說……</small></button>
            ) : (
              <button className={`ubtn u-scan big${tcls('scan')}`} onClick={doScan} disabled={!!g.scanning}><Glyph name="scan" size={34} />{g.scanning ? (isSecCheckActive(g.secCheck, g.t) ? '二次抽檢中…' : '掃描中…') : '掃描登機證'}</button>
            )) : vp.stroller && !vp.strollerDone ? (
              // 娃娃車旅客：查驗通過後在機邊托運畫面完成，不顯示「確認登機」（托運畫面意外關閉時可重新開啟）
              <button className="ubtn u-board big st-reopen" disabled={!!g.stroller} onClick={() => { if (canOpenStroller(vp)) { audio.play('click'); startStroller(vp); redraw(); } }}><Img k="stroller_empty" className="bicon" />機邊托運娃娃車</button>
            ) : (<div className="act-grid">
              <button className={`ubtn u-board${tcls('board')}`} onClick={() => decide('board')}><Img k="ic_allow" className="bicon" />確認登機</button>
              <button className={`ubtn u-holdpink${tcls('hold')}`} onClick={() => decide('hold')}><Img k="ic_hold" className="bicon" />請旅客稍候</button>
              <button className={`ubtn u-assist span2${tcls('assist')}`} onClick={() => decide('assist')}><Img k="ic_assist" className="bicon" />安排登機協助</button>
            </div>)}
          </div>
        </>) : (
          <div className="panel-empty">
            <Img k="p_coffee" style={{ height: 56 }} />
            {T ? (tx === 'openGroup'
              ? <button className="ubtn u-start tut-open tut-target" onClick={tutOpenGroup}>廣播：第 {tutCur!.group} 組開始登機<small>候機區的旅客會回到櫃檯</small></button>
              : <span>{tx === 'waitReturn' ? '第 2 組開始登機了，旅客正走回櫃檯……' : T.done ? '五位旅客都處理完畢！' : '下一位旅客正在走過來……'}</span>
            ) : <>
            <span>{g.pax.some((p) => p.state === 'waiting' && p.returnAt !== undefined) ? '等待候機區旅客回到櫃檯…' : g.late.length ? (g.finalCalled ? (
              // V6.5 手機（紐約）：和最後登機狀態列的建議一致
              calm && g.crew.kind === 'search' ? `同事正在找人，約 ${crewEta(g.crew, g.t, RPG)} 秒後回報…`
              : calm && g.clue && !g.clue.used && clueLate() && !clueLate()!.contacted && dispatchState().ok && (g.total - g.t) / RPG >= NO_SHOW.DISPATCH_COST + NO_SHOW.OPTIMAL_SEARCH_SEC + FC.ARRIVE_CUTOFF ? '還有旅客尚未抵達登機門，可以依線索選擇協尋方式。'
              : g.late.some((l) => l.contacted && l.spawnAt < g.total - FC.ARRIVE_CUTOFF * RPG) ? `已聯繫的旅客正在趕往登機門，約 ${Math.min(...g.late.filter((l) => l.contacted && l.spawnAt < g.total - FC.ARRIVE_CUTOFF * RPG).map((l) => etaSeconds(l, g.t, RPG)))} 秒後抵達…` : canReannounce(callState()).ok ? '還有旅客尚未抵達登機門，可以再次廣播。' : '還有旅客尚未抵達登機門。') : '似乎還有旅客正在趕來…') : '所有旅客都處理完畢！'}</span>
            {canStopBoarding(callState(), sceneEmpty()) && (
              <button className="ubtn u-stop" onClick={stopBoarding}>停止登機<small>尚未抵達的旅客將列為未登機</small></button>
            )}
            </>}
          </div>
        )}
      </div>

      {/* ===== 與旅客對話 ===== */}
      {modal && modal.kind === 'talk' && modalPax && (
        <div className="overlay">
          <div className={`evcard2 talk ${modal.phase === 'result' ? 'res-' + modal.opt!.good : ''}`}>
            <div className="talk-head">
              <div className="talk-pax"><Img k={paxArt(modalPax)} /></div>
              <div className="talk-bubble">
                <div className="sheet-tag">{modalPax.name}{modalPax.featuredTitle ? `・${modalPax.featuredTitle}` : ''}</div>
                <p>「{modal.line}」</p>
              </div>
            </div>
            {T && coachMsg && <div className={`coach-in ${nudge ? 'bad' : ''}`} role="status"><b>前輩：</b>{coachMsg}</div>}
            {modal.phase === 'choose' ? (
              <div className="ev2-opts">
                <div className="talk-q">你要怎麼回應？</div>
                {modal.opts.map((o, i) => (
                  <button key={i} className="ev2-opt" onClick={() => chooseTalk(o)}>
                    <span className="ev-num">{String.fromCharCode(65 + i)}</span>
                    <span className="ev-otext"><b>{o.text}</b></span>
                  </button>
                ))}
              </div>
            ) : (<>
              <div className={`ev2-result r-${modal.opt!.good}`}>
                <div className="ev-rlabel">{{ best: '合適的回應', ok: '還可以', bad: '不太恰當' }[modal.opt!.good]}</div>
                <p>{modal.opt!.reply}</p>
                {modal.opt!.action === 'scan' && <p className="next-step">下一步：幫旅客掃描登機證</p>}
                {modal.opt!.action === 'hold' && <p className="next-step">下一步：旅客到候機區等候，組別開始登機時會回到櫃檯</p>}
                {modal.opt!.action === 'prep' && <p className="next-step">下一步：掃描登機證。已事先確認狀況，之後若發生異常，建議的處理方式耗時減半</p>}
                {modal.opt!.action === 'reveal' && <p className="next-step">下一步：掃描登機證後，按「安排登機協助」</p>}
                {modal.opt!.action === 'none' && <p className="next-step">下一步：掃描登機證，繼續查驗</p>}
              </div>
              <button className={`ubtn u-board wide${tcls('talkContinue')}`} onClick={closeTalk}><Glyph name="check" />繼續</button>
            </>)}
          </div>
        </div>
      )}

      {/* ===== 事件彈窗 ===== */}
      {modal && modal.kind !== 'talk' && (
        <div className="overlay">
          <div className={`evcard2 ${modal.phase === 'result' ? 'res-' + modal.opt!.good : ''}`}>
            <div className="ev2-head">
              <div className="ev2-icon"><Img k={`ev_${modal.ev}` as ArtKey} /></div>
              <div>
                <div className="sheet-tag">{modal.kind === 'global' ? '航班事件' : '突發事件'}{modalPax?.featuredTitle ? `・今日故事：${modalPax.featuredTitle}` : ''}</div>
                <div className="ev2-title">{EVENTS[modal.ev].title}</div>
              </div>
              <div className="ev2-pax">{modalPax ? <Img k={paxArt(modalPax)} /> : <StaffImg g={save.staff} uniform={save.uniform} rank={rankOf(save.xp)} pose="welcome" />}</div>
            </div>
            {T && coachMsg && <div className={`coach-in ${nudge ? 'bad' : ''}`} role="status"><b>前輩：</b>{coachMsg}</div>}
            {modal.phase === 'choose' ? (<>
              <p className="ev2-desc">{EVENTS[modal.ev].desc(modalPax)}{modal.kind === 'pax' && modalPax?.scanFailedOnce ? '（重新掃描仍然失敗）' : ''}</p>
              {modal.kind === 'pax' && paxSay(modalPax, modal.ev) && <div className="ev2-say"><b>{modalPax?.name}：</b>「{paxSay(modalPax, modal.ev)}」</div>}
              {modalPax?.prepped && <div className="ev2-prep">你先前已和旅客確認過狀況，建議的處理方式耗時減半。</div>}
              <div className="ev2-opts">
                {modal.opts.map((o, i) => (
                  <button key={i} className="ev2-opt" onClick={() => chooseOption(o)}>
                    <span className="ev-num">{String.fromCharCode(65 + i)}</span>
                    <span className="ev-otext"><b>{o.label}</b>{o.sub && <small>{o.sub}</small>}</span>
                    {(hint2 || modalPax?.prepped) && o.good === 'best' && <span className="ev-tip">建議</span>}
                    {o.time > 0 && <span className="ev-time">耗時 {evCost(o, modalPax)} 秒</span>}
                  </button>
                ))}
              </div>
            </>) : (<>
              <div className={`ev2-result r-${modal.opt!.good}`}>
                <div className="ev-rlabel">{{ best: '處理得很好！', ok: '還可以', bad: '不太理想', violation: '違反規範' }[modal.opt!.good]}</div>
                <p>{modal.opt!.result}</p>
                {modal.kind === 'pax' && <p className="next-step">{{ resolve: '下一步：問題已解決，請確認登機組別後按「確認登機」。', repack: '', refer: '下一步：協助人員陪同旅客登機。', hold: '下一步：旅客到候機區等候，狀況處理好後會回到櫃檯。', redirect: '下一步：旅客前往正確的登機門。', deny: '下一步：旅客改搭下一班，這班無法登機。', stay: '下一步：問題尚未解決，請重新選擇處理方式。', pass: '下一步：旅客直接進空橋登機；置物櫃若塞不下，空服員可能會把他請回登機門。', retry: '', none: '' }[modal.outcome || 'none']}</p>}
              </div>
              <button className={`ubtn u-board wide${tcls('eventContinue')}`} onClick={closeResult}><Glyph name="check" />繼續</button>
            </>)}
          </div>
        </div>
      )}

      {/* ===== 第一天上班：完成 ===== */}
      {T && tutDone && (
        <div className="overlay">
          <TutDoneBox>
            <Img k={staffKey(senpai)} className="tut2-img" />
            <div className="tut2-body">
              <div className="sheet-tag">第一天上班・完成</div>
              <div className="ev2-title">恭喜！五位旅客都順利完成</div>
              <ul className="tut-learned">{TUTORIAL_LEARNED.map((t) => <li key={t}>{t}</li>)}</ul>
              <p className="muted tut-next">教學不計分，也不會列入航班紀錄。接下來是正式的東京值勤，會有倒數計時{save.challenge && rankOf(save.xp) >= 4 ? '；目前開啟主管挑戰模式，旅客與異常會增加' : ''}。</p>
              <div className="row gap">
                <button className="ubtn u-ghost" onClick={() => { audio.play('click'); onTutorialDone?.('home'); }}>回到首頁</button>
                <button className="ubtn u-start tut-go" data-autofocus onClick={() => { audio.play('click'); onTutorialDone?.('start'); }}>開始東京值勤</button>
              </div>
            </div>
          </TutDoneBox>
        </div>
      )}

      {msToast && !paused && <div key={msToast.id} className="ms-toast" role="status">{msToast.text}</div>}

      {/* ===== 暫停 ===== */}
      {paused && (
        <div className="overlay">
          <div className="pause2">
            <StaffImg g={save.staff} uniform={save.uniform} rank={rankOf(save.xp)} pose="welcome" style={{ height: 110 }} />
            <div className="ev2-title">暫停中</div>
            <p className="muted">{T ? '教學不計時，隨時都可以繼續。' : '倒數已暫停，旅客會乖乖等你回來。'}</p>
            {!T && msLive.length > 0 && (
              <div className="pause-missions" aria-label="本班任務">
                <div className="sd-missions-head">本班任務</div>
                {msLive.map((m) => <div key={m.id} className={'ms-row ' + (m.state === 'done' ? 'done' : '') + ' ' + (m.state === 'failed' ? 'failed' : '')}><i>{m.state === 'done' ? '✓' : m.state === 'failed' ? '✕' : ''}</i><span>{m.title}<small> {m.note}</small></span><b>+{m.reward}</b></div>)}
              </div>
            )}
            <button className="ubtn u-start wide" onClick={() => { audio.play('click'); setPaused(false); }}>繼續值勤</button>
            <button className="ubtn u-hold wide" onClick={onToggleSfx}>音效：{save.settings.sfx ? '開' : '關'}</button>
            <button className="ubtn u-ghost wide" onClick={() => { g.ended = true; window.clearTimeout(endTimer.current); audio.stopAmbient(); onQuit(); }}>{T ? '離開教學，回到首頁' : '放棄本班，回到首頁'}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function PaxSprite({ p, pos, active, showLine, onTap, inspected }: { p: Pax; pos: { x: number; y: number; s: number; op: number; z: number }; active: boolean; showLine: boolean; onTap?: () => void; inspected?: boolean }) {
  const prev = useRef({ x: pos.x, y: pos.y });
  const [walking, setWalking] = useState(false);
  const [entered, setEntered] = useState(false);
  useEffect(() => { const t = requestAnimationFrame(() => requestAnimationFrame(() => setEntered(true))); return () => cancelAnimationFrame(t); }, []);
  useEffect(() => {
    if (Math.abs(prev.current.x - pos.x) > 2 || Math.abs(prev.current.y - pos.y) > 2) {
      prev.current = { x: pos.x, y: pos.y };
      setWalking(true);
      const t = window.setTimeout(() => setWalking(false), 1200);
      return () => window.clearTimeout(t);
    }
  }, [pos.x, pos.y]);
  const x = entered ? pos.x : -300;
  const fast = p.state === 'boarding' || p.state === 'leaving';
  return (
    <div className={`pax2 ${walking ? 'walking' : ''} ${active ? 'active' : ''} ${inspected ? 'inspected' : ''} ${p.expr === 'angry' ? 'angry' : ''} ${p.featured === TRANSFER_RUSH.ID ? 'pax-hkg-transfer' : ''} ${p.featured === WINTER_CARRY.ID && p.line === WINTER_CARRY.BOUNCE_LINE ? 'pax-cts-bounce' : ''} ${p.featured === WINTER_CARRY.ID && p.line === ISSUE_LINE.winterCarry ? 'pax-cts-open' : ''}`}
      style={{ transform: `translate(${x}px, ${pos.y}px) scale(${pos.s})`, opacity: pos.op, zIndex: pos.z, transition: `transform ${fast ? 1.7 : 1.15}s linear, opacity ${fast ? 1.5 : 0.4}s ease ${fast ? '0.3s' : '0s'}` }}
      onClick={onTap}>
      <div className="pax2-inner">
        <Img k={paxArt(p)} className="pax2-img" style={{ height: 176 * paxScale(p) }} />
        {p.bag && <Img k={p.bag} className="pax2-bag" />}
        <Emote expr={p.expr} />
        {p.featured && <span className="story-star">★</span>}
      </div>
      {p.line && showLine && (p.state === 'counter' || p.state === 'queue' || p.state === 'boarding' || (p.state === 'waiting' && (p.lineUntil || 0) > performance.now())) && <div className={`bubble2 ${p.state === 'boarding' ? 'thanks' : ''}`}>{p.line}</div>}
    </div>
  );
}

/** 教學完成視窗外框：焦點留在視窗內（Issue #11 審查修正） */
function TutDoneBox({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box);
  return <div className="tut2 tut-done" role="dialog" aria-modal="true" aria-label="第一天上班完成" ref={box}>{children}</div>;
}

/** 旅客類型標籤：手機橫向窄版改顯示短標籤（例如「需協助」「外籍」；「今日故事」同理改「★ 故事」），讓類型與故事標籤排成一列，完整名稱留給讀屏與滑鼠提示，不縮字也不裁切 */
function KindChip({ label, short }: { label: string; short?: string }) {
  if (!short) return <span className="pc-kind">{label}</span>;
  return (
    <span className="pc-kind has-short" title={label}>
      <span className="pk-full">{label}</span>
      <span className="pk-short" aria-hidden="true">{short}</span>
    </span>
  );
}
