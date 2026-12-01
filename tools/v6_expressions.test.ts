// V6 表情切換單元測試：npx esbuild tools/v6_expressions.test.ts --bundle --platform=node --loader:.png=empty | node
import { paxArt, faceOf, PAX_FACES } from '../src/art/expressions';
import { ART } from '../src/art';
import type { Expr } from '../src/types';
let fail = 0; const ok = (n: string, c: boolean, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? ' ' + i : '')); if (!c) fail++; };
const all: Expr[] = ['happy', 'neutral', 'thankful', 'confused', 'anxious', 'angry'];
const bw = 'v5_pax_businesswoman' as const;
ok('商務女 開心／一般／感謝 顯示 V5.1 原圖', (['happy', 'neutral', 'thankful'] as Expr[]).every((e) => paxArt({ sprite: bw, expr: e }) === bw));
ok('商務女 焦急／困惑 顯示擔心圖', (['anxious', 'confused'] as Expr[]).every((e) => paxArt({ sprite: bw, expr: e }) === 'v6_pax_businesswoman_worried'));
ok('商務女 生氣顯示生氣圖', paxArt({ sprite: bw, expr: 'angry' }) === 'v6_pax_businesswoman_angry');
ok('沒有生氣圖時改用擔心圖（備援規則）', (() => { const saved = PAX_FACES[bw]!.angry; delete PAX_FACES[bw]!.angry; const r = paxArt({ sprite: bw, expr: 'angry' }); PAX_FACES[bw]!.angry = saved; return r === 'v6_pax_businesswoman_worried'; })());
ok('沒有表情圖的角色一律顯示原圖', all.every((e) => paxArt({ sprite: 'pax_business', expr: e }) === 'pax_business'));
ok('所有登錄的表情圖都存在於素材表', Object.values(PAX_FACES).every((s) => Object.values(s!).every((k) => k! in ART)));
ok('表情分類', faceOf('angry') === 'angry' && faceOf('anxious') === 'worried' && faceOf('thankful') === 'base');
ok('男地勤電腦姿勢素材存在', 'v6_staff_male_computer' in ART);
console.log(fail ? `\n${fail} FAILED` : '\nALL PASSED');
