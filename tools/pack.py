import sys
from PIL import Image
from collections import deque
P='/home/claude/pack'; O='/home/claude/fmb/src/assets'
report=[]
def components(a, w, h):
    seen=[[False]*h for _ in range(w)]; comps=[]
    for sx in range(w):
        for sy in range(h):
            if seen[sx][sy] or a[sx,sy] < 20: continue
            q=deque([(sx,sy)]); seen[sx][sy]=True; pts=[]
            while q:
                x,y=q.popleft(); pts.append((x,y))
                for dx in (-1,0,1):
                    for dy in (-1,0,1):
                        nx,ny=x+dx,y+dy
                        if 0<=nx<w and 0<=ny<h and not seen[nx][ny] and a[nx,ny]>=20: seen[nx][ny]=True; q.append((nx,ny))
            comps.append(pts)
    return comps
def clean_char(src, dst, keep_small_inside=True):
    im=Image.open(f'{P}/{src}').convert('RGBA'); w,h=im.size; a=im.getchannel('A').load(); px=im.load()
    comps=components(a,w,h); total=sum(len(c) for c in comps); big=max(len(c) for c in comps); removed=0
    for c in comps:
        xs=[p[0] for p in c]; ys=[p[1] for p in c]
        touches = min(xs)<=1 or min(ys)<=1 or max(xs)>=w-2 or max(ys)>=h-2
        thin = (max(xs)-min(xs) <= 3) or (max(ys)-min(ys) <= 3)
        if len(c) != big and ((touches and len(c) < 0.06*total) or thin or len(c) < 12):
            for x,y in c: px[x,y]=(0,0,0,0)
            removed += len(c)
    bb=im.getbbox(); im=im.crop(bb); im.save(f'{O}/{dst}.png', optimize=True)
    report.append(f'{src}: 移除 {removed} 個碎片像素，輸出 {im.size}')
def light_key(im, thr=226, sat=34):
    im=im.convert('RGBA'); w,h=im.size; px=im.load(); bg=[[False]*h for _ in range(w)]; q=deque()
    isbg=lambda p: min(p[:3])>thr and max(p[:3])-min(p[:3])<sat
    for x in range(w):
        for y in (0,h-1):
            if isbg(px[x,y]) and not bg[x][y]: bg[x][y]=True; q.append((x,y))
    for y in range(h):
        for x in (0,w-1):
            if isbg(px[x,y]) and not bg[x][y]: bg[x][y]=True; q.append((x,y))
    while q:
        x,y=q.popleft()
        for dx,dy in ((1,0),(-1,0),(0,1),(0,-1)):
            nx,ny=x+dx,y+dy
            if 0<=nx<w and 0<=ny<h and not bg[nx][ny] and isbg(px[nx,ny]): bg[nx][ny]=True; q.append((nx,ny))
    for x in range(w):
        for y in range(h):
            if bg[x][y]: px[x,y]=(0,0,0,0)
            elif any(0<=x+dx<w and 0<=y+dy<h and bg[x+dx][y+dy] for dx,dy in ((1,0),(-1,0),(0,1),(0,-1))):
                r,g,b,_=px[x,y]; px[x,y]=(r,g,b,int(max(0,min(255,(255-min(r,g,b))*255/110))))
    return im.crop(im.getbbox())
def color_key(im, tol=40):
    im=im.convert('RGBA'); w,h=im.size; px=im.load()
    border=[px[x,0] for x in range(w)]+[px[x,h-1] for x in range(w)]+[px[0,y] for y in range(h)]+[px[w-1,y] for y in range(h)]
    border.sort(key=lambda p: sum(p[:3])); key=border[len(border)//2]
    isbg=lambda p: sum((a-b)**2 for a,b in zip(p[:3],key[:3])) < tol*tol
    bg=[[False]*h for _ in range(w)]; q=deque()
    for x in range(w):
        for y in range(h):
            if (x in (0,w-1) or y in (0,h-1)) and isbg(px[x,y]): bg[x][y]=True; q.append((x,y))
    while q:
        x,y=q.popleft()
        for dx,dy in ((1,0),(-1,0),(0,1),(0,-1)):
            nx,ny=x+dx,y+dy
            if 0<=nx<w and 0<=ny<h and not bg[nx][ny] and isbg(px[nx,ny]): bg[nx][ny]=True; q.append((nx,ny))
    for x in range(w):
        for y in range(h):
            if bg[x][y]: px[x,y]=(0,0,0,0)
    return im.crop(im.getbbox())
def ui(src, box, dst, mode='light', **kw):
    im=Image.open(f'{P}/ui/{src}').convert('RGBA').crop(box)
    out = light_key(im, **kw) if mode=='light' else color_key(im, **kw)
    out.save(f'{O}/{dst}.png', optimize=True); report.append(f'ui/{src}: 裁切 {box} → {dst} {out.size}')
chars={'passenger_business':'pax_business','passenger_vacation':'pax_vacation','passenger_family':'pax_family','passenger_rushing':'pax_rush',
 'passenger_assistance':'pax_special','passenger_international':'pax_foreign','passenger_wrong_gate':'pax_lost','staff_female':'staff_female','staff_male':'staff_male'}
for s,d in chars.items(): clean_char(f'characters/{s}.png', d)
bg=Image.open(f'{P}/backgrounds/gate_B16.png').convert('RGB').crop((0,24,751,280)); bg.save(f'{O}/bg_gate.png', optimize=True)
report.append('backgrounds/gate_B16.png: 裁掉上方 24px（含「主要場景：登機門（背景）」標題字）→ 751×256')
ui('airplane.png',(38,6,240,106),'p_plane')
ui('passport.png',(14,2,97,110),'p_passport')
ui('scanner.png',(28,4,100,109),'p_scanner')
ui('suitcase_blue.png',(14,18,67,125),'p_suit_blue')
ui('suitcase_pink.png',(10,28,72,125),'p_suit_pink')
ui('btn_allow.png',(30,30,88,84),'ic_allow','key',tol=46)
ui('btn_hold.png',(26,26,72,80),'ic_hold','key',tol=46)
ui('btn_assist.png',(24,34,66,76),'ic_assist','key',tol=46)
ui('timer.png',(6,12,48,56),'ic_timer','key',tol=46)
ui('score.png',(20,12,64,52),'ic_score','key',tol=46)
print('\n'.join(report))
