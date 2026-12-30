import type { Destination, GameEventDef, EventOption, Pax } from './types';
import { TRANSFER_RUSH } from './transferRush';
import { WINTER_CARRY } from './winterCarry';

// ===== 色彩系統 =====
export const C = {
  cream: '#FFF9F0',
  sky: '#A8D8EA',
  mint: '#B8E0D2',
  peach: '#F6C6C6',
  butter: '#FFE6A7',
  navy: '#45556C',
  ink: '#3A4658',
  line: '#5B6577',
  red: '#F08A8A',
  yellow: '#F5C451',
  blue: '#6FB7D6',
};

// ===== 職級 =====
export const RANKS = [
  { name: '地勤實習生', en: 'Trainee', xp: 0 },
  { name: '地勤服務員', en: 'Agent', xp: 250 },
  { name: '資深地勤服務員', en: 'Senior Agent', xp: 700 },
  { name: '登機門督導', en: 'Gate Supervisor', xp: 1500 },
  { name: '航務主管', en: 'Station Manager', xp: 3000 },
];
export const rankOf = (xp: number) => {
  let r = 0;
  RANKS.forEach((k, i) => { if (xp >= k.xp) r = i; });
  return r;
};

// ===== 目的地 / 航班 =====
export const DESTS: Destination[] = [
  {
    id: 'tyo', city: '東京', cityEn: 'TOKYO', code: 'NRT', flightNo: 'FM 102', minRank: 0,
    pax: 10, flightSec: 180, groups: 3, // Issue #45：3:30 → 3:15（Iris 2026-12-16）；設計檢查方案 A：3:15 → 3:00（Iris 2026-12-18）
    issueRate: 0.3, color: '#F6C6C6',
    trait: '極速準點・新手熱身',
    weights: { scanFail: 3, lostPass: 3, bigBag: 2, seatChange: 2, wrongGate: 2, wheelchair: 1 },
    globals: [], reward: 60,
    kinds: ['business', 'vacation', 'student', 'family', 'rush'],
    blurb: '新手友善航線。旅客大多很有禮貌，適合熟悉流程。',
  },
  {
    id: 'sel', city: '首爾', cityEn: 'SEOUL', code: 'ICN', flightNo: 'FM 218', minRank: 0,
    pax: 12, flightSec: 220, groups: 3, // Issue #45：4:00 → 3:45；設計檢查方案 A：3:45 → 3:40（Iris 2026-12-18）
    issueRate: 0.38, color: '#B8E0D2',
    trait: '搶購熱線・行李爆量',
    weights: { dutyFree: 4, bigBag: 3, dupSeat: 3, seatChange: 3, scanFail: 2, late: 1 },
    globals: ['gateChange'], reward: 75,
    kinds: ['student', 'vacation', 'business', 'rush', 'family'],
    blurb: '應援團與免稅血拚熱線！座位協調與大包小包特別多。',
  },
  {
    id: 'hkg', city: '香港', cityEn: 'HONG KONG', code: 'HKG', flightNo: 'FM 208', minRank: 1,
    pax: 13, flightSec: 220, groups: 4, // 第二批新航線：倒數 3:40（Iris 2026-12-24 看完 3:30／3:40 模擬後定案）
    issueRate: 0.4, color: '#F7D6B5',
    trait: '極速轉機・連環催促',
    weights: { late: 3, seatChange: 3, dupSeat: 2, lostPass: 2, scanFail: 2, bigBag: 1 },
    globals: ['gateChange'], reward: 85,
    kinds: ['business', 'rush', 'business', 'vacation', 'family'],
    blurb: '航程短、轉機客多！要分辨誰真的趕轉機、誰只是在催。',
  },
  {
    id: 'bkk', city: '曼谷', cityEn: 'BANGKOK', code: 'BKK', flightNo: 'FM 365', minRank: 1,
    pax: 13, flightSec: 225, groups: 4, // Issue #45：4:00 → 3:45
    issueRate: 0.42, color: '#FFE6A7',
    trait: '渡假家庭・動線調度',
    weights: { bigBag: 4, dutyFree: 3, wrongGate: 2, late: 2, seatChange: 1, passport: 1, wheelchair: 1 },
    globals: ['gateChange'], reward: 95,
    kinds: ['vacation', 'family', 'vacation', 'rush', 'elder'],
    blurb: '度假旅客的行李與伴手禮總是比想像中大一號。',
  },
  {
    // 第二批新航線：札幌 CTS／FM 126（Iris 2026-12-29 核准 cts-spec.md：Lv.1、4:00、提案事件權重；14 人／4 批／異常率 0.44 照企劃）
    id: 'cts', city: '札幌', cityEn: 'SAPPORO', code: 'CTS', flightNo: 'FM 126', minRank: 1,
    pax: 14, flightSec: 240, groups: 4,
    issueRate: 0.44, color: '#CFE3F2',
    trait: '冬旅爆買・手提超件',
    weights: { bigBag: 4, dutyFree: 4, seatChange: 2, scanFail: 2, lostPass: 1, dupSeat: 1, late: 1 },
    globals: ['gateChange'], reward: 100,
    kinds: ['vacation', 'family', 'vacation', 'student', 'business'],
    blurb: '冬季北海道觀光線！羽絨衣、伴手禮一塞，手提件數常常超過規定。',
  },
  {
    id: 'par', city: '巴黎', cityEn: 'PARIS', code: 'CDG', flightNo: 'FM 470', minRank: 2,
    pax: 14, flightSec: 285, groups: 4, // Issue #45：5:00 → 4:45
    issueRate: 0.48, color: '#D9CBEF',
    trait: '優雅長程・特殊關照',
    weights: { passport: 3, wheelchair: 2, scanFail: 2, dupSeat: 2, wrongGate: 1, late: 1, lostPass: 1, dutyFree: 1 },
    globals: ['gateChange', 'captain'], reward: 120, challenge: '特殊挑戰：本航班可能接獲「停止登機時間提前 30 秒」的通知，屆時會以航班事件告知。',
    kinds: ['business', 'elder', 'vacation', 'special', 'family'],
    blurb: '長程航線，語言協助與長者服務需求增加。',
  },
  {
    id: 'nyc', city: '紐約', cityEn: 'NEW YORK', code: 'JFK', flightNo: 'FM 588', minRank: 3,
    pax: 16, flightSec: 315, groups: 4, issueRate: 0.55, color: '#A8D8EA', // Issue #40：5:00 → 5:30（Iris 2026-12-15）；Issue #45：5:30 → 5:15（Iris 2026-12-16）
    trait: '魔王紅眼・突發連鎖',
    weights: { passport: 3, late: 3, lostPass: 3, scanFail: 2, dupSeat: 2, bigBag: 2, wrongGate: 2, wheelchair: 1, seatChange: 1, dutyFree: 1 },
    globals: ['gateChange', 'captain'], reward: 150, challenge: '特殊挑戰：中段會啟動 30 秒二次抽檢廣播，最後 1 分鐘若有未抵達旅客將加速提醒，並可能接獲提前停止登機通知。',
    kinds: ['business', 'rush', 'business', 'vacation', 'special', 'family'],
    blurb: '最忙碌的跨洋紅眼航班，搭配二次抽檢與高壓倒數，考驗你的終局應變力。',
  },
];

