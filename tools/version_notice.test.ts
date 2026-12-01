// 版本號與更新公告單元測試：
// npx esbuild tools/version_notice.test.ts --bundle --platform=node --loader:.png=empty | node
import { APP_VERSION, CHANNEL, channelOf, VERSION_TEXT } from '../src/version';
import { CHANGELOG, visibleChangelog, currentEntry } from '../src/changelog';
import { decideNotice, isReturningPlayer, SEEN_KEY } from '../src/notice';

let fail = 0;
const ok = (n: string, c: boolean, info = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (info ? '  ' + info : '')); if (!c) fail++; };

// --- 版本號 ---
ok('版本號格式為 semver（可含 -beta.N）', /^\d+\.\d+\.\d+(-beta\.\d+)?$/.test(APP_VERSION), APP_VERSION);
ok('顯示文字為 v + 版本號', VERSION_TEXT === `v${APP_VERSION}`);
ok('版本規則只允許 x.y.z 或 x.y.z-beta.N（所有歷史紀錄）', CHANGELOG.every((e) => /^\d+\.\d+\.\d+(-beta\.\d+)?$/.test(e.version)));
ok('帶 -beta 為測試版、否則為正式版', channelOf('6.0.0-beta.1') === 'beta' && channelOf('5.1.0') === 'stable' && channelOf('6.0.0') === 'stable');
ok('版本通道與版本號一致', CHANNEL === channelOf(APP_VERSION), CHANNEL);
ok('6.0.0 正式版紀錄存在且為正式版', currentEntry('6.0.0')?.channel === 'stable');

// --- 更新紀錄 ---
ok('目前版本有對應的更新紀錄', !!currentEntry(), APP_VERSION);
ok('版本號不重複', new Set(CHANGELOG.map((e) => e.version)).size === CHANGELOG.length);
ok('每版 2～5 項重點', CHANGELOG.every((e) => e.items.length >= 2 && e.items.length <= 5));
ok('日期格式 YYYY-MM-DD，且新版在前', CHANGELOG.every((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.date)) && CHANGELOG.every((e, i) => i === 0 || e.date <= CHANGELOG[i - 1].date));
ok('每筆紀錄的 channel 與版本號一致', CHANGELOG.every((e) => e.channel === channelOf(e.version)));
ok('正式版只看到正式版紀錄', visibleChangelog('stable').every((e) => e.channel === 'stable') && visibleChangelog('stable').length === CHANGELOG.filter((e) => e.channel === 'stable').length);
ok('測試版看到全部紀錄', visibleChangelog('beta').length === CHANGELOG.length);
const v6Words = ['生氣表情', '擔心與生氣', '男地勤新增', '版本資訊與更新紀錄'];
ok('V5 正式版紀錄不含 V6 內容', visibleChangelog('stable').filter((e) => e.version.startsWith('5.')).every((e) => e.items.every((t) => !v6Words.some((w) => t.includes(w)))));
ok('正式版看不到測試版號', visibleChangelog('stable').every((e) => !e.version.includes('beta')));
ok('正式版 5.1.0 的公告是 V5.1 內容', currentEntry('5.1.0')?.channel === 'stable' && currentEntry('5.1.0')!.items.some((t) => t.includes('登機門告示牌')));

// --- 公告顯示策略 ---
const veteran = { flights: 3, tutorialSeen: true };
const fresh = { flights: 0, tutorialSeen: false };
const v = '6.0.0-beta.1';
ok('新玩家（沒有存檔）不彈公告，直接記為已讀', decideNotice({ hadSave: false, save: fresh, seen: null, version: v, hasEntry: true }) === 'mark');
ok('有存檔但還沒玩過也沒看教學，視為新玩家', decideNotice({ hadSave: true, save: fresh, seen: null, version: v, hasEntry: true }) === 'mark');
ok('老玩家第一次開新版本：顯示公告', decideNotice({ hadSave: true, save: veteran, seen: null, version: v, hasEntry: true }) === 'show');
ok('老玩家跨版本（已讀舊版）：顯示公告', decideNotice({ hadSave: true, save: veteran, seen: '5.1.0', version: v, hasEntry: true }) === 'show');
ok('同版本已讀：不再顯示（重新整理也一樣）', decideNotice({ hadSave: true, save: veteran, seen: v, version: v, hasEntry: true }) === 'none');
ok('只看過教學、還沒玩完一班，也算老玩家', isReturningPlayer(true, { flights: 0, tutorialSeen: true }));
ok('版本沒有更新紀錄時不顯示空白公告，也不記為已讀', decideNotice({ hadSave: true, save: veteran, seen: null, version: '9.9.9', hasEntry: false }) === 'none');
ok('同版號之後補上更新紀錄：老玩家仍會看到', decideNotice({ hadSave: true, save: veteran, seen: null, version: '9.9.9', hasEntry: true }) === 'show');
ok('新玩家在沒有更新紀錄的版本也記為已讀（不打擾教學）', decideNotice({ hadSave: false, save: fresh, seen: null, version: '9.9.9', hasEntry: false }) === 'mark');
ok('正式版與測試版的已讀紀錄分開存放', SEEN_KEY.stable !== SEEN_KEY.beta && !Object.values(SEEN_KEY).includes('fmb_save_v1'));

console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
if (fail) process.exit(1);
