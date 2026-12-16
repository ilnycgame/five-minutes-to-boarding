#!/usr/bin/env python3
"""Issue #45 平衡方案比較：職級 3、一般速度、紐約以外航線
用法：python3 tools/balance_report.py 名稱=結果.json[,結果2.json] ...
指標：
- 進關艙面板：停止登機後還有未登機旅客
- 實際拉行李：關艙時至少卸下 1 件托運
- 平均剩餘時間：停止登機時倒數還剩幾秒（遊戲秒；提前結束才會有）
- 提前結束：場內清空、提早停止登機
"""
import json, sys, statistics as S
NAMES = ['東京', '首爾', '曼谷', '巴黎', '紐約']
print('| 方案 | 班數 | 進關艙面板 | 實際拉行李 | 平均剩餘時間（遊戲秒） | 提前結束 | 倒數歸零 | 延長登機到上限 | 正常旅客完成率 | 平均延誤扣分 | 平均總分 |')
print('|---|---|---|---|---|---|---|---|---|---|---|')
per_route = []
for arg in sys.argv[1:]:
    name, files = arg.split('=', 1)
    rs = []
    for f in files.split(','):
        rs += [r for r in json.load(open(f))['results'] if r['dest'] < 4 and r['persona'] == 'normal' and r.get('xp', 3500) >= 3500 and r.get('lagPct', 0) <= 5]
    n = len(rs)
    pct = lambda c: f"{100 * c / n:.0f}%（{c}）"
    print(f"| {name} | {n} | {pct(sum(1 for r in rs if r['closeRows']))} | {pct(sum(1 for r in rs if r['closeBags']))} | {S.mean(r['remain'] for r in rs):.0f} | {pct(sum(1 for r in rs if r['endReason'] != 'timeout' and not r['reachedZero']))} | {pct(sum(1 for r in rs if r['reachedZero']))} | {pct(sum(1 for r in rs if r['otSec'] >= 29.9))} | {100 * sum(r['normalBoarded'] for r in rs) / max(1, sum(r['normalTotal'] for r in rs)):.0f}% | {S.mean(r['delayPenalty'] for r in rs):.0f} | {S.mean(r['score'] for r in rs):.0f} |")
    for d in range(4):
        x = [r for r in rs if r['dest'] == d]
        if x: per_route.append((name, NAMES[d], len(x), sum(1 for r in x if r['closeBags']), S.mean(r['remain'] for r in x)))
print('\n| 方案 | 航線 | 班數 | 實際拉行李 | 平均剩餘時間（遊戲秒） |')
print('|---|---|---|---|---|')
for name, city, n, off, rem in per_route:
    print(f"| {name} | {city} | {n} | {off}/{n} | {rem:.0f} |")
