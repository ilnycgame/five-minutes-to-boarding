"""把 pacing_sim.py 的結果整理成 Markdown 表格
用法：python3 tools/pacing_report.py <結果 JSON> [<舊版基準 JSON>]
"""
import json, statistics as stx, sys

ROUTES = ['東京', '首爾', '曼谷', '巴黎', '紐約']

def load(p, label=None):
    d = json.load(open(p))
    rs = d['results']
    if label:
        for r in rs: r['label'] = label
    return rs, d['errors']

def pct(a, b): return '—' if not b else f'{100 * a / b:.0f}%'
def mmss(s): s = round(s); return f'{s // 60}:{s % 60:02d}'

def summarize(rs):
    n = len(rs)
    late = [r for r in rs if r['hadLate']]
    nolate = [r for r in rs if not r['hadLate']]
    nt = sum(r['normalTotal'] for r in rs); nb = sum(r['normalBoarded'] for r in rs)
    return {
        'n': n,
        'end': mmss(stx.median(r['endGame'] for r in rs)),
        'remain': mmss(stx.median(r['remain'] for r in rs)),
        'remain_gt120': pct(sum(r['remain'] > 120 for r in rs), n),
        'timeout': pct(sum(r['endReason'] == 'timeout' for r in rs), n),
        'fc': pct(sum(r['finalCalled'] for r in rs), n),
        'fc_early': sum(r['fcReason'] == 'early' for r in rs),
        'late_n': len(late),
        'late_fc_missing': pct(sum(r['finalCalled'] and (r['missingAtFc'] or 0) > 0 for r in late), len(late)),
        'late_no_fc': sum(not r['finalCalled'] for r in late),
        'late_called': pct(sum(r['manualCalls'] > 0 for r in late), len(late)),
        'late_boarded': pct(sum(r['lateFate'] == 'boarded' for r in late), len(late)),
        'late_noshow': pct(sum(r['lateFate'] == 'noShow' for r in late), len(late)),
        'late_arrived_nb': pct(sum(r['lateFate'] == 'arrivedNotBoarded' for r in late), len(late)),
        'nolate_early': f"{sum(r['endReason'] == 'early' for r in nolate)}/{len(nolate)}",
        'stop': sum(r['endReason'] == 'stop' for r in rs),
        'complete': pct(nb, nt),
        'complete_all': pct(sum(r['normalBoarded'] == r['normalTotal'] for r in rs), n),
        'noviol': pct(sum(r['violations'] == 0 for r in rs), n),
        'early': pct(sum(r['earlyBonus'] for r in rs), n),
        'score': f"{stx.mean(r['score'] for r in rs):.0f}",
        'errors': sum(len(r.get('errors', [])) for r in rs),
    }

ROWS = [
    ('班數', 'n'), ('實際結束時間（中位數）', 'end'), ('剩餘時間（中位數）', 'remain'), ('剩 2:00 以上就結束', 'remain_gt120'),
    ('倒數歸零才結束', 'timeout'), ('Final Call 曾出現', 'fc'), ('　其中「場內清空」提早觸發（班）', 'fc_early'),
    ('有遲到旅客的班數', 'late_n'), ('　有遲到旅客且進入 Final Call 時他還沒到（可以再次廣播）', 'late_fc_missing'),
    ('　有遲到旅客卻沒有進入 Final Call（班）', 'late_no_fc'), ('　使用了再次廣播', 'late_called'),
    ('　遲到旅客完成登機', 'late_boarded'), ('　遲到旅客抵達但來不及處理', 'late_arrived_nb'), ('　遲到旅客未抵達（no-show）', 'late_noshow'),
    ('無遲到旅客、正常提早結算', 'nolate_early'), ('玩家按「停止登機」（班）', 'stop'),
    ('正常旅客完成率（人數）', 'complete'), ('正常旅客全部完成的班', 'complete_all'), ('零違規', 'noviol'),
    ('提前完成（有提前完成獎勵）', 'early'), ('平均分數', 'score'), ('頁面錯誤', 'errors'),
]

def table(groups):
    heads = list(groups)
    sums = {h: summarize(groups[h]) for h in heads}
    out = ['| 項目 | ' + ' | '.join(heads) + ' |', '|---|' + '---|' * len(heads)]
    for label, k in ROWS:
        out.append(f'| {label} | ' + ' | '.join(str(sums[h][k]) for h in heads) + ' |')
    return '\n'.join(out)

