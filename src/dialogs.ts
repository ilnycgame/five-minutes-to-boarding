// ===== 與旅客對話（5.1） =====
// 依旅客狀況產生情境台詞與三個回應。評分依「是否符合正確的登機門作業流程」，而不是單純討好旅客。
import type { Pax } from './types';
import { WINTER_OPEN_LINE } from './data';

export type TalkGood = 'best' | 'ok' | 'bad';
export type TalkAction = 'none' | 'scan' | 'hold' | 'prep' | 'reveal';
export interface TalkOption { text: string; good: TalkGood; reply: string; action: TalkAction; patience: number; sat: number; time: number; }
export interface Dialog { line: string; options: TalkOption[]; }

const o = (x: TalkOption) => x;

export function getDialog(p: Pax, ctx: { groupOpen: boolean; group: number }): Dialog {
  // 今日故事旅客的專屬對話
  if (p.featured === 'grandma') return {
    line: '少年仔，我第一次坐飛機，要從哪裡上去啊？會不會很高？',
    options: [
      o({ text: '阿嬤別擔心，我們會安排人員陪您優先登機。', good: 'best', reply: '阿嬤鬆了一口氣：「哎唷，你們真好。」', action: 'prep', patience: 15, sat: 8, time: 2 }),
      o({ text: '跟著前面的人走進去就好了。', good: 'bad', reply: '阿嬤看著長長的空橋，表情更緊張了……', action: 'none', patience: -10, sat: -8, time: 1 }),
      o({ text: '您先坐著休息，輪到您時我會叫您。', good: 'ok', reply: '阿嬤點點頭，但還是有點不安地抓著孫子的手。', action: 'none', patience: 0, sat: 0, time: 1 }),
    ],
  };
  if (p.featured === 'couple') return {
    line: '請問……我可以跟男朋友坐在一起嗎？他排在後面，我們的座位被分開了。',
    options: [
      o({ text: '我先確認您的登機證，再幫您查查看有沒有相鄰的空位。', good: 'best', reply: '她開心地拿出登機證：「謝謝你！」', action: 'prep', patience: 12, sat: 6, time: 2 }),
      o({ text: '沒問題，你們上機後隨便換一下就好。', good: 'bad', reply: '自行換座位會影響人數核對與載重平衡，不能這樣答應旅客。', action: 'none', patience: 5, sat: 2, time: 1 }),
      o({ text: '座位是系統分配的，可能沒辦法喔。', good: 'ok', reply: '她有點失望，但還是點點頭。', action: 'none', patience: -5, sat: -4, time: 1 }),
    ],
  };
  if (p.featured === 'lost_foreigner') return {
    line: 'Excuse me… is this the gate for my flight? 這、這裡？',
    options: [
      o({ text: '（用英文）Let me check your boarding pass first.', good: 'best', reply: 'Ethan 安心地把登機證遞給你。', action: 'scan', patience: 12, sat: 6, time: 2 }),
      o({ text: '只用中文說：「請排隊。」', good: 'bad', reply: 'Ethan 一臉茫然，繼續站在原地。', action: 'none', patience: -10, sat: -6, time: 1 }),
      o({ text: '指著航班資訊看板請她自己看。', good: 'ok', reply: 'Ethan 看了看板，還是不太確定……', action: 'none', patience: -3, sat: -2, time: 1 }),
    ],
  };

  // 依異常狀況（掃描前就能從對話發現端倪）
  switch (p.issue) {
    case 'bigBag': return {
      line: '這個行李箱應該可以帶上飛機吧？裡面都是伴手禮……',
      options: [
        o({ text: '我先幫您確認尺寸，如果超過可以在登機門辦理託運。', good: 'best', reply: '旅客點點頭，先把行李箱推到量測架旁。', action: 'prep', patience: 10, sat: 5, time: 2 }),
        o({ text: '應該可以吧，您先上去試試看。', good: 'bad', reply: '隨口答應會讓之後更難處理，超規行李不能帶上機。', action: 'none', patience: 5, sat: 0, time: 1 }),
        o({ text: '這要看機上有沒有空間喔。', good: 'ok', reply: '旅客半信半疑地等著。', action: 'none', patience: 0, sat: -2, time: 1 }),
      ],
    };
    case 'scanFail': return {
      line: '我的登機證在手機裡，不過螢幕有點裂……這樣可以掃嗎？',
      options: [
        o({ text: '請把螢幕亮度調高，我來掃描；讀不到的話會幫您查訂位紀錄。', good: 'best', reply: '旅客調亮螢幕，並先拿出護照備用。', action: 'prep', patience: 10, sat: 5, time: 2 }),
        o({ text: '應該沒問題，直接過就好。', good: 'bad', reply: '登機證一定要確認，不能先答應直接放行。', action: 'none', patience: 5, sat: 0, time: 1 }),
        o({ text: '您要不要先去櫃檯重印一張？', good: 'ok', reply: '旅客猶豫了一下：「那要走很遠耶……」', action: 'none', patience: -8, sat: -4, time: 1 }),
      ],
    };
    case 'seatChange': return {
      line: '不好意思，可以換到靠窗的位子嗎？',
      options: [
        o({ text: '我先確認您的登機證，再依系統空位幫您查詢。', good: 'best', reply: '旅客期待地拿出登機證。', action: 'prep', patience: 10, sat: 5, time: 2 }),
        o({ text: '上機後看到空位就直接坐吧。', good: 'bad', reply: '自行換位會影響人數核對與載重平衡，不能這樣答應旅客。', action: 'none', patience: 5, sat: 2, time: 1 }),
        o({ text: '今天很滿，應該沒辦法。', good: 'ok', reply: '旅客有點失望。', action: 'none', patience: -5, sat: -4, time: 1 }),
      ],
    };
    case 'dupSeat': return {
      line: '我們一家想坐在一起，座位應該沒問題吧？',
      options: [
        o({ text: '我幫您掃描登機證，並確認系統的配位紀錄。', good: 'best', reply: '家長安心地把登機證交給你。', action: 'prep', patience: 10, sat: 5, time: 2 }),
        o({ text: '一定沒問題的！', good: 'bad', reply: '還沒確認就保證，之後發現問題會更難處理。', action: 'none', patience: 5, sat: 0, time: 1 }),
        o({ text: '座位的事情請上機後問空服員。', good: 'ok', reply: '家長皺了皺眉頭。', action: 'none', patience: -6, sat: -4, time: 1 }),
      ],
    };
    case 'lostPass': return {
      line: '糟糕，我剛剛還把登機證拿在手上的……放哪裡去了？',
      options: [
        o({ text: '別急，我可以用護照先幫您查電子登機證紀錄。', good: 'best', reply: '旅客鬆了一口氣，馬上遞出護照。', action: 'prep', patience: 10, sat: 6, time: 2 }),
        o({ text: '找不到就先退回大廳櫃檯補印再來。', good: 'bad', reply: '登機門就能幫忙查驗補發，這樣會害旅客錯過登機。', action: 'none', patience: -10, sat: -8, time: 1 }),
        o({ text: '您可以先靠邊翻一下包包，找到再回來。', good: 'ok', reply: '旅客緊張地翻著口袋。', action: 'none', patience: -4, sat: -2, time: 1 }),
      ],
    };
    case 'dutyFree': return {
      line: '剛在免稅店多買了一袋伴手禮，這袋可以直接帶上飛機嗎？',
      options: [
        o({ text: '我幫您確認一下件數與密封袋規定，再看是否需要併裝。', good: 'best', reply: '旅客點點頭，把提袋舉起來讓你檢查。', action: 'prep', patience: 8, sat: 6, time: 2 }),
        o({ text: '沒關係不用看，直接提上飛機就好。', good: 'bad', reply: '不先確認件數與密封狀態，進機艙後容易卡關。', action: 'none', patience: 4, sat: -6, time: 1 }),
        o({ text: '請先在旁邊自己想辦法塞進行李箱。', good: 'ok', reply: '旅客有點手忙腳亂地整理袋子。', action: 'none', patience: -6, sat: -4, time: 1 }),
      ],
    };
    case 'passport': return {
      line: '等一下……我的護照剛剛還在包包裡的……',
      options: [
        o({ text: '別緊張，請先確認隨身包包，我們也可以協助聯繫失物中心。', good: 'best', reply: '旅客深呼吸，開始仔細翻找包包。', action: 'prep', patience: 10, sat: 6, time: 2 }),
        o({ text: '沒有護照也沒關係，先上機再說。', good: 'bad', reply: '沒有有效旅行證件絕對不能登機，不能這樣回答。', action: 'none', patience: 5, sat: 0, time: 1 }),
        o({ text: '那您要快點找喔，後面還有人在等。', good: 'ok', reply: '旅客更慌張了。', action: 'none', patience: -10, sat: -5, time: 1 }),
      ],
    };
    case 'wrongGate': return {
      line: `請問這裡是去${p.dest}的登機門嗎？`,
      options: [
        o({ text: '我幫您確認一下登機證上的航班。', good: 'best', reply: '旅客把登機證遞給你。', action: 'scan', patience: 8, sat: 5, time: 1 }),
        o({ text: '對，在這裡排隊就可以了。', good: 'bad', reply: '還沒確認就回答，可能讓旅客錯過自己的班機。', action: 'none', patience: 5, sat: 0, time: 1 }),
        o({ text: '您可以先看看航班資訊看板。', good: 'ok', reply: '旅客盯著看板，表情越來越困惑。', action: 'none', patience: -5, sat: -3, time: 1 }),
      ],
    };
    case 'wheelchair': {
      // 輪椅旅客有兩種造型：v5 輪椅阿公（王阿公／李爺爺／吳阿公）與需要協助的奶奶（pax_special）。
      // 稱呼依實際旅客決定，不再一律寫「奶奶」。今日故事陳阿嬤與教學張奶奶走各自的對話，不受影響。
      const elder = p.sprite === 'v5_pax_accessibility' || /[公爺]/.test(p.name) ? '爺爺' : '奶奶';
      return {
        line: `${elder}走不太遠，等一下要怎麼上飛機比較好？`,
        options: [
          o({ text: `我們會安排輪椅與協助人員，讓${elder}優先登機。`, good: 'best', reply: '孫子安心地向你道謝。', action: 'prep', patience: 12, sat: 8, time: 2 }),
          o({ text: '慢慢走進去就好，空橋不會很長。', good: 'bad', reply: '需要協助的旅客應安排協助人員，不能讓旅客自行處理。', action: 'none', patience: -8, sat: -8, time: 1 }),
          o({ text: '請先在旁邊等，人少一點再說。', good: 'ok', reply: `孫子有點擔心地看著${elder}。`, action: 'none', patience: -3, sat: -3, time: 1 }),
        ],
      };
    }
    // 香港商務哥：先對話時就說出趕轉機的訴求；最佳回應是馬上查驗登機證，掃描後再開事件卡選擇處理方式
    case 'transferRush': return {
      line: '我到香港接下一班轉機只剩 50 分鐘！能讓我先上嗎？',
      options: [
        o({ text: '我先幫您確認兩段登機證與轉機時間。', good: 'best', reply: '他立刻把兩段登機證一起遞過來。', action: 'scan', patience: 10, sat: 5, time: 1 }),
        o({ text: '轉機來不及的話，您到香港再改票就好。', good: 'bad', reply: '還沒確認就叫旅客自己改票，他更急了。', action: 'none', patience: -12, sat: -8, time: 1 }),
        o({ text: '請稍等，我等一下再處理。', good: 'ok', reply: '他一直看手錶。', action: 'none', patience: -5, sat: -3, time: 1 }),
      ],
    };
    // 札幌冬旅新手：先對話時用企劃原文說出手提三袋的困擾；最佳回應是先查驗登機證與手提件數，掃描後再開事件卡選擇處理方式
    case 'winterCarry': return {
      line: WINTER_OPEN_LINE,
      options: [
        o({ text: '我先幫您確認登機證和手提件數。', good: 'best', reply: '他把登機證和三袋行李一起放到櫃檯上。', action: 'scan', patience: 10, sat: 5, time: 1 }),
        o({ text: '應該塞得進去，直接上去試試看吧。', good: 'bad', reply: '還沒確認件數就叫旅客自己試，他更不安了。', action: 'none', patience: -10, sat: -6, time: 1 }),
        o({ text: '請稍等，我等一下再處理。', good: 'ok', reply: '他抱著羽絨衣，有點手忙腳亂。', action: 'none', patience: -5, sat: -3, time: 1 }),
      ],
    };
    case 'late': return {
      line: '對不起！我還來得及嗎？前一班飛機延誤了……',
      options: [
        o({ text: '還在登機時間內，我馬上幫您確認登機證。', good: 'best', reply: '旅客喘著氣把登機證拿出來：「謝謝！」', action: 'scan', patience: 15, sat: 8, time: 1 }),
        o({ text: '應該來不及了，您要不要去改票？', good: 'bad', reply: '明明還在登機時間內，不該這樣回答。', action: 'none', patience: -15, sat: -10, time: 1 }),
        o({ text: '請先排隊等候。', good: 'ok', reply: '旅客焦急地看著手錶。', action: 'none', patience: -8, sat: -4, time: 1 }),
      ],
    };
  }

  // 依特殊需求
  if (p.need === 'language') return {
    line: 'Excuse me, could you help me? 我、我中文不好……',
    options: [
      o({ text: '（用英文）Sure! I\'ll arrange a staff member to assist you.', good: 'best', reply: '旅客鬆了一口氣：「Thank you so much!」', action: 'reveal', patience: 15, sat: 8, time: 2 }),
      o({ text: '只用中文說：「請稍等。」', good: 'bad', reply: '旅客聽不懂，更緊張了。', action: 'none', patience: -10, sat: -6, time: 1 }),
      o({ text: '比手畫腳請旅客看看板。', good: 'ok', reply: '旅客努力看懂，但還是需要協助。', action: 'none', patience: -3, sat: -2, time: 1 }),
    ],
  };
  if (p.need === 'elderly') return {
    line: '年紀大了，走路比較慢，上飛機時可以有人幫忙嗎？',
    options: [
      o({ text: '當然可以，我們會安排人員陪同您優先登機。', good: 'best', reply: '旅客笑著說：「那就麻煩你們了。」', action: 'reveal', patience: 15, sat: 8, time: 2 }),
      o({ text: '跟著前面的人走就好。', good: 'bad', reply: '需要協助的旅客應安排人員陪同。', action: 'none', patience: -10, sat: -8, time: 1 }),
      o({ text: '請您先坐著等。', good: 'ok', reply: '旅客點點頭，慢慢坐下。', action: 'none', patience: 0, sat: -2, time: 1 }),
    ],
  };

  // 一般旅客：詢問是否可以登機（依目前組別判斷正確回應）
  const open = ctx.groupOpen;
  return {
    line: p.kind === 'family' ? '不好意思，我們帶小孩，現在可以先登機了嗎？' : p.kind === 'business' ? '請問現在可以登機了嗎？我想早點坐下來準備資料。' : '不好意思，請問現在可以登機了嗎？',
    options: [
      o({ text: '可以的，我先幫您確認登機證。', good: open ? 'best' : 'bad', reply: open ? '旅客開心地拿出登機證。' : `其實第 ${p.group} 組還沒開始登機，不該這樣答應旅客。`, action: 'scan', patience: open ? 10 : 0, sat: open ? 4 : -2, time: 1 }),
      o({ text: `請先到旁邊等候，第 ${p.group || 1} 組開始登機時會廣播通知。`, good: open ? 'bad' : 'best', reply: open ? '這位旅客的組別已經開始登機了，讓他白等了。' : '旅客點點頭，到候機區等候廣播。', action: open ? 'none' : 'hold', patience: open ? -12 : 8, sat: open ? -6 : 4, time: 1 }),
      o({ text: '您可以先看看航班資訊看板。', good: 'ok', reply: '旅客抬頭看了看板，還是不太確定。', action: 'none', patience: -4, sat: -2, time: 1 }),
    ],
  };
}
