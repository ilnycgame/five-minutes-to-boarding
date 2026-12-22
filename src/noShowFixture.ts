// ===== V6.5 未到旅客處理（Issue #15）：QA 固定情境（只在 QA 建置中存在） =====
// 用途：試玩與自動測試不用一直重開紐約航班、等事件。固定「同一個時間點、同一位未到旅客」，
// 可切換：同事閒置／正在推娃娃車、托運 0／1／2 件、派人找不找得到、再廣播第幾次會回應。
//
// 只有用 VITE_FMB_QA=1 建置（npm run build:qa）時 Game.tsx 才會呼叫這裡；
// 正式版（npm run build／build:release）裡這段程式會被移除，一般玩家打不開，也不會改到任何機率。
//
// 網址參數（搭配既有的 ?speed=N）：
//   ?qa=noshow            開啟固定情境（只對紐約航班有效）
//   &staff=idle|stroller  機邊同事：閒置（預設）／正在推娃娃車（最後登機後約 30 遊戲秒才回來）
//   &bags=0|1|2           未到旅客的托運件數（預設 2）
//   &find=1|0             派人找：找到（預設）／沒找到
//   &resp=0|1|2           再廣播：第 1 次就回應／第 2 次才回應／不回應（預設 0）
//   &wc=1                 V6.6（Issue #16）晚段人力交會：櫃檯第一位換成走輪椅機邊交接的旅客（不計時、不教學），
//                         線索一開始就出現、同事起始空閒；玩家實際處理輪椅旅客，比較「先交接」和「先派人找」
import type { Pax } from './types';
import { isNoShowRoute, NO_SHOW, CLUE_SCENARIOS, type CrewTask, type Clue, type SearchMethodId } from './noShow';
import { AUTO_FINAL_CALL } from './timing';

export interface NoShowFixture { staff: 'idle' | 'stroller'; bags: 0 | 1 | 2; find: boolean; roll?: number; bestMethod?: SearchMethodId; resp: 0 | 1 | 2; wc?: boolean }
const VALID_METHODS: readonly SearchMethodId[] = ['nearbyGate', 'groundStaff', 'supervisor', 'transferInfo'];
export const FIXTURE_CLUE = '同事剛看到他往隔壁 B15 登機門的方向走';
export const FIXTURE_NAME = '林志明';
export const FIXTURE_TAGS = ['FM 004121', 'FM 004122'];
/** 固定情境的時間點：自動最後登機前 2 遊戲秒 */
export const FIXTURE_LEAD_SEC = 2;
/** wc=1：比自動最後登機早這麼多遊戲秒（幾乎一開始就發布，線索已出） */
export const FIXTURE_WC_LEAD_SEC = 0.2;
export const FIXTURE_WC_NAME = '王阿公';
/** staff=stroller：同事在最後登機後還要這麼久才推完娃娃車回來（遊戲秒） */
export const FIXTURE_STROLLER_SEC = 30;

export function readNoShowFixture(destId: string, search: string = typeof location !== 'undefined' ? location.search : ''): NoShowFixture | null {
  if (!isNoShowRoute(destId)) return null;
  const q = new URLSearchParams(search);
  if (q.get('qa') !== 'noshow') return null;
  const n = (k: string, d: number, max: number) => { const v = Number(q.get(k)); return Number.isInteger(v) && v >= 0 && v <= max && q.has(k) ? v : d; };
  const fx: NoShowFixture = { staff: q.get('staff') === 'stroller' ? 'stroller' : 'idle', bags: n('bags', 2, 2) as 0 | 1 | 2, find: q.get('find') !== '0', resp: n('resp', 0, 2) as 0 | 1 | 2 };
  if (q.has('roll')) { const r = Number(q.get('roll')); if (Number.isFinite(r) && r >= 0 && r < 1) fx.roll = r; }
  const m = q.get('method') as SearchMethodId | null;
  if (m && VALID_METHODS.includes(m)) fx.bestMethod = m;
  if (q.get('wc') === '1') fx.wc = true;
  return fx;
}

