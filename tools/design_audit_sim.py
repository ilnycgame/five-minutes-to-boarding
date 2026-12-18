"""設計檢查 #1／#2 節奏模擬（由 pacing_sim.py 複製，加上 --upg=full、--q=latefrac=..&fc=..、空場時間統計）
原說明：PR #7 時間平衡：自動遊玩模擬（Issue #5）
用法：python3 tools/pacing_sim.py <dist/index.html> <輸出 JSON> [--quick]

在頁面裡放一個「機器人玩家」，用接近真人的反應時間點擊畫面上的按鈕（不直接改遊戲狀態），
統計每班的完成時間、剩餘秒數、Final Call 出現比例、遲到旅客結果、正常旅客完成率、違規與提前完成。
?speed=N 只是加速整個遊戲時鐘（含機器人的反應時間），結果等同正常速度遊玩；?fsec= 切換每班倒數長度。
"""
import asyncio, json, random, sys
from playwright.async_api import async_playwright

import os
FILE, OUT = os.path.abspath(sys.argv[1]), sys.argv[2]
QUICK = '--quick' in sys.argv
ONLY = [int(a.split('=')[1]) for a in sys.argv if a.startswith('--only=')]  # 例如 --only=300：只跑 5:00；--only=0：依航線設定（不帶 ?fsec）
SLOW = [int(a.split('=')[1]) for a in sys.argv if a.startswith('--slow=')]  # 慢速玩家要跑的長度（預設 240、210）
NO_NORMAL = '--no-normal' in sys.argv  # 只跑慢速玩家
DESTS = [int(x) for a in sys.argv if a.startswith('--dest=') for x in a.split('=')[1].split(',')]  # Issue #40：只跑指定航線（0 東京…4 紐約）
REPS = next((int(a.split('=')[1]) for a in sys.argv if a.startswith('--reps=')), 0)  # 每條航線一般速度跑幾班（預設 6）
SLOWREPS = next((int(a.split('=')[1]) for a in sys.argv if a.startswith('--slowreps=')), 0)  # 慢速玩家每條航線跑幾班（預設不分航線，共 15 班）
TALKRULE = next((a.split('=')[1] for a in sys.argv if a.startswith('--talkrule=')), '')  # all／ask／need（Issue #9 比較用）
UPG = next((a.split('=')[1] for a in sys.argv if a.startswith('--upg=')), '0')
EXTRAQ = next((a.split('=', 1)[1] for a in sys.argv if a.startswith('--q=')), '')
SPEED = int(os.environ.get('SIM_SPEED', 4))
PARALLEL = int(os.environ.get('SIM_PARALLEL', 4))

