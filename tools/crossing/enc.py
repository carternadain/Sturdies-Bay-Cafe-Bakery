# colour grade the renders and save them for the web
import sys,os,glob,numpy as np
from concurrent.futures import ThreadPoolExecutor as T
from PIL import Image,ImageFilter
import flight as f
D=os.path.dirname(os.path.abspath(__file__)); O=sys.argv[1]; Q=int(sys.argv[2]); SRC=sys.argv[3] if len(sys.argv)>3 else D
def horizon(a,p):
    # the modelled sea stops 80 km out, short of the true horizon: fill that sliver with the haze either side of it
    H,W=a.shape[:2]; por='/P/' in p; s=f.shot(int(os.path.basename(p)[:-4])/(63 if por else 79),'',por); c=np.array(s['cam']); d=np.array(s['look'])-c; d/=np.linalg.norm(d); r=np.cross(d,[0,0,1]); r/=np.linalg.norm(r); u=np.cross(r,d); F=s['lens']/36*max(W,H)
    X=(np.arange(W)+.5-W/2)/F; Y=(H/2-np.arange(H)-.5)/F; dz=d[2]+Y*u[2]; k=np.where(dz<0,-c[2]/np.minimum(dz,-1e-9),np.inf)[:,None]
    e=c[0]+k*(d[0]+X[None]*r[0]+Y[:,None]*u[0]); n=c[1]+k*(d[1]+X[None]*r[1]+Y[:,None]*u[1]); out=(dz<0)[:,None]&(np.maximum(abs(e-476975),abs(n-5413740))>80000)
    if not out.any(): return a
    a=a.copy(); top=int(np.argmax(dz<0))-3
    for x in range(W):
        q=np.nonzero(out[:,x])[0]
        if not len(q): continue
        y1=min(H-1,q[-1]+5); y0=max(top,0); lo=a[y1:y1+4,max(0,x-6):x+7].mean((0,1)); hi=a[max(0,top-4):top+1,max(0,x-6):x+7].mean((0,1)) if top>0 else lo
        w=np.linspace(0,1,y1-y0+1)[:,None]; w=w*w*(3-2*w); a[y0:y1+1,x]=hi*(1-w)+lo*w
    return a
def go(p):
    s='wide' if '/L/' in p else 'tall'; o=f'{O}/{s}/{os.path.basename(p)[:-4]}.webp'
    try: a=np.asarray(Image.open(p).convert('RGB')).astype(np.float32)/255
    except Exception: return 0
    a=horizon(a,p); a=np.clip(a*1.10,0,1); a=a+(a*a*(3-2*a)-a)*.35                      # lift, then contrast
    l=a.mean(2,keepdims=True); a=l+(a-l)*1.16                            # colour
    a=a*(1+(np.array([.07,.015,-.07])*np.clip(l*1.6,0,1)))               # warm the lights, leave the shadows cool
    Image.fromarray((np.clip(a,0,1)*255+.5).astype('uint8')).filter(ImageFilter.UnsharpMask(1.1,45,2)).save(o,quality=Q,method=6); return os.path.getsize(o)
with T(3) as p: n=[x for x in p.map(go,sorted(glob.glob(SRC+'/L/*.png')+glob.glob(SRC+'/P/*.png'))) if x]; print(len(n),'frames',round(sum(n)/1e6,2),'MB')
