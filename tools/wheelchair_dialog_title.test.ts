// 輪椅旅客對話稱呼：阿公造型要用「爺爺」，奶奶造型要用「奶奶」
// npx esbuild tools/wheelchair_dialog_title.test.ts --bundle --platform=node --loader:.png=empty | node
import { getDialog } from '../src/dialogs';
import type { Pax } from '../src/types';

let fail = 0;
const ok = (n: string, c: boolean, info: unknown = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (info !== '' ? '  ' + JSON.stringify(info) : '')); if (!c) fail++; };
const pax = (o: Partial<Pax>) => ({ id: 1, name: '', kind: 'elder', sprite: 'pax_special', issue: 'wheelchair', ...o } as unknown as Pax);
const text = (p: Pax) => { const d = getDialog(p, { groupOpen: true, group: 1 }); return [d.line, ...d.options.flatMap((x) => [x.text, x.reply])].join('｜'); };

for (const name of ['王阿公', '李爺爺', '吳阿公']) {
  const t = text(pax({ name, sprite: 'v5_pax_accessibility' }));
  ok('輪椅阿公「' + name + '」對話稱呼為爺爺，不含奶奶／阿嬤', t.includes('爺爺') && !/奶奶|阿嬤/.test(t), t);
}
{
  const t = text(pax({ name: '測試旅客', sprite: 'v5_pax_accessibility' }));
  ok('v5_pax_accessibility 造型一律稱呼爺爺', t.includes('爺爺') && !/奶奶|阿嬤/.test(t), t);
}
for (const name of ['林奶奶', '張奶奶', '黃阿嬤']) {
  const t = text(pax({ name, sprite: 'pax_special' }));
  ok('輪椅奶奶「' + name + '」對話仍稱呼奶奶', t.includes('奶奶') && !/爺爺/.test(t), t);
}
{
  const t = text(pax({ name: '陳阿嬤', sprite: 'pax_special', featured: 'grandma' } as Partial<Pax>));
  ok('今日故事陳阿嬤維持原本的阿嬤對話', t.includes('阿嬤別擔心'), t);
}
console.log(fail ? fail + ' FAILED' : 'ALL PASSED');
process.exit(fail ? 1 : 0);
