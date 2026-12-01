# 只取新圖臉部區域，以羽化遮罩貼回 V5.1 原始 PNG；臉部以外與原檔逐像素相同
import sys, numpy as np
from PIL import Image, ImageFilter
orig_p, new_dir, out_dir = sys.argv[1:4]
O = Image.open(orig_p).convert('RGBA')
x0,y0,x1,y1 = 125,42,197,117          # 4 倍 ROI (500,168,788,468) ÷ 4
mask = Image.new('L', O.size, 0); mask.paste(255, (x0+3,y0+3,x1-3,y1-3)); mask = mask.filter(ImageFilter.GaussianBlur(2))
for e in ['happy','worried','angry']:
    N = Image.open(f'{new_dir}/pax_businesswoman_{e}_native.png').convert('RGBA')
    out = Image.composite(N, O, mask)
    a = np.array(out); a[...,3] = np.array(O)[...,3]; Image.fromarray(a).save(f'{out_dir}/pax_businesswoman_{e}.png')
    d = np.abs(np.array(out).astype(int)-np.array(O).astype(int)).max(-1); ys,xs = np.nonzero(d)
    print(e, '變更像素', int((d>0).sum()), '範圍', (int(xs.min()),int(ys.min()),int(xs.max()),int(ys.max())) if len(xs) else None)
