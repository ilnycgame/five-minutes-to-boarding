#!/usr/bin/env python3
"""香港 HKG「趕轉機的急驚風商務哥」（transferRush，第二批新航線 PR 2）瀏覽器情境測試
用法：npx vite build && python tools/transfer_rush_playwright.py dist/index.html <截圖資料夾>
- 存檔為 Lv.1、香港 0 班 → 商務哥必出；把他移到櫃檯，走「與旅客對話 → 掃描 → 事件卡」的實際流程。
- 568×320（主要）、844×390、1280×720：事件卡（標題、描述、台詞、三個選項）完整顯示在畫面內、不用捲動、選項不互相重疊、點得到。
- 三個選項各走一次：督導優先通道（4 秒，陪同登機，妥善處理 +1）、現場核對（妥善處理 +1）、
  「安撫，請他照常排隊」（回候機區、不計入妥善處理；強制觸發再次催促，確認用現有對話泡泡顯示）。
截圖只寫到指定資料夾（請放 repo 外，例如 /workspace/fmbt-hkg-pr2-shots/），不要 commit。
"""
import asyncio, os, sys, json
from playwright.async_api import async_playwright

FILE = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else 'dist/index.html')
OUT = (sys.argv[2] if len(sys.argv) > 2 else '/workspace/fmbt-hkg-pr2-shots').rstrip('/') + '/'
os.makedirs(OUT, exist_ok=True)
CHROME = '/usr/bin/google-chrome'
P = F = 0
async def pass_checkin(pg):
    """「今日執勤報到」（PR #82）：每個工作階段第一次進入選航班會自動彈出，按「確認報到」關掉再繼續。
    進到的是「第一天上班」或舊版建置（沒有這個視窗）時什麼都不做"""
    try: await pg.wait_for_selector('.fids-board, .tut-intro', timeout=3000)
    except Exception: pass
    if await pg.locator('[data-ui="checkin-confirm"]').count():
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(150)

def check(n, c, info=''):
    global P, F
    print(('PASS ' if c else 'FAIL ') + n + ('' if c else '  ' + json.dumps(info, ensure_ascii=False)))
    P += bool(c); F += (not c)

# Lv.1（地勤服務員 xp 250）、香港 0 班 → 商務哥必出
SAVE = {'version': 2, 'xp': 300, 'flights': 3, 'coins': 100, 'tutorialSeen': True, 'tutorial': 'done',
        'strollerTutorial': 'done', 'wheelchairTutorial': 'done', 'records': [], 'best': {}}
TITLE = '趕轉機的商務旅客'
LABELS = ['請督導引導走優先通道分流登機', '現場核對第二段登機證與轉機時間後放行', '安撫，請他照常排隊']
URGE_LINE = '還沒輪到我嗎？我真的會趕不上轉機！'

# 事件卡版面：卡片與每個子元素都在 .frame 與視窗內、選項彼此不重疊、選項中心點得到、卡片不需要捲動
LAYOUT = """() => {
  const f = document.querySelector('.frame').getBoundingClientRect();
  const card = document.querySelector('.evcard2'); if (!card) return null;
  const R = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
  const inside = (r) => r.w > 0 && r.h > 0 && r.l >= f.left - 1 && r.r <= f.right + 1 && r.t >= f.top - 1 && r.b <= f.bottom + 1 && r.b <= innerHeight + 1 && r.r <= innerWidth + 1;
  const parts = ['.ev2-head', '.ev2-title', '.ev2-desc', '.ev2-say', '.ev2-opts', '.ev2-icon img', '.ev2-pax img'];
  const items = {}; for (const s of parts) { const e = card.querySelector(s); items[s] = e ? { ...R(e), inside: inside(R(e)) } : null; }
  const cr = R(card);
  const opts = [...card.querySelectorAll('.ev2-opt')].map((b) => {
    const r = R(b); const hit = document.elementFromPoint(r.l + r.w / 2, r.t + r.h / 2);
    const txt = b.querySelector('.ev-otext');
    const tr = txt ? R(txt) : r;
    return { label: (b.querySelector('b') || {}).textContent, time: (b.querySelector('.ev-time') || {}).textContent || '', ...r,
      inside: inside(r) && r.t >= cr.t - 1 && r.b <= cr.b + 1, hit: !!hit && b.contains(hit),
      textClip: txt ? (txt.scrollWidth > txt.clientWidth + 1 || txt.scrollHeight > txt.clientHeight + 1) : false,
      textInside: tr.l >= r.l - 1 && tr.r <= r.r + 1 && tr.t >= r.t - 1 && tr.b <= r.b + 1 };
  });
  let overlap = false;
  for (let i = 0; i < opts.length; i++) for (let j = i + 1; j < opts.length; j++) {
    const a = opts[i], b = opts[j];
    if (Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1) overlap = true;
  }
  const needScroll = card.scrollHeight > card.clientHeight + 1;
  const iconOk = (() => { const im = card.querySelector('.ev2-icon img'); return !!im && im.complete && im.naturalWidth > 0; })();
  const paxOk = (() => { const im = card.querySelector('.ev2-pax img'); return !!im && im.complete && im.naturalWidth > 0; })();
  return { card: { ...cr, inside: inside(cr) }, items, opts, overlap, needScroll, iconOk, paxOk,
    docOX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 };
}"""

