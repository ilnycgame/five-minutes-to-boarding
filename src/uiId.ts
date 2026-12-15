// Issue #32：畫面上短暫出現的元素（成就提示、對話框）要用不會重複的 React key。
// 原本用 Date.now()，同一毫秒觸發兩個元素時 key 會一樣，React 可能刪錯元素、讓畫面殘留。
// 改用「前綴＋遞增計數器」：同一個前綴每次都不同，不同前綴之間也不會撞。
let seq = 0;
export function uiId(prefix: string): string {
  seq += 1;
  return `${prefix}-${seq}`;
}
