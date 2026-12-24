# Cuts the surface textures out of real photos (Unsplash licence, free to use). Save each one 4000 px wide as
# hi-<name>.jpg in the folder named by PHOTOS, from https://images.unsplash.com/photo-<id>?w=4000 :
#   latteB 1512568400610-62da28bc8a13    bun2  1594212699903-ec8a3eca50f5    bacon 1606851682837-019baf2e8da4
#   lettuce 1622206151226-18ca2c9ab4a1   egg   1525351484163-7529414344d8    beans 1447933601403-0c6688de566e
# usage: textures.py bed latte beans      (the others were for an older sandwich scene)
import numpy as np,cv2,sys,os
os.makedirs('tex',exist_ok=True)
from scipy import ndimage as I
P=os.environ.get('PHOTOS','../ph')+'/hi-'; rd=lambda n:cv2.imread(P+n+'.jpg').astype(np.float32); wr=lambda n,a:cv2.imwrite(f'tex/{n}.png',np.clip(a,0,255).astype(np.uint8))
def fill(a,m,blur=30):         # outside the mask, mirror the picture back across its edge (never a smear)
    ix=I.distance_transform_edt(~m,return_distances=False,return_indices=True); y,x=np.mgrid[:m.shape[0],:m.shape[1]]
    ry,rx=2*ix[0]-y,2*ix[1]-x; ok=(ry>=0)&(ry<m.shape[0])&(rx>=0)&(rx<m.shape[1]); ry,rx=np.where(ok,ry,ix[0]),np.where(ok,rx,ix[1]); ok&=m[ry,rx]; ry,rx=np.where(ok,ry,ix[0]),np.where(ok,rx,ix[1])
    return np.where(m[...,None],a,a[ry,rx])
def poly(sh,pts,inset): m=np.zeros(sh[:2],np.uint8); cv2.fillPoly(m,[np.array(pts,np.int32)],1); return cv2.erode(m,np.ones((inset,inset),np.uint8))>0
def flat(a,s,k):               # take out broad light and shade, keep the detail
    l=cv2.GaussianBlur(a.mean(2),(0,0),s)+1; return a*((l.mean()/l)**k)[...,None]
def job_bun():
    b=rd('bun2'); t=[(1905,1000),(1930,900),(2000,800),(2120,710),(2300,660),(2480,640),(2650,630),(2800,645),(2950,670),(3100,680),(3220,735),(3320,815),(3410,925),(3455,1035),(3462,1150),(3450,1300),(3390,1390),(3340,1270),(3200,1195),(3000,1125),(2800,1100),(2500,1095),(2300,1100),(2100,1110),(1960,1115),(1912,1090)]
    x0,y0,x1,y1=1800,540,3560,1500; wr('bun_top',fill(b[y0:y1,x0:x1],poly((y1-y0,x1-x0),[(x-x0,y-y0) for x,y in t],61)))
    t=[(1862,2140),(1915,2075),(2140,2025),(2400,2065),(2650,2090),(2900,2105),(3150,2100),(3325,2120),(3345,2160),(3315,2250),(3245,2330),(3100,2398),(2900,2430),(2600,2440),(2350,2425),(2180,2385),(2050,2325),(1935,2240)]
    x0,y0,x1,y1=1760,1960,3460,2520; wr('bun_bot',fill(b[y0:y1,x0:x1],poly((y1-y0,x1-x0),[(x-x0,y-y0) for x,y in t],45)))
    c=flat(b[760:1050,2230:2830],60,.8); c=np.hstack([c,c[:,::-1]]); wr('crust',np.vstack([c,c[::-1]]))
def job_egg():
    e=rd('egg'); t=[(270,2000),(330,1700),(430,1550),(560,1400),(740,1250),(900,1120),(1080,1010),(1200,970),(1500,960),(1650,905),(1850,875),(2150,885),(2400,915),(2550,1005),(2700,1105),(2840,1200),(2940,1330),(2990,1500),(2980,1700),(2960,1950),(2890,2200),(2790,2390),(2600,2540),(2350,2665),(2050,2745),(1750,2785),(1450,2790),(1250,2720),(1000,2600),(800,2540),(600,2430),(430,2360),(335,2240)]
    x0,y0,x1,y1=150,760,3110,2900; m=poly((y1-y0,x1-x0),[(x-x0,y-y0) for x,y in t],41); wr('egg',cv2.resize(fill(e[y0:y1,x0:x1],m),None,fx=.6,fy=.6,interpolation=cv2.INTER_AREA)); np.save('tex/egg_outline.npy',np.array(t,np.float32))