async def open_hkg(b, w, h):
    mob = h <= 430
    ctx = await b.new_context(viewport={'width': w, 'height': h}, is_mobile=mob, has_touch=mob)
    pg = await ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto('file://' + FILE + '?speed=1.001')
    await pg.evaluate("""(s) => { localStorage.clear(); localStorage.setItem('fmb_save_v1', JSON.stringify(s));
      localStorage.setItem('fmb_seen_notice_stable', '9.9.9'); localStorage.setItem('fmb_seen_notice_beta', '9.9.9'); }""", SAVE)
    await pg.reload(); await pg.wait_for_timeout(300)
    if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
    await pg.click('text=開始值勤'); await pass_checkin(pg); await pg.wait_for_timeout(250)
    await pg.locator('.fb-row:has-text("香港")').first.click(); await pg.wait_for_timeout(150)
    await pg.locator('button:has-text("開始登機作業")').click()
    await pg.wait_for_function('() => window.__fmb && window.__fmb.pax && window.__fmb.pax.some(p => p.state === "counter")', timeout=8000)
    return ctx, pg, errs

async def bring_to_counter(pg):
    """把商務哥排到隊伍最前面：櫃檯旅客回到隊伍，下一個 tick 由遊戲本身的 promote() 讓他上櫃檯"""
    info = await pg.evaluate("""() => {
      const g = window.__fmb; const tr = g.pax.filter(p => p.featured === 'transfer_rush');
      if (tr.length !== 1) return { n: tr.length };
      const p = tr[0]; const info = { n: 1, group: p.group, issue: p.issue, patience: Math.round(p.patience), sprite: p.sprite, state: p.state,
        biz: [...g.pax, ...g.late].some(x => x.featured === 'business_trip'), dest: g.pax[0] && g.pax[0].dest };
      g.globals.forEach(x => { x.fired = true; });
      const cur = g.pax.find(x => x.state === 'counter'); if (cur && cur !== p) { cur.state = 'queue'; cur.line = undefined; }
      g.order.set(p.id, -999); return info;
    }""")
    await pg.wait_for_function('() => { const p = window.__fmb.pax.find(x => x.featured === "transfer_rush"); return p && p.state === "counter"; }', timeout=6000)
    await pg.wait_for_timeout(150)
    return info

async def open_event(pg):
    """與旅客對話（選查驗兩段登機證）→ 自動掃描 → 事件卡"""
    await pg.locator('button:has-text("與旅客對話")').click()
    await pg.wait_for_selector('.evcard2.talk', timeout=4000)
    talk_line = await pg.locator('.evcard2.talk .talk-bubble p').inner_text()
    await pg.locator('.evcard2.talk .ev2-opt:has-text("我先幫您確認兩段登機證與轉機時間")').click()
    await pg.wait_for_timeout(120)
    await pg.locator('.evcard2.talk button:has-text("繼續")').click()
    await pg.wait_for_selector('.evcard2:not(.talk) .ev2-title', timeout=6000)
    await pg.wait_for_timeout(250)
    return talk_line

