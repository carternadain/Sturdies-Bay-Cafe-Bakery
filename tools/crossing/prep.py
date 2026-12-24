import numpy as np
from scipy import ndimage as I
from PIL import Image
t=np.load('TCI.npy').transpose(1,2,0).astype(np.float32)/255; n=np.load('B08.npy')[0].astype(np.float32); d=np.load('dem.npy')
print('nir pct',np.percentile(n,[1,10,30,50,70,90,99]),'dem pct',np.percentile(d,[.1,1,10,50,90,99.9]))
hist,e=np.histogram(n,60,(0,6000)); print(hist.tolist())
import sys
thr=float(sys.argv[1]) if len(sys.argv)>1 else 900
land=n>thr
lab,k=I.label(land); sz=I.sum(land,lab,range(k+1)); land=sz[lab]>25; br=I.mean(t.max(2),lab,range(k+1)); nn=I.mean(n,lab,range(k+1)); land&=~((sz<160)&(nn<1700))[lab]     # drop boats and whitecaps
w=~land; lab,k=I.label(w); sz=I.sum(w,lab,range(k+1)); land|=(sz[lab]<4000)&w  # lakes and shadows stay land
sd=I.gaussian_filter(I.distance_transform_edt(land)-I.distance_transform_edt(~land),.8)*10  # metres, + inland
d=np.where((d<-50)|(d>1000),0,d); d=I.gaussian_filter(I.median_filter(d,3),.8)
z=np.where(sd>0,np.maximum(d,1)*np.clip(sd/60,.0,1)+np.clip(sd/12,0,1)*2.2,np.clip(sd*.25,-14,0))
np.save('z.npy',z.astype(np.float32)); np.save('sd.npy',sd.astype(np.float32))
lin=np.where(t<=.04045,t/12.92,((t+.055)/1.055)**2.4)
g=I.gaussian_filter(np.where(land,0,1).astype(np.float32),25)+1e-4
wat=np.stack([I.gaussian_filter(lin[...,c]*~land,25)/g for c in range(3)],-1)   # calm sea colour, no boats
near=I.gaussian_filter((~land).astype(np.float32),25)
col=np.where(land[...,None],lin,wat)
col=np.where((~land)[...,None],col,I.median_filter(lin,(1,1,1)))
np.save('col.npy',col.astype(np.float32)); np.save('land.npy',land)
veg=(n-t[...,0]*3000)>1700; bright=lin.max(2)
np.save('forest.npy',(land&veg&(bright<.055)&(sd>12)))
print('land',land.mean(),'forest',np.load('forest.npy').mean(),'landcol',lin[land].mean(0),'forestcol',lin[np.load('forest.npy')].mean(0),'sea',lin[~land].mean(0),'z',z.min(),z.max())
s=lambda a:Image.fromarray((np.clip(a,0,1)*255).astype('uint8'))
r=slice(1120,1520);c=slice(1640,2140)
v=np.concatenate([np.repeat(land[r,c][...,None],3,2),np.repeat(np.load('forest.npy')[r,c][...,None],3,2),np.repeat((z[r,c]/150)[...,None],3,2),(col[r,c]*5)**.45],1); s(v.astype(float)).save('masks.png')
