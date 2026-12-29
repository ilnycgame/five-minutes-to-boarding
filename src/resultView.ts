// 設計檢查 #6（Iris 2026-12-16：同一時間最多注意三樣東西）：結算畫面「成績 → 收穫 → 細節」的顯示文字。
// 只決定怎麼說明、先說哪一句；不改任何數字的計算（計分、星等、遊戲幣、EXP、成就都在 Game.tsx／engine.ts／progress.ts）。
import type { FlightResult } from './types';
import { NO_SHOW, delayGraceS } from './noShow';
import { computeStars } from './engine';
import type { CommentKind, CommentLine } from './progress';

/**
 * 第一層只留 1 句評語：依重要性挑（規範缺失 → 處理失誤 → 這班的節奏 → 未抵達 → 滿意度 → 突發事件 → 今日故事 → 聯絡不上），
 * 其餘依原本順序收進細節。
 */
export const COMMENT_PRIORITY: readonly CommentKind[] = ['violation', 'playerDenied', 'pace', 'noShow', 'sat', 'events', 'story', 'unreachable', 'default'];
export function splitComment(lines: readonly CommentLine[]): { headline: string; more: string[] } {
  if (!lines.length) return { headline: '本次登機作業順利結束，辛苦了！', more: [] };
  const rank = (k: CommentKind) => { const i = COMMENT_PRIORITY.indexOf(k); return i < 0 ? COMMENT_PRIORITY.length : i; };
  const top = lines.reduce((best, l) => (rank(l.kind) < rank(best.kind) ? l : best), lines[0]);
  return { headline: top.text, more: lines.filter((l) => l !== top).map((l) => l.text) };
}

/**
 * 成功登機的分母說明。結算的「應登機」＝本班旅客扣掉非本航班（走錯登機門）、依規定不能登機（證件問題），
 * 聯絡不上的旅客本來就不列入；遊戲中「已登機 n／N」的 N 是全部名單，所以要寫清楚差在哪，避免以為少算。
 */
export function boardableNote(r: Pick<FlightResult, 'boardable' | 'redirected' | 'validDenied' | 'unreachable'>): string {
  const ex = [
    r.redirected ? `非本航班 ${r.redirected}` : '',
    r.validDenied ? `證件問題不能登機 ${r.validDenied}` : '',
    r.unreachable ? `聯絡不上 ${r.unreachable}` : '',
  ].filter(Boolean);
  return `應登機 ${r.boardable} 位${ex.length ? `（另有${ex.join('、')}，不計入）` : ''}`;
}

/** 延誤：第一層只在總分旁放一個小提示；明細與公式放在細節 */
/** 本班延誤寬限秒數（與計分相同：進入過延長登機 5 秒、沒有 10 秒；舊結果沒有 overtimeEntered 時看 overtimeSec） */
export const resultGraceS = (r: Pick<FlightResult, 'overtimeEntered' | 'overtimeSec'>): number => delayGraceS(!!r.overtimeEntered || (r.overtimeSec ?? 0) > 0);

export function delayText(r: Pick<FlightResult, 'closeDelay' | 'delayPenalty' | 'overtimeSec' | 'overtimeEntered' | 'offloadedBags' | 'rebooked'>): { hint: string | null; label: string; detail: string; formula: string; extra: string } | null {
  if (r.closeDelay === undefined) return null;
  const sec = Math.round(r.closeDelay);
  const ot = r.overtimeSec ? Math.round(r.overtimeSec) : 0;
  const after = r.overtimeSec ? Math.round(r.closeDelay - r.overtimeSec) : 0;
  const label = r.overtimeSec ? '延誤' : '關門後延誤';
  const detail = r.overtimeSec ? `延長登機 ${ot} 秒${r.closeDelay - r.overtimeSec >= 0.5 ? `＋關門後 ${after} 秒` : ''}` : '';
  const formula = `前 ${resultGraceS(r)} 秒不扣分，之後每秒 −${NO_SHOW.DELAY_PENALTY_PER_S}（最多 −${NO_SHOW.DELAY_PENALTY_MAX}）${r.delayPenalty ? `：本班 −${r.delayPenalty} 分，已從總分扣除` : '：本班沒有扣分'}`;
  const extra = [r.offloadedBags ? `卸下行李 ${r.offloadedBags} 件` : '', r.rebooked ? `改搭下一班 ${r.rebooked} 位` : ''].filter(Boolean).join('・');
  return { hint: r.delayPenalty ? `延誤 −${r.delayPenalty}` : null, label: `${label} ${sec} 秒`, detail, formula, extra };
}

/**
 * Issue #65（Iris 2026-12-22）：結算三維評分明細——只把既有數字拆成「準時性／服務品質／安保程序」三塊說明，
 * 不新增任何計分；總分、星等、遊戲幣、EXP、成就的算法完全不變。舊結果（沒有新欄位）也要能乾淨顯示。
 */
export type DimensionId = 'punctual' | 'service' | 'security';
export type DimensionTone = 'good' | 'ok' | 'bad';
export interface ResultDimension {
  id: DimensionId;
  title: string;
  tone: DimensionTone;
  /** 一句話結論（卡片主文字） */
  headline: string;
  /** 明細小字（最多 3 行，避免卡片過長） */
  items: string[];
}
export const DIMENSION_TONE_TEXT: Record<DimensionTone, string> = { good: '良好', ok: '注意', bad: '待加強' };

const MAX_DIM_ITEMS = 3;