// ===== 姓名池 =====
export const NAMES = {
  zh: ['林小安', '陳柏宇', '王思妤', '張家豪', '李宜蓁', '黃冠廷', '吳佩珊', '劉品妍', '蔡承恩', '楊子晴', '許哲維', '鄭雅婷', '謝宗翰', '郭心怡', '周以樂'],
  jp: ['佐藤 Haruka', '鈴木 Ren', '高橋 Yui', '田中 Sora'],
  kr: ['Kim Minji', 'Park Jiho', 'Lee Seoyeon', 'Choi Woojin'],
  en: ['Emily Carter', 'Lucas Martin', 'Chloé Dubois', 'Noah Wilson', 'Olivia Brown', 'Mateo Garcia'],
};

// ===== 升級 / 商店 =====
export interface UpgradeDef {
  id: string;
  name: string;
  max: number;
  cost: number[];
  desc: string[];
  effect: string;
}
export const UPGRADES: UpgradeDef[] = [
  { id: 'scanner', name: '登機證掃描器', max: 3, cost: [120, 260, 480],
    desc: ['基本型：掃描 1.4 秒', '快速感應：掃描 1.0 秒，失敗率 −30%', '雷射雙鏡頭：掃描 0.6 秒，失敗率 −60%', '旗艦型：掃描 0.35 秒，幾乎不失敗'],
    effect: '縮短掃描時間、降低掃描失敗事件' },
  { id: 'monitor', name: '櫃檯雙螢幕', max: 2, cost: [150, 340],
    desc: ['單螢幕：無提示', '雙螢幕：自動標示組別／航班不符欄位', '智慧助理：事件中顯示建議處理方式'],
    effect: '增加資料核對與事件處理提示' },
  { id: 'seats', name: '舒適候機座椅', max: 2, cost: [100, 240],
    desc: ['一般座椅', '軟墊座椅：排隊耐心下降 −30%', '按摩座椅＋充電：排隊耐心下降 −55%'],
    effect: '旅客排隊時較不易不耐煩' },
  { id: 'mic', name: '廣播系統', max: 2, cost: [130, 300],
    desc: ['舊型麥克風', '清晰廣播：事件處理花費時間 −15%', '全區廣播：事件處理花費時間 −30%'],
    effect: '縮短處理突發事件所花的時間' },
];

