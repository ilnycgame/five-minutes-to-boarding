// ===== 升職獎勵、每班任務、成就、結算評語（5.3、5.4） =====
import type { EventId, FlightResult, Save } from './types';
import type { ArtKey } from './art';
import { TALK_MISSION_N } from './talk';
import { STROLLER_ACH } from './stroller';
import { WHEELCHAIR_ACH } from './wheelchair';
import { TRANSFER_ACH, transferAchDone } from './transferRush';
import { WINTER_ACH, winterAchDone } from './winterCarry';
import { distinctRoutesFlown, threeStarRouteCount, ROUTE_MILESTONES, JFK_SEC_CHECK } from './wave1';
const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];

// 依職級解鎖的事件（升職會讓遊戲內容逐漸增加）
export const RANK_EVENTS: EventId[][] = [
  ['scanFail', 'bigBag', 'seatChange', 'wrongGate', 'lostPass', 'dutyFree'],
  ['dupSeat', 'late', 'transferRush', 'winterCarry'], // transferRush／winterCarry：香港商務哥、札幌冬旅新手專屬事件卡，只隨故事旅客出現（不在任何航線的事件權重裡）
  ['passport', 'wheelchair', 'captain'], // captain（機長提早關門，停止登機提前 30 秒）：Iris 2026-12-31 核准由 Lv.3 提前到 Lv.2（平衡模擬第 7 節建議 1，處理巴黎難度突降）
  ['gateChange'],
  [],
];
export const eventsUnlocked = (rank: number): Set<EventId> => new Set(RANK_EVENTS.slice(0, rank + 1).flat());

export interface RankReward { routes: string[]; events: string[]; scenes: string[]; features: string[]; }
export const RANK_REWARDS: RankReward[] = [
  { routes: ['東京', '首爾'], events: ['登機證掃描失敗', '隨身行李超出限制', '旅客要求換座位', '旅客走錯登機門', '登機證找不到', '最後一刻的免稅品加購'], scenes: ['晴空白天航廈'], features: ['基本登機門作業'] },
  { routes: ['香港', '曼谷', '札幌'], events: ['座位分配衝突', '旅客趕到登機門'], scenes: ['黃昏航廈（免費解鎖）'], features: ['制服配件：名牌加銀色細邊', '每班任務（完成可得額外遊戲幣）'] },
  { routes: ['巴黎'], events: ['旅客找不到護照', '需要特殊登機協助', '停止登機時間調整'], scenes: ['夜間航廈（免費解鎖）'], features: ['制服配件：領巾／領帶換薄荷綠', '每班任務增加為 3 項'] },
  { routes: ['紐約'], events: ['航班臨時更換登機門'], scenes: [], features: ['制服配件：加一槓銀色肩章', '督導任務：零缺失挑戰（獎勵加倍）'] },
  { routes: [], events: [], scenes: [], features: ['制服配件：金色領巾＋兩槓金色肩章', '主管挑戰模式：旅客與異常增加，報酬 ×1.5'] },
];
export const RANK_SCENES: Record<number, string> = { 1: 's_sunset', 2: 's_night' };

// ===== 每班任務 =====
export interface MissionDef { id: string; title: string; reward: number; minRank: number; check: (r: FlightResult) => boolean; }
export const MISSIONS: MissionDef[] = [
  // 只有需要對話的旅客才會對話（Issue #9），這班需要對話的旅客少於 3 位時不出這個任務（見 pickMissions）
  { id: 'talk3', title: `與 ${TALK_MISSION_N} 位有話想說的旅客好好對話（選擇合適回應）`, reward: 30, minRank: 1, check: (r) => r.talkGood >= TALK_MISSION_N },
  { id: 'assist2', title: '為 2 位旅客安排登機協助', reward: 30, minRank: 1, check: (r) => r.referred >= 2 },
  { id: 'sat80', title: '旅客服務滿意度達 80% 以上', reward: 35, minRank: 1, check: (r) => r.sat >= 80 },
  { id: 'story', title: '妥善處理所有今日故事旅客', reward: 40, minRank: 1, check: (r) => r.stories.length > 0 && r.stories.every((s) => s.good) },
  { id: 'nowait', title: '停止登機時，沒有未處理的本班旅客', reward: 40, minRank: 2, check: (r) => r.waitingLeft === 0 },
  { id: 'zero', title: '督導任務：本班零缺失', reward: 60, minRank: 3, check: (r) => r.violations === 0 },
];
/** talkable：這班一開始在隊伍中、需要對話的旅客人數；不足時不出對話任務，避免出現明知做不到的任務 */
export function pickMissions(rank: number, talkable = Infinity): string[] {
  if (rank < 1) return [];
  const pool = MISSIONS.filter((m) => m.minRank <= rank && m.id !== 'zero' && (m.id !== 'talk3' || talkable >= TALK_MISSION_N)).map((m) => m.id).sort(() => Math.random() - 0.5);
  const n = rank >= 2 ? 3 : 2;
  const list = pool.slice(0, n);
  if (rank >= 3) list[list.length - 1] = 'zero';
  return list;
}

