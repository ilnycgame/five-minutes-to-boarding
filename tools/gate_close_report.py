#!/usr/bin/env python3
"""Issue #45：把 pacing_sim.py 的結果整理成各航線的關艙核對頻率、人數、卸載件數、關門後秒數與扣分（Markdown 表格）
用法：python3 tools/gate_close_report.py <sim 結果.json>
- 「關門後秒數」＝延誤秒數－延長登機秒數（關艙面板開著的實際秒數）
- 「關艙造成的扣分」＝合併延誤扣分－只有延長登機時的扣分（＝如果不做關艙核對、直接結算，少扣的分數）
"""
import json, sys, statistics as S
NAMES = ['東京', '首爾', '曼谷', '巴黎', '紐約']
# 寬限（noShow.ts delayGraceS，Iris 2026-12-28）：沒進延長登機 10 秒、進入過延長登機 5 秒
GRACE, OT_GRACE, PER, CAP = 10, 5, 4, 250
pen = lambda s, ot=False: min(CAP, max(0, round((s - (OT_GRACE if ot else GRACE)) * PER)))
def fmt(sec): return f"{int(sec // 60)}:{int(round(sec % 60)):02d}"
data = json.load(open(sys.argv[1]))
res = [r for r in data['results'] if r.get('lagPct', 0) <= 5]
print('| 航線（倒數） | 玩家 | 班數 | 有叫不來的旅客 | 出現關艙面板 | 平均未登機人數（出現時） | 其中未抵達 | 平均卸載件數（出現時） | 關門後平均秒數（出現時） | 關艙造成的扣分（全部班平均） | 平均總分 |')
print('|---|---|---|---|---|---|---|---|---|---|---|')
for persona, xp_ok, label in (('normal', lambda x: x >= 3500, '一般速度'), ('slow', lambda x: x >= 3500, '慢速'), ('normal', lambda x: x < 3500, '一般速度・新手（職級 1）')):
    for d in range(5):
        rs = [r for r in res if r['dest'] == d and r['persona'] == persona and xp_ok(r.get('xp', 3500))]
        if not rs: continue
        n = len(rs); gc = [r for r in rs if r.get('closeRows')]
        extra = [pen(r['delaySec'], r['otSec'] > 0) - pen(r['otSec'], True) for r in rs]
        m = lambda k: f"{S.mean([r[k] for r in gc]):.1f}" if gc else '—'
        close_sec = f"{S.mean([r['delaySec'] - r['otSec'] for r in gc]):.1f}" if gc else '—'
        print(f"| {NAMES[d]}（{fmt(rs[0]['flightSec'])}） | {label} | {n} | {100 * sum(1 for r in rs if r.get('unreachable')) / n:.0f}% | {100 * len(gc) / n:.0f}%（{len(gc)} 班） | {m('closeRows')} | {m('closeMissing')} | {m('closeBags')} | {close_sec} | {S.mean(extra):.0f} | {S.mean([r['score'] for r in rs]):.0f} |")
