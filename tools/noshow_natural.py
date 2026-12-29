#!/usr/bin/env python3
"""Issue #15 自然時間線：不用固定情境，讓「機器人玩家」照一般速度玩紐約航班，
看「派同事去找人」和「娃娃車交接」是否真的會搶同一位機邊同事（避免固定情境掩蓋不存在的取捨）。
用法：python3 tools/noshow_natural.py dist/index.html <輸出 JSON> [班數，預設 12]
機器人沿用 tools/pacing_sim.py 的反應時間；娃娃車長按約 3.2 秒（實際時間）。
SIM_SPEED（預設 2）加速遊戲時鐘；長按是實際 3 秒，所以加速時娃娃車那段在遊戲裡會比真人久一點（偏向高估衝突）。
"""
import asyncio, json, random, sys, os
from playwright.async_api import async_playwright
FILE, OUT = os.path.abspath(sys.argv[1]), sys.argv[2]
N = int(sys.argv[3]) if len(sys.argv) > 3 else 12
SPEED = float(os.environ.get('SIM_SPEED', 2)); PARALLEL = int(os.environ.get('SIM_PARALLEL', 4))
BOT = r"""
(cfg) => new Promise((resolve) => {
  const S = cfg.speed, slow = cfg.slow;
  const rnd = (a, b) => (a + Math.random() * (b - a)) * slow;
  const st = { holdUntil: 0, strollerAt: null, strollerBlocked: false, clueAt: null, crewAtClue: null, dispatchAt: null, carryUntil: null, crewTrace: [], lastCrew: 'idle', closeSeen: false, next: 0, key: '', lateInit: null, lateIds: [], fcGame: null, missingAtFc: null, stopUsed: false, emptyWaitStart: null };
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
  const iv = setInterval(() => {
    const g = window.__fmb; if (!g) return;
    if (!g.rpg) g.rpg = g.baseTotal / 300; // 舊版（v6.1.0-beta.1，5:00 固定）沒有這個欄位
    if (st.lateInit === null) { st.lateInit = g.late.length; st.lateIds = g.late.map((l) => l.id); }
    if (g.finalCalled && st.fcGame === null) { st.fcGame = g.t / g.rpg; st.missingAtFc = g.late.filter((l) => l.state === 'waiting').length; }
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
        paxTotal: g.pax.length + g.late.length,
        clueAt: st.clueAt, crewAtClue: st.crewAtClue, dispatchAt: st.dispatchAt, strollerAt: st.strollerAt, carryUntil: st.carryUntil, strollerBlocked: st.strollerBlocked,
        crewTrace: st.crewTrace, closeSeen: st.closeSeen, search: g.clue ? (g.clue.result || (g.clue.used ? 'cancelled' : 'notSent')) : null, talks: g.talkTotal, talkGood: g.talkGood, talk3: g.missions.includes('talk3'), lagPct: runMs ? 100 * lagMs / runMs : 0,
      });
      return;
    }
    // ---- Issue #15 自然時間線紀錄 ----
    if (g.crew.kind !== st.lastCrew) { st.crewTrace.push([+(g.t / g.rpg).toFixed(1), g.crew.kind]); st.lastCrew = g.crew.kind; }
    if (g.clue && st.clueAt === null) { st.clueAt = g.t / g.rpg; st.crewAtClue = g.crew.kind; }
    if (g.crew.kind === 'stroller' && st.carryUntil === null) st.carryUntil = g.crew.until / g.rpg;
    if (g.gateClose) st.closeSeen = true;
    if (performance.now() < st.next) return;
    // 已關門：逐位查托運，0 件拉掉、有托運通知卸載
    // Issue #65：名單處理完要按「通報…並關艙」才結算
    if (g.gateClose && g.gateClose.doneAt) { const rep = $('.gc-report:not([disabled])'); if (rep) { if (once('gr', rnd(0.6, 1.2))) return; rep.click(); wait(0.2); } return; }
    if (g.gateClose && !g.gateClose.doneAt) {
      const who = $('.gc-row:not(.done) .gc-who:not([disabled])');
      if (who) { if (once('gw:' + who.textContent, rnd(0.8, 1.5))) return; who.click(); wait(0.2); return; }
      const go = $('.gc-row .gc-go');
      if (go) { if (once('gg:' + go.closest('.gc-row').textContent.slice(0, 8), rnd(0.6, 1.2))) return; go.click(); wait(0.2); return; }
      return;
    }
    // 娃娃車：貼行李條 → 長按約 3 秒 → 交給機邊同事
    if (g.stroller) {
      const s = g.stroller, cart = $('.st-cart');
      if (s.stage === 'tag' && cart) { if (once('stag', rnd(0.8, 1.5))) return; cart.click(); wait(0.3); return; }
      if (s.stage === 'wrap' && cart) {
        if (!st.holdUntil) { cart.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerType: 'mouse' })); st.holdUntil = performance.now() + 3200; return; }
        if (performance.now() >= st.holdUntil) { cart.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerType: 'mouse' })); st.holdUntil = 0; wait(0.3); }
        return;
      }
      if (s.stage === 'handover') {
        const b = $('.st-staff');
        if (b && b.disabled) { if (g.crew.kind !== 'idle') st.strollerBlocked = true; return; }
        if (b) { if (once('sgive', rnd(0.6, 1.2))) return; st.strollerAt = g.t / g.rpg; b.click(); wait(0.3); }
      }
      return;
    }
    // 協尋：看到可以派就派（反應時間 1.5～3 秒）
    const send = $('.fc-send');
    if (send && !send.disabled && cfg.dispatch) { if (once('send', rnd(1.5, 3.0))) return; st.dispatchAt = g.t / g.rpg; send.click(); wait(0.5); return; }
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

async def pass_checkin(pg):
    """「今日執勤報到」（PR #82）：每個工作階段第一次進入選航班會自動彈出，按「確認報到」關掉再繼續。
    進到的是「第一天上班」或舊版建置（沒有這個視窗）時什麼都不做"""
    try: await pg.wait_for_selector('.fids-board, .tut-intro', timeout=3000)
    except Exception: pass
    if await pg.locator('[data-ui="checkin-confirm"]').count():
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(150)

async def one(b, i, sem, results, errs_all):
    async with sem:
        ctx = await b.new_context(viewport={'width': 1280, 'height': 720})
        pg = await ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        try:
            await pg.goto(f"file://{FILE}?speed={SPEED}"); await pg.wait_for_timeout(150)
            save = {'xp': 2000, 'tutorialSeen': True, 'tutorial': 'done', 'strollerTutorial': 'done', 'flights': 20, 'staff': 'm', 'coins': 50}
            await pg.evaluate(f"localStorage.setItem('fmb_save_v1', JSON.stringify({json.dumps(save)})); localStorage.setItem('fmb_seen_notice_stable','9.9.9'); localStorage.setItem('fmb_seen_notice_beta','9.9.9')")
            await pg.reload(); await pg.wait_for_timeout(250)
            if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
            await pg.click('text=開始值勤'); await pass_checkin(pg); await pg.click('.fb-row:has-text("紐約")'); await pg.click('text=開始登機作業')
            await pg.wait_for_function('() => window.__fmb', timeout=15000)
            r = await asyncio.wait_for(pg.evaluate(BOT, {'speed': SPEED, 'slow': 1.0, 'dispatch': True}), timeout=600)
            r['errors'] = errs; results.append(r)
            print(f"{len(results):3d} fc={r['fcGame'] and round(r['fcGame'])} clue={r['clueAt'] and round(r['clueAt'])} crewAtClue={r['crewAtClue']} stroller={r['strollerAt'] and round(r['strollerAt'])}→{r['carryUntil'] and round(r['carryUntil'])} blocked={r['strollerBlocked']} search={r['search']} late={r['hadLate']} end={r['endReason']}", flush=True)
        except Exception as e:
            errs_all.append(f"{i}: {e}"); print('ERROR', i, e, flush=True)
        finally:
            await ctx.close()

async def main():
    results = []; errs_all = []
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'])
        sem = asyncio.Semaphore(PARALLEL)
        await asyncio.gather(*(one(b, i, sem, results, errs_all) for i in range(N)))
        await b.close()
    clue = [r for r in results if r['clueAt'] is not None]
    busy = [r for r in clue if r['crewAtClue'] not in (None, 'idle')]
    gap = [r['clueAt'] - r['carryUntil'] for r in clue if r['carryUntil'] is not None]
    summary = {'flights': len(results), 'withClue': len(clue), 'crewBusyAtClue': len(busy), 'strollerBlockedBySearch': sum(1 for r in results if r['strollerBlocked']),
               'strollerDone': sum(1 for r in results if r['strollerAt'] is not None),
               'clueMinusCarryEnd': {'min': min(gap) if gap else None, 'median': sorted(gap)[len(gap) // 2] if gap else None, 'max': max(gap) if gap else None},
               'pageErrors': sum(len(r['errors']) for r in results), 'runErrors': errs_all}
    json.dump({'summary': summary, 'results': results}, open(OUT, 'w'), ensure_ascii=False, indent=1)
    print('SUMMARY', json.dumps(summary, ensure_ascii=False))

asyncio.run(main())
