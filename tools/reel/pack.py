# Turns rendered frames into what the page loads: one webp per frame plus motion.webp, a sheet of small maps
# that say how far each spot moves between one frame and the next (red = sideways, green = up/down).
# If where.py has run for the scene the motion is exact: one map says where each spot was in the picture before,
# a second where it goes in the picture after (blue = 0 where it is hidden there). Otherwise it is measured from the pictures.
# usage: pack.py name outdir quality [step]    step 2 keeps every 2nd frame and measures the result against the others
import sys,os,glob,json,numpy as np,cv2
from PIL import Image
name,out,q=sys.argv[1],sys.argv[2],int(sys.argv[3]); step=int(sys.argv[4]) if len(sys.argv)>4 else 1
F=sorted(glob.glob(f'out/{name}-???.png')); os.makedirs(out,exist_ok=True); cv2.setNumThreads(2)
lift=(255*(1-(1-np.arange(256)/255)**1.24)*np.clip(np.arange(256)/60,.9,1)).round().astype(np.uint8)     # coffee: whiter china, same blacks
im=[np.array(Image.open(f)) for f in F]; im=[np.dstack([lift[a[...,:3]],a[...,3:]]) for a in im] if name.startswith(('coffee','pour')) else im; use=list(range(0,len(F),step)); 
if use[-1]!=len(F)-1: use.append(len(F)-1)
H,W=im[0].shape[:2]; alpha=im[0].shape[2]==4
front=name.endswith('-front')
for x in im if alpha and name.startswith('sandwich') else []:      # crumbs of lettuce floating free of everything else
    n,lab,st,_=cv2.connectedComponentsWithStats((x[...,3]>8).astype(np.uint8)); x[np.isin(lab,[i for i in range(1,n) if st[i,4]<500])]=0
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
S=8; tw,th=W//S,H//S; C=8; maps=[]; exact=os.path.exists(f'where/{name}-000.npz'); clean=lambda x:cv2.resize(x.astype(np.float32),(tw,th),interpolation=cv2.INTER_AREA)
def spot(k): d=np.load(f'where/{name}-{k:03d}.npz'); return {x:d[x] for x in d}
def seen(c,p):      # where points p land in the picture taken by camera c, in full-size pixels
    v=(p-c['mat'][:3,3])@c['mat'][:3,:3]; f=c['lens']/36*max(W,H); z=np.maximum(-v[...,2],1e-3); return np.dstack([W/2+f*v[...,0]/z-c['shift'][0]*max(W,H),H/2-f*v[...,1]/z+c['shift'][1]*max(W,H)]).astype(np.float32)
def points(c):      # the scene point behind each spot; the empty background counts as very far away
    p=c['pos'].astype(np.float64); h,w=p.shape[:2]; gx,gy=np.meshgrid((np.arange(w)+.5)*W/w,(np.arange(h)+.5)*H/h); f=c['lens']/36*max(W,H)
    r=np.dstack([(gx-W/2+c['shift'][0]*max(W,H))/f,(H/2-gy+c['shift'][1]*max(W,H))/f,-np.ones_like(gx)])@c['mat'][:3,:3].T; return np.where((np.abs(p).sum(2)<1e-6)[...,None],c['mat'][:3,3]+r*500,p),np.dstack([gx,gy])
