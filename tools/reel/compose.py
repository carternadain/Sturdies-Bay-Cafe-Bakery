# Joins the layers of the coffee scene: beans re-rendered around the cup go into the full pictures; the cup stays see-through.
import sys,os,glob,cv2,numpy as np
from PIL import Image
kind,old=sys.argv[1:3]
for f in sorted(glob.glob(f'out/Lcup-{kind}-???.png')):
    k=f[-7:-4]; c=np.array(Image.open(f)); a=c[...,3]; b=np.array(Image.open(f'out/{old}-{k}.png').convert('RGB')).astype(np.float32); g=f'out/Lbeans-{kind}-{k}.png'; n=np.array(Image.open(g).convert('RGB')).astype(np.float32) if os.path.exists(g) else b*0+12; H,W=a.shape
    ys,xs=np.nonzero(a>8); m=np.zeros((H,W),np.float32); m[max(0,ys.min()-45):ys.max()+46,max(0,xs.min()-45):xs.max()+46]=1; m=cv2.GaussianBlur(cv2.copyMakeBorder(m,60,60,60,60,cv2.BORDER_REPLICATE),(0,0),6)[60:-60,60:-60,None]
    o=n*m+b*(1-m)
    if not os.path.exists(g): assert a.min()>250,k; o[:]=12        # nothing but milk in view: the beans are never seen
    Image.fromarray(np.clip(o,0,255).astype(np.uint8)).save(f'out/pour-{kind}-{k}.png'); Image.fromarray(c).save(f'out/pour-{kind}-front-{k}.png')
