// ===== 旅客人物設定（3.3 角色一致性） =====
// 生成旅客時「先決定人物設定」，外觀、類型、姓名、故事、特殊需求與可能的異常都由同一個人物設定推導，
// 生成後不再改寫，確保同一位旅客在整班航班中的外觀與故事一致。
import type { IssueId, PaxKind } from './types';
import type { ArtKey } from './art';
import { TRANSFER_RUSH } from './transferRush';
import { WINTER_CARRY } from './winterCarry';

export interface Persona {
  sprite: ArtKey;
  kind: PaxKind;
  label: string;
  /** 窄版（手機橫向）放不下完整標籤時顯示的短標籤；完整標籤仍保留給讀屏與提示文字 */
  short?: string;
  names: string[];
  issues: IssueId[]; // 這類旅客可能遇到的異常
  need?: 'language' | 'elderly'; // 固定的特殊需求
  priority?: boolean; // 優先登機（親子、需要協助）
  weight: number; // 一般旅客的出現權重
  extraBag?: boolean; // 角色圖沒有畫行李箱，可隨機搭配素材包的行李箱道具
  scale?: number; // 顯示高度倍率：V5 角色頭部比例較小（頭寬／身高約 0.44，素材包約 0.57），略為放大以接近一致
  stories: string[];
}

// 依角色圖的性別與年齡準備姓名池，避免「圖是男性、名字是女性」之類的不一致（P0-3）
const N = {
  zhM: ['陳柏宇', '張家豪', '黃冠廷', '蔡承恩', '許哲維', '謝宗翰', '林志明', '王俊傑'],
  zhF: ['王思妤', '李宜蓁', '吳佩珊', '劉品妍', '楊子晴', '鄭雅婷', '郭心怡', '林小安', '周以樂'],
  jpM: ['佐藤 Ren', '田中 Sora'], jpF: ['鈴木 Haruka', '高橋 Yui'],
  krM: ['Park Jiho', 'Choi Woojin'], krF: ['Kim Minji', 'Lee Seoyeon'],
  enM: ['Noah Wilson', 'Lucas Martin', 'Mateo Garcia', 'Oliver Smith', 'Leo Bernard'],
  enF: ['Emily Carter', 'Chloé Dubois', 'Olivia Brown', 'Sophie Laurent'],
  elderF: ['陳阿嬤', '林奶奶', '張奶奶', '黃阿嬤'], elderM: ['王阿公', '李爺爺', '吳阿公'],
};

