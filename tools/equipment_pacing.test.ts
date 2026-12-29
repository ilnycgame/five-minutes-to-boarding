// 設計檢查 #1／#2 方案 A（Iris 2026-12-18）：難度跟著設備升級＋東京、首爾航線時間縮短
import { EQUIP_SEC_PER_LEVEL, EQUIP_MAX, equipmentLevel, equipmentTimeCut, flightGameSeconds, AUTO_FINAL_CALL } from '../src/timing';
import { DESTS, UPGRADES } from '../src/data';
let fail = 0;
const ok = (name: string, cond: boolean, info?: unknown) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ' ' + JSON.stringify(info)}`); if (!cond) fail++; };
const sec = (id: string) => DESTS.find((d) => d.id === id)!.flightSec;
const LV0 = { scanner: 0, monitor: 0, seats: 0, mic: 0 };
const FULL = { scanner: 3, monitor: 2, seats: 2, mic: 2 };

// 航線 Lv.0 倒數
ok('東京 3:15 → 3:00（縮短 15 秒）', sec('tyo') === 180, sec('tyo'));
ok('首爾 3:45 → 3:40（縮短 5 秒）', sec('sel') === 220, sec('sel'));
ok('曼谷、巴黎、紐約 Lv.0 不動（225／285／315）', sec('bkk') === 225 && sec('par') === 285 && sec('nyc') === 315, DESTS.map((d) => [d.id, d.flightSec]));
ok('最後登機觸發點維持 60%', AUTO_FINAL_CALL === 0.6, AUTO_FINAL_CALL);

// 設備等級
ok('每級縮短 2 遊戲秒', EQUIP_SEC_PER_LEVEL === 2, EQUIP_SEC_PER_LEVEL);
ok('設備上限取自 UPGRADES（掃描器 3、雙螢幕 2、座椅 2、麥克風 2）', UPGRADES.every((u) => EQUIP_MAX[u.id] === u.max) && Object.keys(EQUIP_MAX).length === UPGRADES.length, EQUIP_MAX);
ok('Lv.0：設備等級 0、不縮短', equipmentLevel(LV0) === 0 && equipmentTimeCut(LV0) === 0);
ok('全滿：設備等級 9、縮短 18 秒', equipmentLevel(FULL) === 9 && equipmentTimeCut(FULL) === 18, equipmentLevel(FULL));
ok('等級是四項總和（掃描器 2＋座椅 1＝3 → 6 秒）', equipmentLevel({ scanner: 2, monitor: 0, seats: 1, mic: 0 }) === 3 && equipmentTimeCut({ scanner: 2, seats: 1 }) === 6);
ok('沒有存檔資料／空物件視為 Lv.0', equipmentLevel(undefined) === 0 && equipmentLevel(null) === 0 && equipmentLevel({}) === 0);
ok('超出上限、負數、未知項目不影響（夾在 0～上限）', equipmentLevel({ scanner: 9, monitor: -3, seats: 2, mic: 2, jetway: 5 }) === 7, equipmentLevel({ scanner: 9, monitor: -3, seats: 2, mic: 2, jetway: 5 }));
ok('每多一級剛好少 2 秒（單調）', [0, 1, 2, 3].every((s) => equipmentTimeCut({ scanner: s }) === s * 2));

// 本班倒數（Node 沒有 location，?fsec 覆寫自動略過）
const tyo = DESTS.find((d) => d.id === 'tyo')!, nyc = DESTS.find((d) => d.id === 'nyc')!;
ok('未傳設備時與航線設定相同（向下相容）', DESTS.every((d) => flightGameSeconds(d) === d.flightSec));
ok('Lv.0 時各航線倒數＝航線設定', DESTS.every((d) => flightGameSeconds(d, LV0) === d.flightSec));
ok('全滿：東京 162、首爾 202、香港 202、曼谷 207、札幌 222、巴黎 267、紐約 297', DESTS.map((d) => flightGameSeconds(d, FULL)).join() === '162,202,202,207,222,267,297', DESTS.map((d) => flightGameSeconds(d, FULL)));
ok('東京掃描器 1 級 → 178 秒；紐約麥克風 2 級 → 311 秒', flightGameSeconds(tyo, { scanner: 1 }) === 178 && flightGameSeconds(nyc, { mic: 2 }) === 311);

// ?fsec QA 覆寫：直接使用指定長度，不再套用設備縮短
(globalThis as any).location = { search: '?fsec=240' };
ok('?fsec=240 覆寫：全滿也維持 240', flightGameSeconds(nyc, FULL) === 240 && flightGameSeconds(tyo, LV0) === 240);
(globalThis as any).location = { search: '?fsec=999' };
ok('?fsec 超出 150～300 時忽略，回到航線設定−設備縮短', flightGameSeconds(tyo, FULL) === 162);
delete (globalThis as any).location;

console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
process.exit(fail ? 1 : 0);
