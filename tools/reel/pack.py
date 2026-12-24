# Turns rendered frames into what the page loads: one webp per frame plus motion.webp, a sheet of small maps
# that say how far each spot moves between one frame and the next (red = sideways, green = up/down).
# usage: pack.py name outdir quality [step]    step 2 keeps every 2nd frame and measures the result against the others
import sys,os,glob,json,numpy as np,cv2
from PIL import Image
name,out,q=sys.argv[1],sys.argv[2],int(sys.argv[3]); step=int(sys.argv[4]) if len(sys.argv)>4 else 1
F=sorted(glob.glob(f'out/{name}-???.png')); os.makedirs(out,exist_ok=True); cv2.setNumThreads(2)
im=[np.array(Image.open(f)) for f in F]; use=list(range(0,len(F),step)); 
if use[-1]!=len(F)-1: use.append(len(F)-1)
H,W=im[0].shape[:2]; alpha=im[0].shape[2]==4
def gray(a):   # for measuring movement: transparent pictures go over a flat blue so edges stand out
    a=a.astype(np.float32)
    if alpha: k=a[...,3:]/255; a=a[...,:3]*k+np.array([90,110,150.])*(1-k)
    g=cv2.cvtColor(np.clip(a[...,:3],0,255).astype(np.uint8),cv2.COLOR_RGB2GRAY); return cv2.createCLAHE(2.5,(8,8)).apply(g)
D=cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM); D.setFinestScale(1); D.setVariationalRefinementIterations(5)
gx,gy=np.meshgrid(np.arange(W,dtype=np.float32),np.arange(H,dtype=np.float32))
def samp(a,x,y): return cv2.remap(a,x.astype(np.float32),y.astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
def mid(f): # flow indexed by where things are at half time
    m=f.copy()
    for _ in range(4): m=samp(f,gx-.5*m[...,0],gy-.5*m[...,1])
    return m
# stray outliers are clipped below, so real movement keeps fine steps
S=8; tw,th=W//S,H//S; C=8; maps=[]
for a,b in zip(use,use[1:]):
    A,B=gray(im[a]),gray(im[b]); m1=mid(D.calc(A,B,None)); m2=-mid(D.calc(B,A,None))
    e=[np.abs(samp(A.astype(np.float32),gx-.5*m[...,0],gy-.5*m[...,1])-samp(B.astype(np.float32),gx+.5*m[...,0],gy+.5*m[...,1])) for m in (m1,m2)]
    w=[1/(cv2.GaussianBlur(x,(0,0),4)**2+1) for x in e]; m=(m1*w[0][...,None]+m2*w[1][...,None])/(w[0]+w[1])[...,None]
    maps.append(cv2.resize(cv2.medianBlur(m.astype(np.float32),5),(tw,th),interpolation=cv2.INTER_AREA))
R=float(np.ceil(max(np.percentile(np.abs(m),99.7) for m in maps)*1.15+1)); rows=-(-len(maps)//C); sheet=np.zeros((rows*th,C*tw,3),np.uint8)
for i,m in enumerate(maps): y,x=i//C*th,i%C*tw; sheet[y:y+th,x:x+tw,:2]=np.clip(np.round(m/R*127+128),0,255)
Image.fromarray(sheet).save(f'{out}/motion.webp',lossless=True,method=6)
for n,i in enumerate(use): Image.fromarray(im[i]).save(f'{out}/{n:03d}.webp',quality=q,method=6,alpha_quality=80)
info=dict(n=len(use),w=W,h=H,range=R,tw=tw,th=th,cols=C,rows=rows); json.dump(info,open(f'{out}/info.json','w'))
print(name,info,'KB',round(sum(os.path.getsize(f'{out}/{f}') for f in os.listdir(out))/1024))
if step==2:
    err=[]
    for k,(a,b) in enumerate(zip(use,use[1:])):
        if b-a!=2: continue
        m=(sheet[k//C*th:k//C*th+th,k%C*tw:k%C*tw+tw,:2].astype(np.float32)-128)/127*R; m=cv2.resize(m,(W,H)); A,B,T=(im[i].astype(np.float32) for i in (a,b,a+1))
        g=(samp(A,gx-.5*m[...,0],gy-.5*m[...,1])+samp(B,gx+.5*m[...,0],gy+.5*m[...,1]))/2; err.append((np.abs(g-T).mean(),np.abs((A+B)/2-T).mean(),np.abs(A-T).mean()))
        if k in (len(use)//4,len(use)//2,len(use)*3//4): Image.fromarray(np.clip(np.hstack([g,T]),0,255).astype(np.uint8)).save(f'cmp-{name}-{k}.png')
    print('mean error vs the true in-between frame: warped %.2f, faded %.2f, nearest %.2f'%tuple(np.mean(err,0)))
