#!/usr/bin/env python3
# Issue #18：手機橫向旅客卡「需要協助的旅客」標籤不出框、不被「目前服務旅客」標題蓋住
# 用法：npx vite build && python3 tools/assist_tag_playwright.py <dist/index.html 絕對路徑> <截圖前綴>
import asyncio, sys, json, os
from playwright.async_api import async_playwright
SRC, OUT = os.path.abspath(sys.argv[1]), sys.argv[2]
SV={'xp':2000,'flights':20,'coins':100,'tutorialSeen':True,'tutorial':'done','strollerTutorial':'done','wheelchairTutorial':'done'}
SIZES=[(667,375,True),(740,360,True),(844,390,True),(896,414,True),(932,430,True),(1280,720,False)]
ALL=['pax_business','pax_vacation','pax_family','pax_rush','pax_special','pax_foreign','pax_lost','v5_pax_businesswoman','v5_pax_tourist','v5_pax_parent_child','stroller_family','v5_pax_late','v5_pax_senior','v5_pax_accessibility']
CASES=[('v5_pax_accessibility','x'),('v5_pax_accessibility',None)]+[(a,'x') for a in ALL if a!='v5_pax_accessibility']
async def pass_checkin(pg):
    """「今日執勤報到」（PR #82）：每個工作階段第一次進入選航班會自動彈出，按「確認報到」關掉再繼續。
    進到的是「第一天上班」或舊版建置（沒有這個視窗）時什麼都不做"""
    try: await pg.wait_for_selector('.fids-board, .tut-intro', timeout=3000)
    except Exception: pass
    if await pg.locator('[data-ui="checkin-confirm"]').count():
        await pg.click('[data-ui="checkin-confirm"]'); await pg.wait_for_timeout(150)

