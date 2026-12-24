import json,numpy as np,flight as f
z=np.load(f.D+'/z.npy')
SP=dict(galiano=(475300,5413300),mayne=(478900,5411900),pass_=(476200,5411800),bakery=(476640,5414030))
out={}
for nm,por,n,W,H in (('wide',False,80,1280,720),('tall',True,64,576,1024)):
    o={k.strip('_'):[] for k in SP}
    for i in range(n):
        s=f.shot(i/(n-1),'',por); c=np.array(s['cam']); l=np.array(s['look']); d=l-c; d/=np.linalg.norm(d); r=np.cross(d,[0,0,1]); r/=np.linalg.norm(r); u=np.cross(r,d); F=s['lens']/36*max(W,H)
        for k,(e,nn) in SP.items():
            h=max(0,float(z[int((5427000-nn)/10),int((e-458000)/10)])); v=np.array([e,nn,h+(14 if k!='pass_' else 0)])-c; q=v@d
            o[k.strip('_')].append([round(.5+F*(v@r)/q/W,4),round(.5-F*(v@u)/q/H,4)] if q>0 else [-9,-9])
    out[nm]=o
import sys; json.dump(out,open(sys.argv[1],'w'),separators=(',',':'))
for k in out['wide']: print(k,out['wide'][k][::20]+[out['wide'][k][-1]],out['tall'][k][-1])