def exactly(a,b):   # motion between frames a and b as seen from halfway
    m=spot(a+b); P,g=points(m); out=[]; gap=(np.abs(m['pos']).sum(2)<1e-6) if front else None; z=np.linalg.norm(P-m['mat'][:3,3],axis=2); near,pick=z.copy(),[x.copy() for x in np.mgrid[:z.shape[0],:z.shape[1]]]
    for dy in range(-3,4):          # near an edge, use the motion of whatever is in front, so outlines stay clean
        for dx in range(-3,4):
            yy,xx=np.clip(np.mgrid[:z.shape[0],:z.shape[1]]+np.array([dy,dx])[:,None,None],0,np.array(z.shape)[:,None,None]-1); o=(z[yy,xx]<near)&(z[yy,xx]<z*(.97 if front else .94)); near=np.where(o,z[yy,xx],near); pick=[np.where(o,yy,pick[0]),np.where(o,xx,pick[1])]
    for i in (a,b):
        c=spot(2*i); q=seen(c,P); Q,_=points(c); h,w=P.shape[:2]; at=cv2.remap(Q.astype(np.float32),q[...,0]*w/W-.5,q[...,1]*h/H-.5,cv2.INTER_NEAREST,borderMode=cv2.BORDER_REPLICATE)
        see=np.linalg.norm(at-P,axis=2)<.03*np.linalg.norm(P-c['mat'][:3,3],axis=2)+.02; inside=(q[...,0]>-W*.1)&(q[...,0]<W*1.1)&(q[...,1]>-H*.1)&(q[...,1]<H*1.1); d=np.clip((q-g).astype(np.float32),-2*W,2*W); d=d[pick[0],pick[1]]; e=lambda n:cv2.erode(see.astype(np.uint8),np.ones((n,n),np.uint8))>0; out.append([clean(d),see|~inside,np.where(z>100,e(13),e(3))|~inside,max(4.,float(np.abs(d[inside]).max())*1.03)])
    if front and gap.any() and not gap.all():      # beside the cup: carry on with the cup's own motion, so its edge moves as one piece
        lab=cv2.distanceTransformWithLabels(gap.astype(np.uint8),cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL)[1]; back=np.zeros(lab.max()+1,int); back[lab[~gap]]=np.flatnonzero(~gap); j=back[lab]
        out=[]
        for i in (a,b):
            c=spot(2*i); q=seen(c,P); d=(q-g).astype(np.float32)[pick[0],pick[1]].reshape(-1,2)[j]; d=cv2.GaussianBlur(d,(0,0),1.5)*gap[...,None]+d*~gap[...,None]; Q,_=points(c); h,w=P.shape[:2]; off=np.full(z.shape,1e9)
            for dy in (-1,0,1):      # the coffee sits just behind the lip, so this has to be strict; neighbours allow for steep walls
                for dx in (-1,0,1): off=np.minimum(off,np.linalg.norm(cv2.remap(Q.astype(np.float32),q[...,0]*w/W-.5+dx,q[...,1]*h/H-.5+dy,cv2.INTER_NEAREST,borderMode=cv2.BORDER_REPLICATE)-P,axis=2))
            hid=(off>.006*np.linalg.norm(P-c['mat'][:3,3],axis=2)+.012)&~gap; see=~(cv2.dilate(hid.astype(np.uint8),np.ones((3,3),np.uint8))>0)|gap; d=np.clip(d,-2*W,2*W); out.append([clean(d),see,see,max(4.,float(np.abs(d[~gap]).max())*1.03)])
    (da,sa,ca,ra),(db,sb,cb,rb)=out; none=~(ca|cb); sa,sb=np.where(none,sa,ca),np.where(none,sb,cb); none=~(sa|sb)     # clearly visible wins; if neither is, barely visible will do
    return [(da,clean(sa|none),ra),(db,clean(sb|none),rb)]
R=[]
for a,b in zip(use,use[1:]):
    if exact: e=exactly(a,b); maps.append(e); R.append(max(x[2] for x in e)); continue
    A,B=gray(im[a]),gray(im[b]); m1=mid(D.calc(A,B,None)); m2=-mid(D.calc(B,A,None))
    e=[np.abs(samp(A.astype(np.float32),gx-.5*m[...,0],gy-.5*m[...,1])-samp(B.astype(np.float32),gx+.5*m[...,0],gy+.5*m[...,1])) for m in (m1,m2)]
    w=[1/(cv2.GaussianBlur(x,(0,0),4)**2+1) for x in e]; m=(m1*w[0][...,None]+m2*w[1][...,None])/(w[0]+w[1])[...,None]
    m=clean(cv2.medianBlur(m.astype(np.float32),5)); one=np.ones((th,tw),np.float32); R.append(float(np.ceil(np.percentile(np.abs(m),99.7)*.575+1))); maps.append([(-m/2,one,0),(m/2,one,0)])
