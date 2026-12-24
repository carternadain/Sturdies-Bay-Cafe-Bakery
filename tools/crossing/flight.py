# the whole flight: p 0..1 -> camera, target, ferry, wake
import numpy as np,json,sys,os
from scipy.interpolate import CubicSpline,PchipInterpolator as PC
D=os.path.dirname(os.path.abspath(__file__))
W=np.array([(473300,5406200),(474000,5409000),(474050,5411000),(474620,5411800),(475500,5411880),(476750,5411860),(477600,5412560),(477780,5413060),(477420,5413400),(477026,5413697)],float)
L=np.r_[0,np.cumsum(np.hypot(*np.diff(W,axis=0).T))]; cs=CubicSpline(L,W); u=np.linspace(0,L[-1],4000); Q=cs(u); q=np.r_[0,np.cumsum(np.hypot(*np.diff(Q,axis=0).T))]; at=lambda s:np.array([np.interp(s,q,Q[:,k]) for k in (0,1)])
LEN=q[-1]
FP=PC([0,.25,.5,.72,.9,1],[.40*LEN,.56*LEN,.74*LEN,.90*LEN,.995*LEN,LEN])
def keys(por):
    K=json.load(open(D+'/keys.json'))['por' if por else 'land']; a=np.array(K,float); return [PC(a[:,0],a[:,i]) if len(a)>2 else None for i in range(1,8)]
def shot(p,out,por=False):
    s=float(FP(p)); x=at(s); d=at(s+15)-at(s-15) if s<LEN-20 else np.array([-285.,245.]); f=keys(por); v=[float(g(p)) for g in f]
    dd=d/np.hypot(*d); far=lambda r:at(r) if r<=LEN else at(LEN)+dd*(r-LEN)          # the wake is traced back from the bow
    trail=[far(s+52-t).tolist() for t in np.linspace(0,1300,160)]; amp=float(1-.9*np.clip((p-.78)/.2,0,1)**1.3)   # it dies away as the ferry slows for the dock
    return dict(out=out,cam=v[:3],look=v[3:6],lens=v[6],ferry=[*x.tolist(),float(np.degrees(np.arctan2(d[1],d[0])))],trail=trail,amp=amp)
if __name__=='__main__':
    sd=np.load(D+'/sd.npy'); m=[float(sd[int((5427000-n)/10),int((e-458000)/10)]) for e,n in Q[::60]]; print('ferry clearance from shore (m), negative = water:',round(max(m[:-3])),[round(x) for x in m[::4]])