def job_bacon():
    b=rd('bacon'); ys=np.arange(0,2401,400); L=dict(a=([1150,1110,1130,1120,1150,1210,1330],[1680,1660,1690,1740,1800,1890,2010]),b=([1810,1790,1810,1940,2010,2120,2200],[2370,2370,2390,2500,2590,2510,2690]),c=([2650,2650,2640,2690,2770,2880,3010],[3220,3190,3190,3250,3360,3490,3630]))
    for n,(l,r) in L.items():
        y=np.linspace(20,2380,1800); l_,r_=np.interp(y,ys,l),np.interp(y,ys,r); v=np.linspace(0,1,460)[:,None]; mx=(l_+(r_-l_)*v).astype(np.float32); wr('bacon_'+n,cv2.remap(b,mx,np.repeat(y[None],460,0).astype(np.float32),cv2.INTER_CUBIC))
def job_leaf():
    l=rd('lettuce')[430:1750]; mx,mn=l.max(2),l.min(2); sat=(mx-mn)/(mx+1); a=np.clip((sat-.17)/.16,0,1); lab,n=I.label(a>.5); sz=I.sum(a>.5,lab,range(1,n+1)); keep=lab==(1+int(np.argmax(sz))); keep=I.binary_fill_holes(I.binary_dilation(keep,iterations=3)); a=a*keep; a[640:]=np.maximum(a[640:],np.linspace(0,1,a.shape[0]-640)[:,None]>.12)
    a=cv2.GaussianBlur(I.grey_erosion(a,size=3).astype(np.float32),(0,0),1.1); c=fill(l,a>.75,4); c=c*(.35+.65*a[...,None])+c*.65*(1-a[...,None]); g=c/255; g=g**1.25; g=g*np.array([.62,.86,.80]); o=np.dstack([g*255,a*255]); o=cv2.resize(o,None,fx=.6,fy=.6,interpolation=cv2.INTER_AREA); wr('leaf',np.hstack([o,o[:,::-1]]))
def job_bed():
    l=rd('lettuce')[1230:2667]; g=(cv2.resize(l,None,fx=.5,fy=.5,interpolation=cv2.INTER_AREA)/255)**1.2*np.array([.62,.86,.80]); wr('bed',g*255)
def job_latte():
    b=rd('latteB'); cx,cy,R=2030,2908,795; s=b[cy-R:cy+R,cx-R:cx+R]; y,x=np.mgrid[-1:1:s.shape[0]*1j,-1:1:s.shape[1]*1j]; wr('latte',fill(s,np.hypot(x,y)<.985,8))
def job_beans():
    b=rd('beans'); B=dict(c0=(115,525,196,158,78),c1=(1370,1083,220,158,6),c2=(1560,1205,226,172,4),c3=(953,1290,222,160,62),c4=(1632,1372,196,116,-58),c5=(1490,290,236,146,-40),c6=(965,512,226,140,-36),r0=(1130,567,200,120,4),r1=(340,425,176,136,84),r2=(730,1062,196,126,30),r3=(1310,1372,170,150,40),r4=(510,1268,266,140,84))
    for n,(cx,cy,L,Wd,an) in B.items():
        a=np.radians(an); v,u=np.mgrid[-1:1:200j,-1:1:300j]; X=u*L/2*.97; Y=v*Wd/2*.97; mx=(cx+X*np.cos(a)-Y*np.sin(a)).astype(np.float32); my=(cy+X*np.sin(a)+Y*np.cos(a)).astype(np.float32); s=cv2.remap(b,mx,my,cv2.INTER_CUBIC); wr('bean_'+n,flat(fill(s,np.hypot(u,v)<.93,3),45,.75)*1.12)
if __name__=='__main__':
    for j in sys.argv[1:]: globals()['job_'+j]()
