# colour grade the renders and save them for the web
import sys,os,glob,numpy as np
from concurrent.futures import ThreadPoolExecutor as T
from PIL import Image,ImageFilter
D=os.path.dirname(os.path.abspath(__file__)); O=sys.argv[1]; Q=int(sys.argv[2])
def go(p):
    s='wide' if '/L/' in p else 'tall'; o=f'{O}/{s}/{os.path.basename(p)[:-4]}.webp'
    try: a=np.asarray(Image.open(p).convert('RGB')).astype(np.float32)/255
    except Exception: return 0
    a=np.clip(a*1.10,0,1); a=a+(a*a*(3-2*a)-a)*.35                      # lift, then contrast
    l=a.mean(2,keepdims=True); a=l+(a-l)*1.16                            # colour
    a=a*(1+(np.array([.07,.015,-.07])*np.clip(l*1.6,0,1)))               # warm the lights, leave the shadows cool
    Image.fromarray((np.clip(a,0,1)*255+.5).astype('uint8')).filter(ImageFilter.UnsharpMask(1.1,45,2)).save(o,quality=Q,method=6); return os.path.getsize(o)
with T(3) as p: n=[x for x in p.map(go,sorted(glob.glob(D+'/L/*.png')+glob.glob(D+'/P/*.png'))) if x]; print(len(n),'frames',round(sum(n)/1e6,2),'MB')