// ===== 成就 =====
export interface AchDef { id: string; title: string; desc: string; /** 專屬徽章素材；未指定時沿用星星 p_star */ icon?: ArtKey; check: (r: FlightResult, s: Save) => boolean; }
export const ACHIEVEMENTS: AchDef[] = [
  { id: 'first', title: '第一次值勤', desc: '完成第一班登機作業', check: () => true },
  { id: 'perfect', title: '完美登機門', desc: '單班獲得 3 星', check: (r) => r.stars === 3 },
  { id: 'clean', title: '照規定來', desc: '單班零缺失且至少處理 2 件突發事件', check: (r) => r.violations === 0 && r.eventsTotal >= 2 },
  { id: 'listener', title: '好好說話', desc: '單班與 4 位以上有話想說的旅客對話，且全部選擇合適回應', check: (r) => r.talkTotal >= 4 && r.talkGood === r.talkTotal },
  { id: 'helper', title: '貼心協助', desc: '累計為 10 位旅客安排登機協助', check: (_r, s) => (s.stats?.assisted || 0) >= 10 },
  { id: 'storyteller', title: '溫暖的故事', desc: '累計妥善處理 5 位今日故事旅客', check: (_r, s) => (s.stats?.stories || 0) >= 5 },
  { id: 'all_clear', title: '一個都不漏', desc: '提前處理完所有旅客', check: (r) => r.early && r.waitingLeft === 0 },
  // 航線數成就：固定數字里程碑 3／5／7 條（Iris 2026-12-24 定案；7 條階隨札幌上線補上，2026-12-29；徽章 2026-12-31 札幌美術到位）
  { id: 'world_3', icon: 'badge_world_3', title: '飛遍三條航線', desc: '在 3 條不同航線各至少完成一班', check: (_r, s) => distinctRoutesFlown(s.stats?.routes) >= ROUTE_MILESTONES.WORLD_3 },
  { id: 'world', icon: 'badge_world_5', title: '飛遍五條航線', desc: '在 5 條不同航線各至少完成一班', check: (_r, s) => distinctRoutesFlown(s.stats?.routes) >= ROUTE_MILESTONES.WORLD_5 },
  { id: 'world_7', icon: 'badge_world_7', title: '飛遍七條航線', desc: '在 7 條不同航線各至少完成一班', check: (_r, s) => distinctRoutesFlown(s.stats?.routes) >= ROUTE_MILESTONES.WORLD_7 },
  // V6.4：第一次完成娃娃車機邊托運。通常在交接當下就寫入存檔（Game → App），這裡的檢查是結算時的保險
  { id: STROLLER_ACH.id, title: STROLLER_ACH.title, desc: STROLLER_ACH.desc, check: (r) => (r.strollers || 0) >= 1 },
  { id: WHEELCHAIR_ACH.id, title: WHEELCHAIR_ACH.title, desc: WHEELCHAIR_ACH.desc, check: (r) => (r.wheelchairs || 0) >= 1 },
  { id: 'seoul_shopper', icon: 'badge_seoul_shopper', title: '首爾血拚見證者', desc: '在首爾（ICN）單場完成 3 次免稅品／行李相關事件處理', check: (r) => r.dest.id === 'sel' && (r.bagDutyHandled || 0) >= 3 },
  { id: 'find_everywhere', icon: 'badge_lost_found', title: '翻遍全世界', desc: '累計幫 10 位找不到登機證的旅客順利找到登機證並登機', check: (_r, s) => (s.stats?.lostPassHelped || 0) >= 10 },
  { id: 'jfk_gatekeeper', icon: 'badge_jfk_gatekeeper', title: 'JFK 終局守門員', desc: '在紐約（JFK）航線的「二次抽檢」期間，零失誤讓至少 3 位旅客通關', check: (r) => r.dest.id === 'nyc' && (r.jfkSecCheckBoarded || 0) >= JFK_SEC_CHECK.ACH_BOARDED && (r.jfkSecCheckMistakes || 0) === 0 },
  { id: TRANSFER_ACH.id, icon: 'badge_hkg_transfer', title: TRANSFER_ACH.title, desc: TRANSFER_ACH.desc, check: (r) => transferAchDone(r) },
  { id: 'transcontinental_master', icon: 'badge_global_master', title: '跨洲全制霸', desc: '在 5 條不同航線拿過 3 星', check: (_r, s) => threeStarRouteCount(s.best) >= ROUTE_MILESTONES.THREE_STAR_5 },
  // 【跨洲全制霸】7 條階
  { id: 'transcontinental_master_7', icon: 'badge_global_master_7', title: '跨洲全制霸・7 條', desc: '在 7 條不同航線拿過 3 星', check: (_r, s) => threeStarRouteCount(s.best) >= ROUTE_MILESTONES.THREE_STAR_7 },
  // 札幌【冬旅收運達人】（Iris 2026-12-29 核准；專屬徽章 badge_cts_carry）。排在最後：不插在【轉機不掉棒】與【跨洲全制霸】之間
  { id: WINTER_ACH.id, icon: 'badge_cts_carry', title: WINTER_ACH.title, desc: WINTER_ACH.desc, check: (r) => winterAchDone(r) },
];

