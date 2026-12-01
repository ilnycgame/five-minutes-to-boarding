import numpy as np, os
from PIL import Image
src='/home/claude/v6pilot_in/source_1024/'; out='/home/claude/v6preview/src/assets/v6/'; os.makedirs(out,exist_ok=True)
def clean(im):
    a=np.array(im); al=a[...,3]
    al[al<=30]=0; al[al>=245]=255; a[...,3]=al
    return Image.fromarray(a)
# shared bbox for 3 expressions so feet/position stay aligned
ims={e:clean(Image.open(src+f'pax_businesswoman_{e}.png').convert('RGBA')) for e in ['happy','worried','angry']}
bb=[min(i.getbbox()[0] for i in ims.values()),min(i.getbbox()[1] for i in ims.values()),max(i.getbbox()[2] for i in ims.values()),max(i.getbbox()[3] for i in ims.values())]
for e,i in ims.items():
    c=i.crop(bb); c=c.resize((round(c.width*345/c.height),345),Image.LANCZOS); c.save(out+f'pax_businesswoman_{e}.png'); print(e,bb,c.size)
s=clean(Image.open(src+'staff_male_computer.png').convert('RGBA')); c=s.crop(s.getbbox()); c=c.resize((round(c.width*339/c.height),339),Image.LANCZOS); c.save(out+'staff_male_computer.png'); print('staff',c.size)
