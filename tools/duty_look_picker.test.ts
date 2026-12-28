// 「今日執勤報到」換裝視窗（取代 PR #78 的執勤形象快選列）＋「第一天上班」女／男地勤切換 單元測試
// 跑法：npx esbuild tools/duty_look_picker.test.ts --bundle --platform=node --loader:.png=empty | node
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, join } from 'node:path';
import {
  CHECKIN_SESSION_KEY, buyCheckinUniform, checkinUniformCards, markCheckinSession, ownsUniform, pickCheckinUniform, pickStaff,
  readCheckinSession, resetCheckinSessionForTest, shouldAutoOpenCheckin, shownCheckinUniform,
} from '../src/dutyLook';
import { UNIFORMS, getUniformDef } from '../src/uniforms';
import { defaultSave, migrateSave } from '../src/save';

let fail = 0;
const ok = (name: string, cond: boolean, info?: unknown) => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ' ' + JSON.stringify(info)}`);
  if (!cond) fail++;
};
const root = process.cwd();
const read = (p: string) => readFileSync(resolve(root, p), 'utf8');

// 1. 制服擁有判定與制服格
{
  const s0 = defaultSave();
  ok('新存檔只擁有預設 u_navy', ownsUniform(s0, 'u_navy') && !ownsUniform(s0, 'u_summer') && !ownsUniform(s0, 'u_longhaul') && !ownsUniform(s0, 'u_vintage'));
  ok('無效制服 id 視為未擁有', !ownsUniform({ owned: ['u_mint'] }, 'u_mint') && !ownsUniform(s0, 'nope'));
  const cards = checkinUniformCards({ ...s0, coins: 250 }, null);
  ok('制服格列出 4 套，順序同 UNIFORMS', cards.length === 4 && cards.map((c) => c.id).join(',') === UNIFORMS.map((u) => u.id).join(','), cards);
  ok('價格：u_navy 免費、u_summer 200、u_longhaul 300、u_vintage 300', cards.map((c) => c.cost).join(',') === '0,200,300,300', cards.map((c) => c.cost));
  ok('新存檔：u_navy 穿戴中且已擁有，其餘 3 套未擁有、沒有試穿', cards[0].owned && cards[0].equipped && cards.slice(1).every((c) => !c.owned && !c.equipped && !c.trying), cards);
  ok('250 幣：買得起 u_summer（200），買不起 u_longhaul／u_vintage（300）', cards[1].affordable && !cards[2].affordable && !cards[3].affordable, cards.map((c) => c.affordable));
  const odd = checkinUniformCards({ owned: ['u_navy'], uniform: 'u_vintage', coins: 0 }, null);
  ok('存檔 uniform 指向未擁有款式時，制服格顯示 u_navy 穿戴中', odd[0].equipped && !odd[3].equipped, odd);
}

// 2. 點制服：已解鎖＝立刻穿上；未解鎖＝只試穿（存檔不變、不扣幣）
{
  const s = { ...defaultSave(), coins: 250, owned: ['u_navy', 's_day', 'u_summer'], uniform: 'u_navy' };
  const r1 = pickCheckinUniform(s, 'u_summer');
  ok('點已擁有的夏季短袖款：立刻穿上（equipped），沒有試穿', r1.status === 'equipped' && r1.save.uniform === 'u_summer' && r1.preview === null, r1);
  ok('換穿不改遊戲幣、不改已擁有清單', r1.save.coins === 250 && r1.save.owned.join(',') === s.owned.join(','), r1.save);
  const r2 = pickCheckinUniform(r1.save, 'u_summer');
  ok('再點穿戴中的制服：already_equipped、存檔不變', r2.status === 'already_equipped' && r2.save === r1.save && r2.preview === null, r2);
  const r3 = pickCheckinUniform(r1.save, 'u_longhaul');
  ok('點未解鎖的冬季大衣款：只試穿（preview），存檔物件完全不變', r3.status === 'preview' && r3.preview === 'u_longhaul' && r3.save === r1.save, r3);
  ok('試穿不扣遊戲幣、不加入 owned、不改穿著', r1.save.coins === 250 && !r1.save.owned.includes('u_longhaul') && r1.save.uniform === 'u_summer');
  ok('試穿中：視窗顯示冬季大衣款', shownCheckinUniform(r1.save, r3.preview) === 'u_longhaul');
  const cards = checkinUniformCards(r1.save, r3.preview);
  ok('試穿中：冬季大衣款標記 trying、夏季短袖款仍是穿戴中', cards[2].trying && !cards[2].equipped && cards[1].equipped, cards);
  // 沒有購買就確認／關閉：試穿只存在視窗狀態，丟掉後顯示回到原本穿著的款式
  ok('沒購買就確認／關閉（preview 丟掉）：還原成原本穿著的夏季短袖款', shownCheckinUniform(r1.save, null) === 'u_summer');
  // 試穿中點另一套已擁有的 → 直接穿上，試穿清掉
  const r4 = pickCheckinUniform(r1.save, 'u_navy');
  ok('試穿中點已擁有的海軍藍：穿上並清掉試穿', r4.status === 'equipped' && r4.preview === null && r4.save.uniform === 'u_navy', r4);
  const r5 = pickCheckinUniform(s, 'u_mint');
  ok('無效 id：invalid，存檔不變、沒有試穿', r5.status === 'invalid' && r5.save === s && r5.preview === null, r5);
  ok('shownCheckinUniform：preview 是已擁有款時不當作試穿，顯示存檔穿著', shownCheckinUniform(r1.save, 'u_navy') === 'u_summer');
  ok('shownCheckinUniform：無效 preview 顯示存檔穿著', shownCheckinUniform(r1.save, 'u_mint') === 'u_summer');
  const back = migrateSave(JSON.parse(JSON.stringify(r1.save)));
  ok('換穿後寫入再讀回，制服仍是夏季短袖款', back.uniform === 'u_summer', back.uniform);
}

// 3. 購買：按「購買」才扣幣（沿用 purchaseOrEquipUniform）；幣不足不能買
{
  const s = { ...defaultSave(), coins: 320, owned: ['u_navy', 's_day'], uniform: 'u_navy' };
  const r = buyCheckinUniform(s, 'u_longhaul');
  ok('320 幣購買冬季大衣款：扣 300、加入 owned、立刻穿上', r.status === 'purchased' && r.save.coins === 20 && r.save.owned.includes('u_longhaul') && r.save.uniform === 'u_longhaul', r);
  ok('購買不改原本的存檔物件', s.coins === 320 && !s.owned.includes('u_longhaul'));
  const poor = buyCheckinUniform(r.save, 'u_vintage');
  ok('20 幣購買復古航空風：insufficient_coins，存檔不變', poor.status === 'insufficient_coins' && poor.save === r.save && poor.save.coins === 20, poor);
  ok('20 幣時制服格標示復古航空風買不起', !checkinUniformCards(r.save, 'u_vintage')[3].affordable);
  const again = buyCheckinUniform(r.save, 'u_longhaul');
  ok('已擁有再按購買：不會重複扣幣', again.status === 'already_equipped' && again.save.coins === 20, again);
  const exact = buyCheckinUniform({ ...s, coins: 200 }, 'u_summer');
  ok('剛好 200 幣可購買夏季短袖款，餘額歸 0', exact.status === 'purchased' && exact.save.coins === 0, exact);
}

// 4. 女／男地勤切換（第一天上班與報到視窗共用）
{
  const s = defaultSave();
  ok('新存檔預設女地勤', s.staff === 'f');
  const m = pickStaff(s, 'm');
  ok('切換為男地勤', m.staff === 'm' && m !== s);
  ok('切換地勤不改其他欄位', JSON.stringify({ ...m, staff: 'f' }) === JSON.stringify(s));
  ok('點目前的地勤：存檔不變', pickStaff(m, 'm') === m);
  ok('無效值：存檔不變', pickStaff(s, 'x' as any) === s);
  ok('切換後寫入再讀回，仍是男地勤', migrateSave(JSON.parse(JSON.stringify(m))).staff === 'm');
  // 性別切換保留：試穿中切換性別，再丟掉試穿，性別仍是最後選的
  const tried = pickCheckinUniform(m, 'u_vintage');
  ok('試穿中切換性別後關閉：性別保留男地勤、制服還原', pickStaff(tried.save, 'm').staff === 'm' && shownCheckinUniform(tried.save, null) === 'u_navy');
}

// 5. 每個工作階段只自動彈一次；第一天上班之後不彈；更新公告開著不彈
{
  ok('自動彈出：本階段還沒彈過、沒有公告 → 彈', shouldAutoOpenCheckin({ session: null, noticeOpen: false }));
  ok('本階段已彈過 → 不彈', !shouldAutoOpenCheckin({ session: 'shown', noticeOpen: false }));
  ok('本階段剛完成／跳過第一天上班 → 不彈', !shouldAutoOpenCheckin({ session: 'tutorial', noticeOpen: false }));
  ok('更新公告還開著 → 先不彈', !shouldAutoOpenCheckin({ session: null, noticeOpen: true }));
  // Node 沒有 sessionStorage：退回模組變數
  resetCheckinSessionForTest();
  ok('沒有 sessionStorage 時：一開始沒有記錄', readCheckinSession() === null);
  markCheckinSession('shown');
  ok('沒有 sessionStorage 時：記錄在模組變數（同一次載入有效）', readCheckinSession() === 'shown');
  // 模擬瀏覽器 sessionStorage
  const store = new Map<string, string>();
  (globalThis as any).sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, String(v)); }, removeItem: (k: string) => { store.delete(k); } };
  resetCheckinSessionForTest();
  ok('有 sessionStorage：清掉後沒有記錄', readCheckinSession() === null && !store.has(CHECKIN_SESSION_KEY));
  markCheckinSession('tutorial');
  ok('有 sessionStorage：寫入 fmb_duty_checkin_session＝tutorial', store.get(CHECKIN_SESSION_KEY) === 'tutorial' && readCheckinSession() === 'tutorial');
  store.set(CHECKIN_SESSION_KEY, 'shown');
  ok('有 sessionStorage：以 sessionStorage 為準（同分頁重新整理後仍記得）', readCheckinSession() === 'shown');
  store.set(CHECKIN_SESSION_KEY, 'garbage');
  resetCheckinSessionForTest(); store.set(CHECKIN_SESSION_KEY, 'garbage');
  ok('sessionStorage 內是無法辨識的值：視為沒有記錄', readCheckinSession() === null);
  ok('session key 不是遊戲存檔 key（不寫入 fmb_save_v1）', CHECKIN_SESSION_KEY === 'fmb_duty_checkin_session');
  delete (globalThis as any).sessionStorage; resetCheckinSessionForTest();
}

// 6. 畫面接線（靜態檢查）
{
  const menus = read('src/screens/Menus.tsx');
  const app = read('src/App.tsx');
  const css = read('src/styles.css');
  const fs = menus.slice(menus.indexOf('export function FlightSelect'), menus.indexOf('/** 小鎖頭'));
  ok('FlightSelect 不再有執勤形象快選列 DutyLookBar', !menus.includes('DutyLookBar') && !fs.includes('duty-look'));
  ok('Menus.tsx 沒有手機快選列的過時註解', !/快選列|執勤形象快選/.test(menus.replace('取代 PR #78 的執勤形象快選列', '')), menus.match(/.*快選.*/g));
  ok('styles.css 沒有快選列樣式（.duty-look／.dl-*／.sel-left）', !/\.duty-look|\.dl-[a-z]|\.sel-left/.test(css));
  ok('FlightSelect 自動彈窗以 shouldAutoOpenCheckin＋readCheckinSession 判斷', fs.includes('shouldAutoOpenCheckin({ session: readCheckinSession(), noticeOpen: holdCheckin })'));
  ok('第一次彈出時記錄 markCheckinSession(\'shown\')', fs.includes("markCheckinSession('shown')"));
  ok('FlightSelect 渲染「今日執勤報到」視窗', fs.includes('<DutyCheckinDialog save={save} setSave={setSave} rank={r} onClose={() => setCheckin(false)} />'));
  ok('頂列有常駐的頭像入口（重用 StaffImg、點了 setCheckin(true)）', /className="ck-entry"[\s\S]*?<StaffImg g=\{save\.staff\} uniform=\{equippedUni\}[\s\S]*?setCheckin\(true\)/.test(fs) || /setCheckin\(true\)[\s\S]*?<StaffImg g=\{save\.staff\} uniform=\{equippedUni\}/.test(fs));
  const dlg = menus.slice(menus.indexOf('function DutyCheckinDialog'), menus.indexOf('// ================= 我的地勤 ================='));
  ok('視窗標題「今日執勤報到」、唯一確認按鈕「確認報到，去選航班」', dlg.includes('今日執勤報到') && dlg.includes('確認報到，去選航班') && (dlg.match(/u-start/g) || []).length === 1);
  ok('視窗有女地勤／男地勤切換與 4 套制服格', dlg.includes('data-ck-staff={g}') && dlg.includes("'女地勤' : '男地勤'") && dlg.includes('data-ck-uniform={c.id}'));
  ok('購買走 buyCheckinUniform（purchaseOrEquipUniform），試穿走 pickCheckinUniform', dlg.includes('buyCheckinUniform(save, trying.id)') && dlg.includes('pickCheckinUniform(save, id)'));
  ok('幣不足時購買按鈕 disabled', dlg.includes('disabled={!trying.affordable}'));
  ok('試穿只放在元件狀態（preview），不寫入存檔', dlg.includes('useState<string | null>(null)') && !/setSave\([^)]*preview/.test(dlg));
  ok('視窗使用焦點鎖定、Esc 關閉', dlg.includes('useFocusTrap(box)') && dlg.includes("e.key === 'Escape'"));
  ok('App：跳過與完成第一天上班都記錄 tutorial，本階段不彈', /const skipTutorial = \(\) => \{[^}]*markCheckinSession\('tutorial'\)/.test(app) && /const tutorialComplete = \(\) => \{[^}]*markCheckinSession\('tutorial'\)/.test(app));
  ok('App：更新公告未關閉時 holdCheckin', app.includes('holdCheckin={!!notice}'));
  ok('App：更新公告仍只在首頁顯示', app.includes("{screen === 'home' && notice && !intro && <ChangelogDialog"));
  ok('App 的 setSave 會同步 writeSave', /const setSave = useCallback\(\(n: Save\) => \{ setSaveState\(n\); writeSave\(n\); \}/.test(app));
  const tut = menus.slice(menus.indexOf('export function TutorialIntro'));
  ok('TutorialIntro 仍有女／男地勤切換（onPickStaff）', /onPickStaff: \(staff: 'f' \| 'm'\) => void/.test(tut) && /\{!confirm \? \(<>[\s\S]*data-tut-staff=\{g\}[\s\S]*開始第一天上班/.test(tut));
  ok('App 將 onPickStaff 接到 setSave 並保存', app.includes('onPickStaff={(staff) => setSave(pickStaff(save, staff))}'));
  const staff = menus.slice(menus.indexOf('export function Staff('), menus.indexOf('// ================= 航班紀錄'));
  ok('「我的地勤 → 制服」照舊（purchaseOrEquipUniform、試穿 previewUni）', staff.includes('purchaseOrEquipUniform(save, id)') && staff.includes('setPreviewUni') && staff.includes('data-uniform-btn={u.id}'));
  ok('CSS：手機報到視窗按鈕觸控高度用 var(--tap)', css.includes('.m960 .ck-g { height: var(--tap);') && css.includes('.m960 .ck-confirm { min-height: var(--tap);'));
  ok('CSS：制服格可捲動', /\.ck-unis \{[^}]*overflow-y: auto/.test(css));
}

// 7. 制服名稱：u_longhaul 顯示「冬季大衣款」（內部 id 不變）
{
  const lh = getUniformDef('u_longhaul');
  ok('u_longhaul 顯示「冬季大衣款」、300 幣', lh.id === 'u_longhaul' && lh.name === '冬季大衣款' && lh.cost === 300, lh);
  ok('u_longhaul 說明不再提長程／跨洋航線', !/長程|跨洋/.test(lh.desc), lh.desc);
  const files: string[] = [];
  const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(ts|tsx|css|json|html)$/.test(f)) files.push(p); } };
  walk(resolve(root, 'src'));
  const left = files.filter((f) => readFileSync(f, 'utf8').includes('長程線大衣'));
  ok('src/ 內不再有「長程線大衣」', left.length === 0, left);
  ok('舊存檔穿著 u_longhaul 仍可讀回', migrateSave({ ...defaultSave(), owned: ['u_navy', 'u_longhaul'], uniform: 'u_longhaul' }).uniform === 'u_longhaul');
}

console.log(`\nSUMMARY ${fail === 0 ? 'ALL PASS' : fail + ' FAIL'}`);
process.exit(fail ? 1 : 0);