export interface CosmeticDef { id: string; type: 'uniform' | 'scene' | 'lounge'; name: string; cost: number; color?: string; desc: string; }
export const COSMETICS: CosmeticDef[] = [
  { id: 'u_navy', type: 'uniform', name: '經典海軍藍制服', cost: 0, color: '#45556C', desc: '入職配發的標準海軍藍西裝套裝' },
  { id: 'u_summer', type: 'uniform', name: '夏季短袖款', cost: 200, color: '#89C4E8', desc: '淺藍短袖襯衫搭海軍藍裙／西褲，清爽俐落' },
  { id: 'u_longhaul', type: 'uniform', name: '冬季大衣款', cost: 300, color: '#C69D6B', desc: '駝色長風衣／深藍大衣配白襯衫，冬天值勤暖呼呼' },
  { id: 'u_vintage', type: 'uniform', name: '復古航空風', cost: 300, color: '#7D2F3B', desc: '藥盒帽／船形帽與奶油滾邊套裝，經典黃金年代' },
  { id: 's_day', type: 'scene', name: '晴空白天航廈', cost: 0, desc: '預設場景' },
  { id: 's_sunset', type: 'scene', name: '黃昏蜜桃航廈', cost: 300, desc: '解鎖黃昏時段的登機門' },
  { id: 's_night', type: 'scene', name: '星空夜間航廈', cost: 420, desc: '解鎖夜班的登機門' },
  { id: 'l_plant', type: 'lounge', name: '休息室盆栽', cost: 80, desc: '綠意讓心情變好：旅客服務滿意度 +2%' },
  { id: 'l_coffee', type: 'lounge', name: '咖啡機', cost: 140, desc: '提神醒腦：旅客服務滿意度 +3%' },
  { id: 'l_poster', type: 'lounge', name: '旅行海報牆', cost: 110, desc: '每趟航班遊戲幣 +5%' },
  { id: 'l_sofa', type: 'lounge', name: '雲朵沙發', cost: 200, desc: '休息充分：每趟航班遊戲幣 +8%' },
];

// ===== 事件庫 =====
// outcome（處理後旅客的下一步）：
//   resolve  問題已解決 → 回到櫃檯，玩家仍需「確認登機」（再次核對組別等）
//   refer    已安排登機協助 → 由協助人員陪同完成登機（狀態 referred）
//   hold     請旅客稍候 → 到候機區等候（狀態 waiting）
//   redirect 引導至正確登機門 → 非本航班旅客，不列入本班可登機人數
//   deny     無法登機 → 狀態 denied
//   stay     問題尚未解決（督導攔下違規或不當處理）→ 事件重新開啟，旅客不會登機
//   retry    重新掃描，成功＝resolve，失敗＝stay
//   none     航班事件，不針對單一旅客
// 任何違規或不當選項都只會扣分／降低服務評價／損失時間，絕不會讓旅客直接登機。
const opt = (o: EventOption) => o;

