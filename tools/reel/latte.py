# Latte art the way it is really made: milk is poured in as drops that push earlier milk outward, then pulled through.
# Every pixel is traced backwards through the pour to find whether it started as milk or crema.
import numpy as np
from PIL import Image
from scipy import ndimage as I
n=1600; Y,X=np.mgrid[1:-1:n*1j,-1:1:n*1j]
def fb(s,seed): r=np.random.default_rng(seed); a=sum(I.zoom(r.normal(0,1,(k,k)),n/k,order=3)[:n,:n]/q for k,q in ((s,1),(s*2,2),(s*4,4))); return a/a.std()
r0=np.hypot(X,Y); px=X+fb(4,1)*.006+fb(14,3)*.0016; py=Y+fb(4,2)*.006+fb(14,4)*.0016
def tine(px,py,amp,w,y0,y1):      # pull a thin stream down the middle
    f=1/(1+np.exp(-(py-y0)/.05))*1/(1+np.exp((py-y1)/.05)); return px+px*.0,py+amp*np.exp(-np.abs(px)/w)*f
px,py=tine(px,py,.30,.07,-.86,.80)
ops=[]; N=9
for k in range(N):
    t=k/(N-1); y=-.30+.50*t; ops.append((0,y,.235-.055*t,1)); ops.append((0,y+.02,.150-.03*t,0))
ops.append((0,.30,.17,1))
m=np.full((n,n),-1.)
for cx,cy,r,c in ops[::-1]:
    dx,dy=px-cx,(py-cy)*1.12; d=np.hypot(dx,dy); hit=(d<r)&(m<0); m[hit]=c; k=np.sqrt(np.maximum(1-(r/np.maximum(d,1e-6))**2,0)); px=np.where(m<0,cx+dx*k,px); py=np.where(m<0,cy+dy*k/1.12,py)
m=np.where(m<0,0,m); m=I.gaussian_filter(m,2.4); m*=1-np.clip((r0-.90)/.06,0,1)
ring=np.clip((r0-.84)/.13,0,1)**1.5; g=fb(110,5); s=fb(8,7)
crema=np.array([.190,.083,.034]); dark=np.array([.085,.030,.010]); milk=np.array([.80,.655,.485])
c=crema*(1+.09*s[...,None]+.06*g[...,None]); c=c*(1-ring[...,None]*.7)+dark*ring[...,None]*.7; c=c*(1-m[...,None])+milk*(1+.01*g[...,None])*m[...,None]
o=np.where(c<.0031308,c*12.92,1.055*np.clip(c,1e-6,1)**(1/2.4)-.055); Image.fromarray((np.clip(o,0,1)*255).astype('uint8')).save('latte.png')