/** 成就顯示用徽章：第一波 4 個、航線數 3 個、香港轉機 1 個、札幌（冬旅收運、跨洲全制霸・7 條）2 個成就有專屬徽章，其餘沿用星星 */
export function achievementIcon(a: Pick<AchDef, 'icon'> | undefined): ArtKey { return a?.icon ?? 'p_star'; }

// ===== 結算評語（依實際結果產生） =====
/** 評語的種類：結算畫面只顯示 1 句最重要的（設計檢查 #6），其餘收進「本班細節」 */
export type CommentKind = 'violation' | 'pace' | 'sat' | 'events' | 'playerDenied' | 'noShow' | 'unreachable' | 'story' | 'default';
export interface CommentLine { kind: CommentKind; text: string }
/** 全部評語（依產生順序、不截斷）；文字與判斷條件和原本 makeComment 相同 */
export function commentLines(r: FlightResult): CommentLine[] {
  const ratio = r.boardable ? r.boarded / r.boardable : 1;
  const lines: CommentLine[] = [];
  const add = (kind: CommentKind, text: string) => { lines.push({ kind, text }); };
  if (r.violations >= 2) add('violation', '今天有幾次處理不符合規定，督導特別提醒：安全和規定永遠排在第一位。');
  else if (r.violations === 1) add('violation', '有一次處理不符合規定，還好督導及時攔下。下一班再仔細一點！');
  if (r.early && r.waitingLeft === 0 && r.violations === 0) add('pace', pick(['旅客都處理完了還有時間喝口咖啡，效率滿分！', '所有旅客都處理完畢，登機門提前安靜下來，連督導都忍不住點頭。']));
  else if (r.early && r.waitingLeft === 0) add('pace', '旅客都處理完了，速度很快——下一班試著每一步都照規定來！');
  else if (ratio >= 0.9 && r.violations === 0) add('pace', pick(['今天的登機門依然忙碌，但你成功讓大多數旅客順利出發！', '隊伍一個接一個前進，你的節奏穩得像機場廣播一樣準時。']));
  else if (r.waitingLeft >= 3) add('pace', `停止登機時還有 ${r.waitingLeft} 位旅客沒處理到，下一班試著先處理已開放組別的旅客吧。`);
  else if (ratio < 0.7) add('pace', '今天的隊伍有點難纏，別灰心，熟悉流程後會越來越順。');
  if (r.sat >= 85 && r.violations === 0) add('sat', pick(['好幾位旅客離開前特地回頭道謝，你的服務讓人印象深刻。', '旅客服務滿意度很高，今天的你是登機門的小太陽。']));
  else if (r.sat < 60) add('sat', '有些旅客等得有點久，試著多和旅客說明狀況，能讓大家安心不少。');
  if (r.eventsTotal >= 3 && r.eventsGood / r.eventsTotal >= 0.8) add('events', '突發狀況一個接一個，你都沉著應對。');
  if (r.playerDenied > 0) add('playerDenied', '有旅客其實還來得及登機，下次別太快請他改搭下一班喔。');
  if (r.noShow) add('noShow', r.manualCalls ? '已經再次廣播，但仍有旅客沒能趕到登機門。' : '有旅客最後沒有抵達登機門，下次最後登機時可以試試「再次廣播」。');
  // Issue #45 方案 B：叫不來的未到旅客（廣播本來就叫不到，不提示再次廣播）
  if (r.unreachable) add('unreachable', '有旅客一直聯絡不上、沒有到登機門；關門時已核對他的托運行李。');
  if (r.stories.some((s) => s.good)) add('story', `今日故事：${r.stories.filter((s) => s.good)[0].text}`);
  if (lines.length === 0) add('default', '本次登機作業順利結束，辛苦了！');
  return lines;
}
export function makeComment(r: FlightResult): string[] {
  return commentLines(r).map((l) => l.text).slice(0, 3);
}