export const PERSONAS: Record<string, Persona> = {
  // ===== 素材包角色 =====
  pax_business: {
    sprite: 'pax_business', kind: 'business', label: '商務旅客', short: '商務', weight: 3,
    names: [...N.zhM, ...N.krM, 'Noah Wilson', 'Lucas Martin'],
    issues: ['scanFail', 'seatChange', 'passport', 'bigBag', 'late', 'lostPass', 'dutyFree'],
    stories: ['下飛機後兩小時就要簡報，講稿還塞在西裝口袋。', '這是這個月第六趟出差，空服員都快認得我了。', '希望在飛機上補個眠，昨晚改簡報到凌晨。'],
  },
  pax_vacation: {
    sprite: 'pax_vacation', kind: 'vacation', label: '度假旅客', short: '度假', weight: 3,
    names: [...N.zhF, ...N.jpF],
    issues: ['bigBag', 'seatChange', 'scanFail', 'passport', 'dupSeat', 'dutyFree', 'lostPass'],
    stories: ['存了一整年的旅費，終於可以出國玩了！', '我準備了三套拍照的衣服，連帽子都配好了。', '朋友說當地的甜點必吃，我已經排好十家店。'],
  },
  pax_family: {
    sprite: 'pax_family', kind: 'family', label: '親子旅客', short: '親子', weight: 2, priority: true,
    names: N.zhF,
    issues: ['dupSeat', 'seatChange', 'bigBag', 'scanFail', 'dutyFree'],
    stories: ['兒子第一次搭飛機，一直問雲是不是棉花糖。', '我們要去看外婆，兒子畫了一張卡片要送她。', '兒子說長大要當機長，今天特別興奮。'],
  },
  pax_rush: {
    sprite: 'pax_rush', kind: 'rush', label: '趕時間旅客', short: '趕時間', weight: 2, extraBag: true,
    names: [...N.zhM, ...N.krM],
    issues: ['late', 'scanFail', 'passport', 'bigBag', 'lostPass'],
    stories: ['剛剛轉機差點來不及，一路從另一個航廈跑過來。', '鬧鐘沒響，計程車司機簡直是賽車手。', '還好趕上了，下次一定提早出門……大概吧。'],
  },
  pax_special: {
    sprite: 'pax_special', kind: 'elder', label: '需要協助的旅客', short: '需協助', weight: 1, priority: true, need: 'elderly',
    names: N.elderF,
    issues: ['wheelchair'],
    stories: ['孫子陪阿嬤去參加表姊的婚禮，阿嬤特地穿了新衣服。', '奶奶說年輕時坐過一次船，坐飛機還是第一次。'],
  },
  pax_foreign: {
    sprite: 'pax_foreign', kind: 'foreign', label: '外籍旅客', short: '外籍', weight: 1, need: 'language', extraBag: true,
    names: N.enM,
    issues: ['wrongGate', 'passport', 'scanFail', 'lostPass'],
    stories: ['I love Taiwan! 珍珠奶茶已經喝了第五杯。', 'This is my first trip to Asia. 謝謝你們這麼親切！', '我只會說「謝謝」和「好吃」，但很夠用！'],
  },
  pax_lost: {
    sprite: 'pax_lost', kind: 'vacation', label: '自由行旅客', short: '自由行', weight: 0, extraBag: true,
    names: [...N.zhM, ...N.jpM],
    issues: ['wrongGate'],
    stories: ['機場地圖拿反了，難怪一直繞圈圈。', '導航說是這個方向，可是……這裡好像不對？'],
  },
  // ===== V5 增補角色 =====
  v5_pax_businesswoman: {
    sprite: 'v5_pax_businesswoman', scale: 1.12, kind: 'business', label: '商務旅客', short: '商務', weight: 3,
    names: [...N.zhF, ...N.jpF, ...N.krF, 'Sophie Laurent'],
    issues: ['scanFail', 'seatChange', 'passport', 'dupSeat', 'late', 'lostPass', 'dutyFree'],
    stories: ['這趟要去談一筆合作案，簡報已經在腦中排練三遍了。', '飛機上是我唯一不用回訊息的時間，好珍惜。', '行李箱裡放了兩套正式服裝，以防萬一。'],
  },
  v5_pax_tourist: {
    sprite: 'v5_pax_tourist', scale: 1.12, kind: 'vacation', label: '觀光客', short: '觀光', weight: 3,
    names: [...N.zhM, ...N.jpM, ...N.krM],
    issues: ['bigBag', 'seatChange', 'scanFail', 'wrongGate', 'dutyFree'],
    stories: ['相機記憶卡帶了四張，這次一定要拍到滿。', '我的行程表排到每十五分鐘一格，朋友說我是行程魔人。', '第一次自助旅行，背包比我還重。'],
  },
  v5_pax_parent_child: {
    sprite: 'v5_pax_parent_child', scale: 1.06, kind: 'family', label: '親子旅客', short: '親子', weight: 2, priority: true,
    names: N.zhF,
    issues: ['dupSeat', 'seatChange', 'bigBag', 'scanFail'],
    stories: ['女兒說要去看會下雪的地方，還帶了小兔子一起出國。', '女兒把護照套換成兔子圖案，說這樣比較可愛。', '這是我們母女第一次兩個人一起旅行。'],
  },
  // V6.4（Issue #13）：帶娃娃車的親子旅客。只由 engine.ts 依航線插入（weight 0、沒有異常），不會出現在一般抽選
  stroller_family: {
    sprite: 'stroller_family', scale: 1.06, kind: 'family', label: '親子・娃娃車', short: '娃娃車', weight: 0, priority: true,
    names: N.zhF,
    issues: [],
    stories: ['寶寶第一次出國，娃娃車是我們的移動小城堡。', '推著娃娃車逛完免稅店，寶寶總算睡著了。', '要帶寶寶回去給外公外婆看，娃娃車是外公送的。'],
  },
  v5_pax_late: {
    sprite: 'v5_pax_late', scale: 1.12, kind: 'rush', label: '趕時間旅客', short: '趕時間', weight: 2,
    names: [...N.zhM, ...N.jpM],
    issues: ['late', 'scanFail', 'passport', 'lostPass'],
    stories: ['前一班延誤，我一路看著手錶跑過來。', '安檢排了好久，還好登機門還沒關。', '下次真的要提早兩小時出門了……'],
  },
  v5_pax_senior: {
    sprite: 'v5_pax_senior', scale: 1.08, kind: 'elder', label: '年長旅客', short: '年長', weight: 1, priority: true, need: 'elderly',
    names: N.elderF,
    issues: [],
    stories: ['阿嬤說要去看剛出生的曾孫，包包裡塞滿了紅包。', '奶奶第一次自己搭飛機，手上緊緊握著登機證。'],
  },
  v5_pax_accessibility: {
    sprite: 'v5_pax_accessibility', scale: 1.06, kind: 'elder', label: '需要協助的旅客', short: '需協助', weight: 1, priority: true, need: 'elderly',
    names: N.elderM,
    issues: ['wheelchair'],
    stories: ['阿公要去參加孫子的畢業典禮，西裝前一天就燙好了。', '爺爺說年輕時當過船員，這是第一次坐飛機出國。'],
  },
};

// 每種異常可以由哪些人物設定遇到
export const personasForIssue = (issue: IssueId): Persona[] =>
  Object.values(PERSONAS).filter((p) => p.issues.includes(issue));