async def main():
  res={}
  async with async_playwright() as p:
    b=await p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
    for w,h,mob in SIZES:
      ctx=await b.new_context(viewport={'width':w,'height':h},has_touch=mob,is_mobile=mob); pg=await ctx.new_page(); errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
      await pg.goto('file://'+SRC+'?speed=1.001'); await pg.evaluate("s=>{localStorage.setItem('fmb_save_v1',JSON.stringify(s));localStorage.setItem('fmb_seen_notice_stable','9.9.9');localStorage.setItem('fmb_seen_notice_beta','9.9.9')}",SV)
      await pg.reload(); await pg.wait_for_timeout(300)
      if await pg.locator('.cl-close').count(): await pg.click('.cl-close')
      await pg.click('text=開始值勤'); await pass_checkin(pg); await pg.click('.fb-row:has-text("東京")'); await pg.click('text=開始登機作業')
      await pg.wait_for_function("()=>window.__fmb&&__fmb.pax.some(p=>p.state==='counter')")
      for sp,ft in CASES+[('pax_foreign',None)]:
        await pg.evaluate("([sp,ft])=>{const c=__fmb.pax.find(p=>p.state==='counter');c.sprite=sp;c.featuredTitle=ft||undefined;if(sp==='pax_foreign')c.need='language';else if(sp.includes('access')||sp==='pax_special')c.need='elderly';__fmb.paused=true;}",[sp,ft]); await pg.wait_for_timeout(250)
        r=await pg.evaluate("""()=>{const card=document.querySelector('.pcard2');const cr=card.getBoundingClientRect();const out=[];
          const chips=[...card.querySelectorAll('.pc-kind,.pc-story')];
          for(const e of chips){const r=e.getBoundingClientRect();const vis=[...e.querySelectorAll('.pk-short')].find(x=>getComputedStyle(x).display!=='none')||[...e.querySelectorAll('.pk-full')][0]||e;const rr=[...(()=>{const g=document.createRange();g.selectNodeContents(vis);return g.getClientRects()})()];
            out.push({cls:e.className,text:vis.textContent,sr:e.textContent,aria:e.getAttribute('aria-label')||e.title||'',lines:new Set(rr.map(q=>Math.round(q.top))).size,inCard:r.left>=cr.left-1&&r.right<=cr.right+1&&r.top>=cr.top-1&&r.bottom<=cr.bottom+1,
              textIn:rr.every(q=>q.left>=r.left-1&&q.right<=r.right+1),fs:parseFloat(getComputedStyle(e).fontSize),top:Math.round(r.top),bottom:Math.round(r.bottom)});}
          const sv=card.querySelector('.pc-serving').getBoundingClientRect();const nm=card.querySelector('.pc-name, .pc-info b, .pc-info strong');
          const first=chips[0].getBoundingClientRect();
          const nmr=nm?nm.getBoundingClientRect():null;
          const ov=(a,b)=>!(a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top);
          const ne=card.querySelector('.pc-need');const cs=getComputedStyle(ne);const lh=parseFloat(cs.lineHeight);const inner=ne.clientHeight-parseFloat(cs.paddingTop)-parseFloat(cs.paddingBottom);const needWhole=Math.abs(inner/lh-Math.round(inner/lh))<0.1&&Math.round(inner/lh)>=1;const kids=[...card.querySelector('.pc-info').children].map(k=>k.getBoundingClientRect());let ovk=false;for(let i=1;i<kids.length;i++)if(kids[i].top<kids[i-1].bottom-0.5)ovk=true;const inside=kids.every(k=>k.bottom<=cr.bottom+0.5&&k.right<=cr.right+0.5);const chipRows=new Set(chips.map(c=>Math.round(c.getBoundingClientRect().top))).size;return {needWhole,chips:out,rowsOverlap:ovk,allInside:inside,chipRows,gapToServing:Math.round(first.top-sv.bottom),chipOverName:nmr?chips.some(e=>ov(e.getBoundingClientRect(),nmr)):null,chipOverlap:chips.length>1?ov(chips[0].getBoundingClientRect(),chips[1].getBoundingClientRect()):false};}""")
        key=f'{w}x{h}_{sp}_{"story" if ft else "plain"}'; res[key]=r
        if sp=='v5_pax_accessibility' and ft:
          await pg.locator('.pcard2').screenshot(path=f'{OUT}_{w}x{h}_card.png')
          await pg.screenshot(path=f'{OUT}_{w}x{h}_full.png')
      res[f'{w}x{h}_errs']=errs; await ctx.close()
    await b.close()
  P=F=0
  for k,v in res.items():
    if k.endswith('errs'):
      ok=not v; print('PASS' if ok else 'FAIL',k,'沒有程式錯誤',v if v else ''); P+=ok; F+=not ok; continue
    mob=not k.startswith('1280')
    checks=[('標籤文字都在標籤框內、不折行',all(c['textIn'] and c['lines']==1 for c in v['chips'])),
            ('標籤都在卡片內、不蓋住姓名',all(c['inCard'] for c in v['chips']) and v['chipOverName'] is False),
            ('卡片內各列不互相重疊、都在卡片內',not v['rowsOverlap'] and v['allInside']),
            ('特殊需求顯示完整行（沒有半行被切）',v['needWhole']),
            ('讀屏仍讀得到完整名稱',all(len(c['sr'])>len(c['text']) or c['sr']==c['text'] for c in v['chips']) and all(('旅客' in c['sr'] or '觀光客' in c['sr'] or '娃娃車' in c['sr'] or '今日故事' in c['sr']) for c in v['chips']))]
    if mob: checks+= [('標籤與「目前服務旅客」標題留有間距（≥1px）',v['gapToServing']>=1),('窄版標籤排成一列',v['chipRows']==1),
                      ('窄版改用短標籤（≤3 字）',all(len(c['text'].replace('★ ',''))<=3 for c in v['chips']))]
    else: checks+= [('桌面維持完整標籤',all(c['text']==c['sr'] or c['sr'].startswith(c['text']) for c in v['chips']) and any(len(c['text'])>3 for c in v['chips']))]
    for n,ok in checks:
      print('PASS' if ok else 'FAIL',k,n,'' if ok else json.dumps({x:v[x] for x in ('gapToServing','chipOverName','chipRows')}|{'chips':[(c['text'],c['inCard'],c['lines']) for c in v['chips']]},ensure_ascii=False)); P+=bool(ok); F+=not ok
  print(f'\nSUMMARY {P}/{P+F} passed')
  if F: sys.exit(1)
asyncio.run(main())