async def state(pg):
    return await pg.evaluate("""() => { const g = window.__fmb; const p = [...g.pax, ...g.late].find(x => x.featured === 'transfer_rush');
      return { t: g.t, rpg: g.rpg, handled: g.transferRushHandled, queued: g.transferRushQueued, pState: p.state, status: p.status, boarded: !!p.boarded,
        snub: !!p.transferSnub, issue: p.issue, urgeAt: p.urgeAt ?? null, returnAt: p.returnAt ?? null, sat: p.sat, patience: p.patience, line: p.line || '', log: g.log.slice(-4), name: p.name }; }""")

async def choose(pg, label):
    before = await state(pg)
    await pg.locator(f'.evcard2 .ev2-opt:has-text("{label}")').click()
    await pg.wait_for_selector('.evcard2 .ev2-result', timeout=4000)
    res = await pg.locator('.evcard2 .ev2-result').inner_text()
    await pg.locator('.evcard2 button:has-text("繼續")').click()
    await pg.wait_for_timeout(200)
    return before, await state(pg), res

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])

        # 1. 版面：568×320（主要）＋ 844×390 ＋ 1280×720
        for w, h in [(568, 320), (844, 390), (1280, 720)]:
            tag = f'{w}x{h}'
            ctx, pg, errs = await open_hkg(b, w, h)
            info = await bring_to_counter(pg)
            check(f'{tag} 香港 Lv.1 第 1 班：商務哥必出 1 位、第 2～3 組、事件 transferRush、耐心 60、商務旅客造型、無「急著出差的商務旅客」',
                  info.get('n') == 1 and info['group'] in (2, 3) and info['issue'] == 'transferRush' and info['patience'] >= 55 and info['sprite'] == 'pax_business' and not info['biz'], info)
            talk_line = await open_event(pg)
            check(f'{tag} 先對話台詞是趕轉機訴求', '轉機只剩 50 分鐘' in talk_line, talk_line)
            title = await pg.locator('.evcard2 .ev2-title').inner_text()
            tagtxt = await pg.locator('.evcard2 .sheet-tag').inner_text()
            labels = await pg.locator('.evcard2 .ev2-opt b').all_inner_texts()
            check(f'{tag} 事件卡標題「{TITLE}」、今日故事標籤', title == TITLE and '趕轉機的急驚風商務哥' in tagtxt, {'title': title, 'tag': tagtxt})
            check(f'{tag} 三個選項文案正確（含「安撫，請他照常排隊」）', sorted(labels) == sorted(LABELS), labels)
            L = await pg.evaluate(LAYOUT)
            if w == 568:
                await pg.screenshot(path=OUT + 'transfer_rush_event_568x320.png')
            else:
                await pg.screenshot(path=OUT + f'transfer_rush_event_{tag}.png')
            check(f'{tag} 事件卡整張在畫面內、不需捲動、無橫向捲軸', L['card']['inside'] and not L['needScroll'] and not L['docOX'], {'card': L['card'], 'needScroll': L['needScroll']})
            bad_parts = {k: v for k, v in L['items'].items() if v is None or not v['inside']}
            check(f'{tag} 標題、描述、旅客台詞、選項區、圖示、旅客立繪都完整在畫面內', not bad_parts, bad_parts)
            check(f'{tag} 事件圖示（沿用 ev_late）與商務哥立繪都有載入', L['iconOk'] and L['paxOk'], {'icon': L['iconOk'], 'pax': L['paxOk']})
            check(f'{tag} 三個選項完整在卡片內、彼此不重疊、文字不被截斷、中心點點得到',
                  len(L['opts']) == 3 and not L['overlap'] and all(o['inside'] and o['hit'] and o['textInside'] and not o['textClip'] for o in L['opts']), L['opts'])
            best = next(o for o in L['opts'] if o['label'] == LABELS[0])
            st = await state(pg)
            check(f'{tag} 最佳解顯示耗時（4 秒經既有 evCost 換算：4×1.6≈6 遊戲秒）', best['time'].strip() == '耗時 6 秒', best['time'])
            check(f'{tag} 版面檢查無程式錯誤', not errs, errs)
            await ctx.close()

        # 2. 互動（568×320）：三個選項各一次
        # 2a 督導優先通道：耗時 4 秒（經 evCost）、陪同登機、妥善處理 +1
        ctx, pg, errs = await open_hkg(b, 568, 320)
        await bring_to_counter(pg); await open_event(pg)
        before, after, res = await choose(pg, LABELS[0])
        dt = (after['t'] - before['t']) / after['rpg']
        check('568x320 督導優先通道：旅客由協助人員陪同登機（referred）', after['boarded'] and after['status'] == 'referred', after)
        check('568x320 督導優先通道：遊戲時間前進約 4×1.6≈6.4 秒（evCost 原值計算）', 6.0 <= dt <= 7.5, dt)
        check('568x320 督導優先通道：妥善處理 +1、請他排隊 0', after['handled'] == 1 and after['queued'] == 0, after)
        check('568x320 督導優先通道：結果文案', '優先通道' in res, res)
        check('568x320 督導優先通道無程式錯誤', not errs, errs)
        await ctx.close()

        # 2b 現場核對：回櫃檯確認（resolve），妥善處理 +1
        ctx, pg, errs = await open_hkg(b, 568, 320)
        await bring_to_counter(pg); await open_event(pg)
        before, after, res = await choose(pg, LABELS[1])
        check('568x320 現場核對：問題已解決、留在櫃檯等確認登機', after['pState'] == 'counter' and after['status'] == 'resolved' and not after['issue'], after)
        check('568x320 現場核對：妥善處理 +1、請他排隊 0', after['handled'] == 1 and after['queued'] == 0, after)
        check('568x320 現場核對無程式錯誤', not errs, errs)
        await ctx.close()

        # 2c 安撫，請他照常排隊：回候機區、不計入妥善處理；強制觸發再次催促
        ctx, pg, errs = await open_hkg(b, 568, 320)
        await bring_to_counter(pg); await open_event(pg)
        before, after, res = await choose(pg, LABELS[2])
        check('568x320 請他照常排隊：旅客回候機區、事件不再開卡、標記 transferSnub', after['pState'] == 'waiting' and not after['issue'] and after['snub'], after)
        check('568x320 請他照常排隊：不計入妥善處理（handled 0），只記 queued 1', after['handled'] == 0 and after['queued'] == 1, after)
        # 25% 是亂數；這裡直接把催促時間設到下一個 tick，驗證畫面行為（機率另由單元測試驗證）。
        # 既有規則（mainHud.speakerId）：同時只顯示一個泡泡、櫃檯旅客有台詞時優先；這裡先清掉櫃檯台詞，驗證候機區泡泡本身的顯示。
        await pg.evaluate("""() => { const g = window.__fmb; const p = g.pax.find(x => x.featured === 'transfer_rush'); p.urgeAt = g.t; p.returnAt = g.t + 30 * g.rpg;
            g.pax.filter(x => x.state === 'counter' || x.state === 'queue').forEach(x => { x.line = undefined; }); }""")
        await pg.wait_for_function('() => { const p = window.__fmb.pax.find(x => x.featured === "transfer_rush"); return p.urgeAt === undefined; }', timeout=4000)
        await pg.wait_for_timeout(200)
        urged = await state(pg)
        check('568x320 再次催促：台詞、滿意度 −5、只觸發一次、寫入紀錄',
              urged['line'] == URGE_LINE and urged['urgeAt'] is None and abs((after['sat'] - 5) - urged['sat']) < 0.01 and any('再次催促' in x for x in urged['log']), {'after': after, 'urged': urged})
        bubble = await pg.evaluate("""(line) => { const els = [...document.querySelectorAll('.frame *')].filter(e => e.children.length === 0 && (e.textContent || '').includes(line));
            const f = document.querySelector('.frame').getBoundingClientRect();
            return els.map(e => { const r = e.getBoundingClientRect(); return { cls: e.className, vis: r.width > 0 && r.height > 0 && r.left >= f.left - 1 && r.right <= f.right + 1 && r.top >= f.top - 1 && r.bottom <= f.bottom + 1 }; }); }""", URGE_LINE)
        check('568x320 再次催促用現有對話泡泡顯示在畫面內（不加新卡）', any(x['vis'] for x in bubble) and not await pg.locator('.evcard2').count(), bubble)
        await pg.screenshot(path=OUT + 'transfer_rush_urge_568x320.png')
        check('568x320 請他照常排隊／再次催促無程式錯誤', not errs, errs)
        await ctx.close()

        await b.close()
    print(f'\nSUMMARY {P}/{P + F} passed')
    sys.exit(1 if F else 0)

asyncio.run(main())
