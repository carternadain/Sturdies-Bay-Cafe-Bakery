# camera, ferry and terrain data the page needs to build the views between frames
import json,sys,numpy as np,flight as f
from scipy import ndimage as I
OE,ON=476975,5413740; O=sys.argv[1]
z=np.load(f.D+'/z.npy'); z=np.maximum(z,0)+I.gaussian_filter(np.load(f.D+'/forest.npy').astype(np.float32),1)*20*(z>0)
E0,N1,ST,NX,NY=469000,5419000,60,217,250
r=((5427000-(N1-np.arange(NY)*ST))/10).astype(int); c=((E0+np.arange(NX)*ST-458000)/10).astype(int)
h=I.uniform_filter(z,5)[np.ix_(r,c)]; print('highest',h.max()); np.clip(np.round(h/2),0,255).astype(np.uint8).tofile(O+'/terrain.bin')
out=dict(terrain=dict(x=E0-OE,y=N1-ON,step=ST,nx=NX,ny=NY,unit=2),places={k:[e-OE,n-ON,round(float(z[int((5427000-n)/10),int((e-458000)/10)]))] for k,(e,n) in dict(galiano=(475300,5413300),mayne=(478900,5411900),bakery=(476640,5414030)).items()})
out['places']['pass']=[476200-OE,5411800-ON,0]
for nm,por,n,w,hh in (('wide',False,80,1600,900),('tall',True,64,720,1280)):
    v=[]
    for i in range(n):
        p=i/(n-1); s=f.shot(p,'',por); a=s['cam']; l=s['look']; q=s['ferry']
        v.append([round(x,1) for x in (a[0]-OE,a[1]-ON,a[2],l[0]-OE,l[1]-ON,l[2])]+[round(s['lens']/36*max(w,hh),1)]+[round(q[0]-OE,1),round(q[1]-ON,1),round(float(np.unwrap(np.radians([0,q[2]]))[1]),4),round(float(f.FP(p)),1),round(s['amp'],3)])
    H=np.unwrap([x[9] for x in v]); [x.__setitem__(9,round(float(y),4)) for x,y in zip(v,H)]
    out[nm]=dict(w=w,h=hh,frames=v)
# the ferry's course as a point every 10 m, from well behind where the flight begins to just past the dock: distance along it = start + 10 * index
S0=round(.40*f.LEN-1400); dd=np.array([-285.,245.])/np.hypot(285,245); e0=f.at(0); d0=f.at(5)-e0; d0/=np.hypot(*d0)
far=lambda r:e0+d0*r if r<0 else f.at(r) if r<=f.LEN else f.at(f.LEN)+dd*(r-f.LEN)
out['course']=dict(start=S0,step=10,end=round(f.LEN,1),points=[round(float(v),1) for r in np.arange(S0,f.LEN+120,10) for v in far(r)-np.array([OE,ON])])
json.dump(out,open(O+'/flight.json','w'),separators=(',',':'))