// 不同旅客個性的開場台詞（依角色圖）
/** 札幌冬旅新手的企劃原文台詞：先對話（dialogs.ts）與事件卡（PAX_SAY）使用；櫃檯泡泡用 ISSUE_LINE 的縮短版 */
export const WINTER_OPEN_LINE = '大件雪具我已經在櫃檯托運了，但羽絨衣、毛帽加上免稅店伴手禮一塞變三袋⋯登機箱真的不能直接帶上去嗎？';
export const PAX_SAY: Record<string, Partial<Record<string, string>>> = {
  pax_business: { transferRush: '我到香港轉機只剩 50 分鐘，登機箱不能機邊托運，能讓我先上嗎？', lostPass: '糟糕，登機證剛剛明明夾在資料夾裡的……', dutyFree: '剛順手買了盒伴手禮給客戶，這袋可以提上機嗎？', scanFail: '手機螢幕剛剛摔裂了，麻煩快一點，我下飛機就要開會。', dupSeat: '我很早就選好座位了，怎麼會有人跟我同一個位子？', bigBag: '這箱放了簡報設備，我不想託運……', seatChange: '可以換到走道嗎？我想下飛機時快一點。', passport: '護照……剛剛還放在西裝內袋的。', default: '麻煩了，謝謝。' },
  pax_vacation: { lostPass: '咦？我的登機證塞在哪個口袋了？', dutyFree: '剛在免稅店買了兩大袋零食和化妝品，可以直接帶上機嗎？', scanFail: '欸？我截圖的登機證是不是太模糊了？', dupSeat: '我特地選了靠窗耶，有人跟我一樣？', bigBag: '這箱裝滿伴手禮……應該塞得進去吧？', seatChange: '可以換到靠窗嗎？我想拍雲海！', passport: '護照……是不是放在剛剛那家咖啡店了？', default: '好期待這趟旅行～' },
  pax_family: { dutyFree: '剛幫小朋友多買了免稅店玩具和點心袋，這樣會超件嗎？', scanFail: '小朋友剛剛拿我手機玩，畫面可能被調暗了……', dupSeat: '我們一家要坐在一起，孩子的座位怎麼重疊了？', bigBag: '尿布和玩具都在這箱裡，帶上去比較方便……', seatChange: '可以讓孩子坐在我旁邊嗎？', passport: '孩子的護照在我這……我的呢？', default: '小朋友第一次搭飛機，好興奮！' },
  pax_rush: { lostPass: '慘了！剛跑過來登機證不知道塞去哪了！', scanFail: '快快快！條碼怎麼讀不到！', dupSeat: '什麼？座位有問題？我快來不及了！', bigBag: '來不及託運了啦，讓我帶上去好不好？', seatChange: '隨便哪個位子都好，我只想趕快坐下！', passport: '護照呢？剛剛跑太快掉了嗎！', late: '對不起！轉機的航班延誤，我一路從另一個航廈跑過來！', default: '呼……還來得及吧？' },
  pax_foreign: { scanFail: 'Sorry, my phone screen is broken... 這樣可以嗎？', dupSeat: 'Excuse me, someone has the same seat?', bigBag: 'Is this bag too big? 不好意思……', seatChange: 'Could I have a window seat, please?', passport: 'My passport... I can\'t find it!', wrongGate: 'Excuse me, is this the gate to {dest}? 這、這裡？', default: 'Thank you! 謝謝！' },
  pax_lost: { wrongGate: '導航說是這裡啊……請問這是去{dest}的登機門嗎？', default: '這張機場地圖好難看懂……' },
  v5_pax_businesswoman: { lostPass: '不好意思，我剛剛還把登機證收在西裝口袋的……', dutyFree: '剛在免稅店多買了一袋禮盒，請問可以一起帶上機嗎？', scanFail: '我的電子登機證剛剛還好好的……可以幫我查一下嗎？', dupSeat: '我特別選了前排走道，怎麼會跟別人重複？', seatChange: '可以換到走道位置嗎？下機後要趕去會議。', passport: '護照我一向放在這個夾層……怎麼不見了？', late: '不好意思！前一個會議拖太久了！', default: '麻煩您了，謝謝。' },
  v5_pax_tourist: { winterCarry: WINTER_OPEN_LINE, dutyFree: '不好意思，免稅店太好買不小心多提了一大袋伴手禮……', scanFail: '欸？我手機螢幕太亮還是太暗啊？', bigBag: '背包裡裝了腳架和兩顆鏡頭……應該可以帶吧？', seatChange: '可以換靠窗嗎？我想拍起飛的畫面！', wrongGate: '請問這裡是去{dest}的嗎？我照著地圖走的……', default: '出發囉！這趟要拍好多照片！' },
  v5_pax_parent_child: { scanFail: '女兒剛剛拿我手機看卡通，螢幕好像被調暗了……', dupSeat: '我們母女要坐一起，座位沒問題吧？', bigBag: '這箱都是女兒的衣服和小兔子……', seatChange: '可以讓女兒坐窗邊嗎？她好想看雲。', default: '寶貝，跟姐姐說謝謝喔！' },
  v5_pax_late: { late: '對不起！前一班延誤，我是一路跑過來的！', scanFail: '快快快，條碼怎麼讀不到！', passport: '護照呢？剛剛跑太快掉了嗎？', default: '呼……還來得及吧？' },
  v5_pax_senior: { default: '少年仔，慢慢來沒關係，阿嬤不趕。' },
  v5_pax_accessibility: { wheelchair: '阿公腳不方便，等一下要麻煩你們幫忙了。', default: '謝謝你們，辛苦了。' },
  pax_special: { wheelchair: '奶奶走不太遠，可以麻煩你們協助嗎？', default: '不好意思，麻煩你們了。' },
};
export const paxSay = (p?: Pax, issue?: string) => {
  if (!p) return '';
  const m = PAX_SAY[p.sprite] || {};
  return ((issue && m[issue]) || m.default || '').replace('{dest}', p.dest);
};

