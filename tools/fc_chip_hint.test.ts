// 12/31 手機橫向精簡最後登機小卡片首次自動展開：存檔標記測試
// npx esbuild tools/fc_chip_hint.test.ts --bundle --platform=node --loader:.png=empty --loader:.webp=empty --outfile=/tmp/fc_chip_hint.cjs && node /tmp/fc_chip_hint.cjs
import { FC_CHIP_HINT_MS, fcChipHintPending, saveAfterFcChipHint } from '../src/fcChipHint';
import { defaultSave, migrateSave } from '../src/save';

let fail = 0;
const ok = (name: string, c: boolean, info: unknown = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${name}${c ? '' : '  ' + JSON.stringify(info)}`); if (!c) fail++; };

ok('提示時間約 3 秒', FC_CHIP_HINT_MS === 3000, FC_CHIP_HINT_MS);
const fresh = defaultSave();
ok('新存檔：還沒看過（需要提示），預設存檔沒有這個欄位', fcChipHintPending(fresh) && !('fcChipHint' in fresh));
const old = migrateSave({ xp: 5000, flights: 30, coins: 40, tutorialSeen: true, strollerTutorial: 'done', wheelchairTutorial: 'done' });
ok('舊存檔（沒有 fcChipHint）：讀取後需要提示，其他欄位不變', fcChipHintPending(old) && old.fcChipHint === undefined && old.xp === 5000 && old.coins === 40 && old.strollerTutorial === 'done' && old.wheelchairTutorial === 'done');
const s1 = saveAfterFcChipHint(old);
ok('記錄已看過：只改 fcChipHint，其他欄位不動', s1.fcChipHint === 'done' && !fcChipHintPending(s1) && JSON.stringify({ ...s1, fcChipHint: undefined }) === JSON.stringify({ ...old, fcChipHint: undefined }));
ok('已記錄時回傳同一個物件（不會重寫存檔）', saveAfterFcChipHint(s1) === s1);
ok('存檔來回：標記保留', migrateSave(JSON.parse(JSON.stringify({ ...s1, version: 3 }))).fcChipHint === 'done');
ok('損毀或手動修改的值：視為還沒看過', [true, 'yes', 1, null, {}].every((v) => migrateSave({ fcChipHint: v }).fcChipHint === undefined));
ok('重置進度（defaultSave）：清除標記，和其他一次性教學標記一樣', fcChipHintPending(defaultSave()) && defaultSave().strollerTutorial === undefined);

console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
if (fail) process.exit(1);
