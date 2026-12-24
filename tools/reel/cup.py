from kit import *
import numpy as np
rng=np.random.default_rng(5)
# ceramic: warm white stoneware, faint speckle
def ceramic():
    m=M('ceramic'); sp=m.ramp(m.vor(38),[(0,.0),(.05,1)]); n=m.noise(3,4); c=m.mix(sp,(.30,.22,.15),(.80,.775,.725)); c=m.mix(m.ramp(n,[(.45,1.),(.7,0.)]),c,(.80,.775,.725))
    return m.surf(c,.22,m.bump(m.noise(2.2,3),.02,.25),sss=.12,sssr=(1,.8,.6),sscale=.06,coat=.5,coatr=.06)
CE=ceramic()
def smooth(pts,n=70):   # Catmull-Rom through the profile
    P=[Vector((*p,0)) for p in pts]; P=[P[0]*2-P[1]]+P+[P[-1]*2-P[-2]]; o=[]; k=len(P)-3
    for j in range(n+1):
        u=j/n*k; i=min(int(u),k-1); t=u-i; a,b,c,d=P[i:i+4]; q=.5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3); o.append((max(q.x,0),q.y))
    return o
out=[(0,.10),(.55,.10),(.78,.06),(.84,.0),(.93,.03),(1.0,.14),(1.30,.50),(1.55,1.05),(1.66,1.62),(1.70,1.98)]; inn=[(1.70,1.98),(1.675,2.03),(1.63,1.99),(1.57,1.62),(1.45,1.08),(1.18,.55),(.75,.27),(0,.22)]
cup=lathe('cup',smooth(out,80)+smooth(inn,70)[1:],128,[CE]); cup.location.z=.17
# handle: a flattened tube along a curve
path=[Vector(p) for p in ((1.635,0,1.60),(2.02,0,1.74),(2.38,0,1.62),(2.42,0,1.20),(2.10,0,.82),(1.60,0,.66),(1.30,0,.60))]
def cr(P,u):
    k=len(P)-1; i=min(int(u*k),k-1); t=u*k-i; g=lambda j:P[max(0,min(k,j))]; a,b,c,d=g(i-1),g(i),g(i+1),g(i+2); return .5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3)
v=[];f=[];n=60;q=24
for i in range(n+1):
    u=i/n; p=cr(path,u); d=(cr(path,min(1,u+.01))-cr(path,max(0,u-.01))).normalized(); s=Vector((0,1,0)); t=d.cross(s); fl=1+.55*(abs(2*u-1)**5)
    for j in range(q): a=2*math.pi*j/q; v.append(p+s*math.cos(a)*.19*fl+t*math.sin(a)*.105*fl)
for i in range(n):
    for j in range(q): f.append((i*q+j,i*q+(j+1)%q,(i+1)*q+(j+1)%q,(i+1)*q+j))
h=obj('handle',v,f,[CE]); h.location.z=.17; h.parent=None
sau=[(0,.16),(.98,.16),(1.02,.21),(1.10,.19),(1.7,.22),(2.35,.40),(2.72,.56),(2.76,.60),(2.73,.62),(2.3,.47)]; sau=[(0,.17),(.95,.17),(1.05,.20),(1.7,.235),(2.35,.41),(2.72,.575),(2.77,.60),(2.76,.55),(2.35,.33),(1.7,.13),(1.3,.02),(1.2,0),(1.1,.03),(0,.05)]
lathe('saucer',smooth(sau,90),160,[CE])
# coffee
m=M('coffee'); im=bpy.data.images.load(HERE+'/latte.png'); tx=m.N('ShaderNodeTexImage',image=im,interpolation='Cubic'); mp=m.N('ShaderNodeMapping'); mp.inputs['Location'].default_value=(.5,.5,0); mp.inputs['Scale'].default_value=(1/3.2,1/3.2,1); m.L(m.tc.outputs['Object'],mp.inputs[0]); m.L(mp.outputs[0],tx.inputs[0])
bub=m.ramp(m.vor(30),[(0,.0),(.25,1)]); CM=m.surf(tx.outputs[0],.24,m.bump(bub,.004,.25,m.bump(m.noise(1.2,3),.02,.3)),sss=.25,sssr=(.8,.35,.15),sscale=.08,coat=.35,coatr=.12)
cf=lathe('coffee',[(0,0),(.8,0),(1.3,.0),(1.50,.004),(1.555,.02),(1.585,.055)],96,[CM]); cf.location.z=.17+1.70; cf.rotation_euler.z=math.radians(A.get('art',-20))
# beans: a lobed half with a crease, dropped into a loose bed around the saucer
def bean(k):
    r=np.random.default_rng(k); lx,ly,lz=.34+r.normal(0,.012),.235+r.normal(0,.01),.125; v=[];f=[];nu,nv=48,36; bow=r.normal(0,.02)
    for i in range(nu):
        a=2*math.pi*i/nu
        for j in range(nv+1):
            b=-math.pi/2+math.pi*j/nv; x,y,zz=math.cos(b)*math.cos(a),math.cos(b)*math.sin(a),math.sin(b)
            X=lx*math.copysign(abs(x)**.92,x); Y=ly*y; Z=lz*zz*(1.25 if zz>0 else .55)
            if zz<0:
                c=Y-bow*3*math.sin(X/lx*2.2)*.6-.012*math.sin(X*9); g=math.exp(-(c/.022)**2)*max(0,1-(abs(X)/lx)**6); Z+=g*.085+.012*math.exp(-(c/.07)**2)
            q=Vector((X,Y,Z)); q+=q.normalized()*.006*MN.noise(q*9+Vector((k*7,0,0))); v.append(q)
    for i in range(nu):
        for j in range(nv): a_,b_=i*(nv+1)+j,((i+1)%nu)*(nv+1)+j; f.append((a_,b_,b_+1,a_+1))
    return v,f
