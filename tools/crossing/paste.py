# put the sea rendered without the ferry over the full pictures, with a soft edge
import json,os,sys,numpy as np
from PIL import Image
for nm in 'LP':
    os.makedirs(f'v4/{nm}',exist_ok=True); J=json.load(open(f'R{nm}3.json')); W,H=J['size']
    for s in J['shots']:
        p=s['out']; b=os.path.basename(p)
        if not os.path.exists(p): continue
        try: c=np.asarray(Image.open(p).convert('RGB')).astype(np.float32)
        except Exception: continue
        a=np.asarray(Image.open(f'v2/{nm}/{b}').convert('RGB')).astype(np.float32).copy(); x0,y0,x1,y1=s['box']; h,w=c.shape[:2]
        def edge(y,x):   # how well it fits here: compare a strip round the inside
            if y<0 or x<0 or y+h>H or x+w>W: return 99
            q=abs(a[y:y+h,x:x+w]-c).mean(2); k=np.zeros((h,w),bool); k[2:14]=k[-14:-2]=True; k[:,2:14]=k[:,-14:-2]=True; return q[k].mean()
        y0,x0=min(((y0+i,x0+j) for i in (0,-1,1) for j in (0,-1,1)),key=lambda t:edge(*t)); y1=y0+h; x1=x0+w
        fx=np.ones(w); fy=np.ones(h); r=np.clip((np.arange(22)+.5)/22,0,1); r=r*r*(3-2*r)
        if x0>0: fx[:22]=r
        if x1<W: fx[-22:]=r[::-1]
        if y0>0: fy[:22]=r
        if y1<H: fy[-22:]=r[::-1]
        m=(fy[:,None]*fx[None])[...,None]; d=abs(a[y0:y1,x0:x1]-c).mean(2)[(m[...,0]<1)&(m[...,0]>0)].mean(); a[y0:y1,x0:x1]=a[y0:y1,x0:x1]*(1-m)+c*m
        Image.fromarray((a+.5).astype('uint8')).save(f'v4/{nm}/{b}',compress_level=1); print(nm,b,'edge difference',round(float(d),2))