rows=-(-len(maps)//C); sheet=np.zeros((2*rows*th,C*tw,3),np.uint8)
for i,m in enumerate(maps):
    for j in (0,1): y,x=(i//C+j*rows)*th,i%C*tw; sheet[y:y+th,x:x+tw,:2]=np.clip(np.round(m[j][0]/R[i]*127+128),0,255); sheet[y:y+th,x:x+tw,2]=np.round(m[j][1]*255)
Image.fromarray(sheet).save(f'{out}/motion.webp',lossless=True,method=6)
def box(a):         # a front layer is mostly empty: keep only the part with something in it, plus a clear edge
    if not front: return 0,0,W,H
    y,x=np.nonzero(a[...,3]>2); return max(0,int(x.min())-3)//2*2,max(0,int(y.min())-3)//2*2,min(W,int(x.max())+5),min(H,int(y.max())+5)
boxes=[box(im[i]) for i in use]
for n,i in enumerate(use): x0,y0,x1,y1=boxes[n]; Image.fromarray(im[i][y0:y1,x0:x1]).save(f'{out}/{n:03d}.webp',quality=q,method=6,alpha_quality=80)
info=dict(n=len(use),w=W,h=H,range=[round(x,1) for x in R],tw=tw,th=th,cols=C,rows=rows); json.dump(info,open(f'{out}/info.json','w'))
if front: main=os.path.dirname(out.rstrip('/'))+'/info.json'; I=json.load(open(main)); I['front']=info['range']; I['boxes']=[[round(x0/W,5),round(y0/H,5),round((x1-x0)/W,5),round((y1-y0)/H,5)] for x0,y0,x1,y1 in boxes]; json.dump(I,open(main,'w')); os.remove(f'{out}/info.json')     # its movement, and where each picture sits, go in the folder's own info.json
print(name,info,'KB',round(sum(os.path.getsize(f'{out}/{f}') for f in os.listdir(out))/1024))
def between(k,t,A,B):   # what the page's shader draws
    f=lambda j:cv2.resize(sheet[(k//C+j*rows)*th:(k//C+j*rows)*th+th,k%C*tw:k%C*tw+tw].astype(np.float32),(W,H)); a,b=f(0),f(1); u=min(1,min(t,1-t)*8); ins=lambda x,y:np.clip(np.minimum(np.minimum(x/W,1-x/W),np.minimum(y/H,1-y/H))*50+.5,1e-3,1)
    ma,mb=(a[...,:2]-128)/127*R[k]*2*t,(b[...,:2]-128)/127*R[k]*2*(1-t); ax,ay,bx,by=gx+ma[...,0],gy+ma[...,1],gx+mb[...,0],gy+mb[...,1]
    wa=(1-t)*(1-u+u*(a[...,2]/255*.995+.005)*ins(ax,ay)); wb=t*(1-u+u*(b[...,2]/255*.995+.005)*ins(bx,by)); return (samp(A,ax,ay)*wa[...,None]+samp(B,bx,by)*wb[...,None])/(wa+wb)[...,None]
if step==2:
    err=[]
    for k,(a,b) in enumerate(zip(use,use[1:])):
        if b-a!=2: continue
        A,B,T=(im[i].astype(np.float32) for i in (a,b,a+1)); g=between(k,.5,A,B); err.append((np.abs(g-T).mean(),np.abs((A+B)/2-T).mean(),np.abs(A-T).mean()))
    print('mean error vs the true in-between frame: warped %.2f, faded %.2f, nearest %.2f'%tuple(np.mean(err,0)),'per step',[round(float(e[0]),1) for e in err])
if len(sys.argv)>5:     # pictures of the in-between views, to look at: pack.py ... step 3,8,14
    L=[between(int(k),.5,im[use[int(k)]].astype(np.float32),im[use[int(k)+1]].astype(np.float32)) for k in sys.argv[5].split(',')]; L=[cv2.resize(x,None,fx=960/W,fy=960/W,interpolation=cv2.INTER_AREA) for x in L]
    Image.fromarray(np.clip(np.vstack([np.hstack(L[i:i+2]) for i in range(0,len(L),2)]),0,255).astype(np.uint8)).save('between.png')