# 機器人玩家：所有延遲都是「真實秒」（正常速度下的人類反應時間），依 speed 換算
BOT = r"""
(cfg) => new Promise((resolve) => {
  const S = cfg.speed, slow = cfg.slow;
  const rnd = (a, b) => (a + Math.random() * (b - a)) * slow;
  const st = { next: 0, key: '', lateInit: null, lateIds: [], fcGame: null, missingAtFc: null, stopUsed: false, emptyWaitStart: null };
  const wait = (sec) => { st.next = performance.now() + sec * 1000 / S; };
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const once = (k, sec) => { if (st.key !== k) { st.key = k; wait(sec); return true; } return false; };
  const pickOpt = (opts) => {
    const by = (g) => opts.map((o, i) => [o, i]).filter(([o]) => o.good === g).map(([, i]) => i);
    const r = Math.random();
    const best = by('best'), ok = by('ok'), bad = by('bad');
    if (r < 0.75 && best.length) return best[0];
    if (r < 0.95 && ok.length) return ok[0];
    if (bad.length) return bad[0];
    return best[0] ?? ok[0] ?? 0;
  };
  // 畫面卡頓監測：遊戲每格最多推進 0.1 秒，若一格超過 100ms，遊戲時鐘會比真實時間慢（機器人相對變快）
  let lagMs = 0, runMs = 0, lastF = performance.now(), live = true;
  const fr = (now) => { const gap = now - lastF; lastF = now; runMs += gap; if (gap > 100) lagMs += gap - 100; if (live) requestAnimationFrame(fr); };
  requestAnimationFrame(fr);
  const idle = { all: 0, back: 0, lastT: null };
  const iv = setInterval(() => {
    const g = window.__fmb; if (!g) return;
    if (idle.lastT !== null && !g.ended && !g.modal && !g.ot && g.t < g.total) {
      const dt = g.t - idle.lastT;
      const busy = g.pax.some((p) => p.state === 'queue' || p.state === 'counter');
      if (!busy && dt > 0) { idle.all += dt; if (g.t >= 0.6 * g.baseTotal) idle.back += dt; }
    }
    idle.lastT = g.t;
    if (!g.rpg) g.rpg = g.baseTotal / 300; // 舊版（v6.1.0-beta.1，5:00 固定）沒有這個欄位
    if (st.lateInit === null) { st.lateInit = g.late.length; st.lateIds = g.late.map((l) => l.id); }
    if (g.finalCalled && st.fcGame === null) { st.fcGame = g.t / g.rpg; st.missingAtFc = g.late.filter((l) => l.state === 'waiting').length; }
    if (g.ot && st.otSeen === undefined) st.otSeen = { scene: g.pax.filter((p) => (p.state === 'queue' || p.state === 'counter' || p.state === 'waiting') && !p.boarded).length };
    if (g.ended) {
      clearInterval(iv); live = false;
      const lateInPax = g.pax.filter((p) => st.lateIds.includes(p.id));
      const lateFate = st.lateIds.length === 0 ? 'none' : lateInPax.some((p) => p.boarded) ? 'boarded' : lateInPax.length ? 'arrivedNotBoarded' : 'noShow';
      const normal = g.pax.filter((p) => !st.lateIds.includes(p.id) && p.origIssue !== 'wrongGate' && !p.validDenial);
      const endReason = g.log.some((x) => x.startsWith('提早停止登機')) ? 'stop' : g.t >= g.total - 1e-6 ? 'timeout' : 'early';
      resolve({
        flightSec: g.flightSec || 300, endGame: g.t / g.rpg, remain: Math.max(0, (g.total - g.t) / g.rpg), totalGame: g.total / g.rpg,
        captain: g.globals.some((x) => x.id === 'captain' && x.fired), gateChange: g.globals.some((x) => x.id === 'gateChange' && x.fired),
        hadLate: st.lateInit > 0, finalCalled: !!g.finalCalled, fcReason: g.fcReason || null, fcGame: st.fcGame, missingAtFc: st.missingAtFc,
        manualCalls: g.manualCalls, lateFate, endReason, earlyBonus: endReason === 'early' && lateFate !== 'noShow',
        normalTotal: normal.length, normalBoarded: normal.filter((p) => p.boarded).length,
        violations: g.violations, score: g.score, decisions: g.decisions, correct: g.correct,
        reachedZero: !!g.ot || g.t >= g.total - 1e-6, overtime: !!g.ot, otSec: g.otSec || 0, otScene: st.otSeen ? st.otSeen.scene : 0,
        delaySec: g.closeDelay || 0, delayPenalty: g.delayPenalty || 0, rebooked: g.pax.filter((p) => p.rebooked).length, gateClose: !!g.gateClose,
        closeRows: g.gateClose ? g.gateClose.rows.length : 0, closeBags: g.gateClose ? g.gateClose.rows.reduce((n, r) => n + (r.status === 'offloaded' ? r.bags.length : 0), 0) : 0, closeMissing: g.gateClose ? g.gateClose.rows.filter((r) => r.where === 'missing').length : 0, unreachable: g.late.filter((l) => l.unreachable).length,
        idleGame: idle.all / g.rpg, idleBackGame: idle.back / g.rpg, firstEmptyPct: null,
        paxTotal: g.pax.length + g.late.length, talks: g.talkTotal, talkGood: g.talkGood, talk3: g.missions.includes('talk3'), lagPct: runMs ? 100 * lagMs / runMs : 0,
      });
      return;
    }
    if (performance.now() < st.next) return;
    // Issue #40：紐約關門後的未到名單：點旅客查托運 → 沒托運拉掉、有托運通知卸載（每步約 1 秒的反應時間）
    if (g.gateClose) {
      const go = $('.gc-row:not(.done) .gc-go');
      if (go) { if (once('gc:' + go.textContent + g.gateClose.rows.filter((r) => r.status !== 'open').length, rnd(0.8, 1.4))) return; go.click(); wait(0.2); return; }
      const who = $('.gc-row.open:not(.done) .gc-who');
      if (who && who.getAttribute('aria-expanded') !== 'true') { if (once('gw:' + who.textContent, rnd(0.6, 1.2))) return; who.click(); wait(0.2); }
      return;
    }
    // V6.4 娃娃車機邊托運：貼行李條 → 按住 3 秒套袋 → 交給同事（教學已完成）
    if (g.stroller) {
      const s2 = g.stroller;
      if (st.holdUntil) { if (performance.now() >= st.holdUntil) { st.holdUntil = 0; $('.st-cart')?.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0 })); wait(0.3); } return; }
      if (s2.stage === 'tag') { if (once('st-tag:' + s2.paxId, rnd(0.8, 1.4))) return; $('.st-cart')?.click(); wait(0.3); return; }
      if (s2.stage === 'wrap') { if (once('st-wrap:' + s2.paxId, rnd(0.4, 0.8))) return; $('.st-cart')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })); st.holdUntil = performance.now() + 3300; return; } // 套袋按住時間以真實毫秒計（不隨 ?speed 加速）
      if (s2.stage === 'handover') { const b = $('.st-staff.ready'); if (b) { if (once('st-go:' + s2.paxId, rnd(0.6, 1.2))) return; b.click(); wait(0.5); } }
      return;
    }
    // V6.6 輪椅機邊交接：貼行李條 → 換乘 → 交接輪椅（同事忙就等）
    if (g.wc) {
      const w = g.wc;
      const sel = w.stage === 'tag' ? '.wc-chair' : w.stage === 'transfer' ? '.wc-pax' : w.stage === 'receive' ? '.wc-crew:not([disabled])' : null;
      const b = sel && $(sel); if (b) { if (once('wc:' + w.paxId + w.stage, rnd(0.8, 1.4))) return; b.click(); wait(0.4); }
      return;
    }
    const wcRow = $('.wc-row-btn'); if (wcRow) { if (once('wcrow', rnd(0.8, 1.4))) return; wcRow.click(); wait(0.4); return; }
    // 事件／對話視窗（視窗開啟時遊戲時鐘暫停，閱讀時間只影響真實時長）
    if (g.modal) {
      const m = g.modal;
      if (m.phase === 'choose') {
        if (once('m:' + (m.paxId ?? m.ev) + ':' + m.kind + ':' + m.opts.map((o) => o.label).join('|'), rnd(2.5, 4.5))) return;
        const b = $$('.ev2-opt')[pickOpt(m.opts)]; if (b) { b.click(); wait(rnd(0.3, 0.6)); }
      } else {
        if (once('r:' + (m.paxId ?? m.ev) + ':' + (m.opt && m.opt.label), rnd(1.0, 2.0))) return;
        const b = $('.ubtn.u-board.wide'); if (b) { b.click(); wait(rnd(0.3, 0.6)); }
      }
      return;
    }
    // 再次廣播：看到可以按時，稍等一下再按
    const call = $('.fc-call');
    if (call && !call.disabled) { if (once('call:' + g.manualCalls, rnd(1.5, 3.0))) return; call.click(); wait(rnd(0.5, 1)); return; }
    // 停止登機：場內清空、沒有人正在趕來、也不能再廣播（冷卻中會再等）
    const stop = $('.u-stop');
    if (stop) {
      const cutoff = g.total - 6 * g.rpg;
      const enRoute = g.late.some((l) => l.contacted && l.spawnAt < cutoff);
      const cooling = ($('.fc-why')?.textContent || '').includes('冷卻');
      if (!enRoute && !cooling) { if (once('stop', rnd(2.0, 4.0))) return; st.stopUsed = true; stop.click(); return; }
    }
    // 櫃檯旅客
    const p = g.pax.find((x) => x.state === 'counter');
    if (!p || g.scanning) return;
    if (!p.scanned) {
      if (once('n:' + p.id, rnd(0.8, 1.5))) return;
      // v6.2（Issue #9）起：出現「旅客有話想說」才對話，否則直接掃描；舊版（沒有這個按鈕）沿用 25% 的旅客會先對話
      const tf = $('.talk-first');
      if (tf) { tf.click(); wait(0.2); return; }
      if (!p.talked && $('.u-talk') && Math.random() < 0.25) { $('.u-talk').click(); wait(0.2); return; }
      $('.act2 .u-scan')?.click(); wait(0.2); return;
    }
    if (once('d:' + p.id + ':' + p.status + ':' + p.holdCount, rnd(0.8, 1.8))) return;
    const groups = Math.max(...g.pax.concat(g.late).map((x) => x.group));
    const openAt = (grp) => grp <= 1 ? 0 : ((grp - 1) / groups) * 0.6 * g.baseTotal;
    const right = p.need ? 'assist' : g.t < openAt(p.group) ? 'hold' : 'board';
    let act = right;
    if (Math.random() > 0.93) act = ['board', 'hold', 'assist'].filter((x) => x !== right)[Math.floor(Math.random() * 2)];
    const sel = { board: '.act-grid .u-board', hold: '.act-grid .u-holdpink', assist: '.act-grid .u-assist' }[act];
    $(sel)?.click(); wait(0.3);
  }, 15);
})
"""

