#!/usr/bin/env python3
"""Issue #40：把 pacing_sim.py 的結果整理成各航線的倒數歸零比例、延長登機與延誤秒數（Markdown 表格）
用法：python3 tools/overtime_report.py <sim 結果.json> [<另一份.json> ...]
"""
import json, sys, statistics as S
NAMES = ['東京', '首爾', '曼谷', '巴黎', '紐約']
def fmt(sec): return f"{int(sec // 60)}:{int(round(sec % 60)):02d}"
rows = []
for path in sys.argv[1:]:
    data = json.load(open(path))
    res = [r for r in data['results'] if r.get('lagPct', 0) <= 5 and r.get('xp', 3500) >= 3500]
    for persona in ('normal', 'slow'):
        for d in range(5):
            rs = [r for r in res if r['dest'] == d and r['persona'] == persona]
            if not rs: continue
            n = len(rs)
            zero = sum(r['reachedZero'] for r in rs); ot = [r for r in rs if r['overtime']]
            rows.append({
                'route': f"{NAMES[d]}（{fmt(rs[0]['flightSec'] if not rs[0]['fsec'] else rs[0]['fsec'])}）", 'persona': '一般速度' if persona == 'normal' else '慢速', 'n': n,
                'zero': f"{100 * zero / n:.0f}%", 'ot': f"{100 * len(ot) / n:.0f}%",
                'otSec': f"{S.mean([r['otSec'] for r in ot]):.1f}" if ot else '—',
                'delayAll': f"{S.mean([r['delaySec'] for r in rs]):.1f}",
                'penalty': f"{S.mean([r['delayPenalty'] for r in rs]):.0f}",
                'cap': f"{100 * sum(1 for r in ot if r['otSec'] >= 29.9) / n:.0f}%",
                'rebooked': f"{S.mean([r['rebooked'] for r in rs]):.1f}",
                'done': f"{100 * sum(r['normalBoarded'] for r in rs) / max(1, sum(r['normalTotal'] for r in rs)):.0f}%",
                'src': path.split('/')[-1],
            })
print('| 航線（倒數） | 玩家 | 班數 | 倒數歸零 | 進入延長登機 | 延長登機平均秒數 | 平均延誤秒數（全部班） | 平均延誤扣分 | 延長到 30 秒上限 | 平均改搭下一班 | 正常旅客完成率 |')
print('|---|---|---|---|---|---|---|---|---|---|---|')
for r in rows:
    print(f"| {r['route']} | {r['persona']} | {r['n']} | {r['zero']} | {r['ot']} | {r['otSec']} | {r['delayAll']} | {r['penalty']} | {r['cap']} | {r['rebooked']} | {r['done']} |")