// ===== 今日故事旅客（5.2） =====
export interface FeaturedStory {
  id: string;
  title: string;
  persona: string;
  issue: IssueId | null;
  minRank: number;
  /** 只在這些航線出現（航線專屬故事旅客） */
  onlyRoutes?: string[];
  /** 這些航線不抽這位故事旅客 */
  skipRoutes?: string[];
  name?: string;
  story: string;
  patience?: number;
  goodEnd: string; // 妥善處理後的回顧
  badEnd: string; // 處理不當時的回顧
}

export const FEATURED: FeaturedStory[] = [
  // 香港專屬「趕轉機的急驚風商務哥」（Iris 2026-12-24 定案：香港前 2 班必出、之後 50%，見 transferRush.ts）
  { id: TRANSFER_RUSH.ID, title: '趕轉機的急驚風商務哥', persona: 'pax_business', issue: 'transferRush', minRank: 1, patience: TRANSFER_RUSH.PATIENCE, onlyRoutes: [TRANSFER_RUSH.ROUTE],
    story: '他到香港接下一班轉機只剩 50 分鐘，手上握著兩段登機證，一直看手錶。',
    goodEnd: '他在登機門前比了個讚，說到香港一定趕得上。', badEnd: '他一路碎念上機，說下次要選別家航空。' },
  // 札幌專屬「第一次去北海道的冬旅新手」（Iris 2026-12-29 核准：札幌前 2 班必出、之後 50%，見 winterCarry.ts）。
  // persona 仍是 v5_pax_tourist（台詞、標籤、比例不變）；畫面上的立繪改用正式美術 pax_cts_winter（見 src/art/expressions.ts FEATURED_ART）
  { id: WINTER_CARRY.ID, title: '第一次去北海道的冬旅新手', persona: 'v5_pax_tourist', issue: 'winterCarry', minRank: 1, patience: WINTER_CARRY.PATIENCE, onlyRoutes: [WINTER_CARRY.ROUTE],
    story: '大件雪具已經在櫃檯托運了，但羽絨衣、毛帽加上免稅店伴手禮一塞，手上變成三袋。',
    goodEnd: '他把行動電源收進外套口袋，笑著說：「第一次去北海道就學到一課！」', badEnd: '他抱著三袋行李在空橋口被攔下，只好再回登機門一趟。' },
  { id: 'grandma', title: '第一次搭飛機的阿嬤', persona: 'pax_special', issue: null, minRank: 0, name: '陳阿嬤',
    story: '孫子陪阿嬤第一次搭飛機。阿嬤緊張地問：「飛機上可以泡茶嗎？」',
    goodEnd: '陳阿嬤在協助人員陪同下坐上靠窗座位，開心地跟孫子比讚。', badEnd: '陳阿嬤有點不知所措……下次記得多給她一點協助。' },
  { id: 'couple', title: '想和另一半坐在一起的情侶', persona: 'pax_vacation', issue: 'seatChange', minRank: 0,
    story: '男朋友排在後面，兩人的座位被分開了，她想一起看雲海。',
    goodEnd: '情侶依系統空位換到相鄰座位，起飛前已經開始規劃第一站要吃什麼。', badEnd: '情侶還是分開坐了，男朋友只好隔著走道比愛心。' },
  { id: 'lost_foreigner', title: '找不到登機門的外國旅客', persona: 'pax_foreign', issue: 'wrongGate', minRank: 0, name: 'Ethan Clarke',
    story: 'Ethan 第一次來台灣，機場太大，他已經繞了兩圈還沒找到登機門。',
    goodEnd: 'Ethan 在你的指引下找到正確的登機門，臨走前用中文說了聲「謝謝」。', badEnd: 'Ethan 帶著滿臉問號離開，希望他順利找到登機門……' },
  { id: 'business_trip', title: '急著出差的商務旅客', persona: 'pax_business', issue: 'late', minRank: 1, patience: 60, skipRoutes: [TRANSFER_RUSH.ROUTE], // 香港改由專屬的趕轉機商務哥登場（Iris 2026-12-24 定案）
    story: '下飛機兩小時後就要簡報，他一路從轉機航廈跑過來。',
    goodEnd: '他在停止登機前完成查驗，坐下後立刻打開筆電排練簡報。', badEnd: '他沒能搭上這班，只好改約客戶開視訊會議。' },
  { id: 'family_trip', title: '帶著孩子旅行的家長', persona: 'pax_family', issue: 'dupSeat', minRank: 1,
    story: '媽媽帶著兒子去看外婆，孩子的座位卻和別人重疊了。',
    goodEnd: '座位調整好了，母子坐在一起，孩子整趟都貼著窗戶看雲。', badEnd: '座位問題讓母子緊張了好一陣子，孩子差點哭出來。' },
  { id: 'delayed', title: '因為班機延誤而焦躁的旅客', persona: 'pax_rush', issue: 'late', minRank: 1, patience: 45,
    story: '前一段班機延誤 40 分鐘，他滿頭大汗地衝到登機門，語氣有點急躁。',
    goodEnd: '他在停止登機前趕上了，深吸一口氣後跟你說：「剛剛口氣不好，抱歉，謝謝你。」', badEnd: '他最後沒搭上這班，氣沖沖地去櫃檯改票。' },
];