def main():
    """參數：<比較 JSON（統一 5:00／4:00／3:30）> <舊版基準 JSON> <依航線最終設定 JSON> [<舊版慢速 JSON>]"""
    load_ok = lambda p: [r for r in load(p)[0] if r.get('lagPct', 0) <= 5]  # 排除畫面卡頓超過 5% 的班（遊戲時鐘變慢、結果偏樂觀）
    comp, old, route = load_ok(sys.argv[1]), load_ok(sys.argv[2]), load_ok(sys.argv[3])
    old_slow = load_ok(sys.argv[4]) if len(sys.argv) > 4 else []
    nm = lambda rs, persona='normal', pred=lambda r: True: [r for r in rs if r['persona'] == persona and pred(r)]
    f = lambda sec: (lambda r: r['fsec'] == sec)
    print('### 一般速度玩家（全部航線，職級 1 與 4）\n')
    print(table({'舊版 v6.1.0-beta.1（5:00）': nm(old), '統一 5:00': nm(comp, pred=f(300)), '統一 4:00': nm(comp, pred=f(240)), '統一 3:30': nm(comp, pred=f(210)), '**依航線（本版）**': nm(route)}))
    print('\n### 慢速玩家（反應時間 ×1.6，職級 4）\n')
    g = {}
    if old_slow: g['舊版（5:00）'] = nm(old_slow, 'slow')
    g.update({'統一 4:00': nm(comp, 'slow', f(240)), '統一 3:30': nm(comp, 'slow', f(210)), '**依航線（本版）**': nm(route, 'slow')})
    print(table(g))
    print('\n### 各航線：剩餘時間中位數／倒數歸零比例／正常旅客完成率\n')
    sets = [('舊版 5:00', nm(old)), ('統一 4:00', nm(comp, pred=f(240))), ('統一 3:30', nm(comp, pred=f(210))), ('依航線（本版）', nm(route))]
    if old_slow: sets.append(('慢速・舊版 5:00', nm(old_slow, 'slow')))
    sets.append(('慢速・依航線（本版）', nm(route, 'slow')))
    print('| 航線（本版倒數） | ' + ' | '.join(n for n, _ in sets) + ' |'); print('|---|' + '---|' * len(sets))
    secs = {0: '3:30', 1: '4:00', 2: '4:00', 3: '5:00', 4: '5:00'}
    for d, name in enumerate(ROUTES):
        cells = []
        for _, rs in sets:
            x = [r for r in rs if r['dest'] == d]
            if not x: cells.append('—'); continue
            nt = sum(r['normalTotal'] for r in x); nb = sum(r['normalBoarded'] for r in x)
            cells.append(f"{mmss(stx.median(r['remain'] for r in x))}／{pct(sum(r['endReason'] == 'timeout' for r in x), len(x))}／{pct(nb, nt)}（{len(x)}）")
        print(f'| {name}（{secs[d]}） | ' + ' | '.join(cells) + ' |')
    print('\n### 職級 1（東京、首爾、曼谷；遲到旅客剛解鎖）剩餘時間中位數\n')
    low = [('舊版 5:00', nm(old)), ('統一 3:30', nm(comp, pred=f(210))), ('統一 4:00', nm(comp, pred=f(240))), ('依航線（本版）', nm(route))]
    print('| 航線 | ' + ' | '.join(n for n, _ in low) + ' |'); print('|---|' + '---|' * len(low))
    for d in range(3):
        cells = []
        for _, rs in low:
            x = [r for r in rs if r['dest'] == d and r['xp'] < 1000]
            cells.append(f"{mmss(stx.median(r['remain'] for r in x))}（{len(x)}）" if x else '—')
        print(f'| {ROUTES[d]} | ' + ' | '.join(cells) + ' |')
    n_all = sum(len(load(p)[0]) for p in sys.argv[1:]); n_ok = len(comp) + len(old) + len(route) + len(old_slow)
    print(f'\n共 {n_all} 班模擬，排除畫面卡頓超過 5% 的 {n_all - n_ok} 班後採用 {n_ok} 班。')

main()
