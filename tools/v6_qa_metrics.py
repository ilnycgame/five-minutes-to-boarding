import sys, json, numpy as np
from PIL import Image
from scipy import ndimage
def m(path):
    im=np.array(Image.open(path).convert('RGBA')).astype(int); a=im[...,3]; H,W=a.shape
    r={}
    r['size']=[W,H]
    anyb=np.argwhere(a>0); r['bbox_alpha_gt0']=[int(anyb[:,1].min()),int(anyb[:,0].min()),int(anyb[:,1].max())+1,int(anyb[:,0].max())+1]
    sol=a>128; b=np.argwhere(sol); r['bbox_alpha_gt128']=[int(b[:,1].min()),int(b[:,0].min()),int(b[:,1].max())+1,int(b[:,0].max())+1]
    r['touch_edge_gt0']=bool(a[0].any() or a[-1].any() or a[:,0].any() or a[:,-1].any())
    lab,n=ndimage.label(a>0); sizes=ndimage.sum(np.ones_like(a),lab,range(1,n+1))
    main=sizes.max(); r['components']=int(n); r['stray_components']=int((sizes<main*0.01).sum()); r['stray_pixels']=int(sizes[sizes<main*0.01].sum())
    semi=(a>0)&(a<255); r['semi_alpha_px']=int(semi.sum())
    # faint background haze: alpha 1..30
    r['haze_px_alpha1_30']=int(((a>0)&(a<=30)).sum())
    # light fringe: edge pixels of solid mask that are near-white
    er=sol & ~ndimage.binary_erosion(sol,iterations=2)
    light=(im[...,0]>225)&(im[...,1]>225)&(im[...,2]>225)
    r['edge_light_ratio']=round(float((er&light).sum()/max(er.sum(),1)),4)
    # foot baseline = lowest solid row; also center x of solid mask
    r['baseline_y']=r['bbox_alpha_gt128'][3]
    ys,xs=np.nonzero(sol); r['centroid']=[round(float(xs.mean()),1),round(float(ys.mean()),1)]
    r['fill_height_ratio']=round((r['bbox_alpha_gt128'][3]-r['bbox_alpha_gt128'][1])/H,3)
    return r, sol
out={}; masks={}
for p in sys.argv[1:]:
    k=p.split('/')[-2]+'/'+p.split('/')[-1]; out[k],masks[k]=m(p)
# jitter between expressions: IoU of lower body (bottom 55%)
ks=[k for k in masks if 'source_1024/pax' in k]
if len(ks)>1:
    def low(s): s=s.copy(); s[:int(s.shape[0]*0.45)]=False; return s
    j={}
    for i in range(len(ks)):
        for t in range(i+1,len(ks)):
            A,B=low(masks[ks[i]]),low(masks[ks[t]])
            j[ks[i].split('_')[-1][:-4]+'_vs_'+ks[t].split('_')[-1][:-4]]=round(float((A&B).sum()/(A|B).sum()),3)
    out['lower_body_IoU']=j
print(json.dumps(out,indent=1,ensure_ascii=False))
