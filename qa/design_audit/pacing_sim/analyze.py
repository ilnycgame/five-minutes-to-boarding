import json, os, statistics as S
D = ['東京', '首爾', '曼谷', '巴黎', '紐約']
CFG = [('base', '現況'), ('late20', '晚到 20%'), ('late35', '晚到 35%'), ('fc75', '最後登機 75%')]
def m(xs): return round(S.mean(xs), 1) if xs else None
rows = []
for upg, ul in (('0', 'Lv.0'), ('full', '設備全滿')):
    for c, cl in CFG:
        f = f'qa/design_audit/pacing_sim/{c}_{upg}.json'
        if not os.path.exists(f): continue
        R = json.load(open(f))['results']
        for d in range(5):
            r = [x for x in R if x['dest'] == d]
            if not r: continue
            rows.append(dict(upg=ul, cfg=cl, dest=D[d], n=len(r),
                remain=m([x['remain'] for x in r]),
                idleBack=m([x['idleBackGame'] for x in r]),
                idle=m([x['idleGame'] for x in r]),
                endPct=m([100 * x['endGame'] / x['totalGame'] for x in r]),
                ot=round(100 * sum(x['overtime'] for x in r) / len(r)),
                fcPct=m([100 * x['fcGame'] / x['totalGame'] for x in r if x['fcGame'] is not None]),
                done=round(100 * sum(x['normalBoarded'] for x in r) / max(1, sum(x['normalTotal'] for x in r))),
                reb=sum(x['rebooked'] for x in r), viol=m([x['violations'] for x in r]),
                err=sum(len(x['errors']) for x in r)))
json.dump(rows, open('qa/design_audit/pacing_sim/summary.json', 'w'), ensure_ascii=False, indent=1)
print(f"{'設備':6}{'設定':10}{'航線':4} n  剩餘秒 後段空場 全程空場 結束% 延長% 最後登機% 完成% 改搭 違規 錯誤")
for x in rows:
    print(f"{x['upg']:6}{x['cfg']:10}{x['dest']:4}{x['n']:2} {x['remain']:6} {x['idleBack']:7} {x['idle']:7} {x['endPct']:5} {x['ot']:4} {x['fcPct']} {x['done']:4} {x['reb']:3} {x['viol']} {x['err']}")