interface FixtureG {
  t: number; baseTotal: number; rpg: number; pax: Pax[]; late: (Pax & { spawnAt: number })[];
  globals: unknown[]; crew: CrewTask; strollerTeach: boolean; served: Set<number>; log: string[]; wcTeach?: boolean;
}

/** 套用固定情境：航班生成後、第一幀之前呼叫。g.late 至少要有一位（Game.tsx 會重抽到有遲到旅客為止） */
export function applyNoShowFixture(g: FixtureG, fx: NoShowFixture) {
  const rpg = g.rpg;
  g.globals = [];                                 // 不出現登機門變更、機長事件，時間點固定
  g.strollerTeach = false;
  // wc=1：線索一開始就出現（最後登機前 0.2 遊戲秒），玩家處理輪椅旅客時協尋已經可以派
  g.t = AUTO_FINAL_CALL * g.baseTotal - (fx.wc ? FIXTURE_WC_LEAD_SEC : FIXTURE_LEAD_SEC) * rpg;
  // 場內只留最後 2 位排隊旅客（清掉異常，掃描就能登機），其他人視為已處理完。
  // wc=1：留下的是「輪椅旅客（櫃檯第一位，保留輪椅協助）＋最後一位一般旅客」
  const wcp = fx.wc ? g.pax.find((p) => p.wcFlow) : undefined;
  const plainKeep = g.pax.filter((p) => !p.stroller && !p.wcFlow && p.origIssue !== 'wrongGate').slice(wcp ? -1 : -2);
  const keep = new Set([...(wcp ? [wcp] : []), ...plainKeep].map((p) => p.id));
  if (wcp) { wcp.name = FIXTURE_WC_NAME; wcp.patience = 100; wcp.checkedBags = []; wcp.bestEv = false; g.wcTeach = false; }
  for (const p of g.pax) {
    if (p === wcp) continue;
    if (keep.has(p.id)) { p.issue = null; p.origIssue = null; p.need = null; p.bestEv = false; p.patience = 100; p.checkedBags = []; continue; }
    p.state = 'done'; p.scanned = true; g.served.add(p.id);
    if (p.origIssue === 'wrongGate') { p.status = 'redirected'; p.boarded = false; }
    else { p.status = 'boarded'; p.boarded = true; p.issue = null; if (p.stroller) p.strollerDone = true; }
  }
  // 同一位未到旅客：不會自己走回來，再廣播第 resp 次才回應
  const l = g.late[0];
  l.name = FIXTURE_NAME; l.spawnAt = 1e9; l.respondOnCall = fx.resp; l.callTravel = 12; l.contacted = false;
  l.checkedBags = FIXTURE_TAGS.slice(0, fx.bags);
  g.late = [l];
  g.pax.forEach((p) => { if (p.name === FIXTURE_NAME || (p !== wcp && p.name === FIXTURE_WC_NAME)) p.name = '陳怡君'; });
  const sp = g.pax.find((p) => p.stroller);
  g.crew = fx.staff === 'stroller' ? { kind: 'stroller', paxId: sp?.id ?? -1, until: g.t + (FIXTURE_LEAD_SEC + FIXTURE_STROLLER_SEC) * rpg } : { kind: 'idle' };
  g.log.push(`QA 固定情境：staff=${fx.staff} bags=${fx.bags} find=${fx.find ? 1 : 0} resp=${fx.resp}${fx.wc ? ' wc=1' : ''}`);
}

/** 最後登機時給的線索固定（文字與找不找得到） */
export const fixtureClue = (c: Clue, fx: NoShowFixture): Clue => {
  const bestMethod = fx.bestMethod ?? 'nearbyGate';
  const text = fx.bestMethod ? (CLUE_SCENARIOS.find((s) => s.bestMethod === bestMethod)?.text ?? FIXTURE_CLUE) : FIXTURE_CLUE;
  const findRoll = fx.roll ?? (fx.find ? 0 : 0.99);
  return { ...c, text, bestMethod, findRoll, found: findRoll < NO_SHOW.OPTIMAL_FOUND_RATE };
};