export const EVENTS: Record<string, GameEventDef> = {
  wrongGate: {
    id: 'wrongGate', title: '旅客走錯登機門', icon: '登機門',
    desc: (p) => `掃描結果：${p?.name} 的登機證是 ${p?.flightNo}（飛往${p?.dest}），不是本航班。`,
    options: () => [
      opt({ label: '查詢正確登機門並親切指引', sub: '確認航班與登機時間，告知前往路線', good: 'best', time: 6, sat: 12, result: '旅客道謝後，快步前往正確的登機門。', outcome: 'redirect' }),
      opt({ label: '告訴旅客這裡不是他的登機門，請他看航班資訊看板', sub: '看板上有所有航班的登機門', good: 'ok', time: 2, sat: -12, result: '旅客一臉困惑地離開，不確定該往哪裡走。', outcome: 'redirect' }),
      opt({ label: '旅客的航班快要停止登機，先讓他從這裡上機，再請機組協助', sub: '旅客很著急', good: 'violation', time: 6, sat: -10, result: '❌ 非本航班旅客不能從這個登機門登機，否則會造成人數與艙單錯誤。督導已攔下並記錄缺失，改由其他同仁引導旅客前往正確登機門。', outcome: 'redirect' }),
    ],
  },
  scanFail: {
    id: 'scanFail', title: '登機證掃描失敗', icon: '掃描',
    desc: (p) => `嗶——！掃描器亮起紅燈，讀不到 ${p?.name} 的登機證條碼。登機資格確認之前，還不能讓旅客登機。`,
    options: (p) => [
      opt({ label: '查詢訂位紀錄並人工核對證件', sub: '比對姓名、航班、座位與護照', good: 'best', time: 7, sat: 6, result: '系統查到訂位紀錄，人工核對完成，登機資格已確認。', outcome: 'resolve' }),
      opt({ label: '請旅客調亮螢幕、放大條碼後再掃一次', sub: p?.scanFailedOnce ? '剛才已經試過一次' : '最快的方式', good: 'ok', time: 3, sat: 0, result: '', outcome: 'retry' }),
      opt({ label: '旅客表示非常趕時間，先放行，稍後再補確認登機資格', sub: '後面還有很多旅客在等', good: 'violation', time: 6, sat: 0, result: '❌ 登機資格確認之前不能讓旅客登機，事後補確認也不行。督導已攔下並記錄缺失，請完成核對。', outcome: 'stay' }),
    ],
  },
  dupSeat: {
    id: 'dupSeat', title: '座位分配衝突', icon: '座位',
    desc: (p) => `系統發現兩位旅客被分配到相同座位（${p?.seat}），需要確認訂位與配位紀錄。`,
    options: () => [
      opt({ label: '查詢配位紀錄，請授權人員調整座位', sub: '確認後換發新的登機證', good: 'best', time: 9, sat: 10, result: '督導確認配位紀錄後，為旅客調整到同艙等的座位，問題已解決。', outcome: 'resolve' }),
      opt({ label: '請旅客到旁邊稍候，交由督導查詢後再處理', sub: '先處理後面的旅客', good: 'ok', time: 2, sat: -8, result: '旅客到候機區等候。督導調整好座位後，會請旅客回到櫃檯。', outcome: 'hold' }),
      opt({ label: '先讓旅客登機，再請空服員在機上協調座位', sub: '機上通常還有空位', good: 'bad', time: 4, sat: -12, result: '座位衝突必須在登機門解決，否則機上可能有兩位旅客搶同一個座位，也會影響人數核對。請先確認配位紀錄。', outcome: 'stay' }),
    ],
  },
  bigBag: {
    id: 'bigBag', title: '隨身行李超出限制', icon: '行李',
    desc: (p) => `量測後，${p?.name} 的隨身行李超過登機尺寸限制。行李問題處理好之前，旅客還不能登機。`,
    options: () => [
      opt({ label: '依航空公司規定，協助辦理登機門託運', sub: '掛上行李條，抵達後在行李轉盤領取', good: 'best', time: 7, sat: 6, result: '行李已辦妥登機門託運，旅客收好行李收據，問題已解決。', outcome: 'resolve' }),
      opt({ label: '協助旅客重新整理行李，再量一次尺寸', sub: '把外套、伴手禮分裝出來', good: 'ok', time: 9, sat: 2, result: '', outcome: 'repack' }),
      opt({ label: '請旅客到旁邊稍候，聯繫督導協助處理', sub: '先處理後面的旅客', good: 'ok', time: 2, sat: -6, result: '旅客到候機區等候，督導協助確認行李處理方式後，會請旅客回到櫃檯。', outcome: 'hold' }),
      opt({ label: '旅客保證行李塞得進上方置物櫃，先讓他帶上去', sub: '今天客滿，託運要多花時間', good: 'violation', time: 5, sat: 0, result: '❌ 隨身行李必須符合尺寸規定，超規行李可能卡住走道、影響緊急疏散。督導已攔下並記錄缺失。', outcome: 'stay' }),
    ],
  },
  seatChange: {
    id: 'seatChange', title: '旅客要求換座位', icon: '換位',
    desc: (p) => `${p?.name} 想更換座位。換座位需要依系統空位處理，並換發登機證。`,
    options: () => [
      opt({ label: '查詢系統空位後協助調整', sub: '依系統配位，換發登機證', good: 'best', time: 5, sat: 14, result: '系統剛好有空位！已換發新的登機證，旅客開心地道謝。', outcome: 'resolve' }),
      opt({ label: '說明目前無法更換，維持原座位', sub: '今天座位很滿', good: 'ok', time: 2, sat: -4, result: '旅客理解地點點頭，維持原本的座位。', outcome: 'resolve' }),
      opt({ label: '告訴旅客機上若有空位，關艙門後可以直接換過去', sub: '旅客聽了很開心', good: 'bad', time: 2, sat: 2, result: '換座位要依系統處理並換發登機證，不能讓旅客自行換位，會影響載重平衡與人數核對。請依系統處理。', outcome: 'stay' }),
    ],
  },
  late: {
    id: 'late', title: '旅客趕到登機門', icon: '遲到',
    desc: (p) => `${p?.name} 在停止登機前趕到了！目前仍在登機時間內，但需要完成正常的查驗流程。`,
    options: () => [
      opt({ label: '快速核對登機證與證件', sub: '仍在登機時間內，依規定可以登機', good: 'best', time: 5, sat: 18, result: '查驗完成！旅客感動地說：「謝謝你等我！」', outcome: 'resolve' }),
      opt({ label: '請旅客改搭下一班，避免影響停止登機時間', sub: '確保航班準時', good: 'bad', time: 3, sat: -25, result: '旅客明明還來得及，只好去櫃檯改票。', outcome: 'deny' }),
      opt({ label: '先讓旅客進空橋，再請同事在機門口補掃登機證', sub: '節省櫃檯時間', good: 'violation', time: 4, sat: 5, result: '❌ 登機證掃描與人數核對必須在登機門完成，不能事後補掃。督導已攔下並記錄缺失。', outcome: 'stay' }),
    ],
  },
  passport: {
    id: 'passport', title: '旅客找不到護照', icon: '護照',
    desc: (p) => `查驗證件時，${p?.name} 找不到護照。國際航班必須出示有效旅行證件才能登機。`,
    options: () => [
      opt({ label: '請旅客稍候，協助聯繫失物中心與航警', sub: '旅客先到候機區等候消息', good: 'best', time: 6, sat: 8, result: '已通報失物中心。旅客先在候機區等候，找到證件後再回到櫃檯查驗。', outcome: 'hold' }),
      opt({ label: '請旅客先回剛才經過的地方找找看', sub: '安檢、商店、洗手間', good: 'ok', time: 2, sat: -12, result: '旅客慌張地往回跑。沒有人協助聯繫，找回的機會比較低……', outcome: 'hold' }),
      opt({ label: '旅客有護照影本和身分證，先讓他登機', sub: '可以證明是本人', good: 'violation', time: 3, sat: 0, result: '❌ 國際航班必須出示有效的護照正本，影本或身分證都不能代替。督導已攔下並記錄缺失。', outcome: 'stay' }),
    ],
  },
  wheelchair: {
    id: 'wheelchair', title: '需要特殊登機協助', icon: '協助',
    desc: (p) => `${p?.name} 需要輪椅協助，並希望有人陪同進入機艙。`,
    options: () => [
      opt({ label: '安排輪椅與協助人員，讓旅客優先登機', sub: '通知協助人員與機組', good: 'best', time: 5, sat: 20, result: '協助人員推著輪椅陪同進入空橋，旅客笑著揮手道謝。', outcome: 'refer' }),
      opt({ label: '請旅客到旁邊稍候，等一般旅客登機後再協助', sub: '避免影響隊伍', good: 'ok', time: 2, sat: -10, result: '旅客到候機區等候，稍後再回到櫃檯。', outcome: 'hold' }),
      opt({ label: '旅客說自己還能走，請家人陪同自行進入空橋', sub: '旅客不想麻煩大家', good: 'bad', time: 2, sat: -8, result: '已申請協助的旅客應由協助人員陪同登機，空橋坡道對行動不便的旅客有風險。請安排協助。', outcome: 'stay' }),
    ],
  },
  lostPass: {
    id: 'lostPass', title: '登機證找不到', icon: '登機證',
    desc: (p) => `${p?.name} 抵達登機口時急忙翻找口袋和包包，卻一時找不到登機證，後方隊伍正等著通過。`,
    options: () => [
      opt({ label: '幫查電子登機證', sub: '核對護照姓名並從系統補發確認', good: 'best', time: 4, sat: 15, result: '核對護照與訂位紀錄後順利查出電子登機證，旅客鬆了一口氣連聲道謝！', outcome: 'resolve' }),
      opt({ label: '請先靠邊找', sub: '先讓後方隊伍通行，找到再回來', good: 'ok', time: 2, sat: -4, result: '旅客先退到旁邊整理包包，隊伍沒有被卡住，稍後找到登機證再回到櫃檯。', outcome: 'hold' }),
      opt({ label: '請回櫃檯補印', sub: '要求旅客折返大廳報到櫃檯補印', good: 'bad', time: 3, sat: -16, result: '登機門系統就能協助查詢補發，叫旅客折返大廳櫃檯既耗時又容易讓他趕不上航班。請改用其他方式處理。', outcome: 'stay' }),
    ],
  },
  dutyFree: {
    id: 'dutyFree', title: '最後一刻的免稅品加購', icon: '免稅品',
    desc: (p) => `${p?.name} 手上多提了一大袋剛結帳的免稅伴手禮，問能不能直接帶上飛機。`,
    options: () => [
      opt({ label: '引導併入隨身袋或辦機邊託運', sub: '符合件數與置物空間規定，避免機艙卡關', good: 'best', time: 4, sat: 12, result: '協助旅客將免稅提袋妥善併裝並貼好標籤，登機與客艙置物都順暢無虞！', outcome: 'resolve' }),
      opt({ label: '核對密封袋與收據後協助登機', sub: '確認未超件且密封完好，花少許時間確認', good: 'ok', time: 2, sat: 6, result: '快速確認免稅袋密封完好且不影響動線，旅客開心地準備登機。', outcome: 'resolve' }),
      opt({ label: '不檢查件數與密封狀態，口頭答應帶上機', sub: '趕時間先讓旅客過去', good: 'bad', time: 1, sat: -10, result: '未確認件數與密封袋規定，進機艙後可能因置物櫃爆滿或安檢規範被退回！請依規定協助處理。', outcome: 'stay' }),
    ],
  },
  // 香港 HKG 專屬故事旅客「趕轉機的急驚風商務哥」（Iris 2026-12-24 拍板：最佳解代價為無線電確認 4 秒；請他排隊後 25% 再次催促）
  transferRush: {
    id: 'transferRush', title: '趕轉機的商務旅客', icon: '轉機',
    desc: (p) => `${p?.name} 手持兩段登機證：台北→香港，再轉機飛倫敦。轉機時間只剩 50 分鐘，他希望能先登機，也不想讓登機箱機邊托運。`,
    options: () => [
      opt({ label: '請督導引導走優先通道分流登機', sub: '無線電確認後由督導陪同登機，不卡後方隊伍', good: 'best', time: TRANSFER_RUSH.BEST_SEC, sat: 14, result: '督導以無線電確認後，引導旅客走優先通道登機，後方隊伍完全沒有被卡住。', outcome: 'refer' }),
      opt({ label: '現場核對第二段登機證與轉機時間後放行', sub: '自己處理，零違規但比較花時間', good: 'ok', time: TRANSFER_RUSH.VERIFY_SEC, sat: 6, result: '第二段登機證與轉機時間核對無誤，請旅客回到櫃檯完成登機。', outcome: 'resolve' }),
      opt({ label: '安撫，請他照常排隊', sub: '當下最省時間，但旅客會不太高興', good: 'ok', time: TRANSFER_RUSH.QUEUE_SEC, sat: -10, result: '旅客不太情願地回到候機區，嘴裡還念著轉機時間。', outcome: 'hold' }),
    ],
  },
  // 札幌 CTS 專屬故事旅客「第一次去北海道的冬旅新手」（Iris 2026-12-29 核准 cts-spec.md）
  winterCarry: {
    id: 'winterCarry', title: '手提塞爆的冬旅新手', icon: '手提',
    desc: (p) => `${p?.name} 抱著羽絨衣和雪靴，手提變成三袋、超過件數規定，客艙置物櫃今天也很滿。`,
    options: () => [
      opt({ label: '辦理登機箱機邊托運（提醒取出行動電源）', sub: '掛牌收運最符合規範，但比較花時間', good: 'best', time: WINTER_CARRY.BEST_SEC, sat: 12, result: '登機箱掛好機邊托運牌，行動電源已取出隨身，旅客抵達札幌後在空橋口領回。', outcome: 'resolve' }),
      opt({ label: '請他把羽絨衣先穿上、小袋合併成兩件', sub: '符合件數規定，會短暫卡住登機口', good: 'ok', time: WINTER_CARRY.MERGE_SEC, sat: 4, result: '旅客穿上羽絨衣、把伴手禮塞進登機箱外袋，現在剛好兩件。', outcome: 'resolve' }),
      opt({ label: '直接放行上機', sub: '最省時間，但置物櫃可能塞不下', good: 'bad', time: WINTER_CARRY.PASS_SEC, sat: -4, result: '旅客抱著大包小包走進空橋……希望置物櫃還有位子。', outcome: 'pass' }),
    ],
  },
  gateChange: {
    id: 'gateChange', title: '航班臨時更換登機門', icon: '廣播',
    desc: () => '航務中心通知：因停機位調整，本航班改由隔壁 B18 登機門登機。部分旅客還在附近商店！',
    options: () => [
      opt({ label: '立即中英文廣播，並更新航班資訊', sub: '暫停手上的作業一下', good: 'best', time: 8, sat: 6, result: '廣播完成，旅客們陸續往 B18 集合。', outcome: 'none' }),
      opt({ label: '只更新航班資訊顯示，不做廣播', sub: '旅客會看看板', good: 'ok', time: 3, sat: -8, result: '有幾位旅客沒注意到，晚了一點才找到新登機門。', outcome: 'none' }),
      opt({ label: '先處理完手上的旅客，再一起廣播通知', sub: '避免打斷作業', good: 'bad', time: 0, sat: -18, result: '旅客在原登機門前大排長龍，場面有點混亂……', outcome: 'none' }),
    ],
  },
  captain: {
    id: 'captain', title: '停止登機時間調整', icon: '機長',
    desc: () => '航務通知：配合塔台放行時段，本航班停止登機時間已確認提前 30 秒（遊戲時間）。這是已確認的時間，你能改變的是現場的處理效率。',
    options: () => [
      opt({ label: '立即廣播，請旅客備妥登機證與護照', sub: '隊伍中的旅客耐心回升', good: 'best', time: 3, sat: 8, result: '旅客們紛紛拿出證件，隊伍動得更順了。', outcome: 'none' }),
      opt({ label: '請督導協助，把候機區旅客請回櫃檯', sub: '等候中的旅客立刻回到隊伍', good: 'best', time: 4, sat: 4, result: '督導協助引導，候機區的旅客陸續回到隊伍。', outcome: 'none' }),
      opt({ label: '先不廣播以免旅客緊張，地勤自己加快處理速度', sub: '避免現場騷動', good: 'bad', time: 0, sat: -10, result: '旅客不知道狀況，現場有點手忙腳亂。', outcome: 'none' }),
    ],
  },
};

