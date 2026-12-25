# camera moves; p runs 0..1 with the scroll
import json,sys,os
from scipy.interpolate import PchipInterpolator as PC
D=os.path.dirname(os.path.abspath(__file__))
#      p   camera            look           lens f   roll shiftx shifty
HX,HY=.104,.418      # the white heart in the milk, where the last move goes
CUP=dict(wide=[(0,1.0,-3.4,1.35,.35,-1.6,1.25,60,3,0,0,0),(.17,1.7,-5.0,1.35,.6,-2.5,.5,36,1.0,0,-.13,0),(.48,3.0,-8.6,5.0,0,0,.9,35,1.6,0,-.21,0),(.71,.35,-1.2,11.5,0,0,1.6,40,2.8,0,-.20,0),(.79,.25,-.7,10.9,.02,.05,1.7,42,2.8,.03,-.19,0),(.90,HX*.85,HY*.8-.30,4.9,HX*.85,HY*.8,1.72,54,3,.04,-.06,0),(1,HX+.115,HY-.04,2.06,HX+.115,HY,1.72,60,6,.05,0,0)],
         tall=[(0,1.0,-3.4,1.35,.35,-1.6,1.25,60,3,0,0,0),(.17,1.7,-5.0,1.35,.55,-2.5,.5,46,1.0,0,0,.08),(.48,3.0,-8.6,5.0,.22,0,.95,44,1.6,0,0,.12),(.71,.35,-1.2,11.5,.25,0,1.6,43,2.8,0,0,.10),(.79,.25,-.7,10.9,.25,.05,1.7,45,2.8,.03,0,.10),(.90,HX*.9,HY*.8-.30,4.9,HX*.9,HY*.8,1.72,54,3,.04,0,.02),(1,HX+.115,HY-.04,2.06,HX+.115,HY,1.72,60,6,.05,0,0)])
def at(K,p): return [float(PC([k[0] for k in K],[k[i] for k in K])(p)) for i in range(1,len(K[0]))]
def cup(kind,p,out): v=at(CUP[kind],p); return dict(out=out,cam=v[:3],look=v[3:6],lens=v[6],f=v[7],roll=v[8],shift=v[9:11])
