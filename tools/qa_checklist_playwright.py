import asyncio, json, random
from playwright.async_api import async_playwright
BASE='file:///home/claude/fmb/dist/index.html'
results=[]
async def pass_checkin(pg):
    """「今日執勤報到」（PR #82）：每個工作階段第一次進入選航班會自動彈出，按「確認報到」關掉再繼續。
    進到的是「第一天上班」或舊版建置（沒有這個視窗）時什麼都不做"""
    try: await pg.wait_for_selector('.fids-board, .tut-intro', timeout=3000)
    except Exception: pass
    if await pg.locator('[data-ui="checkin-confirm"]').count():
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(150)

def ok(name, cond, info=''): results.append((name, bool(cond), info)); print(('PASS' if cond else 'FAIL'), name, info)
async def safe(pg, sel):
    try: await pg.click(sel, timeout=1200)
    except Exception: pass
async def start(pg, save, dest='東京', speed=4):
    await pg.goto(f'{BASE}?speed={speed}'); await pg.wait_for_timeout(200)
    await pg.evaluate(f"localStorage.setItem('fmb_save_v1', {json.dumps(json.dumps(save)) if not isinstance(save,str) else json.dumps(save)})")
    await pg.reload(); await pg.wait_for_timeout(400)
    await safe(pg,'text=開始值勤'); await pass_checkin(pg); await pg.wait_for_timeout(200)
    await safe(pg, f'.fb-row:has-text("{dest}")'); await safe(pg,'text=開始登機作業'); await pg.wait_for_timeout(600)
    if await pg.locator('.tut2').count():
        for _ in range(3): await safe(pg,'.tut2 .u-start'); await pg.wait_for_timeout(100)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        # 10. 素材載入
        pg = await b.new_page(viewport={'width':1280,'height':720}); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await start(pg, {'xp':5000,'tutorialSeen':True}, '紐約')
        await pg.wait_for_timeout(1500)
        broken = await pg.evaluate("() => [...document.images].filter(i => i.complete && i.naturalWidth === 0).length")
        total = await pg.evaluate("() => document.images.length")
        ok('10 圖片全部載入成功', broken == 0 and total > 10, f'{total} 張圖，失敗 {broken}')
        # 5. 重複點擊
        for _ in range(60):
            if await pg.locator('.ev2-opt').count():
                await pg.locator('.ev2-opt').first.click(); await pg.wait_for_timeout(80)
                if await pg.locator('.evcard2 .u-board').count(): await safe(pg,'.evcard2 .u-board')
                continue
            if await pg.locator('.evcard2 .u-board').count(): await safe(pg,'.evcard2 .u-board'); continue
            if await pg.locator('.u-scan:not([disabled])').count(): await safe(pg,'.u-scan'); await pg.wait_for_timeout(500); continue
            if await pg.locator('.act-grid').count(): break
            await pg.wait_for_timeout(150)
        before = await pg.evaluate("() => ({d: __fmb.decisions, s: __fmb.score, b: __fmb.pax.filter(p=>p.boarded).length})")
        await pg.locator('.act-grid .u-board').dblclick()
        await pg.locator('.act-grid .u-board').click(click_count=3) if await pg.locator('.act-grid .u-board').count() else None
        after = await pg.evaluate("() => ({d: __fmb.decisions, s: __fmb.score, b: __fmb.pax.filter(p=>p.boarded).length})")
        ok('5 連點確認登機不會重複計分', after['d'] - before['d'] <= 1 and after['b'] - before['b'] <= 1, f'{before} → {after}')
        # chooseOption 連點
        sc = await pg.evaluate("() => __fmb.score")
        # 6. 切換分頁
        t0 = await pg.evaluate("() => __fmb.t")
        await pg.evaluate("() => { Object.defineProperty(document, 'hidden', {configurable:true, get(){return true}}); document.dispatchEvent(new Event('visibilitychange')); }")
        await pg.wait_for_timeout(1500)
        t1 = await pg.evaluate("() => __fmb.t")
        paused = await pg.locator('.pause2').count()
        ok('6 切換分頁自動暫停、倒數停止', paused == 1 and abs(t1 - t0) < 0.5, f't {t0:.2f} → {t1:.2f}')
        await pg.evaluate("() => { Object.defineProperty(document, 'hidden', {configurable:true, get(){return false}}); }")
        await safe(pg,'text=繼續值勤'); await pg.wait_for_timeout(800)
        t2 = await pg.evaluate("() => __fmb.t")
        ok('6 恢復後倒數正常繼續、沒有暴衝', 0 < t2 - t1 < 8, f'+{t2-t1:.2f} 秒（4 倍速、0.8 秒）')
        # 2. 錯誤操作扣分
        for _ in range(80):
            if await pg.locator('.ev2-opt').count():
                await pg.locator('.ev2-opt').first.click(); await pg.wait_for_timeout(80); continue
            if await pg.locator('.evcard2 .u-board').count(): await safe(pg,'.evcard2 .u-board'); continue
            if await pg.locator('.u-scan:not([disabled])').count(): await safe(pg,'.u-scan'); await pg.wait_for_timeout(400); continue
            if await pg.locator('.act-grid').count(): break
            await pg.wait_for_timeout(150)
        info = await pg.evaluate("() => { const c = __fmb.pax.find(p=>p.state==='counter'); return {need: c.need, group: c.group, t: __fmb.t, base: __fmb.baseTotal, groups: %d} }" % 4)
        s0 = await pg.evaluate("() => __fmb.score")
        await pg.wait_for_timeout(300)
        await safe(pg, '.act-grid .u-assist' if not info['need'] else '.act-grid .u-holdpink')
        s1 = await pg.evaluate("() => __fmb.score")
        ok('2 錯誤操作確實扣分（可低於 0）', s1 - s0 == -40, f'{s0} → {s1}')
        print('errors', errs[:3]); await pg.close()


        # 3. 提前完成、5. 暫緩旅客後續處理、6. 排隊動畫與狀態一致（聰明玩家）
        pg = await b.new_page(viewport={'width':1280,'height':720}); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await start(pg, {'xp':800,'tutorialSeen':True}, '東京', speed=4)
        held_back=False; pos_bad=[]; overlap_bad=[]
        for i in range(1200):
            if await pg.locator('.res4').count(): break
            if await pg.locator('.pause2').count(): await safe(pg,'text=繼續值勤'); continue
            if i % 6 == 0:
                chk = await pg.evaluate("""() => {
                  const g = window.__fmb; const out = {bad: [], ov: []};
                  const vis = [...document.querySelectorAll('.pax2')].map(el => { const m = /translate\\(([-\\d.]+)px/.exec(el.style.transform); return {x: m ? +m[1] : 0, op: +el.style.opacity}; });
                  const q = g.pax.filter(p => p.state==='queue'||p.state==='counter');
                  if (q.filter(p => p.state==='counter').length > 1) out.bad.push('兩位旅客同時在櫃檯');
                  const xs = vis.filter(v => v.op === 1 && v.x > 150).map(v => v.x).sort((a,b)=>a-b);
                  for (let k=1;k<xs.length;k++) if (xs[k]-xs[k-1] < 150) out.ov.push(xs[k-1]+'/'+xs[k]);
                  if (g.pax.some(p => p.boarded && p.state !== 'boarding')) out.bad.push('已登機旅客位置不符');
                  return out; }""")
                pos_bad += chk['bad']; overlap_bad += chk['ov']
            if await pg.locator('.ev2-opt').count():
                n=await pg.locator('.ev2-opt').count(); txt=[await pg.locator('.ev2-opt').nth(k).inner_text() for k in range(n)]
                k=next((k for k,t in enumerate(txt) if '建議' in t), None)
                if k is None:
                    pref=['查詢','依航空公司','安排','快速核對','請旅客稍候，協助','立即','可以的','請先到旁邊等候','我先','當然','（用英文）','我幫您','別緊張','還在登機','請把螢幕','阿嬤別擔心']
                    k=next((k for k,t in enumerate(txt) for w in pref if w in t), 0)
                try: await pg.locator('.ev2-opt').nth(k).click(timeout=1200)
                except Exception: pass
                await pg.wait_for_timeout(60); continue
            if await pg.locator('.evcard2 .u-board').count(): await safe(pg,'.evcard2 .u-board'); continue
            if await pg.locator('.overlay').count(): await pg.wait_for_timeout(80); continue
            if await pg.locator('.u-scan:not([disabled])').count(): await safe(pg,'.u-scan'); await pg.wait_for_timeout(80); continue
            if await pg.locator('.act-grid').count():
                st = await pg.evaluate("() => { const c = __fmb.pax.find(p=>p.state==='counter'); const g=__fmb; const open = c.group===0 || g.t >= ((c.group-1)/4)*0.6*g.baseTotal; return {need: c.need, open, held: c.holdCount}; }")
                if st['held'] > 0: held_back = True
                if st['need']: await safe(pg,'.act-grid .u-assist')
                elif not st['open']: await safe(pg,'.act-grid .u-holdpink')
                else: await safe(pg,'.act-grid .u-board')
                await pg.wait_for_timeout(80); continue
            await pg.wait_for_timeout(100)
        await pg.wait_for_timeout(2500)
        r = await pg.evaluate("() => window.__fmb_result && {early: __fmb_result.early, boarded: __fmb_result.boarded, boardable: __fmb_result.boardable, stars: __fmb_result.stars, v: __fmb_result.violations}")
        ok('3 所有旅客處理完畢提前結束', r and r['early'], str(r))
        ok('5 暫緩的旅客之後回到櫃檯並完成處理', held_back and r and r['boarded'] >= r['boardable'] - 1, f'曾有旅客回到櫃檯={held_back}')
        ok('6 排隊動畫與狀態一致', not pos_bad, str(pos_bad[:3]))
        ok('1(P0) 場景內排隊旅客間距 ≥ 150px（不重疊）', not overlap_bad, str(overlap_bad[:3]))
        await pg.close()


        # 7. 航班選擇與設備升級、12. 重要按鈕
        pg = await b.new_page(viewport={'width':1280,'height':720}); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(BASE+'?speed=10'); await pg.wait_for_timeout(200)
        await pg.evaluate("localStorage.setItem('fmb_save_v1', JSON.stringify({coins:500,xp:300,tutorialSeen:true}))"); await pg.reload(); await pg.wait_for_timeout(400)
        await safe(pg,'text=開始值勤'); await pass_checkin(pg); await pg.wait_for_timeout(200)
        locked = await pg.locator('.fb-row.locked').count()
        await safe(pg,'.fb-row:has-text("巴黎")'); await pg.wait_for_timeout(100)
        title = await pg.locator('.sd-title').inner_text()
        await safe(pg,'.fb-row:has-text("首爾")'); await pg.wait_for_timeout(100)
        title2 = await pg.locator('.sd-title').inner_text()
        ok('7 航班選擇：未解鎖航線無法選、已解鎖可切換', locked >= 2 and '巴黎' not in title and '首爾' in title2, f'鎖定 {locked} 條，選取後顯示 {title2.split()[0]}')
        await safe(pg,'.back2'); await safe(pg,'text=我的地勤'); await pg.wait_for_timeout(200)
        await pg.locator('.ucard2').first.locator('.u-buy').click(); await pg.wait_for_timeout(300)
        sv = await pg.evaluate("() => JSON.parse(localStorage.getItem('fmb_save_v1'))")
        lv = await pg.locator('.ucard2').first.locator('.lv').inner_text()
        ok('7 設備升級：扣遊戲幣、等級提升、寫入存檔', sv['coins'] == 380 and sv['upgrades']['scanner'] == 1 and 'Lv.1' in lv, f"coins {sv['coins']}，{lv}")
        await pg.locator('.ucard2').nth(1).locator('.u-buy').click(); await pg.wait_for_timeout(200)
        await pg.locator('.ucard2').nth(1).locator('.u-buy').click(); await pg.wait_for_timeout(300)
        sv2 = await pg.evaluate("() => JSON.parse(localStorage.getItem('fmb_save_v1'))")
        ok('7 遊戲幣不足時無法購買', sv2['coins'] >= 0 and sv2['upgrades']['monitor'] <= 1, f"coins {sv2['coins']} monitor Lv.{sv2['upgrades']['monitor']}")
        for t in ['機場場景','休息室','升職獎勵','成就','設備升級']:
            await safe(pg, f'.tabs2 button:has-text("{t}")'); await pg.wait_for_timeout(80)
        await safe(pg,'.pick:has-text("男地勤")'); await pg.wait_for_timeout(150)
        g_ = await pg.evaluate("() => JSON.parse(localStorage.getItem('fmb_save_v1')).staff")
        ok('12 我的地勤：分頁切換、選擇男地勤', g_ == 'm', f'staff={g_}')
        await safe(pg,'.back2'); await safe(pg,'text=設定'); await pg.wait_for_timeout(200)
        await pg.locator('.set-row').first.click(); await pg.wait_for_timeout(150)
        sfx = await pg.evaluate("() => JSON.parse(localStorage.getItem('fmb_save_v1')).settings.sfx")
        await pg.locator('.set-row').first.click(); await pg.wait_for_timeout(150)
        sfx2 = await pg.evaluate("() => JSON.parse(localStorage.getItem('fmb_save_v1')).settings.sfx")
        ok('12 設定：音效開關切換並存檔', sfx is False and sfx2 is True)
        await safe(pg,'.back2'); await safe(pg,'text=航班紀錄'); await pg.wait_for_timeout(200)
        ok('12 航班紀錄頁可開啟', await pg.locator('.rec-list').count() == 1)
        await safe(pg,'.back2'); await safe(pg,'text=開始值勤'); await pass_checkin(pg); await safe(pg,'text=開始登機作業'); await pg.wait_for_timeout(700)
        await safe(pg,'.hpause'); await pg.wait_for_timeout(200)
        p1 = await pg.locator('.pause2').count()
        await safe(pg,'text=繼續值勤'); await pg.wait_for_timeout(200)
        await safe(pg,'.hpause'); await pg.wait_for_timeout(200); await safe(pg,'text=放棄本班'); await pg.wait_for_timeout(2200)
        home = await pg.locator('.home-grid').count(); res = await pg.locator('.res4').count()
        ok('11/12 暫停、繼續、放棄本班回首頁（不會跳到結算）', p1 == 1 and home == 1 and res == 0)
        ok('12 頁面操作無程式錯誤', not errs, str(errs[:2]))
        await pg.close()

        # 10. 多次連續遊玩（同一頁面連飛 3 班）＋結算三個按鈕
        pg = await b.new_page(viewport={'width':1280,'height':720}); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(BASE+'?speed=12'); await pg.wait_for_timeout(200)
        await pg.evaluate("localStorage.setItem('fmb_save_v1', JSON.stringify({xp:5000,tutorialSeen:true}))"); await pg.reload(); await pg.wait_for_timeout(400)
        await safe(pg,'text=開始值勤'); await pass_checkin(pg); await safe(pg,'.fb-row:has-text("東京")'); await safe(pg,'text=開始登機作業')
        done=0
        for flight in range(3):
            for i in range(900):
                if await pg.locator('.res4').count(): break
                if await pg.locator('.ev2-opt').count(): await pg.locator('.ev2-opt').first.click(); await pg.wait_for_timeout(40); continue
                if await pg.locator('.evcard2 .u-board').count(): await safe(pg,'.evcard2 .u-board'); continue
                if await pg.locator('.overlay').count(): await pg.wait_for_timeout(60); continue
                if await pg.locator('.u-scan:not([disabled])').count(): await safe(pg,'.u-scan'); await pg.wait_for_timeout(60); continue
                if await pg.locator('.act-grid').count(): await safe(pg,'.act-grid .u-board'); await pg.wait_for_timeout(60); continue
                await pg.wait_for_timeout(80)
            await pg.wait_for_timeout(2200)
            if await pg.locator('.res4').count(): done+=1
            if flight == 0:
                await pg.locator('.r4-more').last.locator('summary').click(); await pg.wait_for_timeout(200)
                opened = await pg.evaluate("() => document.querySelectorAll('.r4-more')[document.querySelectorAll('.r4-more').length-1].open")
                ok('6(P1) 結算：特殊事件回顧可以展開', opened)
            if flight < 2:
                await safe(pg,'text=再飛一班'); await pg.wait_for_timeout(300)
                await safe(pg,'.fb-row:has-text("東京")'); await safe(pg,'text=開始登機作業'); await pg.wait_for_timeout(500)
        sv = await pg.evaluate("() => JSON.parse(localStorage.getItem('fmb_save_v1'))")
        ok('10 連續遊玩 3 班：每班都正常結算並存檔', done == 3 and sv['flights'] == 3 and len(sv['records']) == 3 and not errs, f"結算 {done} 次、存檔 flights={sv['flights']}、錯誤 {errs[:1]}")
        await safe(pg,'text=升級設備'); await pg.wait_for_timeout(300)
        up = await pg.locator('.tabs2').count()
        await safe(pg,'.back2'); await pg.wait_for_timeout(300)
        ok('12 結算畫面「升級設備」「返回」可用', up == 1 and await pg.locator('.home-grid').count() == 1)
        await pg.close()

        # 4. 閒置到時間結束 → 結算；3. 事件不卡流程（隨機長跑在 logic.py）
        pg = await b.new_page(viewport={'width':1280,'height':720})
        await start(pg, {'xp':5000,'tutorialSeen':True}, '巴黎', speed=10)
        for _ in range(300):
            if await pg.locator('.res4').count(): break
            if await pg.locator('.ev2-opt').count(): await pg.locator('.ev2-opt').first.click(); await pg.wait_for_timeout(60); continue
            if await pg.locator('.evcard2 .u-board').count(): await safe(pg,'.evcard2 .u-board'); continue
            await pg.wait_for_timeout(200)
        await pg.wait_for_timeout(2500)
        r = await pg.evaluate("() => window.__fmb_result && {t: __fmb.t, total: __fmb.total, early: __fmb_result.early, waitingLeft: __fmb_result.waitingLeft, boarded: __fmb_result.boarded}")
        ok('4 倒數結束自動進入結算', r and not r['early'] and r['t'] >= r['total'], str(r))
        ok('1 未處理旅客計入未完成登機', r and r['waitingLeft'] > 0 and r['boarded'] == 0, str(r))
        # 7. 存檔寫入
        sv = await pg.evaluate("() => JSON.parse(localStorage.getItem('fmb_save_v1'))")
        ok('7 結算後寫入存檔', sv['flights'] == 1 and sv['version'] == 3 and len(sv['records']) == 1, f"flights={sv['flights']} version={sv.get('version')}")
        await pg.reload(); await pg.wait_for_timeout(500)
        txt = await pg.locator('.home-badges').inner_text()
        ok('7 重新整理後進度仍在', '已執勤 1 班' in txt, txt.replace('\n',' '))
        await pg.close()

        # 8. 舊版存檔相容
        old_saves = {
          'v1 初版存檔（含 uniform／u_mint、無 staff 等欄位）': {'coins':520,'xp':300,'upgrades':{'scanner':1,'monitor':0,'seats':0,'mic':2},'owned':['u_navy','s_day','u_mint','l_plant'],'uniform':'u_mint','scene':'s_day','records':[{'dest':'東京','flightNo':'FM 102','stars':2,'score':1200,'boarded':9,'total':10,'sat':80,'coins':90,'date':1}],'best':{'tyo':2},'settings':{'sfx':True,'ambient':False,'hints':True},'flights':1,'tutorialSeen':True},
          '欄位型別錯誤／超出範圍': {'coins':'abc','xp':-50,'upgrades':{'scanner':99},'owned':'x','scene':'s_night','records':'bad','best':{'tyo':9},'settings':None},
          '損毀的 JSON': '{"coins": 1,,,',
        }
        for name, sv in old_saves.items():
            pg = await b.new_page(viewport={'width':1280,'height':720}); errs=[]
            pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(BASE+'?speed=10'); await pg.wait_for_timeout(200)
            await pg.evaluate("v => localStorage.setItem('fmb_save_v1', v)", sv if isinstance(sv,str) else json.dumps(sv))
            await pg.reload(); await pg.wait_for_timeout(500)
            home = await pg.locator('.home-badges').count()
            await safe(pg,'text=開始值勤'); await pass_checkin(pg); await pg.wait_for_timeout(200); await safe(pg,'text=開始登機作業'); await pg.wait_for_timeout(500)
            if await pg.locator('.tut2').count():
                for _ in range(3): await safe(pg,'.tut2 .u-start'); await pg.wait_for_timeout(80)
            ingame = await pg.locator('.hud2').count()
            ok(f'8 舊版存檔：{name}', home and ingame and not errs, f'首頁 {home}、遊戲 {ingame}、錯誤 {errs[:1]}')
            await pg.close()

        # 9. 手機觸控
        pg = await b.new_page(viewport={'width':844,'height':390}, has_touch=True, is_mobile=True); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(BASE+'?speed=4'); await pg.wait_for_timeout(200)
        await pg.evaluate("localStorage.setItem('fmb_save_v1', JSON.stringify({tutorialSeen:true}))"); await pg.reload(); await pg.wait_for_timeout(400)
        await pg.tap('text=開始值勤'); await pass_checkin(pg); await pg.wait_for_timeout(200); await pg.tap('text=開始登機作業'); await pg.wait_for_timeout(1500)
        await pg.tap('.u-scan'); await pg.wait_for_timeout(1200)
        scanned = await pg.evaluate("() => !!__fmb.pax.find(p=>p.state==='counter'||p.boarded)?.scanned")
        h = await pg.evaluate("() => { const r = document.querySelector('.act-grid .ubtn, .act2 .ubtn').getBoundingClientRect(); return Math.round(r.height); }")
        if await pg.locator('.ev2-opt').count(): await pg.locator('.ev2-opt').first.tap(); await pg.wait_for_timeout(200)
        ok('9 手機觸控可掃描與操作', scanned and not errs, f'按鈕實際高度 {h}px')
        await pg.close()
        # 直向提示
        pg = await b.new_page(viewport={'width':390,'height':844}, has_touch=True, is_mobile=True)
        await pg.goto(BASE); await pg.wait_for_timeout(400)
        ok('9 手機直向顯示旋轉提示', await pg.locator('.rotate').count() == 1)
        await pg.close()
        await b.close()
    print('\nSUMMARY', sum(1 for r in results if r[1]), '/', len(results))
asyncio.run(main())