export const ISSUE_LINE: Record<string, string> = {
  // 櫃檯泡泡用縮短版（Iris 2026-12-29 核准；原文 47 字在手機橫向會蓋到 ★、「還有 N 位」；泡泡只濃縮核心意思，含標點不超過 25 字）。先對話與事件卡仍用企劃原文 WINTER_OPEN_LINE
  winterCarry: '大件托運了，手提還是有三袋⋯登機箱能直接帶上機嗎？',
  transferRush: '我到香港轉機只剩 50 分鐘，登機箱不能機邊托運，能讓我先上嗎？',
  wrongGate: '請問這裡是去{dest}嗎？',
  scanFail: '我的登機證在手機裡～',
  dupSeat: '這是我的登機證。',
  bigBag: '這個箱子可以帶上去吧？',
  seatChange: '那個……可以換座位嗎？',
  late: '等等我！還來得及嗎！',
  passport: '護照……護照呢？',
  wheelchair: '麻煩協助一下。',
  lostPass: '糟糕，登機證剛才放哪了？',
  dutyFree: '這袋免稅伴手禮可以直接帶上機嗎？',
};

export const hasNeedText = (p: Pax) =>
  p.need === 'language' ? '需要語言協助（僅能使用法語／英語溝通）'
    : p.need === 'elderly' ? '年長旅客，需要陪同協助登機' : '無';
