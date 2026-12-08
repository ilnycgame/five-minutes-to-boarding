#!/usr/bin/env python3
# 用法：python3 tools/make_sky_mask.py src/assets/bg_gate_fgmask.png（另輸出 /tmp/mask_vis.png 供檢查）
# 由 bg_gate.png 產生「室內前景」遮罩：天空（窗外）透明，其餘不透明
from PIL import Image, ImageFilter
import numpy as np, sys
im=np.asarray(Image.open('src/assets/bg_gate.png').convert('RGB')).astype(int)
H,W,_=im.shape
r,g,b=im[...,0],im[...,1],im[...,2]
bright=(r+g+b)/3
sky=((b>=r+4)&(b>=g-2)&(bright>150))|((bright>220)&(abs(r-g)<16)&(abs(g-b)<18))
Y,X=np.mgrid[0:H,0:W]
win=(X>=148)&(Y>=6)&(Y<=104)&((X<=572)|((X<=632)&(Y<=26)))
cut=((X>=465)&(X<=631)&(Y>=25)&(Y<=75)) | ((X>=488)&(X<=506)&(Y<=30)) | ((X>=586)&(X<=604)&(Y<=30)) | ((X>=38)&(X<=182)&(Y<=86))
m=sky&win&~cut
mi=Image.fromarray((m*255).astype('uint8')).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.MinFilter(3))
m2=np.asarray(mi)>127
vis=im.copy(); vis[m2]=(vis[m2]*0.4+np.array([255,0,0])*0.6)
Image.fromarray(vis.astype('uint8')).resize((W*2,H*2)).save('/tmp/mask_vis.png')
# 前景遮罩：天空 alpha 0，其他 255，邊緣柔化
a=Image.fromarray(((~m2)*255).astype('uint8')).filter(ImageFilter.GaussianBlur(0.6))
out=Image.merge('LA',(Image.new('L',(W,H),0),a))
out.save(sys.argv[1], optimize=True)