m=M('bean'); oi=m.N('ShaderNodeObjectInfo'); n1=m.noise(5,8,.65,stretch=(.5,1.6,1)); base=m.ramp(m.math('ADD',m.math('MULTIPLY',oi.outputs['Random'],.35),m.math('MULTIPLY',n1,.65)),[(.2,(.020,.0075,.003)),(.55,(.052,.019,.0075)),(.85,(.105,.043,.017))])
geo=m.N('ShaderNodeNewGeometry'); pt=m.ramp(geo.outputs['Pointiness'],[(.40,.25),(.5,1.)]); BM=m.surf(m.mix(1,base,pt,'MULTIPLY'),m.math('ADD',m.math('MULTIPLY',m.noise(14,5),.35),.24),m.bump(m.noise(26,7,.7),.012,.55,m.bump(m.noise(6,4),.03,.4)),coat=.22,coatr=.25)
protos=[obj(f'b{k}',*bean(k),[BM]) for k in range(6)]
for o in protos: o.hide_render=True; o.location=(0,0,-50)
def place():
    pts=[]; R=A.get('spread',9.5); cell={}
    # layered settling: each bean rests on what is already under it
    H=lambda x,y:max([z+.17*max(0,1-((x-a)**2+(y-b)**2)/.13) for i in range(int(x//.5)-1,int(x//.5)+2) for j in range(int(y//.5)-1,int(y//.5)+2) for a,b,z in cell.get((i,j),())]+[0])
    for _ in range(A.get('beans',5200)):
        r=R*math.sqrt(rng.random()); a=rng.random()*2*math.pi; x,y=r*math.cos(a),r*math.sin(a)
        if r<2.72: continue
        best=min(((H(x+dx,y+dy),x+dx,y+dy) for dx,dy in rng.normal(0,.22,(5,2))),key=lambda q:q[0]); z,x,y=best
        if math.hypot(x,y)<3.02 or z>.42: continue
        cell.setdefault((int(x//.5),int(y//.5)),[]).append((x,y,z+.13)); pts.append((x,y,z+.10))
    return pts
P=place(); print('beans',len(P))
for x,y,z in P:
    o=protos[rng.integers(6)].copy(); o.hide_render=False; S.collection.objects.link(o); o.location=(x,y,z); up=rng.random()<.5; o.rotation_euler=(rng.normal(0,.32)+(math.pi if up else 0),rng.normal(0,.32),rng.random()*6.28); s=rng.normal(1,.06); o.scale=(s,s,s)
m=M('table'); fl=m.surf((.006,.008,.009),.7,m.bump(m.noise(4,8),.02,.3)); bpy.ops.mesh.primitive_plane_add(size=200); bpy.context.object.data.materials.append(fl)
world((.10,.14,.18),.10)
_t=S.world.node_tree; _b=[n for n in _t.nodes if n.type=='BACKGROUND'][0]; _lp=_t.nodes.new('ShaderNodeLightPath'); _k=_t.nodes.new('ShaderNodeMath'); _k.operation='SUBTRACT'; _k.inputs[0].default_value=1; _t.links.new(_lp.outputs['Is Camera Ray'],_k.inputs[1]); _k2=_t.nodes.new('ShaderNodeMath'); _k2.operation='MULTIPLY'; _k2.inputs[1].default_value=.10; _t.links.new(_k.outputs[0],_k2.inputs[0]); _t.links.new(_k2.outputs[0],_b.inputs[1])
light((-6,5,7),(0,0,1),4,A.get('key',1500),(1,.86,.70)); light((7,6,3.5),(0,0,1),5,520,(.66,.82,1)); light((-2,-9,5),(0,-2,.5),6,330,(1,.90,.78))
if __name__=='__main__':
    setup(A['size'],A['spp'],ev=A.get('ev',0))
    for s in A['shots']: aim(s['cam'],s['look'],s.get('lens',70),s.get('f'),s.get('focus'),s.get('roll',0)); cam.shift_x,cam.shift_y=s.get('shift',(0,0)); shoot(s['out'])
