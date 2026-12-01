import sys, json
from PIL import Image, ImageFilter
from collections import deque
src = Image.open(sys.argv[1]).convert('RGB'); out = sys.argv[2]
W,H = src.size
def cut(name, box, seeds='tlrb', scale=1, mode='light'):
    c = src.crop(box); w,h = c.size; px = c.load()
    if mode == 'key':
        border = [px[x,0] for x in range(w)] + [px[x,h-1] for x in range(w)] + [px[0,y] for y in range(h)] + [px[w-1,y] for y in range(h)]
        border.sort(key=sum); key = border[len(border)//2]
        is_bg = lambda p: sum((a-b)**2 for a,b in zip(p,key)) < 38**2
    elif mode == 'icon':
        is_bg = lambda p: min(p) > 196 and max(p)-min(p) < 34
    else:
        is_bg = lambda p: min(p) > 222 and max(p)-min(p) < 30
    bg = [[False]*h for _ in range(w)]; q = deque()
    def seed(x,y):
        if not bg[x][y] and is_bg(px[x,y]): bg[x][y]=True; q.append((x,y))
    for x in range(w):
        if 't' in seeds: seed(x,0)
        if 'b' in seeds: seed(x,h-1)
    for y in range(h):
        if 'l' in seeds: seed(0,y)
        if 'r' in seeds: seed(w-1,y)
    while q:
        x,y = q.popleft()
        for dx,dy in ((1,0),(-1,0),(0,1),(0,-1)):
            nx,ny = x+dx,y+dy
            if 0<=nx<w and 0<=ny<h and not bg[nx][ny] and is_bg(px[nx,ny]): bg[nx][ny]=True; q.append((nx,ny))
    o = Image.new('RGBA',(w,h)); op = o.load()
    for x in range(w):
        for y in range(h):
            if bg[x][y]: op[x,y]=(0,0,0,0); continue
            r,g,b = px[x,y]; a = 255
            edge = any(0<=x+dx<w and 0<=y+dy<h and bg[x+dx][y+dy] for dx,dy in ((1,0),(-1,0),(0,1),(0,-1)))
            if edge: a = int(max(0,min(255,(255-min(r,g,b))*255/110)))
            op[x,y]=(r,g,b,a)
    bb = o.getbbox(); o = o.crop(bb)
    if scale != 1: o = o.resize((int(o.width*scale), int(o.height*scale)), Image.LANCZOS)
    o.save(f'{out}/{name}.png', optimize=True)
    return o.size
A = {
 # 旅客（下緣被標籤切到，故不從下緣灌色）
 'pax_business': ((2,444,150,655),'tlr'), 'pax_vacation': ((148,450,310,655),'tlr'), 'pax_family': ((318,450,506,655),'tlr'),
 'pax_rush': ((508,444,655,655),'tlr'), 'pax_special': ((652,450,808,655),'tlr'), 'pax_foreign': ((832,448,968,655),'tlr'),
 'pax_lost': ((972,460,1108,655),'tlr'),
 # 地勤
 'staff_bust': ((1150,46,1342,242),'tlrb'), 'staff_front': ((1343,52,1442,228),'tlrb'), 'staff_side': ((1446,52,1546,228),'tlrb'), 'staff_back': ((1550,52,1660,228),'tlrb'),
 'exp_happy': ((1158,284,1246,364),'tlr'), 'exp_focus': ((1244,284,1330,364),'tlr'), 'exp_confused': ((1326,268,1414,364),'tlr'),
 'exp_nervous': ((1408,268,1496,364),'tlr'), 'exp_surprised': ((1490,262,1578,364),'tlr'), 'exp_thankful': ((1574,276,1672,364),'tlr'),
 # 事件圖示
 'ev_wrongGate': ((1140,458,1234,537),'tlrb'), 'ev_scanFail': ((1252,458,1346,537),'tlrb'), 'ev_dupSeat': ((1362,458,1452,537),'tlrb'),
 'ev_bigBag': ((1470,452,1562,537),'tlrb'), 'ev_seatChange': ((1576,452,1668,537),'tlrb'),
 'ev_late': ((1140,588,1234,664),'tlrb'), 'ev_passport': ((1252,588,1346,664),'tlrb'), 'ev_wheelchair': ((1366,588,1452,664),'tlrb'),
 'ev_gateChange': ((1462,590,1558,664),'tlrb'), 'ev_captain': ((1576,588,1668,664),'tlrb'),
 # 道具
 'p_pass': ((888,786,988,858),'tlrb'), 'p_passport': ((988,782,1052,858),'tlrb'), 'p_suitcase': ((1058,778,1118,860),'tlrb'),
 'p_seat': ((1118,782,1188,858),'tlrb'), 'p_headphones': ((1188,782,1248,858),'tlrb'), 'p_coffee': ((1250,786,1308,860),'tlrb'),
 'p_plane': ((995,866,1092,922),'tlrb'), 'p_star': ((1106,862,1164,918),'tlrb'), 'p_coin': ((1176,862,1232,918),'tlrb'), 'p_heart': ((1242,862,1302,918),'tlrb'),
 # UI 圖示
 'i_plane': ((22,772,66,816),'tlrb'), 'i_badge': ((204,774,246,814),'tlrb'), 'i_record': ((22,848,62,896),'tlrb'), 'i_gear': ((210,850,252,894),'tlrb'),
 'i_check': ((366,860,398,890),'tlrb'), 'i_search': ((504,860,532,888),'tlrb'), 'i_hand': ((628,860,662,888),'tlrb'), 'i_chat': ((752,862,782,889),'tlrb'),
 'i_timer': ((651,752,673,774),'tlrb'), 'i_star': ((771,752,795,776),'tlrb'),
 'e_question': ((1395,276,1418,306),'tlrb'), 'e_sweat': ((1450,272,1500,302),'tlrb'), 'e_excl': ((1555,268,1575,302),'tlrb'), 'e_heart': ((1640,280,1672,308),'tlrb'), 'e_sweat2': ((510,474,548,510),'tlrb'),
 'logo': ((4,10,324,200),'tlrb'),
}
info = {}
for k,(box,s) in A.items():
    mode = 'icon' if k.startswith('ev_') or k.startswith('e_') else 'key' if k.startswith('i_') else 'light'
    info[k] = cut(k, box, s, mode=mode)
# 背景（不去背，轉 JPEG）
src.crop((326,0,1135,397)).save(f'{out}/bg_gate.jpg', quality=92)
print(json.dumps(info))
