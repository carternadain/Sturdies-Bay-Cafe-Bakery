# The cinnamon bun: one real bun, photographed from straight above (Unsplash photo-1509365465985-25d11c17e812).
# Writes its surface (tex/roll.png), outline and height (tex/roll.npz).
import cv2,numpy as np,sys
from PIL import Image
a=np.array(Image.open('../bunhi.jpg').convert('RGB')); s=a.shape[1]/1000; x0,y0=245,417; N=400
c=a[int(y0*s):int((y0+N)*s),int(x0*s):int((x0+N)*s)]; c=cv2.resize(c,(1280,1280),interpolation=cv2.INTER_AREA)
P=[(488,135),(560,158),(650,192),(720,236),(790,300),(845,370),(880,440),(895,500),(925,570),(945,640),(948,715),(935,790),(908,850),(868,905),(825,945),(790,975),(700,975),(660,950),(640,945),(600,960),(530,985),(440,985),(360,970),(280,935),(210,895),(150,840),(90,765),(55,710),(75,640),(74,560),(68,490),(40,410),(80,350),(130,280),(200,220),(280,165),(380,140)]
P=(np.array(P,float)*1.28-[0,(y0-412)*s*1280/(N*s)]).astype(np.int32)
K=lambda n:cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(n,n))
m=np.zeros(c.shape[:2],np.uint8); cv2.fillPoly(m,[P],1); g=np.where(cv2.erode(m,K(61))>0,1,np.where(m>0,3,np.where(cv2.dilate(m,K(45))>0,2,0))).astype(np.uint8)
cv2.grabCut(c,g,None,np.zeros((1,65)),np.zeros((1,65)),4,cv2.GC_INIT_WITH_MASK); m=((g==1)|(g==3)).astype(np.uint8); m=cv2.morphologyEx(cv2.morphologyEx(m,cv2.MORPH_OPEN,K(41)),cv2.MORPH_CLOSE,K(31))
# distance to the edge for every direction
cy,cx=[x.mean() for x in np.nonzero(m)]; A=np.linspace(0,2*np.pi,720,endpoint=False); R=np.array([max(r for r in range(100,640) if m[int(np.clip(cy+r*np.sin(t),0,1279)),int(np.clip(cx+r*np.cos(t),0,1279))]) for t in A],float)
k=np.exp(-np.linspace(-2,2,25)**2); k/=k.sum(); R=np.convolve(np.r_[R[-12:],R,R[:12]],k,'valid')-5
f=c.astype(np.float32)/255; hsv=cv2.cvtColor(c,cv2.COLOR_RGB2HSV); sugar=((hsv[...,2]>172)&(hsv[...,1]<88)).astype(np.uint8); sugar=cv2.morphologyEx(sugar,cv2.MORPH_OPEN,K(5)); lum=f.mean(2)
plain=cv2.inpaint(c,cv2.dilate(sugar,K(11)),9,cv2.INPAINT_TELEA); L=cv2.GaussianBlur(plain.astype(np.float32).mean(2)/255,(0,0),7); groove=((L<.17)&(m>0)).astype(np.uint8); groove=cv2.morphologyEx(groove,cv2.MORPH_OPEN,K(9))
d=cv2.distanceTransform(1-groove,cv2.DIST_L2,5); w=62.; ridge=np.sqrt(np.clip(1-(1-np.clip(d/w,0,1))**2,0,1)); dg=cv2.distanceTransform(groove,cv2.DIST_L2,5); h=.30*ridge-.16*np.clip(dg/26,0,1); h=cv2.GaussianBlur(h.astype(np.float32),(0,0),9)
h+=.05*(cv2.GaussianBlur(lum if False else cv2.cvtColor(plain,cv2.COLOR_RGB2GRAY).astype(np.float32)/255,(0,0),2.5)-L)      # crust texture
ds=cv2.distanceTransform(sugar,cv2.DIST_L2,5); pk=(ds==cv2.dilate(ds,K(17)))&(ds>2.2)&(cv2.erode(m,K(41))>0); yy,xx=np.nonzero(pk); keep=[]
for i in np.argsort(-ds[yy,xx]):        # one grain per bright spot
    if all((xx[i]-a)**2+(yy[i]-b)**2>(.85*(ds[yy[i],xx[i]]+r))**2 for a,b,r in keep): keep.append((xx[i],yy[i],ds[yy[i],xx[i]]))
print('grains',len(keep))
# colour: shadows baked into the photo become cinnamon brown, not blue-black
f=plain.astype(np.float32)/255; lum=f.mean(2); dark=np.clip((.30-cv2.GaussianBlur(lum,(0,0),1.5))/.30,0,1)[...,None]; q=f*(1-dark)+dark*(np.array([.17,.062,.022])*(.75+1.8*lum[...,None]))
Image.fromarray((np.clip(q,0,1)*255).astype(np.uint8)).save('tex/roll.png'); np.savez('tex/roll.npz',grains=np.array(keep),h=h,R=R,c=np.array([cx,cy]))
v=(np.clip(q,0,1)*255).astype(np.uint8); cv2.polylines(v,[np.stack([cx+R*np.cos(A),cy+R*np.sin(A)],1).astype(np.int32)],True,(0,255,0),2); hh=((h-h.min())/np.ptp(h)*255).astype(np.uint8); Image.fromarray(np.hstack([v,np.dstack([hh]*3)])).resize((1700,850)).save('../s2.png')