export function resultDimensions(r: FlightResult): ResultDimension[] {
  // ---- 1) 準時性：延長登機＋關門後延誤（closeDelay）、延誤扣分 ----
  const punctual = ((): ResultDimension => {
    const d = delayText(r);
    if (!d) {
      return r.early
        ? { id: 'punctual', title: '準時性', tone: 'good', headline: '準時放行・提前完成登機', items: r.timeLeft ? [`提前 ${r.timeLeft} 秒完成，停止登機後無延誤`] : ['停止登機後無延誤'] }
        : { id: 'punctual', title: '準時性', tone: 'good', headline: '準時放行', items: ['停止登機後無延誤'] };
    }
    const sec = Math.round(r.closeDelay ?? 0);
    const items = [`${d.label}${d.detail ? `（${d.detail}）` : ''}`];
    if (!r.delayPenalty) {
      items.push(`前 ${resultGraceS(r)} 秒寬限內，本班沒有扣分`);
      return { id: 'punctual', title: '準時性', tone: sec > 0 ? 'ok' : 'good', headline: sec > 0 ? '寬限內無扣分' : '準時放行', items };
    }
    items.push(`前 ${resultGraceS(r)} 秒不扣分，之後每秒 −${NO_SHOW.DELAY_PENALTY_PER_S}（最多 −${NO_SHOW.DELAY_PENALTY_MAX}）`);
    return { id: 'punctual', title: '準時性', tone: 'bad', headline: `延誤 ${sec} 秒・扣 ${r.delayPenalty} 分`, items };
  })();

  // ---- 2) 服務品質：滿意度、登機率、特殊旅客（輪椅／娃娃車／協助登機）、協尋表現 ----
  const service = ((): ResultDimension => {
    const all = r.boardable === 0 || r.boarded >= r.boardable;
    const items: string[] = [];
    items.push(`成功登機 ${r.boarded}／${r.boardable} 位${r.playerDenied ? `・處理失誤未登機 ${r.playerDenied} 位` : ''}`);
    const special = [
      r.wheelchairs ? `輪椅交接 ${r.wheelchairs} 位` : '',
      r.strollers ? `娃娃車機邊托運 ${r.strollers} 台` : '',
      r.referred ? `協助登機 ${r.referred} 位` : '',
    ].filter(Boolean);
    if (r.wheelchairPending) special.push(`自有輪椅未交接 ${r.wheelchairPending} 位`);
    if (special.length) items.push(special.join('・'));
    if (r.search === 'found') items.push('未到旅客協尋：成功找到旅客');
    else if (r.search === 'notFound') items.push('未到旅客協尋：這次沒有找到');
    const tone: DimensionTone = r.sat >= 85 && all && !r.playerDenied && !r.wheelchairPending ? 'good' : r.sat >= 65 && !r.playerDenied ? 'ok' : 'bad';
    const satText = r.sat >= 85 ? '旅客都很滿意' : r.sat >= 65 ? '旅客大致滿意' : '有些旅客不太滿意';
    return { id: 'service', title: '服務品質', tone, headline: `滿意度 ${r.sat}%・${satText}`, items: items.slice(0, MAX_DIM_ITEMS) };
  })();

  // ---- 3) 安保程序：證件核對違規、未到旅客托運核對／卸載、關艙通報 ----
  const security = ((): ResultDimension => {
    const pulled = r.pulledPax ?? 0;
    const bags = r.offloadedBags ?? 0;
    const hadClose = pulled > 0 || r.gateCloseReported !== undefined;
    const items: string[] = [];
    if (r.violations) items.push(`證件或規定處理出現違規 ${r.violations} 次`);
    if (r.validDenied) items.push(`證件問題依規定拒絕登機 ${r.validDenied} 位`);
    if (hadClose) {
      items.push(`未到旅客 ${pulled} 位已拉客・${bags ? `托運行李 ${bags} 件已卸載` : '無托運行李需卸載'}`);
      if (r.gateCloseReported === true) items.push(bags ? '已通報裝載組與督導並關艙' : '已通報督導並關艙');
      else if (r.gateCloseReported === false) items.push('關艙前未完成通報');
    } else if (r.violations) items.push('無未到旅客托運異常');
    const tone: DimensionTone = r.violations ? 'bad' : r.gateCloseReported === false ? 'ok' : 'good';
    const headline = r.violations
      ? `規範缺失 ${r.violations} 次`
      : hadClose ? '證件核對零違規・未到旅客托運已核對' : '證件核對零違規・無未到旅客托運異常';
    return { id: 'security', title: '安保程序', tone, headline, items: items.slice(0, MAX_DIM_ITEMS) };
  })();

  return [punctual, service, security];
}

/**
 * 星等門檻更新（Iris 2026-12-23）：綜合分 comp 已達 3 星水準（>= 0.84），卻因為 3 星硬門檻沒拿到 3 星時，
 * 在結算第一層星等下方用一行小字說明原因（進入延長登機、延誤扣分、規範違規，有幾項列幾項）。
 * comp 本身不到 0.84 就不顯示（差的是綜合分，不是硬門檻）。
 * 舊結果沒有 overtimeSec／delayPenalty 時視為 0；舊存檔若原本就是 3 星（stars === 3）也不顯示，避免和畫面上的星等矛盾。
 */
export function threeStarMissHint(r: Pick<FlightResult, 'stars' | 'violations' | 'overtimeSec' | 'delayPenalty' | 'decisions' | 'correct' | 'eventsTotal' | 'eventsGood' | 'boardable' | 'boarded' | 'sat'>): string | null {
  if (r.stars >= 3) return null;
  const { comp } = computeStars(r);
  if (comp < 0.84) return null;
  const reasons = [
    (r.overtimeSec ?? 0) > 0 ? '進入延長登機' : '',
    (r.delayPenalty ?? 0) > 0 ? '延誤扣分' : '',
    (r.violations ?? 0) > 0 ? `規範違規 ${r.violations} 次` : '',
  ].filter(Boolean);
  return reasons.length ? `未達 3 星原因：${reasons.join('、')}` : null;
}
