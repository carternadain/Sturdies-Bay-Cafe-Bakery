# jobs for scene.py: only the sea around the ferry and its wake, without either, for every view (paste.py lays it over the full renders)
import json,flight as f,numpy as np,os
b=json.load(open('base.json')); os.makedirs('v3/L',exist_ok=True); os.makedirs('v3/P',exist_ok=True)
tot=0
for nm,por,n,size in (('L',False,80,[1600,900]),('P',True,64,[720,1280])):
    W,H=size; ix=[*range(0,n-1,2),n-1]; o=[]
    for st in (10,5,2,1):
        for k in [*range(0,len(ix),st),len(ix)-1]:
            if ix[k] not in o: o.append(ix[k])
    sh=[]; area=[]
    for i in o:
        s=f.shot(i/(n-1),f'{f.D}/v3/{nm}/{i:03d}.png',por); c=np.array(s['cam']); d=np.array(s['look'])-c; d/=np.linalg.norm(d); r=np.cross(d,[0,0,1]); r/=np.linalg.norm(r); u=np.cross(r,d); F=s['lens']/36*max(W,H)
        t=np.array(s['trail']); q=np.r_[0,np.cumsum(np.hypot(*np.diff(t,axis=0).T))]; k=q<1100; g=np.gradient(t,axis=0); g/=np.hypot(*g.T)[:,None]; nn=np.stack([-g[:,1],g[:,0]],1); w=np.where(q<640,np.minimum(.43*(q+20)+12,230),45)[:,None]
        fx,fy=s['ferry'][:2]; P=np.r_[(t+nn*w)[k],(t-nn*w)[k],[[fx+a,fy+e] for a in (-80,80) for e in (-80,80)]]; P=np.r_[np.c_[P,np.zeros(len(P))],[[fx,fy,45]],[[fx-60,fy,30]],[[fx+60,fy,30]]]-c; z=P@d; P=P[z>50]; z=z[z>50]
        x=W/2+F*(P@r)/z; y=H/2+F*(P@u)/z
        x0,x1=max(0,x.min()-24),min(W,x.max()+24); y0,y1=max(0,y.min()-24),min(H,y.max()+24)
        x0,y0=int(x0),int(y0); x1,y1=int(np.ceil(x1)),int(np.ceil(y1)); s['crop']=[x0/W,x1/W,y0/H,y1/H]; s['box']=[x0,H-y1,x1,H-y0]; area.append((x1-x0)*(y1-y0)/W/H); sh.append(s)
    print(nm,len(sh),'mean area',round(np.mean(area),3),'max',round(max(area),2)); json.dump(dict(b,size=size,spp=12,plate=1,shots=sh),open(f'R{nm}3.json','w'))
