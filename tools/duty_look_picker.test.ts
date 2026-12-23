// 執勤形象快選列＋「第一天上班」女／男地勤切換（Iris 2026-12-23）單元測試
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { DUTY_LOCK_HINT, ownsUniform, pickStaff, quickEquipUniform, quickUniformChips } from '../src/dutyLook';
import { UNIFORMS, getUniformDef } from '../src/uniforms';
import { defaultSave, migrateSave } from '../src/save';

let fail = 0;
const ok = (name: string, cond: boolean, info?: unknown) => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ' ' + JSON.stringify(info)}`);
  if (!cond) fail++;
};
const root = process.cwd();
const read = (p: string) => readFileSync(resolve(root, p), 'utf8');

// 1. 制服擁有判定
{
  const s0 = defaultSave();
  ok('新存檔只擁有預設 u_navy', ownsUniform(s0, 'u_navy') && !ownsUniform(s0, 'u_summer') && !ownsUniform(s0, 'u_longhaul') && !ownsUniform(s0, 'u_vintage'));
  ok('無效制服 id 視為未擁有', !ownsUniform({ owned: ['u_mint'] }, 'u_mint') && !ownsUniform(s0, 'nope'));
  const chips = quickUniformChips(s0);
  ok('快選列列出 4 套制服，順序同 UNIFORMS', chips.length === 4 && chips.map((c) => c.id).join(',') === UNIFORMS.map((u) => u.id).join(','), chips);
  ok('新存檔：u_navy 穿戴中且已擁有，其餘 3 套未擁有', chips[0].owned && chips[0].equipped && chips.slice(1).every((c) => !c.owned && !c.equipped), chips);
}

// 2. 快選列換穿：只換已擁有的制服，不扣遊戲幣、不購買
{
  const s = { ...defaultSave(), coins: 999, owned: ['u_navy', 'u_summer'] };
  const r1 = quickEquipUniform(s, 'u_summer');
  ok('換穿已擁有的夏季短袖款成功', r1.status === 'equipped' && r1.save.uniform === 'u_summer', r1);
  ok('換穿不改遊戲幣、不改已擁有清單', r1.save.coins === 999 && r1.save.owned.join(',') === 'u_navy,u_summer', r1.save);
  const r2 = quickEquipUniform(r1.save, 'u_summer');
  ok('再點穿戴中的制服：already_equipped、存檔不變', r2.status === 'already_equipped' && r2.save === r1.save, r2);
  const r3 = quickEquipUniform(r1.save, 'u_navy');
  ok('換回預設海軍藍制服', r3.status === 'equipped' && r3.save.uniform === 'u_navy', r3);
  const r4 = quickEquipUniform(s, 'u_longhaul');
  ok('未擁有的冬季大衣款：locked，存檔不變、不扣幣、不會被加入 owned',
    r4.status === 'locked' && r4.save === s && s.coins === 999 && !s.owned.includes('u_longhaul'), r4);
  const r5 = quickEquipUniform(s, 'u_vintage');
  ok('未擁有的復古航空風：locked，存檔不變', r5.status === 'locked' && r5.save === s, r5);
  const r6 = quickEquipUniform(s, 'u_mint');
  ok('無效 id：invalid，存檔不變', r6.status === 'invalid' && r6.save === s, r6);
  const chips = quickUniformChips(r1.save);
  ok('換穿後只有夏季短袖款標記為穿戴中', chips.filter((c) => c.equipped).map((c) => c.id).join(',') === 'u_summer', chips);
  // 舊存檔若 uniform 指向未擁有的款式，顯示會退回 u_navy
  const odd = quickUniformChips({ owned: ['u_navy'], uniform: 'u_vintage' });
  ok('存檔 uniform 指向未擁有款式時，快選列顯示 u_navy 穿戴中', odd[0].equipped && !odd[3].equipped, odd);
  // 換裝後存檔可正常讀回
  const back = migrateSave(JSON.parse(JSON.stringify(r1.save)));
  ok('換穿後寫入再讀回，制服仍是夏季短袖款', back.uniform === 'u_summer', back.uniform);
}

// 3. 女／男地勤切換
{
  const s = defaultSave();
  ok('新存檔預設女地勤', s.staff === 'f');
  const m = pickStaff(s, 'm');
  ok('切換為男地勤', m.staff === 'm' && m !== s);
  ok('切換地勤不改其他欄位', JSON.stringify({ ...m, staff: 'f' }) === JSON.stringify(s));
  ok('點目前的地勤：存檔不變', pickStaff(m, 'm') === m);
  ok('切回女地勤', pickStaff(m, 'f').staff === 'f');
  ok('無效值：存檔不變', pickStaff(s, 'x' as any) === s);
  ok('切換後寫入再讀回，仍是男地勤', migrateSave(JSON.parse(JSON.stringify(m))).staff === 'm');
  ok('未解鎖提示文字為「需至「我的地勤」解鎖」', DUTY_LOCK_HINT === '需至「我的地勤」解鎖');
}

// 4. 畫面接線（靜態檢查）
{
  const menus = read('src/screens/Menus.tsx');
  const app = read('src/App.tsx');
  const css = read('src/styles.css');
  const fs = menus.slice(menus.indexOf('export function FlightSelect'), menus.indexOf('function LockIcon'));
  ok('FlightSelect 有「執勤形象快選列」DutyLookBar', fs.includes('<DutyLookBar save={save} setSave={setSave} rank={r} />'));
  ok('快選列位於航班表之後、右欄詳情之前（桌機在左欄下方）', fs.indexOf('className="fids-board"') < fs.indexOf('<DutyLookBar') && fs.indexOf('<DutyLookBar') < fs.indexOf('className="card sd"'));
  const bar = menus.slice(menus.indexOf('function DutyLookBar'), menus.indexOf('// ================= 我的地勤 ================='));
  ok('快選列有女／男切換與 4 個制服小圖示', bar.includes('data-duty-staff={g}') && bar.includes('data-duty-uniform={c.id}') && bar.includes('quickUniformChips(save)'));
  ok('快選列不呼叫購買流程 purchaseOrEquipUniform', !bar.includes('purchaseOrEquipUniform'));
  ok('未解鎖制服顯示鎖頭並標記 locked', bar.includes('<LockIcon') && bar.includes('"locked"'));
  ok('快選列透過 setSave 寫入（App 的 setSave 會同步 writeSave）', bar.includes('setSave(ns)') && bar.includes('setSave(res.save)') && /const setSave = useCallback\(\(n: Save\) => \{ setSaveState\(n\); writeSave\(n\); \}/.test(app));
  const tut = menus.slice(menus.indexOf('export function TutorialIntro'));
  ok('TutorialIntro 接收 onPickStaff', /onPickStaff: \(staff: 'f' \| 'm'\) => void/.test(tut));
  ok('TutorialIntro 在介紹畫面（非跳過確認）內有女／男地勤切換', /\{!confirm \? \(<>[\s\S]*data-tut-staff=\{g\}[\s\S]*開始第一天上班/.test(tut));
  ok('TutorialIntro 的前輩圖仍依 save.staff 即時切換', tut.includes("const senpai = save.staff === 'm' ? 'staff_female' : 'staff_male';"));
  ok('「開始第一天上班」仍是 data-autofocus 主要按鈕', /data-autofocus onClick=\{\(\) => \{ audio\.play\('click'\); onStart\(\); \}\}>開始第一天上班/.test(tut));
  ok('App 將 onPickStaff 接到 setSave 並保存', app.includes('onPickStaff={(staff) => setSave(pickStaff(save, staff))}'));
  ok('CSS：桌機快選列在左欄第 2 列', css.includes('.sel-body > .duty-look { grid-column: 1; grid-row: 2; }'));
  ok('CSS：手機橫屏快選列橫跨底部一列', /\.m960 \.sel-body > \.duty-look \{ grid-column: 1 \/ span 2;/.test(css));
  ok('CSS：未解鎖制服灰階', css.includes('.dl-uni.locked .dl-uni-ava { filter: grayscale(1)'));
}

// 5. 制服改名：「長程線大衣款」→「冬季大衣款」（內部 id u_longhaul 不變）
{
  const lh = getUniformDef('u_longhaul');
  ok('u_longhaul 顯示「冬季大衣款」', lh.id === 'u_longhaul' && lh.name === '冬季大衣款', lh);
  ok('u_longhaul 說明不再提長程／跨洋航線', !/長程|跨洋/.test(lh.desc), lh.desc);
  const files: string[] = [];
  const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(ts|tsx|css|json|html)$/.test(f)) files.push(p); } };
  walk(resolve(root, 'src'));
  const left = files.filter((f) => readFileSync(f, 'utf8').includes('長程線大衣'));
  ok('src/ 內不再有「長程線大衣」', left.length === 0, left);
  ok('內部 id u_longhaul 保留（舊存檔不受影響）', UNIFORMS.some((u) => u.id === 'u_longhaul'));
  ok('舊存檔穿著 u_longhaul 仍可讀回', migrateSave({ ...defaultSave(), owned: ['u_navy', 'u_longhaul'], uniform: 'u_longhaul' }).uniform === 'u_longhaul');
}

console.log(`\nSUMMARY ${fail === 0 ? 'ALL PASS' : fail + ' FAIL'}`);
process.exit(fail ? 1 : 0);
