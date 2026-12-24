# camera moves for both product shots; p runs 0..1 with the scroll
import json,sys,os
from scipy.interpolate import PchipInterpolator as PC
D=os.path.dirname(os.path.abspath(__file__))
#      p   camera            look           lens f   roll shiftx shifty
CUP=dict(wide=[(0,1.9,-6.4,1.35,.75,-3.75,.22,36,1.1,0,-.05,.0),(.5,3.6,-10.2,6.2,0,0,.95,37,1.6,0,-.15,.02),(.8,1.6,-5.6,12.2,0,0,1.3,43,2.2,.12,-.17,.02),(1,.7,-2.6,13.6,0,0,1.5,50,2.8,.30,-.17,.0)],
         tall=[(0,1.9,-6.4,1.35,.62,-3.75,.22,50,1.1,0,0,.10),(.5,3.6,-10.2,6.2,.12,0,.95,41,1.6,0,0,.13),(.8,1.6,-5.6,12.2,.1,0,1.3,50,2.2,.12,0,.12),(1,.7,-2.6,13.6,.1,0,1.5,58,2.8,.30,0,.11)])
def at(K,p): return [float(PC([k[0] for k in K],[k[i] for k in K])(p)) for i in range(1,len(K[0]))]
def cup(kind,p,out): v=at(CUP[kind],p); return dict(out=out,cam=v[:3],look=v[3:6],lens=v[6],f=v[7],roll=v[8],shift=v[9:11])
BUN=[(0,0,-11.6,3.0,0,0,.52,96),(1,0,-15.4,6.0,0,0,1.80,86)]
def bun(p,out):
    q=min(1,p*1.35); e=q*q*(3-2*q); g=[a+(b-a)*e for a,b in zip(BUN[0][1:],BUN[1][1:])]; return dict(out=out,open=p,spin=-.45+.9*p,cam=g[:3],look=g[3:6],lens=g[6])

#         p camera         look         lens
POD=dict(wide=[(0,-1.2,-19,2.6,.6,0,2.2,44),(1,1.2,-14.5,1.7,.2,0,1.75,42)],tall=[(0,-.6,-24,3.2,.9,0,3.6,44),(1,.9,-18.5,2.2,.6,0,2.9,42)])
def pod(kind,p,out): a,b=POD[kind]; g=[x+(y-x)*p for x,y in zip(a[1:],b[1:])]; return dict(out=out,p=p,cam=g[:3],look=g[3:6],lens=g[6])
