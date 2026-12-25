# cut the whale photo into layers: the bay without whale or boats, the whale above the water, and its splash and reflection
import sys,os,numpy as np,cv2
src,out=sys.argv[1:3]; a=cv2.imread(src)
if a.shape[1]<2400: a=cv2.resize(a,None,fx=2,fy=2,interpolation=cv2.INTER_LANCZOS4)   # a small copy: work at twice the size so the cut-out has smooth edges
H,W=a.shape[:2]; k=W/1280; R=lambda *v:[int(round(x*k)) for x in v]
def soft(m,s): return cv2.GaussianBlur(m.astype(np.float32),(0,0),s*k)
clean=a.copy()
clean=clean.astype(np.float32)
def cover(x0,y0,x1,y1,dx,edge=14,feather=10,mirror=False):   # rows from dx to the side, given the tone that runs from the left edge of the gap to the right
    X0,Y0,X1,Y1,D,E,F=R(x0,y0,x1,y1,dx,edge,feather); n=X1-X0; p=clean[Y0:Y1,X0+D:X1+D].copy()
    if mirror: p=p[:,::-1]
    g=lambda v:cv2.GaussianBlur(v,(0,0),sigmaX=max(1e-3,n/7),sigmaY=2.5*k,borderType=cv2.BORDER_REFLECT)
    l=cv2.GaussianBlur(clean[Y0:Y1,X0-E:X0].mean(1,keepdims=True),(1,0),sigmaX=1e-3,sigmaY=2.5*k) if 0 else clean[Y0:Y1,X0-E:X0].mean(1); r=clean[Y0:Y1,X1:X1+E].mean(1)
    sm=lambda v:cv2.GaussianBlur(v[:,None],(0,0),sigmaX=1e-3,sigmaY=2.5*k)[:,0]; l,r=sm(l),sm(r); t=np.linspace(0,1,n)[None,:,None]; tone=l[:,None]*(1-t)+r[:,None]*t
    q=p-g(p)+tone; m=np.ones((Y1-Y0,n),np.float32); e=np.clip((np.arange(n)+.5)/F,0,1); m*=np.minimum(e,e[::-1])[None]; f=np.clip((np.arange(Y1-Y0)+.5)/(3*k),0,1)[:,None]; m*=np.minimum(f,f[::-1]); m=(m*m*(3-2*m))[...,None]
    clean[Y0:Y1,X0:X1]=clean[Y0:Y1,X0:X1]*(1-m)+q*m
cover(180,230,296,264,-140); cover(874,228,1046,266,180)          # boats
cover(646,168,734,248,96)                                           # hills behind the fin
cover(430,240,968,392,-430,feather=60)                                       # water behind the whale
clean=np.clip(clean,0,255).astype(np.uint8)
# the whale itself, above the waterline
wl=283.4; x0,y0,x1,y1=R(530,170,775,292); c=a[y0:y1,x0:x1]; g=np.full(c.shape[:2],cv2.GC_PR_BGD,np.uint8); yy,xx=np.mgrid[0:c.shape[0],0:c.shape[1]]; X=xx/k+530; Y=yy/k+170
lum=c.mean(2); g[lum>150]=cv2.GC_BGD
g[(X>722)&(Y<267)]=cv2.GC_BGD
body=(Y>262)&(X>600)&(X<735)&(Y<281)|(lum<48)&(X>655)&(X<725)&(Y>180)&(Y<262); g[body]=cv2.GC_FGD
g[(X<546)|(X>752)|(Y<177)|((Y<250)&((X<655-(Y-180)*.18)|(X>722)))]=cv2.GC_BGD
cv2.grabCut(c,g,None,np.zeros((1,65)),np.zeros((1,65)),6,cv2.GC_INIT_WITH_MASK); m=((g==1)|(g==3)).astype(np.uint8)
m[(lum>146)&(Y>255)]=0
n,l,st,_=cv2.connectedComponentsWithStats(m); m=(l==1+np.argmax(st[1:,4])).astype(np.uint8); m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((3,3),np.uint8),iterations=max(1,int(k)))
al=np.clip((soft(m,.55)-.5)*1.5+.42,0,1); al*=np.clip((wl-Y)*.8+.5,0,1)
# colour of the edge pixels: pull it in from the whale, so no bright rim of water comes along
inner=cv2.erode(m,np.ones((3,3),np.uint8),iterations=max(1,int(round(k)))); fill=cv2.inpaint(c,((inner==0)&(cv2.dilate(m,np.ones((3,3),np.uint8),iterations=int(3*k))>0)).astype(np.uint8)*255,2*k,cv2.INPAINT_TELEA); col=np.where(inner[...,None]>0,c,fill)
whale=np.dstack([col,(al*255).astype(np.uint8)])
# splash and reflection: the photo itself, with a soft outline
bx0,by0,bx1,by1=R(490,262,900,400); d=a[by0:by1,bx0:bx1]; yy,xx=np.mgrid[0:d.shape[0],0:d.shape[1]]; X=xx/k+490; Y=yy/k+262
s=lambda v,p,q:(lambda t:t*t*(3-2*t))(np.clip((v-p)/(q-p),0,1))
band=np.where((X>541)&(X<746),s(Y,281,284.5),s(Y,264,271))*(1-s(Y,290,300))*s(X,500,520)*(1-s(X,868,892)); refl=(1-s(np.hypot((X-700)/70,(Y-300)/85),.62,1))*s(Y,283.5,287)
splash=np.dstack([d,(np.maximum(band,refl)*255).astype(np.uint8)])
q=int(os.environ.get('Q','80'))
from PIL import Image
sv=lambda i,n,**o:Image.fromarray(cv2.cvtColor(i,cv2.COLOR_BGRA2RGBA if i.shape[2]==4 else cv2.COLOR_BGR2RGB)).save(f'{out}/{n}.webp',method=6,**o)
sv(clean,'bay',quality=q); sv(whale,'whale',quality=88,alpha_quality=95); sv(splash,'splash',quality=q)
print('whale box %',[round(v,4) for v in (x0/W,y0/H,(x1-x0)/W,(y1-y0)/H)],'splash box %',[round(v,4) for v in (bx0/W,by0/H,(bx1-bx0)/W,(by1-by0)/H)],'waterline',round(wl/490,4)); 
t=np.full((y1-y0,x1-x0,3),(80,40,200),np.float32); t=t*(1-al[...,None])+col*al[...,None]
sheet=np.vstack([cv2.resize(clean,(1280,490)),np.hstack([cv2.resize(t.astype(np.uint8),(640,int(640*t.shape[0]/t.shape[1]))),cv2.resize(clean[y0:y1,x0:x1],(640,int(640*t.shape[0]/t.shape[1])))])]); cv2.imwrite(out+'/check.png',sheet)