def plan():
    runs = []
    reps4 = REPS or (2 if QUICK else 6)
    dests = DESTS or list(range(5))
    for fsec in ([] if NO_NORMAL else ONLY or (300, 240, 210)):
        for d in dests:
            for _ in range(reps4): runs.append({'fsec': fsec, 'xp': 3500, 'dest': d, 'slow': 1.0, 'persona': 'normal'})
        if not DESTS:
            for d in range(3):
                for _ in range(1 if QUICK else 2): runs.append({'fsec': fsec, 'xp': 300, 'dest': d, 'slow': 1.0, 'persona': 'normal'})
    for fsec in (SLOW if SLOW else [] if ONLY else (240, 210)):
        if SLOWREPS:
            for d in dests:
                for _ in range(SLOWREPS): runs.append({'fsec': fsec, 'xp': 3500, 'dest': d, 'slow': 1.6, 'persona': 'slow'})
            continue
        for i in range(4 if QUICK else 15):
            runs.append({'fsec': fsec, 'xp': 3500, 'dest': i % 5, 'slow': 1.6, 'persona': 'slow'})
    random.Random(1).shuffle(runs)
    return runs

async def one(b, run, sem, results, errs_all):
    async with sem:
        ctx = await b.new_context(viewport={'width': 1280, 'height': 720})
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        try:
            await pg.goto(f"file://{FILE}?speed={SPEED}" + (f"&fsec={run['fsec']}" if run['fsec'] else "") + (f"&talkrule={TALKRULE}" if TALKRULE else "") + (f"&{EXTRAQ}" if EXTRAQ else "")); await pg.wait_for_timeout(150)
            save = {'xp': run['xp'], 'tutorialSeen': True, 'tutorial': 'done', 'strollerTutorial': 'done', 'wheelchairTutorial': 'done', 'flights': 5, 'staff': 'm', 'coins': 50, 'upgrades': ({'scanner': 3, 'monitor': 2, 'seats': 2, 'mic': 2} if UPG == 'full' else {'scanner': 0, 'monitor': 0, 'seats': 0, 'mic': 0})}
            await pg.evaluate(f"localStorage.setItem('fmb_save_v1', JSON.stringify({json.dumps(save)})); localStorage.setItem('fmb_seen_notice_stable','9.9.9'); localStorage.setItem('fmb_seen_notice_beta','9.9.9')")
            await pg.reload(); await pg.wait_for_timeout(250)
            if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
            await pg.click('text=開始值勤'); await pg.click(f".fb-row >> nth={run['dest']}"); await pg.click('text=開始登機作業')
            await pg.wait_for_function('() => window.__fmb', timeout=15000)
            r = await asyncio.wait_for(pg.evaluate(BOT, {'speed': SPEED, 'slow': run['slow']}), timeout=300)
            r.update(run); r['errors'] = errs; results.append(r)
            print(f"{len(results):3d} fsec={run['fsec']} {run['persona']:6s} xp={run['xp']} d={run['dest']} end={r['endGame']:.0f}/{r['totalGame']:.0f} remain={r['remain']:.0f} late={r['hadLate']} fc={r['fcReason']} fate={r['lateFate']} {r['endReason']} zero={r['reachedZero']} ot={r['otSec']:.1f} delay={r['delaySec']:.1f} reb={r['rebooked']} lag={r['lagPct']:.1f}%", flush=True)
        except Exception as e:
            errs_all.append(f"{run}: {e}"); print('ERROR', run, e, flush=True)
        finally:
            await ctx.close()

async def main():
    runs = plan(); results = []; errs_all = []
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'])
        sem = asyncio.Semaphore(PARALLEL)
        await asyncio.gather(*(one(b, r, sem, results, errs_all) for r in runs))
        await b.close()
    json.dump({'results': results, 'errors': errs_all}, open(OUT, 'w'), ensure_ascii=False, indent=1)
    print(f'DONE {len(results)} flights, {len(errs_all)} errors')

asyncio.run(main())
